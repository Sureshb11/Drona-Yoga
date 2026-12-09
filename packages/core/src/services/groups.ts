import type {
  CreateAnnouncementRequest,
  GroupAnnouncement,
  GroupAttachment,
  GroupDetail,
  GroupMessage,
  GroupSummary,
  GroupUpdates,
  ListGroupMessagesQuery,
  MarkGroupReadRequest,
  MuteMemberRequest,
  PostGroupMessageRequest,
  UpdateAnnouncementRequest,
} from "@repo/contracts";
import {
  ATTACHMENT_LIMITS,
  createAnnouncementRequestSchema,
  postGroupMessageRequestSchema,
} from "@repo/contracts";
import {
  announcements,
  batchMembers,
  batchMessageReads,
  batchMessages,
  batches,
  messageAttachments,
  notifications,
  users,
  type Database,
  type DbExecutor,
} from "@repo/db";
import { and, asc, desc, eq, gt, inArray, isNull, lt, ne, or, sql } from "drizzle-orm";
import { requireActor, type Actor, type RequestMeta } from "../auth/context";
import { AppError } from "../errors";
import type { StorageProvider } from "../storage/provider";
import { cleanFileName, detectFileType } from "../storage/file-types";
import { forbidden, loadBatchAccess, type BatchAccess } from "./access";
import { recordAudit } from "./audit";
import { activeBaseSubscriptionHolders, hasActiveBaseSubscription } from "./entitlements";
import { decodeCursor, encodeCursor } from "./pagination";
import { consumeRateLimit } from "./rate-limit";

type MessageRow = typeof batchMessages.$inferSelect;
type AttachmentRow = typeof messageAttachments.$inferSelect;
type AnnouncementRow = typeof announcements.$inferSelect;
type AuthorRole = GroupMessage["author"]["role"];

/** Long-poll budget: the request returns after this long even if nothing changed. */
export const LONG_POLL_MS = 25_000;
const POLL_INTERVAL_MS = 1_000;
/** Updates overlap by this much, so a write that committed late is still delivered. */
const UPDATE_OVERLAP_MS = 3_000;

export const MESSAGE_RATE_LIMIT = { limit: 30, windowSeconds: 60 } as const;
export const UPLOAD_RATE_LIMIT = { limit: 20, windowSeconds: 600 } as const;

const iso = (d: Date) => d.toISOString();
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Caption stored for an attachment-only message (the database never holds an empty body). */
export function autoCaption(attachments: Pick<AttachmentRow, "kind" | "fileName">[]): string {
  const images = attachments.filter((a) => a.kind === "image").length;
  const documents = attachments.filter((a) => a.kind === "document");
  if (documents.length === 0) return images === 1 ? "Photo" : `${images} photos`;
  const first = documents[0]!.fileName;
  const others = attachments.length - 1;
  return others > 0 ? `${first} and ${others} more` : first;
}

function preview(body: string, max = 120): string {
  const flat = body.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

interface GroupContext extends BatchAccess {
  actor: Actor;
  role: AuthorRole;
  canModerate: boolean;
  canAnnounce: boolean;
  canPost: boolean;
  postingBlockedReason: string | null;
}

export function createGroupService(deps: {
  db: Database;
  storage?: StorageProvider;
  now?: () => Date;
  /** Overridable in tests to keep long polls short. */
  longPollMs?: number;
}) {
  const { db } = deps;
  const clock = deps.now ?? (() => new Date());
  const longPollMs = deps.longPollMs ?? LONG_POLL_MS;

  /**
   * Who may use a group: admins, instructors assigned to the batch, and enrolled students with
   * an active base subscription (DECISIONS.md D-38). Everyone else gets NOT_FOUND or
   * SUBSCRIPTION_REQUIRED.
   */
  async function context(
    actorOrNull: Actor | null,
    batchId: string,
    executor: DbExecutor = db,
  ): Promise<GroupContext> {
    const actor = requireActor(actorOrNull);
    const access = await loadBatchAccess(executor, actor, batchId);
    if (
      access.viewerRole === "student" &&
      !(await hasActiveBaseSubscription(executor, actor.userId, clock()))
    ) {
      throw new AppError(
        "SUBSCRIPTION_REQUIRED",
        "Renew your membership to open this batch group. Your place in the batch is kept.",
      );
    }
    const role: AuthorRole =
      access.viewerRole === "admin"
        ? "admin"
        : access.viewerRole === "instructor"
          ? "instructor"
          : "student";
    const canModerate = access.isStaff && actor.permissions.has("messages.moderate");
    const canAnnounce = access.isStaff && actor.permissions.has("announcements.publish");
    const muted = access.membership?.mutedUntil && access.membership.mutedUntil > clock();
    let postingBlockedReason: string | null = null;
    if (!actor.permissions.has("messages.post")) postingBlockedReason = "You can't post here.";
    else if (access.batch.status === "archived")
      postingBlockedReason = "This batch is archived. The group is read-only.";
    else if (access.batch.status === "draft" && !access.isStaff)
      postingBlockedReason = "This batch hasn't started yet.";
    else if (access.batch.postingMode === "instructors" && !access.isStaff)
      postingBlockedReason = "Only instructors can post in this group right now.";
    else if (muted)
      // The client shows `mutedUntil` in the viewer's own time zone.
      postingBlockedReason = "A moderator has muted you in this group.";
    return {
      ...access,
      actor,
      role,
      canModerate,
      canAnnounce,
      canPost: postingBlockedReason === null,
      postingBlockedReason,
    };
  }

  function requirePosting(ctx: GroupContext) {
    if (!ctx.canPost)
      throw new AppError("FORBIDDEN", ctx.postingBlockedReason ?? "You can't post here.");
  }

  async function authorRoles(
    ids: string[],
  ): Promise<Map<string, { name: string; role: AuthorRole }>> {
    const unique = [...new Set(ids)];
    if (unique.length === 0) return new Map();
    const rows = await db
      .select({ id: users.id, name: users.name, role: users.role })
      .from(users)
      .where(inArray(users.id, unique));
    return new Map(
      rows.map((r) => [
        r.id,
        {
          name: r.name,
          role:
            r.role === "super_admin" ? "admin" : r.role === "instructor" ? "instructor" : "student",
        },
      ]),
    );
  }

  function toAttachment(row: AttachmentRow): GroupAttachment {
    return {
      id: row.id,
      kind: row.kind,
      fileName: row.fileName,
      mimeType: row.mimeType,
      sizeBytes: row.sizeBytes,
      url: `/api/v1/attachments/${row.id}`,
    };
  }

  /** Turns message rows into the contract shape (authors, replies, attachments) in bulk. */
  async function hydrate(rows: MessageRow[], viewerId: string): Promise<GroupMessage[]> {
    if (rows.length === 0) return [];
    const replyIds = rows.map((r) => r.replyToId).filter((id): id is string => !!id);
    const replies = replyIds.length
      ? await db.select().from(batchMessages).where(inArray(batchMessages.id, replyIds))
      : [];
    const [files, people] = await Promise.all([
      db
        .select()
        .from(messageAttachments)
        .where(
          inArray(
            messageAttachments.messageId,
            rows.map((r) => r.id),
          ),
        )
        .orderBy(asc(messageAttachments.createdAt)),
      authorRoles([...rows.map((r) => r.authorId), ...replies.map((r) => r.authorId)]),
    ]);
    return rows.map((row) => {
      const deleted = row.deletedAt !== null;
      const mine = files.filter((f) => f.messageId === row.id);
      const reply = row.replyToId ? replies.find((r) => r.id === row.replyToId) : undefined;
      const author = people.get(row.authorId) ?? {
        name: "Former member",
        role: "student" as const,
      };
      const caption = !deleted && mine.length > 0 && row.body === autoCaption(mine) ? "" : row.body;
      return {
        id: row.id,
        batchId: row.batchId,
        author: { id: row.authorId, ...author },
        body: deleted ? null : caption,
        replyTo: reply
          ? {
              id: reply.id,
              authorName: people.get(reply.authorId)?.name ?? "Former member",
              preview: reply.deletedAt ? null : preview(reply.body, 80),
            }
          : null,
        attachments: deleted ? [] : mine.map(toAttachment),
        createdAt: iso(row.createdAt),
        updatedAt: iso(row.updatedAt),
        deleted,
        deletedByModerator: deleted && row.deletedBy !== row.authorId,
        mine: row.authorId === viewerId,
      };
    });
  }

  async function hydrateAnnouncements(rows: AnnouncementRow[]): Promise<GroupAnnouncement[]> {
    const people = await authorRoles(rows.map((r) => r.authorId));
    return rows.map((row) => ({
      id: row.id,
      batchId: row.batchId!,
      author: {
        id: row.authorId,
        ...(people.get(row.authorId) ?? { name: "Former member", role: "instructor" as const }),
      },
      title: row.title,
      body: row.body,
      pinned: row.pinned,
      publishedAt: iso(row.publishedAt ?? row.createdAt),
      updatedAt: iso(row.updatedAt),
    }));
  }

  async function groupAnnouncements(batchId: string): Promise<GroupAnnouncement[]> {
    const rows = await db
      .select()
      .from(announcements)
      .where(and(eq(announcements.batchId, batchId), sql`${announcements.publishedAt} is not null`))
      .orderBy(desc(announcements.pinned), desc(announcements.publishedAt))
      .limit(20);
    return hydrateAnnouncements(rows);
  }

  /** Group summaries for a set of batches, with unread counts for `viewerId`. */
  async function summaries(
    rows: (typeof batches.$inferSelect)[],
    viewer: Actor,
    locked: Set<string>,
    joinedAt: Map<string, Date | null>,
  ): Promise<GroupSummary[]> {
    if (rows.length === 0) return [];
    const ids = rows.map((b) => b.id);
    const open = ids.filter((id) => !locked.has(id));
    const [memberCounts, reads, latest] = await Promise.all([
      db
        .select({ batchId: batchMembers.batchId, count: sql<number>`count(*)::int` })
        .from(batchMembers)
        .where(and(inArray(batchMembers.batchId, ids), eq(batchMembers.status, "active")))
        .groupBy(batchMembers.batchId),
      db
        .select()
        .from(batchMessageReads)
        .where(
          and(inArray(batchMessageReads.batchId, ids), eq(batchMessageReads.userId, viewer.userId)),
        ),
      open.length
        ? db
            .selectDistinctOn([batchMessages.batchId], {
              id: batchMessages.id,
              batchId: batchMessages.batchId,
              body: batchMessages.body,
              createdAt: batchMessages.createdAt,
              deletedAt: batchMessages.deletedAt,
              authorName: users.name,
            })
            .from(batchMessages)
            .innerJoin(users, eq(users.id, batchMessages.authorId))
            .where(inArray(batchMessages.batchId, open))
            .orderBy(batchMessages.batchId, desc(batchMessages.createdAt))
        : Promise.resolve([]),
    ]);
    const unread = new Map<string, number>();
    for (const batchId of open) {
      const since =
        reads.find((r) => r.batchId === batchId)?.lastReadAt ?? joinedAt.get(batchId) ?? null;
      if (!since) {
        unread.set(batchId, 0);
        continue;
      }
      const [row] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(batchMessages)
        .where(
          and(
            eq(batchMessages.batchId, batchId),
            gt(batchMessages.createdAt, since),
            ne(batchMessages.authorId, viewer.userId),
            isNull(batchMessages.deletedAt),
          ),
        );
      unread.set(batchId, row?.count ?? 0);
    }
    return rows
      .map((b) => {
        const last = latest.find((m) => m.batchId === b.id);
        return {
          batchId: b.id,
          name: b.name,
          batchStatus: b.status,
          access: locked.has(b.id) ? ("subscription_required" as const) : ("granted" as const),
          postingMode: b.postingMode,
          unreadCount: unread.get(b.id) ?? 0,
          memberCount: memberCounts.find((c) => c.batchId === b.id)?.count ?? 0,
          lastMessage: last
            ? {
                id: last.id,
                preview: last.deletedAt ? "Message deleted" : preview(last.body),
                authorName: last.authorName,
                createdAt: iso(last.createdAt),
              }
            : null,
        };
      })
      .sort((a, b) =>
        (b.lastMessage?.createdAt ?? "").localeCompare(a.lastMessage?.createdAt ?? ""),
      );
  }

  async function dbNow(executor: DbExecutor = db): Promise<Date> {
    const [row] = await executor.select({ now: sql<string>`now()` }).from(sql`(select 1) as t`);
    return new Date(row!.now);
  }

  return {
    /** The caller's groups: every batch for admins, assigned or enrolled batches otherwise. */
    async list(actorOrNull: Actor | null): Promise<GroupSummary[]> {
      const actor = requireActor(actorOrNull);
      if (actor.role === "super_admin") {
        const rows = await db.select().from(batches).where(ne(batches.status, "draft"));
        return summaries(rows, actor, new Set(), new Map());
      }
      const memberships = await db
        .select({
          batch: batches,
          memberRole: batchMembers.memberRole,
          joinedAt: batchMembers.joinedAt,
        })
        .from(batchMembers)
        .innerJoin(batches, eq(batches.id, batchMembers.batchId))
        .where(and(eq(batchMembers.userId, actor.userId), eq(batchMembers.status, "active")));
      const visible = memberships.filter((m) =>
        actor.role === "student" ? m.memberRole === "student" : m.memberRole !== "student",
      );
      const locked = new Set<string>();
      if (actor.role === "student" && visible.length) {
        const ok = await activeBaseSubscriptionHolders(db, [actor.userId], clock());
        if (!ok.has(actor.userId)) for (const m of visible) locked.add(m.batch.id);
      }
      return summaries(
        visible.map((m) => m.batch),
        actor,
        locked,
        new Map(visible.map((m) => [m.batch.id, m.joinedAt])),
      );
    },

    async detail(actorOrNull: Actor | null, batchId: string): Promise<GroupDetail> {
      const ctx = await context(actorOrNull, batchId);
      const [summary] = await summaries(
        [ctx.batch],
        ctx.actor,
        new Set(),
        new Map([[batchId, ctx.membership?.joinedAt ?? null]]),
      );
      return {
        group: summary!,
        timeZone: ctx.batch.timeZone,
        viewer: {
          role: ctx.role,
          canPost: ctx.canPost,
          canModerate: ctx.canModerate,
          canAnnounce: ctx.canAnnounce,
          mutedUntil:
            ctx.membership?.mutedUntil && ctx.membership.mutedUntil > clock()
              ? iso(ctx.membership.mutedUntil)
              : null,
          postingBlockedReason: ctx.postingBlockedReason,
        },
        announcements: await groupAnnouncements(batchId),
        serverTime: iso(await dbNow()),
      };
    },

    /** Message history, newest first, in pages. */
    async messages(actorOrNull: Actor | null, batchId: string, query: ListGroupMessagesQuery) {
      const ctx = await context(actorOrNull, batchId);
      const cursor = decodeCursor(query.cursor);
      const rows = await db
        .select()
        .from(batchMessages)
        .where(
          and(
            eq(batchMessages.batchId, batchId),
            cursor
              ? or(
                  lt(batchMessages.createdAt, cursor.createdAt),
                  and(
                    eq(batchMessages.createdAt, cursor.createdAt),
                    lt(batchMessages.id, cursor.id),
                  ),
                )
              : undefined,
          ),
        )
        .orderBy(desc(batchMessages.createdAt), desc(batchMessages.id))
        .limit(query.limit + 1);
      const page = rows.slice(0, query.limit);
      const last = page.at(-1);
      return {
        data: await hydrate(page, ctx.actor.userId),
        page: {
          nextCursor:
            rows.length > query.limit && last
              ? encodeCursor({ createdAt: last.createdAt, id: last.id })
              : null,
        },
      };
    },

    /**
     * Realtime feed (long polling). Waits until a message or announcement in the batch changes
     * after `since`, or until the poll budget runs out, then returns everything changed since
     * `since` minus a small overlap (clients merge by id). Access is checked when the poll starts.
     */
    async updates(
      actorOrNull: Actor | null,
      batchId: string,
      query: { since: string; wait: boolean },
      signal?: AbortSignal,
    ): Promise<GroupUpdates> {
      const ctx = await context(actorOrNull, batchId);
      const since = new Date(query.since);
      const deadline = Date.now() + longPollMs;
      for (;;) {
        const [changed] = await db
          .select({
            at: sql<string>`greatest(
            (select max(${batchMessages.updatedAt}) from ${batchMessages} where ${batchMessages.batchId} = ${batchId}),
            (select max(${announcements.updatedAt}) from ${announcements} where ${announcements.batchId} = ${batchId})
          )`,
          })
          .from(sql`(select 1) as t`);
        const latest = changed?.at ? new Date(changed.at) : null;
        const hasNews = latest !== null && latest > since;
        if (hasNews || !query.wait || Date.now() >= deadline || signal?.aborted) {
          const from = new Date(since.getTime() - UPDATE_OVERLAP_MS);
          const [messageRows, announcementRows] = await Promise.all([
            db
              .select()
              .from(batchMessages)
              .where(and(eq(batchMessages.batchId, batchId), gt(batchMessages.updatedAt, from)))
              .orderBy(asc(batchMessages.createdAt))
              .limit(200),
            db
              .select()
              .from(announcements)
              .where(and(eq(announcements.batchId, batchId), gt(announcements.updatedAt, from)))
              .orderBy(asc(announcements.updatedAt))
              .limit(50),
          ]);
          const serverTime = latest && latest > since ? latest : since;
          return {
            messages: await hydrate(messageRows, ctx.actor.userId),
            announcements: await hydrateAnnouncements(
              announcementRows.filter((a) => a.publishedAt !== null),
            ),
            serverTime: iso(serverTime),
          };
        }
        await sleep(POLL_INTERVAL_MS);
      }
    },

    async post(
      actorOrNull: Actor | null,
      batchId: string,
      rawInput: PostGroupMessageRequest,
      // Ordinary messages aren't audit logged; kept so every write takes the same arguments.
      _meta: RequestMeta,
    ): Promise<GroupMessage> {
      const input = postGroupMessageRequestSchema.parse(rawInput);
      const ctx = await context(actorOrNull, batchId);
      requirePosting(ctx);
      await consumeRateLimit(db, `messages:${ctx.actor.userId}:${batchId}`, MESSAGE_RATE_LIMIT);
      const row = await db.transaction(async (tx) => {
        if (input.replyToId) {
          const [target] = await tx
            .select({ id: batchMessages.id })
            .from(batchMessages)
            .where(
              and(
                eq(batchMessages.id, input.replyToId),
                eq(batchMessages.batchId, batchId),
                isNull(batchMessages.deletedAt),
              ),
            );
          if (!target) {
            throw new AppError(
              "VALIDATION_FAILED",
              "The message you're replying to isn't available.",
              {
                details: { replyToId: ["Not found in this group"] },
              },
            );
          }
        }
        let files: AttachmentRow[] = [];
        if (input.attachmentIds.length) {
          files = await tx
            .select()
            .from(messageAttachments)
            .where(
              and(
                inArray(messageAttachments.id, input.attachmentIds),
                eq(messageAttachments.batchId, batchId),
                eq(messageAttachments.uploadedBy, ctx.actor.userId),
                isNull(messageAttachments.messageId),
              ),
            )
            .for("update");
          if (files.length !== input.attachmentIds.length) {
            throw new AppError("VALIDATION_FAILED", "An attachment is missing or already sent.", {
              details: { attachmentIds: ["Upload the file again"] },
            });
          }
        }
        const body = input.body || autoCaption(files);
        const [message] = await tx
          .insert(batchMessages)
          .values({
            batchId,
            authorId: ctx.actor.userId,
            body,
            replyToId: input.replyToId ?? null,
          })
          .returning();
        if (files.length) {
          await tx
            .update(messageAttachments)
            .set({ messageId: message!.id })
            .where(inArray(messageAttachments.id, input.attachmentIds));
        }
        // Your own message marks the group read up to it.
        await tx
          .insert(batchMessageReads)
          .values({ batchId, userId: ctx.actor.userId, lastReadAt: message!.createdAt })
          .onConflictDoUpdate({
            target: [batchMessageReads.batchId, batchMessageReads.userId],
            set: {
              lastReadAt: sql`greatest(${batchMessageReads.lastReadAt}, excluded.last_read_at)`,
            },
          });
        return message!;
      });
      const [hydrated] = await hydrate([row], ctx.actor.userId);
      return hydrated!;
    },

    /** Authors delete their own messages; instructors and admins moderate. Rows are kept. */
    async remove(actorOrNull: Actor | null, batchId: string, messageId: string, meta: RequestMeta) {
      const ctx = await context(actorOrNull, batchId);
      // Hydrate after the transaction: on a single-connection driver (PGlite) a query on the
      // outer handle inside a transaction waits for the transaction forever.
      const row = await db.transaction(async (tx) => {
        const [row] = await tx
          .select()
          .from(batchMessages)
          .where(and(eq(batchMessages.id, messageId), eq(batchMessages.batchId, batchId)))
          .for("update");
        if (!row) throw new AppError("NOT_FOUND", "Message not found.");
        if (row.deletedAt) return row;
        const own = row.authorId === ctx.actor.userId;
        if (!own) {
          if (!ctx.canModerate) throw forbidden("You can only delete your own messages.");
          const [author] = await tx
            .select({ role: users.role })
            .from(users)
            .where(eq(users.id, row.authorId));
          if (author?.role === "super_admin" && ctx.role !== "admin") {
            throw forbidden("Only an admin can delete an admin's message.");
          }
        }
        const [updated] = await tx
          .update(batchMessages)
          .set({ deletedAt: clock(), deletedBy: ctx.actor.userId })
          .where(eq(batchMessages.id, messageId))
          .returning();
        if (!own) {
          await recordAudit(tx, {
            actor: ctx.actor,
            action: "group.message_deleted",
            entityType: "batch",
            entityId: batchId,
            before: { messageId, authorId: row.authorId, preview: preview(row.body, 200) },
            meta,
          });
        }
        return updated!;
      });
      const [hydrated] = await hydrate([row], ctx.actor.userId);
      return hydrated!;
    },

    async markRead(actorOrNull: Actor | null, batchId: string, input: MarkGroupReadRequest) {
      const ctx = await context(actorOrNull, batchId);
      const now = await dbNow();
      const requested = input.lastReadAt ? new Date(input.lastReadAt) : now;
      const at = requested > now ? now : requested;
      await db
        .insert(batchMessageReads)
        .values({ batchId, userId: ctx.actor.userId, lastReadAt: at })
        .onConflictDoUpdate({
          target: [batchMessageReads.batchId, batchMessageReads.userId],
          set: {
            lastReadAt: sql`greatest(${batchMessageReads.lastReadAt}, excluded.last_read_at)`,
          },
        });
      return { lastReadAt: iso(at) };
    },

    /**
     * Stores an upload for a message the caller is about to send. The type is detected from the
     * bytes (the client's content type is ignored) and checked against ATTACHMENT_LIMITS.
     */
    async upload(
      actorOrNull: Actor | null,
      batchId: string,
      file: { name: string; bytes: Uint8Array },
      meta: RequestMeta,
    ): Promise<GroupAttachment> {
      const ctx = await context(actorOrNull, batchId);
      requirePosting(ctx);
      if (!deps.storage) {
        throw new AppError("SERVICE_UNAVAILABLE", "File sharing isn't set up yet.");
      }
      if (file.bytes.byteLength === 0) {
        throw new AppError("VALIDATION_FAILED", "The file is empty.");
      }
      if (file.bytes.byteLength > ATTACHMENT_LIMITS.maxBytes) {
        throw new AppError("VALIDATION_FAILED", "Files can be up to 4 MB.");
      }
      const fileName = cleanFileName(file.name);
      const detected = detectFileType(file.bytes, fileName);
      if (!detected) {
        throw new AppError(
          "VALIDATION_FAILED",
          "Share photos (JPEG, PNG, WebP) or documents (PDF, Word, Excel, PowerPoint, text).",
        );
      }
      await consumeRateLimit(db, `uploads:${ctx.actor.userId}`, UPLOAD_RATE_LIMIT);
      const id = crypto.randomUUID();
      const storageKey = `batches/${batchId}/${id}`;
      await deps.storage.put(storageKey, file.bytes, detected.mimeType);
      const [row] = await db
        .insert(messageAttachments)
        .values({
          id,
          batchId,
          uploadedBy: ctx.actor.userId,
          kind: detected.kind,
          fileName,
          mimeType: detected.mimeType,
          sizeBytes: file.bytes.byteLength,
          storageKey,
        })
        .returning();
      void meta;
      return toAttachment(row!);
    },

    /** An attachment's bytes, after the same access check as its group. */
    async download(actorOrNull: Actor | null, attachmentId: string) {
      const actor = requireActor(actorOrNull);
      const [row] = await db
        .select({ file: messageAttachments, deletedAt: batchMessages.deletedAt })
        .from(messageAttachments)
        .leftJoin(batchMessages, eq(batchMessages.id, messageAttachments.messageId))
        .where(eq(messageAttachments.id, attachmentId));
      if (!row) throw new AppError("NOT_FOUND", "File not found.");
      await context(actor, row.file.batchId);
      const pendingForSomeoneElse = !row.file.messageId && row.file.uploadedBy !== actor.userId;
      if (row.deletedAt || pendingForSomeoneElse)
        throw new AppError("NOT_FOUND", "File not found.");
      if (!deps.storage)
        throw new AppError("SERVICE_UNAVAILABLE", "File sharing isn't set up yet.");
      const bytes = await deps.storage.get(row.file.storageKey);
      if (!bytes) throw new AppError("NOT_FOUND", "File not found.");
      return { attachment: toAttachment(row.file), bytes };
    },

    async announcements(actorOrNull: Actor | null, batchId: string) {
      await context(actorOrNull, batchId);
      return groupAnnouncements(batchId);
    },

    async announce(
      actorOrNull: Actor | null,
      batchId: string,
      rawInput: CreateAnnouncementRequest,
      meta: RequestMeta,
    ): Promise<GroupAnnouncement> {
      const input = createAnnouncementRequestSchema.parse(rawInput);
      const ctx = await context(actorOrNull, batchId);
      if (!ctx.canAnnounce) throw forbidden("Only instructors and admins can post announcements.");
      if (ctx.batch.status === "archived") {
        throw new AppError("BUSINESS_RULE_VIOLATION", "This batch is archived.");
      }
      const row = await db.transaction(async (tx) => {
        const [created] = await tx
          .insert(announcements)
          .values({
            batchId,
            authorId: ctx.actor.userId,
            title: input.title,
            body: input.body,
            pinned: input.pinned,
            publishedAt: clock(),
          })
          .returning();
        const members = await tx
          .select({ userId: batchMembers.userId })
          .from(batchMembers)
          .where(
            and(
              eq(batchMembers.batchId, batchId),
              eq(batchMembers.status, "active"),
              ne(batchMembers.userId, ctx.actor.userId),
            ),
          );
        if (members.length) {
          await tx.insert(notifications).values(
            members.map((m) => ({
              userId: m.userId,
              category: "batch" as const,
              title: `${ctx.batch.name}: ${input.title}`,
              body: preview(input.body, 200),
              data: { batchId, announcementId: created!.id },
            })),
          );
        }
        await recordAudit(tx, {
          actor: ctx.actor,
          action: "group.announcement_published",
          entityType: "batch",
          entityId: batchId,
          after: { announcementId: created!.id, title: input.title, pinned: input.pinned },
          meta,
        });
        return created!;
      });
      const [hydrated] = await hydrateAnnouncements([row]);
      return hydrated!;
    },

    async updateAnnouncement(
      actorOrNull: Actor | null,
      batchId: string,
      announcementId: string,
      input: UpdateAnnouncementRequest,
      meta: RequestMeta,
    ): Promise<GroupAnnouncement> {
      const ctx = await context(actorOrNull, batchId);
      if (!ctx.canAnnounce)
        throw forbidden("Only instructors and admins can change announcements.");
      const row = await db.transaction(async (tx) => {
        const [updated] = await tx
          .update(announcements)
          .set({ pinned: input.pinned })
          .where(and(eq(announcements.id, announcementId), eq(announcements.batchId, batchId)))
          .returning();
        if (!updated) throw new AppError("NOT_FOUND", "Announcement not found.");
        await recordAudit(tx, {
          actor: ctx.actor,
          action: input.pinned ? "group.announcement_pinned" : "group.announcement_unpinned",
          entityType: "batch",
          entityId: batchId,
          after: { announcementId },
          meta,
        });
        return updated;
      });
      const [hydrated] = await hydrateAnnouncements([row]);
      return hydrated!;
    },

    /** Instructors can mute students; admins can mute students and instructors. */
    async mute(
      actorOrNull: Actor | null,
      batchId: string,
      userId: string,
      input: MuteMemberRequest | null,
      meta: RequestMeta,
    ) {
      const ctx = await context(actorOrNull, batchId);
      if (!ctx.canModerate) throw forbidden("Only instructors and admins can mute members.");
      if (userId === ctx.actor.userId) throw forbidden("You can't mute yourself.");
      return db.transaction(async (tx) => {
        const [member] = await tx
          .select()
          .from(batchMembers)
          .where(
            and(
              eq(batchMembers.batchId, batchId),
              eq(batchMembers.userId, userId),
              eq(batchMembers.status, "active"),
            ),
          )
          .for("update");
        if (!member) throw new AppError("NOT_FOUND", "This person isn't in the group.");
        if (member.memberRole !== "student" && ctx.role !== "admin") {
          throw forbidden("Only an admin can mute an instructor.");
        }
        const mutedUntil = input ? new Date(clock().getTime() + input.minutes * 60_000) : null;
        await tx.update(batchMembers).set({ mutedUntil }).where(eq(batchMembers.id, member.id));
        await recordAudit(tx, {
          actor: ctx.actor,
          action: input ? "group.member_muted" : "group.member_unmuted",
          entityType: "batch",
          entityId: batchId,
          before: { userId, mutedUntil: member.mutedUntil },
          after: { userId, mutedUntil, reason: input?.reason },
          meta,
        });
        return { userId, mutedUntil: mutedUntil ? iso(mutedUntil) : null };
      });
    },
  };
}

export type GroupService = ReturnType<typeof createGroupService>;
