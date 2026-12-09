import { AppError } from "../errors";

interface CursorPosition {
  createdAt: Date;
  id: string;
}

/** Opaque keyset cursor over (created_at desc, id desc). */
export function encodeCursor(position: CursorPosition): string {
  return Buffer.from(JSON.stringify([position.createdAt.toISOString(), position.id])).toString(
    "base64url",
  );
}

export function decodeCursor(cursor: string | undefined): CursorPosition | null {
  if (!cursor) return null;
  try {
    const [createdAt, id] = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as [
      string,
      string,
    ];
    const date = new Date(createdAt);
    if (Number.isNaN(date.getTime()) || typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id))
      throw new Error();
    return { createdAt: date, id };
  } catch {
    throw new AppError("VALIDATION_FAILED", "The page cursor is invalid.", {
      details: { cursor: ["Invalid cursor"] },
    });
  }
}

/** Escapes LIKE wildcards in user search input. */
export const escapeLike = (value: string) => value.replace(/[\\%_]/g, (c) => `\\${c}`);
