import {
  adminAddonEnvelopeSchema,
  adminAddonListEnvelopeSchema,
  adminPaymentDetailEnvelopeSchema,
  adminPaymentListEnvelopeSchema,
  adminPlanEnvelopeSchema,
  adminPlanListEnvelopeSchema,
  adminSubscriptionChangeEnvelopeSchema,
  adminSubscriptionListEnvelopeSchema,
  catalogEnvelopeSchema,
  checkoutOrderEnvelopeSchema,
  membershipEnvelopeSchema,
  paymentDetailEnvelopeSchema,
  paymentListEnvelopeSchema,
  quoteEnvelopeSchema,
  subscriptionReportEnvelopeSchema,
  verifyPaymentEnvelopeSchema,
  type CheckoutRequest,
  type CreateAddonRequest,
  type CreatePlanRequest,
  type ExtendSubscriptionRequest,
  type GrantSubscriptionRequest,
  type ListAdminPaymentsQuery,
  type ListAdminSubscriptionsQuery,
  type ListMyPaymentsQuery,
  type UpdateAddonRequest,
  type UpdatePlanRequest,
  type VerifyPaymentRequest,
  acknowledgementEnvelopeSchema,
  classActionEnvelopeSchema,
  classAttendanceEntryEnvelopeSchema,
  classAttendanceEnvelopeSchema,
  classDetailEnvelopeSchema,
  classJoinEnvelopeSchema,
  classListEnvelopeSchema,
  classRecordingEnvelopeSchema,
  raiseHandEnvelopeSchema,
  batchAttendanceEnvelopeSchema,
  batchEnvelopeSchema,
  batchHistoryListEnvelopeSchema,
  batchListEnvelopeSchema,
  batchMemberEnvelopeSchema,
  batchMemberListEnvelopeSchema,
  batchScheduleEnvelopeSchema,
  batchScheduleListEnvelopeSchema,
  batchSessionListEnvelopeSchema,
  groupAnnouncementEnvelopeSchema,
  groupAnnouncementListEnvelopeSchema,
  groupAttachmentEnvelopeSchema,
  groupDetailEnvelopeSchema,
  groupListEnvelopeSchema,
  groupMessageEnvelopeSchema,
  groupMessageListEnvelopeSchema,
  groupMuteEnvelopeSchema,
  groupReadEnvelopeSchema,
  groupUpdatesEnvelopeSchema,
  adminUserEnvelopeSchema,
  adminUserListEnvelopeSchema,
  API_BASE_PATH,
  auditLogListEnvelopeSchema,
  errorEnvelopeSchema,
  healthEnvelopeSchema,
  meEnvelopeSchema,
  markNotificationsReadEnvelopeSchema,
  myAttendanceEnvelopeSchema,
  notificationListEnvelopeSchema,
  pushTokenEnvelopeSchema,
  unregisterPushTokenEnvelopeSchema,
  sessionEnvelopeSchema,
  signInEnvelopeSchema,
  type Acknowledgement,
  type ClassControlRequest,
  type CorrectAttendanceRequest,
  type ListClassesQuery,
  type ParticipantActionRequest,
  type BatchAttendanceQuery,
  type BatchHistoryQuery,
  type CreateAnnouncementRequest,
  type CreateBatchRequest,
  type CreateScheduleRequest,
  type ListBatchesQuery,
  type ListBatchMembersQuery,
  type ListGroupMessagesQuery,
  type ListSessionsQuery,
  type MarkGroupReadRequest,
  type MuteMemberRequest,
  type PostGroupMessageRequest,
  type SetBatchInstructorsRequest,
  type UpdateAnnouncementRequest,
  type UpdateBatchRequest,
  type HealthResponse,
  type ListAuditLogsQuery,
  type ListUsersQuery,
  type MeResponse,
  type ListMyAttendanceQuery,
  type ListNotificationsQuery,
  type MarkNotificationsReadRequest,
  type RegisterPushTokenRequest,
  type SessionResponse,
  type SignInRequest,
  type SignInResponse,
  type SignUpRequest,
  type UpdateMeRequest,
  type InviteUserRequest,
  type UpdateUserRequest,
} from "@repo/contracts";
import type { z } from "zod";
import { ApiError } from "./errors";

export interface ApiClientOptions {
  /**
   * Origin of the platform API, e.g. "https://app.example.com".
   * Use "" in the web app to call the same origin.
   */
  baseUrl: string;
  /**
   * Mobile: return the session bearer token. Web: omit; the httpOnly session cookie is sent instead.
   */
  getAuthToken?: () => string | null | undefined | Promise<string | null | undefined>;
  /** Injectable for tests and non-standard runtimes. Defaults to global fetch. */
  fetch?: typeof fetch;
  /** Extra headers on every request (e.g. app version for mobile). */
  headers?: Record<string, string>;
  /**
   * Called with every API error before it is thrown (for example, mobile signs out when a
   * request answers UNAUTHENTICATED). Must not throw.
   */
  onError?: (error: ApiError) => void;
  /**
   * How long a request may take, response body included, before it fails with NETWORK_ERROR.
   * Default DEFAULT_TIMEOUT_MS; 0 turns it off. Without a limit, a network that never answers
   * (captive Wi-Fi, lost DNS) leaves screens waiting forever.
   */
  timeoutMs?: number;
}

/** Default request time limit. Long polls and uploads set their own (see RequestOptions). */
export const DEFAULT_TIMEOUT_MS = 20_000;
/** The group feed's server holds a request up to ~25 s, so its limit leaves room for that. */
export const LONG_POLL_TIMEOUT_MS = 40_000;
/** Attachments on slow mobile connections. */
export const UPLOAD_TIMEOUT_MS = 120_000;

export interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** JSON-serialised, except FormData, which is sent as multipart with its own boundary. */
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined>;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  /** Overrides the client's time limit for this request; 0 turns it off. */
  timeoutMs?: number;
}

/**
 * Typed client for /api/v1. Every response is validated against its contract schema,
 * so a drifting server is caught at the boundary instead of deep in UI code.
 */
export function createApiClient(options: ApiClientOptions) {
  const fetchImpl = options.fetch ?? globalThis.fetch.bind(globalThis);
  const root = `${options.baseUrl.replace(/\/+$/, "")}${API_BASE_PATH}`;

  /** The Authorization header for the current token (mobile), or nothing (web cookies). */
  async function authHeaders(): Promise<Record<string, string>> {
    const token = await options.getAuthToken?.();
    return token ? { authorization: `Bearer ${token}` } : {};
  }

  async function request<TSchema extends z.ZodType>(
    path: string,
    schema: TSchema,
    init: RequestOptions = {},
  ): Promise<z.output<TSchema>> {
    // Plain string building: React Native's URL/URLSearchParams support is incomplete.
    const query = Object.entries(init.query ?? {})
      .filter(([, value]) => value !== undefined)
      .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`)
      .join("&");
    const target = `${root}${path}${query ? `?${query}` : ""}`;

    const headers: Record<string, string> = {
      accept: "application/json",
      ...options.headers,
      ...init.headers,
    };
    const isForm = typeof FormData !== "undefined" && init.body instanceof FormData;
    if (init.body !== undefined && !isForm) headers["content-type"] = "application/json";
    Object.assign(headers, await authHeaders());

    // One controller for both the caller's signal and the time limit (AbortSignal.any and
    // AbortSignal.timeout aren't available in every React Native runtime).
    const controller = new AbortController();
    const timeoutMs = init.timeoutMs ?? options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    let timedOut = false;
    const timer =
      timeoutMs > 0
        ? setTimeout(() => {
            timedOut = true;
            controller.abort();
          }, timeoutMs)
        : undefined;
    const forwardAbort = () => controller.abort();
    if (init.signal?.aborted) controller.abort();
    else init.signal?.addEventListener("abort", forwardAbort);
    const settle = () => {
      if (timer !== undefined) clearTimeout(timer);
      init.signal?.removeEventListener("abort", forwardAbort);
    };
    const networkError = (cause: unknown) =>
      new ApiError({
        code: "NETWORK_ERROR",
        message: timedOut ? "The server took too long to answer." : "Could not reach the server.",
        status: 0,
        cause,
      });

    let response: Response;
    let payload: unknown;
    try {
      if (controller.signal.aborted) throw new Error("Aborted before sending.");
      response = await fetchImpl(target, {
        method: init.method ?? "GET",
        headers,
        body:
          init.body === undefined
            ? undefined
            : isForm
              ? (init.body as FormData)
              : JSON.stringify(init.body),
        credentials: options.getAuthToken ? "omit" : "include",
        signal: controller.signal,
      });
      payload = await response.json().catch((cause: unknown) => {
        // A body cut off by the time limit is a network failure, not an odd response.
        if (timedOut) throw cause;
        return undefined;
      });
    } catch (cause) {
      throw networkError(cause);
    } finally {
      settle();
    }

    if (!response.ok) {
      const parsedError = errorEnvelopeSchema.safeParse(payload);
      if (parsedError.success) {
        const { code, message, requestId, details } = parsedError.data.error;
        const error = new ApiError({ code, message, status: response.status, requestId, details });
        options.onError?.(error);
        throw error;
      }
      throw new ApiError({
        code: "INVALID_RESPONSE",
        message: `Unexpected ${response.status} response.`,
        status: response.status,
      });
    }

    const parsed = schema.safeParse(payload);
    if (!parsed.success) {
      throw new ApiError({
        code: "INVALID_RESPONSE",
        message: "The server response did not match the API contract.",
        status: response.status,
        cause: parsed.error,
      });
    }
    return parsed.data;
  }

  const post = <T extends z.ZodType>(path: string, schema: T, body?: unknown) =>
    request(path, schema, { method: "POST", body: body ?? {} });
  const batchPath = (batchId: string, rest = "") =>
    `/batches/${encodeURIComponent(batchId)}${rest}`;
  const classPath = (classId: string, rest = "") =>
    `/classes/${encodeURIComponent(classId)}${rest}`;

  return {
    request,
    authHeaders,
    /**
     * Absolute URL for a path the API returned, such as an attachment's `url`
     * ("/api/v1/attachments/…"). Mobile image views send `authHeaders()` with it.
     */
    resolveUrl: (path: string) =>
      /^https?:\/\//.test(path) ? path : `${options.baseUrl.replace(/\/+$/, "")}${path}`,
    health: async (signal?: AbortSignal): Promise<HealthResponse> =>
      (await request("/health", healthEnvelopeSchema, { signal })).data,

    auth: {
      signUp: async (body: SignUpRequest): Promise<Acknowledgement> =>
        (await post("/auth/sign-up", acknowledgementEnvelopeSchema, body)).data,
      /** Web: sets the session cookie. Mobile clients send `x-client-platform: mobile` and get `token`. */
      signIn: async (body: SignInRequest): Promise<SignInResponse> =>
        (await post("/auth/sign-in", signInEnvelopeSchema, body)).data,
      signOut: async (): Promise<Acknowledgement> =>
        (await post("/auth/sign-out", acknowledgementEnvelopeSchema)).data,
      session: async (): Promise<SessionResponse> =>
        (await request("/auth/session", sessionEnvelopeSchema)).data,
      verifyEmail: async (token: string): Promise<Acknowledgement> =>
        (await post("/auth/verify-email", acknowledgementEnvelopeSchema, { token })).data,
      resendVerification: async (email: string): Promise<Acknowledgement> =>
        (await post("/auth/resend-verification", acknowledgementEnvelopeSchema, { email })).data,
      forgotPassword: async (email: string): Promise<Acknowledgement> =>
        (await post("/auth/forgot-password", acknowledgementEnvelopeSchema, { email })).data,
      resetPassword: async (token: string, password: string): Promise<Acknowledgement> =>
        (await post("/auth/reset-password", acknowledgementEnvelopeSchema, { token, password }))
          .data,
    },

    me: {
      get: async (): Promise<MeResponse> => (await request("/me", meEnvelopeSchema)).data,
      update: async (body: UpdateMeRequest): Promise<MeResponse> =>
        (await request("/me", meEnvelopeSchema, { method: "PATCH", body })).data,
      /** The caller's attendance, newest class first, with a summary. */
      attendance: (query: Partial<ListMyAttendanceQuery> = {}) =>
        request("/me/attendance", myAttendanceEnvelopeSchema, { query }),
    },

    /** The in-app inbox and push registration (mobile). */
    notifications: {
      list: (query: Partial<ListNotificationsQuery> = {}) =>
        request("/me/notifications", notificationListEnvelopeSchema, { query }),
      markRead: async (body: MarkNotificationsReadRequest) =>
        (await post("/me/notifications/read", markNotificationsReadEnvelopeSchema, body)).data,
      /** Bind this device's Expo push token to the current session. */
      registerDevice: async (body: RegisterPushTokenRequest) =>
        (await post("/me/push-tokens", pushTokenEnvelopeSchema, body)).data,
      /** Stop pushes to this device; call before signing out. */
      unregisterDevice: async (token: string) =>
        (
          await request(
            `/me/push-tokens/${encodeURIComponent(token)}`,
            unregisterPushTokenEnvelopeSchema,
            { method: "DELETE" },
          )
        ).data,
    },

    admin: {
      listUsers: (query: Partial<ListUsersQuery> = {}) =>
        request("/admin/users", adminUserListEnvelopeSchema, { query }),
      getUser: async (userId: string) =>
        (await request(`/admin/users/${encodeURIComponent(userId)}`, adminUserEnvelopeSchema)).data,
      updateUser: async (userId: string, body: UpdateUserRequest) =>
        (
          await request(`/admin/users/${encodeURIComponent(userId)}`, adminUserEnvelopeSchema, {
            method: "PATCH",
            body,
          })
        ).data,
      /** Creates an instructor and emails a set-password link (valid 7 days). Super admin only. */
      inviteUser: async (body: InviteUserRequest) =>
        (await post("/admin/users/invite", adminUserEnvelopeSchema, body)).data,
      /** Emails a new invite link to a user who hasn't set a password; the old link stops working. */
      resendInvite: async (userId: string) =>
        (await post(`/admin/users/${encodeURIComponent(userId)}/invite`, adminUserEnvelopeSchema))
          .data,
      listAuditLogs: (query: Partial<ListAuditLogsQuery> = {}) =>
        request("/admin/audit-logs", auditLogListEnvelopeSchema, { query }),
    },

    batches: {
      list: (query: Partial<ListBatchesQuery> = {}) =>
        request("/batches", batchListEnvelopeSchema, { query }),
      get: async (batchId: string) => (await request(batchPath(batchId), batchEnvelopeSchema)).data,
      create: async (body: CreateBatchRequest) =>
        (await post("/batches", batchEnvelopeSchema, body)).data,
      update: async (batchId: string, body: UpdateBatchRequest) =>
        (await request(batchPath(batchId), batchEnvelopeSchema, { method: "PATCH", body })).data,
      setInstructors: async (batchId: string, body: SetBatchInstructorsRequest) =>
        (
          await request(batchPath(batchId, "/instructors"), batchEnvelopeSchema, {
            method: "PUT",
            body,
          })
        ).data,
      members: async (batchId: string, query: Partial<ListBatchMembersQuery> = {}) =>
        (await request(batchPath(batchId, "/members"), batchMemberListEnvelopeSchema, { query }))
          .data,
      enroll: async (batchId: string, studentId: string) =>
        (await post(batchPath(batchId, "/students"), batchMemberEnvelopeSchema, { studentId }))
          .data,
      removeStudent: async (batchId: string, studentId: string) =>
        (
          await request(
            batchPath(batchId, `/students/${encodeURIComponent(studentId)}`),
            acknowledgementEnvelopeSchema,
            { method: "DELETE" },
          )
        ).data,
      schedules: async (batchId: string) =>
        (await request(batchPath(batchId, "/schedules"), batchScheduleListEnvelopeSchema)).data,
      createSchedule: async (batchId: string, body: CreateScheduleRequest) =>
        (await post(batchPath(batchId, "/schedules"), batchScheduleEnvelopeSchema, body)).data,
      endSchedule: async (batchId: string, scheduleId: string, validUntil: string) =>
        (
          await request(
            batchPath(batchId, `/schedules/${encodeURIComponent(scheduleId)}`),
            batchScheduleEnvelopeSchema,
            { method: "PATCH", body: { validUntil } },
          )
        ).data,
      sessions: async (batchId: string, query: Partial<ListSessionsQuery> = {}) =>
        (await request(batchPath(batchId, "/sessions"), batchSessionListEnvelopeSchema, { query }))
          .data,
      attendance: async (batchId: string, query: Partial<BatchAttendanceQuery> = {}) =>
        (await request(batchPath(batchId, "/attendance"), batchAttendanceEnvelopeSchema, { query }))
          .data,
      history: (batchId: string, query: Partial<BatchHistoryQuery> = {}) =>
        request(batchPath(batchId, "/history"), batchHistoryListEnvelopeSchema, { query }),
    },

    groups: {
      list: async () => (await request("/groups", groupListEnvelopeSchema)).data,
      detail: async (batchId: string) =>
        (await request(batchPath(batchId, "/group"), groupDetailEnvelopeSchema)).data,
      messages: (batchId: string, query: Partial<ListGroupMessagesQuery> = {}) =>
        request(batchPath(batchId, "/messages"), groupMessageListEnvelopeSchema, { query }),
      /**
       * The realtime feed: with `wait`, the server holds the request until something changes
       * (up to ~25 s). Pass the previous `serverTime` as `since` and merge results by id.
       */
      updates: async (
        batchId: string,
        query: { since: string; wait?: boolean },
        signal?: AbortSignal,
      ) =>
        (
          await request(batchPath(batchId, "/messages/updates"), groupUpdatesEnvelopeSchema, {
            query: { since: query.since, wait: query.wait === false ? "false" : "true" },
            signal,
            timeoutMs: LONG_POLL_TIMEOUT_MS,
          })
        ).data,
      post: async (batchId: string, body: PostGroupMessageRequest) =>
        (await post(batchPath(batchId, "/messages"), groupMessageEnvelopeSchema, body)).data,
      remove: async (batchId: string, messageId: string) =>
        (
          await request(
            batchPath(batchId, `/messages/${encodeURIComponent(messageId)}`),
            groupMessageEnvelopeSchema,
            { method: "DELETE" },
          )
        ).data,
      markRead: async (batchId: string, body: MarkGroupReadRequest = {}) =>
        (await post(batchPath(batchId, "/messages/read"), groupReadEnvelopeSchema, body)).data,
      /** `form` carries one file in the "file" field (web: a File; React Native: { uri, name, type }). */
      upload: async (batchId: string, form: FormData) =>
        (
          await request(batchPath(batchId, "/attachments"), groupAttachmentEnvelopeSchema, {
            method: "POST",
            body: form,
            timeoutMs: UPLOAD_TIMEOUT_MS,
          })
        ).data,
      announcements: async (batchId: string) =>
        (await request(batchPath(batchId, "/announcements"), groupAnnouncementListEnvelopeSchema))
          .data,
      announce: async (batchId: string, body: CreateAnnouncementRequest) =>
        (await post(batchPath(batchId, "/announcements"), groupAnnouncementEnvelopeSchema, body))
          .data,
      updateAnnouncement: async (
        batchId: string,
        announcementId: string,
        body: UpdateAnnouncementRequest,
      ) =>
        (
          await request(
            batchPath(batchId, `/announcements/${encodeURIComponent(announcementId)}`),
            groupAnnouncementEnvelopeSchema,
            { method: "PATCH", body },
          )
        ).data,
      mute: async (batchId: string, userId: string, body: MuteMemberRequest) =>
        (
          await post(
            batchPath(batchId, `/members/${encodeURIComponent(userId)}/mute`),
            groupMuteEnvelopeSchema,
            body,
          )
        ).data,
      unmute: async (batchId: string, userId: string) =>
        (
          await request(
            batchPath(batchId, `/members/${encodeURIComponent(userId)}/mute`),
            groupMuteEnvelopeSchema,
            { method: "DELETE" },
          )
        ).data,
    },

    /** Live classes (one engine for Regular, Interactive and Premium). */
    classes: {
      list: async (query: Partial<ListClassesQuery> = {}) =>
        (await request("/classes", classListEnvelopeSchema, { query })).data,
      get: async (classId: string) =>
        (await request(classPath(classId), classDetailEnvelopeSchema)).data,
      /** A short-lived LiveKit token; call again to rejoin after it expires or after a disconnect. */
      join: async (classId: string) =>
        (await post(classPath(classId, "/join"), classJoinEnvelopeSchema)).data,
      start: async (classId: string) =>
        (await post(classPath(classId, "/start"), classDetailEnvelopeSchema)).data,
      end: async (classId: string) =>
        (await post(classPath(classId, "/end"), classDetailEnvelopeSchema)).data,
      setHand: async (classId: string, raised: boolean) =>
        (await post(classPath(classId, "/hand"), raiseHandEnvelopeSchema, { raised })).data,
      control: async (classId: string, body: ClassControlRequest) =>
        (await post(classPath(classId, "/controls"), classDetailEnvelopeSchema, body)).data,
      participant: async (classId: string, userId: string, body: ParticipantActionRequest) =>
        (
          await post(
            classPath(classId, `/participants/${encodeURIComponent(userId)}`),
            classActionEnvelopeSchema,
            body,
          )
        ).data,
      setRecordingConsent: async (classId: string, granted: boolean) =>
        (
          await request(classPath(classId, "/recording-consent"), classDetailEnvelopeSchema, {
            method: "PUT",
            body: { granted },
          })
        ).data,
      recording: async (classId: string, action: "start" | "stop") =>
        (await post(classPath(classId, "/recording"), classRecordingEnvelopeSchema, { action }))
          .data,
      attendance: async (classId: string) =>
        (await request(classPath(classId, "/attendance"), classAttendanceEnvelopeSchema)).data,
      correctAttendance: async (
        classId: string,
        studentId: string,
        body: CorrectAttendanceRequest,
      ) =>
        (
          await request(
            classPath(classId, `/attendance/${encodeURIComponent(studentId)}`),
            classAttendanceEntryEnvelopeSchema,
            { method: "PATCH", body },
          )
        ).data,
    },

    /**
     * Plans, add-ons and payments. Prices always come from the server: send what to buy, never
     * an amount. A Checkout success is not a payment until `verify` (or the webhook) confirms it.
     */
    billing: {
      catalog: async () => (await request("/plans", catalogEnvelopeSchema)).data,
      membership: async () => (await request("/me/membership", membershipEnvelopeSchema)).data,
      quote: async (body: CheckoutRequest) =>
        (await post("/checkout/quote", quoteEnvelopeSchema, body)).data,
      /** Reuse the same `idempotencyKey` when retrying, so only one order is ever created. */
      createOrder: async (body: CheckoutRequest, idempotencyKey: string) =>
        (
          await request("/checkout/orders", checkoutOrderEnvelopeSchema, {
            method: "POST",
            body,
            headers: { "idempotency-key": idempotencyKey },
          })
        ).data,
      verify: async (body: VerifyPaymentRequest) =>
        (await post("/checkout/verify", verifyPaymentEnvelopeSchema, body)).data,
      cancel: async (paymentId: string) =>
        (
          await post(
            `/checkout/orders/${encodeURIComponent(paymentId)}/cancel`,
            paymentDetailEnvelopeSchema,
          )
        ).data,
      payments: (query: Partial<ListMyPaymentsQuery> = {}) =>
        request("/me/payments", paymentListEnvelopeSchema, { query }),
      payment: async (paymentId: string) =>
        (
          await request(
            `/me/payments/${encodeURIComponent(paymentId)}`,
            paymentDetailEnvelopeSchema,
          )
        ).data,
    },

    /** Admin billing: catalogue, payments, subscriptions and reports. */
    adminBilling: {
      plans: async () => (await request("/admin/plans", adminPlanListEnvelopeSchema)).data,
      createPlan: async (body: CreatePlanRequest) =>
        (await post("/admin/plans", adminPlanEnvelopeSchema, body)).data,
      updatePlan: async (planId: string, body: UpdatePlanRequest) =>
        (
          await request(`/admin/plans/${encodeURIComponent(planId)}`, adminPlanEnvelopeSchema, {
            method: "PATCH",
            body,
          })
        ).data,
      addons: async () => (await request("/admin/addons", adminAddonListEnvelopeSchema)).data,
      createAddon: async (body: CreateAddonRequest) =>
        (await post("/admin/addons", adminAddonEnvelopeSchema, body)).data,
      updateAddon: async (addonId: string, body: UpdateAddonRequest) =>
        (
          await request(`/admin/addons/${encodeURIComponent(addonId)}`, adminAddonEnvelopeSchema, {
            method: "PATCH",
            body,
          })
        ).data,
      payments: (query: Partial<ListAdminPaymentsQuery> = {}) =>
        request("/admin/payments", adminPaymentListEnvelopeSchema, {
          query: query as Record<string, string | number | boolean | undefined>,
        }),
      payment: async (paymentId: string) =>
        (
          await request(
            `/admin/payments/${encodeURIComponent(paymentId)}`,
            adminPaymentDetailEnvelopeSchema,
          )
        ).data,
      subscriptions: (query: Partial<ListAdminSubscriptionsQuery> = {}) =>
        request("/admin/subscriptions", adminSubscriptionListEnvelopeSchema, {
          query: query as Record<string, string | number | boolean | undefined>,
        }),
      extend: async (itemId: string, body: ExtendSubscriptionRequest) =>
        (
          await post(
            `/admin/subscriptions/${encodeURIComponent(itemId)}/extend`,
            adminSubscriptionChangeEnvelopeSchema,
            body,
          )
        ).data,
      grant: async (body: GrantSubscriptionRequest) =>
        (await post("/admin/subscriptions/grant", adminSubscriptionChangeEnvelopeSchema, body))
          .data,
      report: async () =>
        (await request("/admin/reports/subscriptions", subscriptionReportEnvelopeSchema)).data,
    },
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
