import { ApiError } from "@repo/api-client";
import type { SessionResponse } from "@repo/contracts";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { unregisterFromPush } from "@/features/notifications/push";
import { api, setUnauthenticatedHandler } from "@/lib/api";
import { clearSessionToken, getSessionToken, saveSessionToken } from "@/lib/session";

type AuthState =
  | { status: "loading" }
  | { status: "signedOut" }
  | { status: "signedIn"; session: SessionResponse };

interface AuthContextValue {
  state: AuthState;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  /** Call when the API says the session ended (401) so the app returns to sign-in. */
  sessionEnded: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/**
 * Who is signed in. The role and permissions only shape the UI: the server checks them again on
 * every request, so nothing here grants access.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const token = await getSessionToken().catch(() => null);
      if (!token) {
        if (!cancelled) setState({ status: "signedOut" });
        return;
      }
      try {
        const session = await api.auth.session();
        if (!cancelled) setState({ status: "signedIn", session });
      } catch (error) {
        // Only a definite "signed out" clears the token; offline starts keep it for later.
        if (error instanceof ApiError && error.code === "UNAUTHENTICATED")
          await clearSessionToken();
        if (!cancelled) setState({ status: "signedOut" });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const result = await api.auth.signIn({ email, password });
    if (!result.token)
      throw new ApiError({ code: "INVALID_RESPONSE", message: "No session token.", status: 200 });
    await saveSessionToken(result.token);
    setState({ status: "signedIn", session: result });
  }, []);

  const sessionEnded = useCallback(async () => {
    await clearSessionToken();
    setState({ status: "signedOut" });
  }, []);

  // Any 401 on a signed-in request (expired, revoked or suspended session) returns to sign-in.
  useEffect(() => {
    setUnauthenticatedHandler(() => void sessionEnded());
    return () => setUnauthenticatedHandler(null);
  }, [sessionEnded]);

  const signOut = useCallback(async () => {
    // Unregister while the session still exists: the server checks it owns the token.
    await unregisterFromPush();
    await api.auth.signOut().catch(() => undefined);
    await sessionEnded();
  }, [sessionEnded]);

  const value = useMemo(
    () => ({ state, signIn, signOut, sessionEnded }),
    [state, signIn, signOut, sessionEnded],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider");
  return value;
}

/** The signed-in session; only for screens behind the (app) guard. */
export function useSession(): SessionResponse {
  const { state } = useAuth();
  if (state.status !== "signedIn") throw new Error("useSession needs a signed-in user");
  return state.session;
}
