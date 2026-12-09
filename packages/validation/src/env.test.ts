import { describe, expect, it } from "vitest";
import { z } from "zod";
import { booleanEnvSchema, createEnv, EnvValidationError } from "./env";

const server = { SECRET_KEY: z.string().min(8), FEATURE_X: booleanEnvSchema.default(false) };
const client = { NEXT_PUBLIC_APP_URL: z.url() };

describe("createEnv", () => {
  it("validates server and client variables on the server", () => {
    const env = createEnv({
      server,
      client,
      clientPrefix: "NEXT_PUBLIC_",
      isServer: true,
      runtimeEnv: {
        SECRET_KEY: "12345678",
        FEATURE_X: "1",
        NEXT_PUBLIC_APP_URL: "http://localhost:3000",
      },
    });
    expect(env.SECRET_KEY).toBe("12345678");
    expect(env.FEATURE_X).toBe(true);
    expect(env.NEXT_PUBLIC_APP_URL).toBe("http://localhost:3000");
  });

  it("reports invalid variables by name without leaking values", () => {
    const attempt = () =>
      createEnv({
        server,
        client,
        clientPrefix: "NEXT_PUBLIC_",
        isServer: true,
        runtimeEnv: { SECRET_KEY: "tiny-sv", NEXT_PUBLIC_APP_URL: "nope" },
      });
    expect(attempt).toThrow(EnvValidationError);
    try {
      attempt();
    } catch (error) {
      const message = (error as Error).message;
      expect(message).toContain("SECRET_KEY");
      expect(message).toContain("NEXT_PUBLIC_APP_URL");
      expect(message).not.toContain("tiny-sv");
    }
  });

  it("treats empty strings as unset", () => {
    const env = createEnv({
      server,
      clientPrefix: "NEXT_PUBLIC_",
      isServer: true,
      runtimeEnv: { SECRET_KEY: "12345678", FEATURE_X: "" },
    });
    expect(env.FEATURE_X).toBe(false);
  });

  it("only validates client variables on the client and blocks server reads", () => {
    const env = createEnv({
      server,
      client,
      clientPrefix: "NEXT_PUBLIC_",
      isServer: false,
      runtimeEnv: { NEXT_PUBLIC_APP_URL: "https://app.example.com" },
    });
    expect(env.NEXT_PUBLIC_APP_URL).toBe("https://app.example.com");
    expect(() => env.SECRET_KEY).toThrow(/accessed on the client/);
  });

  it("rejects misconfigured prefixes", () => {
    expect(() =>
      createEnv({
        client: { APP_URL: z.string() },
        clientPrefix: "NEXT_PUBLIC_",
        runtimeEnv: {},
      }),
    ).toThrow(/must start with/);
    expect(() =>
      createEnv({
        server: { NEXT_PUBLIC_SECRET: z.string() },
        clientPrefix: "NEXT_PUBLIC_",
        runtimeEnv: {},
      }),
    ).toThrow(/must not start with/);
  });

  it("is read-only", () => {
    const env = createEnv({
      client,
      clientPrefix: "NEXT_PUBLIC_",
      isServer: false,
      runtimeEnv: { NEXT_PUBLIC_APP_URL: "https://app.example.com" },
    });
    expect(() => {
      (env as Record<string, unknown>).NEXT_PUBLIC_APP_URL = "x";
    }).toThrow(/read-only/);
  });
});
