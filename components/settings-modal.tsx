"use client";
import { useState } from "react";
import {
  ArrowRight,
  Check,
  Copy,
  Heart,
  LogOut,
  Radio,
  ShieldCheck,
  Volume2,
  VolumeX,
} from "lucide-react";
import { getSupabase } from "@/lib/supabase";
import type { Profile } from "@/lib/types";
import Modal from "./modal";

export default function SettingsModal({
  profile,
  partner,
  demo,
  sharing,
  locationSavedOnServer,
  muted,
  onClose,
  onSwitchDemo,
  onToggleLocation,
  onPauseSharing,
  onToggleMuted,
  onOpenAccount,
  onRefresh,
  onSignOut,
  onToast,
  onError,
}: {
  profile: Profile;
  partner?: Profile;
  demo: boolean;
  sharing: boolean;
  locationSavedOnServer: boolean;
  muted: boolean;
  onClose: () => void;
  onSwitchDemo: () => void;
  onToggleLocation: () => void;
  onPauseSharing: () => Promise<void>;
  onToggleMuted: () => void;
  onOpenAccount: () => void;
  onRefresh: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onToast: (message: string) => void;
  onError: (error: unknown) => void;
}) {
  const isWorldOwner = profile.role === "dispatcher";
  const [invite, setInvite] = useState("");
  const [copied, setCopied] = useState(false);
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteError, setInviteError] = useState("");
  const [clearingLocation, setClearingLocation] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  async function invitePartner() {
    const db = getSupabase();
    if (!db) return;
    setInviteBusy(true);
    setInviteError("");
    setCopied(false);
    try {
      const { data, error } = await db.rpc("create_world");
      if (error) throw error;
      setInvite(data);
      try {
        await onRefresh();
      } catch (refreshError) {
        onError(refreshError);
      }
      try {
        await navigator.clipboard.writeText(data);
        setCopied(true);
        onToast(
          "New invite code copied. Send it to your partner within 24 hours.",
        );
      } catch {
        setInviteError("Copy the code above and send it to your partner.");
      }
    } catch (e) {
      setInviteError(
        e instanceof Error
          ? e.message
          : "Something went wrong. Please try again.",
      );
    } finally {
      setInviteBusy(false);
    }
  }

  return (
    <Modal title="World settings" onClose={onClose}>
      <div className="settings-player">
        <span className="avatar pink-avatar">{profile.name.slice(0, 1)}</span>
        <div>
          <h3>{profile.name}</h3>
          <span>
            {isWorldOwner ? "Player one" : "Player two"}
            {demo ? " · Demo account" : ""}
          </span>
        </div>
        {demo && (
          <button className="button small secondary" onClick={onSwitchDemo}>
            Switch player
          </button>
        )}
      </div>
      <div className="setting-row">
        <div>
          <strong>
            <Radio size={16} /> Share my location
          </strong>
          <p>
            {demo
              ? "Sign in to share your actual location."
              : "Only with your partner, while this app is open."}
          </p>
        </div>
        <button
          role="switch"
          aria-checked={sharing}
          aria-label="Share my location"
          className={`toggle ${sharing ? "on" : ""}`}
          onClick={onToggleLocation}
        >
          <span />
        </button>
      </div>
      <div className="location-explainer">
        <p>
          You control when you share. Pausing removes your coordinates from your
          shared world. Locations expire from the map after 5 minutes without an
          update.
        </p>
        {!sharing && locationSavedOnServer && (
          <div style={{ marginTop: 10 }}>
            <p style={{ marginBottom: 8 }}>
              Your location from an earlier session is still saved on the
              server.
            </p>
            <button
              type="button"
              className="button small secondary"
              disabled={clearingLocation}
              onClick={async () => {
                setClearingLocation(true);
                try {
                  await onPauseSharing();
                } catch (e) {
                  onError(e);
                } finally {
                  setClearingLocation(false);
                }
              }}
            >
              {clearingLocation ? "Clearing…" : "Clear saved location"}
            </button>
          </div>
        )}
      </div>
      <div className="setting-row">
        <div>
          <strong>
            {muted ? <VolumeX size={16} /> : <Volume2 size={16} />} Mission
            sounds
          </strong>
          <p>A little celebration when a quest is complete.</p>
        </div>
        <button
          role="switch"
          aria-checked={!muted}
          aria-label="Mission sounds"
          className={`toggle ${!muted ? "on" : ""}`}
          onClick={onToggleMuted}
        >
          <span />
        </button>
      </div>
      {demo ? (
        <>
          <div className="settings-callout">
            <ShieldCheck size={22} />
            <p>
              Make this world yours.
              <span>Create private accounts and invite your person.</span>
            </p>
          </div>
          <button className="button full" onClick={onOpenAccount}>
            Sign in / Create account <ArrowRight size={16} />
          </button>
        </>
      ) : (
        <>
          <div className="setting-row">
            <div>
              <strong>
                <Heart size={16} />{" "}
                {partner
                  ? `Paired with ${partner.name}`
                  : "Your player two is waiting"}
              </strong>
              <p>
                {partner
                  ? "Your world is only visible to the two of you."
                  : "Share an invite code to start your adventure."}
              </p>
            </div>
          </div>
          {!partner && isWorldOwner && (
            <>
              {invite ? (
                <div className="invite-result" style={{ marginBottom: 11 }}>
                  <span className="eyebrow">YOUR PARTNER’S INVITE CODE</span>
                  <strong>{invite}</strong>
                  <button
                    type="button"
                    className="button full"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(invite);
                        setCopied(true);
                        setInviteError("");
                        onToast(
                          "New invite code copied. Send it to your partner within 24 hours.",
                        );
                      } catch {
                        setInviteError(
                          "Copy the code above and send it to your partner.",
                        );
                      }
                    }}
                  >
                    {copied ? <Check size={17} /> : <Copy size={17} />}{" "}
                    {copied ? "Copied!" : "Copy invite code"}
                  </button>
                  <p>
                    Send this code to your partner. It expires in 24 hours and
                    works once.
                  </p>
                </div>
              ) : (
                <button
                  type="button"
                  className="button secondary full"
                  disabled={inviteBusy}
                  onClick={invitePartner}
                >
                  <Copy size={15} />
                  Copy a new partner invite
                </button>
              )}
              {inviteError && (
                <p
                  className="form-error"
                  role="alert"
                  style={{ marginBottom: 11 }}
                >
                  {inviteError}
                </p>
              )}
            </>
          )}
          <button
            type="button"
            className="button secondary full"
            disabled={signingOut}
            onClick={async () => {
              setSigningOut(true);
              try {
                await onSignOut();
                onClose();
              } catch (e) {
                onError(e);
              } finally {
                setSigningOut(false);
              }
            }}
          >
            <LogOut size={16} />
            Sign out
          </button>
        </>
      )}
    </Modal>
  );
}
