import { createContext, useContext, useState, ReactNode, useEffect, useCallback } from "react";
import { setAuthTokenGetter } from "@workspace/api-client-react";

const ADMIN_TOKEN_KEY = "arpit_admin_token";

interface AuthContextValue {
  user: { email: string } | null;
  loading: boolean;
  signIn: (password: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function getStoredToken(): string | null {
  try {
    return localStorage.getItem(ADMIN_TOKEN_KEY);
  } catch {
    return null;
  }
}

function decodeTokenPayload(token: string): Record<string, unknown> | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    return JSON.parse(atob(parts[1].replace(/-/g, "+").replace(/_/g, "/")));
  } catch {
    return null;
  }
}

function isTokenValid(token: string): boolean {
  const payload = decodeTokenPayload(token);
  if (!payload) return false;
  const exp = payload.exp as number | undefined;
  if (exp && exp * 1000 < Date.now()) return false;
  return true;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<{ email: string } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = getStoredToken();
    if (token && isTokenValid(token)) {
      const payload = decodeTokenPayload(token);
      setUser({ email: (payload?.email as string) || "admin@arpitthrift.com" });
    } else if (token) {
      localStorage.removeItem(ADMIN_TOKEN_KEY);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    setAuthTokenGetter(() => {
      const token = getStoredToken();
      return token && isTokenValid(token) ? token : null;
    });
    return () => setAuthTokenGetter(null);
  }, []);

  const signIn = useCallback(async (password: string) => {
    try {
      const apiBase = (import.meta.env.VITE_API_URL as string | undefined) ?? "/api";
      const resp = await fetch(`${apiBase}/admin/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });

      const data = await resp.json().catch(() => ({})) as Record<string, unknown>;

      if (!resp.ok) {
        return { error: (data.error as string) || "Invalid password" };
      }

      const token = data.token as string;
      localStorage.setItem(ADMIN_TOKEN_KEY, token);

      const payload = decodeTokenPayload(token);
      setUser({ email: (payload?.email as string) || "admin@arpitthrift.com" });

      setAuthTokenGetter(() => {
        const t = getStoredToken();
        return t && isTokenValid(t) ? t : null;
      });

      return { error: null };
    } catch {
      return { error: "Failed to connect to server. Is the API running?" };
    }
  }, []);

  const signOut = useCallback(async () => {
    localStorage.removeItem(ADMIN_TOKEN_KEY);
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, signIn, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
