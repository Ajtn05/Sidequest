"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { getSupabase } from "@/lib/supabase";

function readAuthLinkError() {
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const search = new URLSearchParams(window.location.search);
  const errorCode = hash.get("error_code") || search.get("error_code");
  const error = hash.get("error") || search.get("error");
  const description =
    hash.get("error_description") || search.get("error_description");
  if (!error && !errorCode && !description) return "";
  if (errorCode === "otp_expired") {
    return "This reset link has expired or has already been used. Request a new one from Sign in.";
  }
  return (
    description?.trim() ||
    "This reset link has expired or has already been used. Request a new one from Sign in."
  );
}

export default function ResetPassword() {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    let active = true;
    const linkError = readAuthLinkError();
    if (linkError) {
      queueMicrotask(() => {
        if (active) setError(linkError);
      });
    }
    const db = getSupabase();
    if (!db) {
      return () => {
        active = false;
      };
    }
    const {
      data: { subscription },
    } = db.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY" || session) {
        setReady(true);
        setError("");
      }
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);
  async function reset(e: React.FormEvent) {
    e.preventDefault();
    setMessage("");
    setError("");
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setBusy(true);
    const db = getSupabase();
    if (!db) {
      setError("Accounts have not been connected yet.");
      setBusy(false);
      return;
    }
    const { error } = await db.auth.updateUser({ password });
    if (error) setError(error.message);
    else {
      setMessage("Password updated. You can return to your world.");
      setReady(false);
      setSaved(true);
    }
    setBusy(false);
  }
  return (
    <main className="reset-page">
      <div className="modal">
        <h2>Reset your password</h2>
        <p className="modal-description">
          Choose a new password for your player account.
        </p>
        {ready ? (
          <form onSubmit={reset} className="stacked-form">
            <label htmlFor="new-password">New password</label>
            <input
              id="new-password"
              type="password"
              minLength={8}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
            />
            <label htmlFor="confirm-password">Confirm new password</label>
            <input
              id="confirm-password"
              type="password"
              minLength={8}
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              autoComplete="new-password"
            />
            <button className="button full" disabled={busy}>
              {busy ? "Updating…" : "Save new password"}
            </button>
          </form>
        ) : !saved && !error ? (
          <p>Open the reset link from your email to continue.</p>
        ) : null}
        {error && <p role="alert">{error}</p>}
        {message && <p role="status">{message}</p>}
        <Link href="/" className="setup-link">
          Back to our world →
        </Link>
      </div>
    </main>
  );
}
