"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { ApiError, getSellerSession, logoutSeller, type SellerSession } from "@/lib/api";

type AuthStatus = "loading" | "authenticated" | "unauthenticated" | "error";
type SignedOutReason = "expired" | "signed-out" | "access-required";

interface SellerAuthValue {
  status: AuthStatus;
  session: SellerSession | null;
  reason: SignedOutReason;
  error: string | null;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
}

const SellerAuthContext = createContext<SellerAuthValue | null>(null);

export function SellerAuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [session, setSession] = useState<SellerSession | null>(null);
  const [reason, setReason] = useState<SignedOutReason>("expired");
  const [error, setError] = useState<string | null>(null);

  const expireSession = useCallback(() => {
    setStatus("unauthenticated");
    setSession(null);
    setReason("expired");
    setError(null);
  }, []);

  const refresh = useCallback(async () => {
    setStatus("loading");
    setError(null);
    try {
      const current = await getSellerSession();
      setSession(current);
      setStatus("authenticated");
    } catch (requestError) {
      setSession(null);
      if (requestError instanceof ApiError && requestError.isUnauthorized) {
        setReason("access-required");
        setStatus("unauthenticated");
      } else {
        setError(
          requestError instanceof Error
            ? requestError.message
            : "Could not verify the seller session.",
        );
        setStatus("error");
      }
    }
  }, []);

  useEffect(() => {
    const handleExpired = () => expireSession();
    window.addEventListener("afrisale:seller-session-expired", handleExpired);
    void refresh();
    return () => {
      window.removeEventListener("afrisale:seller-session-expired", handleExpired);
    };
  }, [expireSession, refresh]);

  useEffect(() => {
    if (status !== "authenticated" || !session?.session_expires_at) return;
    const expiresAt = session.session_expires_at;
    const hasTimezone = /(?:Z|[+-]\d{2}:\d{2})$/i.test(expiresAt);
    const expiry = Date.parse(hasTimezone ? expiresAt : `${expiresAt}Z`);
    if (!Number.isFinite(expiry)) return;
    const timeout = window.setTimeout(
      expireSession,
      Math.max(0, Math.min(expiry - Date.now(), 2_147_000_000)),
    );
    return () => window.clearTimeout(timeout);
  }, [expireSession, session, status]);

  const logout = useCallback(async () => {
    try {
      await logoutSeller();
      setError(null);
    } catch (logoutError) {
      setError(
        logoutError instanceof Error
          ? `Signed out locally, but server logout could not be confirmed: ${logoutError.message}`
          : "Signed out locally, but server logout could not be confirmed.",
      );
    } finally {
      setSession(null);
      setReason("signed-out");
      setStatus("unauthenticated");
    }
  }, []);

  const value = useMemo(
    () => ({ status, session, reason, error, refresh, logout }),
    [status, session, reason, error, refresh, logout],
  );

  return <SellerAuthContext.Provider value={value}>{children}</SellerAuthContext.Provider>;
}

export function useSellerAuth(): SellerAuthValue {
  const context = useContext(SellerAuthContext);
  if (!context) throw new Error("useSellerAuth must be used within SellerAuthProvider");
  return context;
}
