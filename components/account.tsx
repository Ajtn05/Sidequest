"use client";
import { useState } from "react";
import {
  Heart,
  ArrowRight,
  Copy,
  Check,
  Link2,
  LoaderCircle,
  ExternalLink,
} from "lucide-react";
import { getSupabase } from "@/lib/supabase";
import Modal from "./modal";
export default function Account({
  onClose,
  paired,
  onRefresh,
  partnerName,
}: {
  onClose: () => void;
  paired: boolean;
  partnerName?: string;
  onRefresh: () => Promise<void>;
}) {
  const db = getSupabase();
  const [mode, setMode] = useState<"signin" | "signup" | "reset">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [invite, setInvite] = useState("");
  const [code, setCode] = useState("");
  const [copied, setCopied] = useState(false);
  async function authenticate(e: React.FormEvent) {
    e.preventDefault();
    if (!db) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      if (mode === "reset") {
        const { error } = await db.auth.resetPasswordForEmail(email, {
          redirectTo: window.location.origin + "/reset-password",
        });
        if (error) throw error;
        setMessage("Check your email for a password reset link.");
      } else if (mode === "signup") {
        const { data, error } = await db.auth.signUp({
          email,
          password,
          options: {
            data: { name: name.trim() },
            emailRedirectTo: window.location.origin,
          },
        });
        if (error) throw error;
        if (data.session) {
          await onRefresh();
        } else
          setMessage(
            "Check your email to confirm your account, then sign in here.",
          );
      } else {
        const { error } = await db.auth.signInWithPassword({ email, password });
        if (error) throw error;
        await onRefresh();
      }
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Something went wrong. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function createWorld() {
    if (!db) return;
    setBusy(true);
    setError("");
    try {
      const { data, error } = await db.rpc("create_world");
      if (error) throw error;
      setInvite(data);
      await onRefresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create your world.");
    } finally {
      setBusy(false);
    }
  }
  async function joinWorld(e: React.FormEvent) {
    e.preventDefault();
    if (!db) return;
    setBusy(true);
    setError("");
    try {
      const { error } = await db.rpc("join_world", {
        invite_code: code.trim(),
      });
      if (error) throw error;
      await onRefresh();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not join your partner.");
    } finally {
      setBusy(false);
    }
  }
  const title = !db
    ? "Demo account setup"
    : paired
      ? partnerName
        ? "Your partner"
        : "Pair with your partner"
      : {
          signin: "Sign in",
          signup: "Create an account",
          reset: "Reset your password",
        }[mode];
  return (
    <Modal title={title} onClose={onClose}>
      {!db ? (
        <>
          <p className="modal-description">
            To use private accounts, shared quests, and real locations, connect
            a Supabase project using the setup steps in the project README.
          </p>
          <button className="button full" onClick={onClose}>
            Keep exploring the demo <ArrowRight size={17} />
          </button>
        </>
      ) : paired && partnerName ? (
        <>
          <p className="modal-description">You’re paired with {partnerName}.</p>
          <button className="button full" onClick={onClose}>
            Back to our world <ArrowRight size={17} />
          </button>
        </>
      ) : paired ? (
        <>
          <p className="modal-description">
            Create a private world or join your partner. You can both send
            quests to each other. Only the two of you can see your quests and
            shared locations.
          </p>
          {invite ? (
            <div className="invite-result">
              <span className="eyebrow">YOUR PARTNER’S INVITE CODE</span>
              <strong>{invite}</strong>
              <button
                className="button full"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(invite);
                    setCopied(true);
                  } catch {
                    setError(
                      "Copy the code above and send it to your partner.",
                    );
                  }
                }}
              >
                {copied ? <Check size={17} /> : <Copy size={17} />}{" "}
                {copied ? "Copied!" : "Copy invite code"}
              </button>
              <p>
                Send this code to your partner. It expires in 24 hours and works
                once.
              </p>
            </div>
          ) : (
            <>
              <button
                className="button full"
                disabled={busy}
                onClick={createWorld}
              >
                {busy ? (
                  <LoaderCircle size={17} className="spin" />
                ) : (
                  <Heart size={17} />
                )}{" "}
                Create our world <ArrowRight size={17} />
              </button>
              <div className="form-divider">OR JOIN YOUR PARTNER</div>
              <form onSubmit={joinWorld}>
                <label htmlFor="invite-code">Invite code</label>
                <div className="input-action">
                  <input
                    id="invite-code"
                    required
                    minLength={12}
                    maxLength={12}
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase())}
                    placeholder="YOUR 12-CHARACTER CODE"
                    autoComplete="off"
                  />
                  <button
                    className="button"
                    disabled={busy}
                    aria-label="Join partner"
                  >
                    <Link2 size={18} />
                  </button>
                </div>
              </form>
            </>
          )}
        </>
      ) : (
        <>
          <form onSubmit={authenticate} className="stacked-form">
            {mode === "signup" && (
              <div>
                <label htmlFor="name">Your first name</label>
                <input
                  id="name"
                  required
                  maxLength={32}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="What should your player be called?"
                  autoComplete="given-name"
                />
              </div>
            )}
            <div>
              <label htmlFor="email">Email address</label>
              <input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                autoComplete="email"
              />
            </div>
            {mode !== "reset" && (
              <div>
                <label htmlFor="password">Password</label>
                <input
                  id="password"
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 8 characters"
                  autoComplete={
                    mode === "signup" ? "new-password" : "current-password"
                  }
                />
              </div>
            )}
            <button className="button full" disabled={busy}>
              {busy ? <LoaderCircle className="spin" size={17} /> : null}
              {mode === "signup"
                ? "Create your account"
                : mode === "reset"
                  ? "Send reset link"
                  : "Let’s play"}
              <ArrowRight size={17} />
            </button>
          </form>
          <div className="auth-links">
            <button
              onClick={() => {
                setMode(mode === "signup" ? "signin" : "signup");
                setError("");
                setMessage("");
              }}
            >
              {mode === "signup"
                ? "Already a player? Sign in"
                : "New here? Create an account"}
            </button>
            {mode === "signin" && (
              <button onClick={() => setMode("reset")}>Forgot password?</button>
            )}
          </div>
        </>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="form-success" role="status">
          {message}
        </p>
      )}
      {!db && (
        <a
          className="setup-link"
          href="https://supabase.com/dashboard"
          target="_blank"
          rel="noreferrer"
        >
          Open Supabase <ExternalLink size={12} />
        </a>
      )}
    </Modal>
  );
}
