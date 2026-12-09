import { z } from "zod";

type EnvShape = Record<string, z.ZodType>;
type EmptyShape = Record<never, never>;
type InferShape<T extends EnvShape> = { [K in keyof T]: z.output<T[K]> };

export interface CreateEnvOptions<TServer extends EnvShape, TClient extends EnvShape> {
  /** Server-only variables. Never readable from browser or mobile bundles. */
  server?: TServer;
  /** Variables safe to ship to clients. Every key must start with `clientPrefix`. */
  client?: TClient;
  /** Public prefix of the runtime: "NEXT_PUBLIC_" (web) or "EXPO_PUBLIC_" (mobile). */
  clientPrefix: string;
  /**
   * The raw values. Bundlers only inline public variables that are referenced literally,
   * so list each one explicitly (e.g. `NEXT_PUBLIC_X: process.env.NEXT_PUBLIC_X`).
   */
  runtimeEnv: Record<string, string | undefined>;
  /** Defaults to true when no global `window` exists (Node.js server). */
  isServer?: boolean;
  /** Treat "" as unset so `.default()` / `.optional()` apply. Default: true. */
  emptyStringAsUndefined?: boolean;
  /** Skip validation (e.g. for lint-only CI steps). Values are passed through unchecked. */
  skipValidation?: boolean;
}

export class EnvValidationError extends Error {
  readonly issues: ReadonlyArray<{ key: string; message: string }>;

  constructor(issues: ReadonlyArray<{ key: string; message: string }>) {
    // Only variable names and messages: never echo values, they may be secrets.
    super(
      `Invalid environment variables:\n${issues.map((i) => `  - ${i.key}: ${i.message}`).join("\n")}`,
    );
    this.name = "EnvValidationError";
    this.issues = issues;
  }
}

/**
 * Validate environment variables once, at module load, with a server/client split.
 *
 * - Misconfiguration (a client key without the public prefix, or a server key with it) throws immediately.
 * - On the server, both server and client variables are validated.
 * - On a client, only client variables are validated, and reading a server key throws.
 */
export function createEnv<
  TServer extends EnvShape = EmptyShape,
  TClient extends EnvShape = EmptyShape,
>(
  options: CreateEnvOptions<TServer, TClient>,
): Readonly<InferShape<TServer> & InferShape<TClient>> {
  const server = (options.server ?? {}) as TServer;
  const client = (options.client ?? {}) as TClient;
  const { clientPrefix } = options;
  const isServer = options.isServer ?? !("window" in globalThis);

  for (const key of Object.keys(client)) {
    if (!key.startsWith(clientPrefix)) {
      throw new Error(`Client env variable "${key}" must start with "${clientPrefix}".`);
    }
  }
  for (const key of Object.keys(server)) {
    if (key.startsWith(clientPrefix)) {
      throw new Error(
        `Server env variable "${key}" must not start with "${clientPrefix}": it would be exposed to clients.`,
      );
    }
  }

  const raw: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(options.runtimeEnv)) {
    raw[key] = (options.emptyStringAsUndefined ?? true) && value === "" ? undefined : value;
  }

  const shape: EnvShape = isServer ? { ...server, ...client } : { ...client };

  let values: Record<string, unknown>;
  if (options.skipValidation) {
    values = raw;
  } else {
    const result = z.object(shape).safeParse(raw);
    if (!result.success) {
      throw new EnvValidationError(
        result.error.issues.map((issue) => ({
          key: issue.path.join(".") || "(root)",
          message: issue.message,
        })),
      );
    }
    values = result.data;
  }

  const serverKeys = new Set(Object.keys(server));
  return new Proxy(values, {
    get(target, prop) {
      if (typeof prop === "string" && !isServer && serverKeys.has(prop)) {
        throw new Error(`Server-only env variable "${prop}" was accessed on the client.`);
      }
      return Reflect.get(target, prop);
    },
    set() {
      throw new Error("Environment variables are read-only.");
    },
  }) as InferShape<TServer> & InferShape<TClient>;
}

/** Parses "true"/"false"/"1"/"0" env strings into booleans. */
export const booleanEnvSchema = z
  .enum(["true", "false", "1", "0"])
  .transform((value) => value === "true" || value === "1");
