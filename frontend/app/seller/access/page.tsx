"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { ApiError, exchangeSellerAccess } from "@/lib/api";
import { captureAccessCredential } from "@/lib/seller/access-link";

export default function SellerAccessPage() {
  const router = useRouter();
  const credentialRef = useRef<string | null>(null);
  const [ready, setReady] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useLayoutEffect(() => {
    credentialRef.current = captureAccessCredential(window.location.hash, () => {
      window.history.replaceState(window.history.state, "", window.location.pathname);
    });
    setReady(true);
  }, []);

  async function continueToSellerDashboard() {
    const credential = credentialRef.current;
    if (!credential || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await exchangeSellerAccess(credential);
      credentialRef.current = null;
      router.replace("/seller/upload");
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.status === 401) {
        credentialRef.current = null;
        setError("This access link is invalid, expired, or has already been used. Request a new link from Afrisale on WhatsApp.");
      } else if (requestError instanceof ApiError && requestError.status === 400) {
        credentialRef.current = null;
        setError("This access link is invalid or expired. Request a new link from Afrisale on WhatsApp.");
      } else if (requestError instanceof ApiError && requestError.status === 429) {
        setError("Too many access attempts. Please wait a moment and try again.");
      } else if (requestError instanceof ApiError && requestError.status === 503) {
        setError("Seller access is temporarily unavailable. Please try again later.");
      } else {
        setError(
          requestError instanceof Error
            ? requestError.message
            : "Could not verify this access link.",
        );
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-10">
      <section className="w-full max-w-md space-y-5">
        <header className="text-center">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Afrisale Seller Access
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Continue to securely open your seller dashboard.
          </p>
        </header>
        {error ? (
          <Card className="border-rose-200 bg-rose-50 text-rose-800">{error}</Card>
        ) : null}
        {!ready ? (
          <Card className="text-center text-slate-500">Preparing your secure access...</Card>
        ) : !credentialRef.current && !error ? (
          <Card className="border-amber-200 bg-amber-50 text-amber-900">
            This access link is missing or invalid. Request a new access link from Afrisale on WhatsApp.
          </Card>
        ) : null}
        <Button
          type="button"
          onClick={() => void continueToSellerDashboard()}
          disabled={!ready || !credentialRef.current || submitting}
          className="w-full"
        >
          {submitting ? "Verifying access..." : "Continue"}
        </Button>
      </section>
    </main>
  );
}
