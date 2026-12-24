"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";

import { Card } from "@/components/Card";
import { SellerAuthProvider, useSellerAuth } from "@/lib/seller/auth-context";

function SellerDashboard({ children }: { children: ReactNode }) {
  const { status, session, reason, error, refresh, logout } = useSellerAuth();
  const [loggingOut, setLoggingOut] = useState(false);

  if (status === "loading") {
    return (
      <main className="flex min-h-screen items-center justify-center px-4">
        <p className="text-sm text-slate-500">Checking your seller session...</p>
      </main>
    );
  }

  if (status === "error") {
    return (
      <main className="mx-auto max-w-xl space-y-4 px-4 py-10">
        <Card className="border-rose-200 bg-rose-50 text-rose-800">
          {error}
        </Card>
        <button type="button" onClick={() => void refresh()} className="text-sm font-medium text-brand">
          Try again
        </button>
      </main>
    );
  }

  if (status === "unauthenticated") {
    return (
      <main className="mx-auto max-w-xl space-y-4 px-4 py-10">
        <Card className="border-amber-200 bg-amber-50 text-amber-900">
          {reason === "expired"
            ? "Your seller access has expired. Request a new access link from Afrisale on WhatsApp."
            : reason === "signed-out"
              ? "You have been signed out. Request a new access link from Afrisale on WhatsApp."
              : "No active seller session. Open the latest access link from Afrisale on WhatsApp."}
        </Card>
        {error ? (
          <Card className="border-rose-200 bg-rose-50 text-rose-800">{error}</Card>
        ) : null}
      </main>
    );
  }

  return (
    <>
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-3">
          <Link
            href="/seller/upload"
            className="text-base font-semibold tracking-tight text-brand"
          >
            Afrisale Seller
          </Link>
          <nav className="flex items-center gap-4 text-sm font-medium text-slate-600">
            <Link href="/seller/upload" className="hover:text-brand">Upload</Link>
            <Link href="/seller/catalogue" className="hover:text-brand">Catalogue</Link>
            <Link href="/seller/orders" className="hover:text-brand">Orders</Link>
            <button
              type="button"
              disabled={loggingOut}
              onClick={async () => {
                setLoggingOut(true);
                await logout();
                setLoggingOut(false);
              }}
              className="hover:text-brand disabled:opacity-60"
            >
              {loggingOut ? "Signing out..." : "Logout"}
            </button>
          </nav>
          <span className="sr-only">{session?.display_name || "Seller session active"}</span>
        </div>
      </header>
      <main className="mx-auto w-full max-w-3xl px-4 py-6">{children}</main>
    </>
  );
}

export function SellerLayoutClient({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  if (pathname === "/seller/access") return <>{children}</>;

  return (
    <SellerAuthProvider>
      <SellerDashboard>{children}</SellerDashboard>
    </SellerAuthProvider>
  );
}
