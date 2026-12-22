"use client";

import React, { useState } from "react";
import { Check, Copy, ExternalLink, Globe, Lock, RefreshCw, X } from "lucide-react";
import type { AlbumWithStats } from "@/lib/types";

interface ShareModalProps {
  album: AlbumWithStats;
  onClose: () => void;
  onUpdated: () => void;
}

export function ShareModal({ album, onClose, onUpdated }: ShareModalProps) {
  const [isPublic, setIsPublic] = useState(album.isPublic);
  const [allowDownload, setAllowDownload] = useState(album.shareAllowDownload);
  const [allowUpload, setAllowUpload] = useState(album.shareAllowUpload);
  const [passcode, setPasscode] = useState("");
  const [clearPasscode, setClearPasscode] = useState(false);
  const [expiresAt, setExpiresAt] = useState(
    album.shareExpiresAt ? album.shareExpiresAt.slice(0, 10) : ""
  );
  const [shareToken, setShareToken] = useState(album.shareToken || "");
  const [hasPasscode, setHasPasscode] = useState(album.hasPasscode);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const shareUrl = shareToken ? `${origin}/s/${shareToken}` : "";

  const saveSettings = async (regenerate = false) => {
    setSaving(true);
    setMessage(null);
    try {
      const payload: Record<string, unknown> = {
        isPublic,
        shareAllowDownload: allowDownload,
        shareAllowUpload: allowUpload,
        shareExpiresAt: expiresAt ? `${expiresAt}T23:59:59.999Z` : null,
      };
      if (clearPasscode) payload.sharePasscode = null;
      else if (passcode.trim()) payload.sharePasscode = passcode.trim();
      if (regenerate) payload.regenerateShareToken = true;

      const res = await fetch(`/api/albums/${album.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { album?: AlbumWithStats; error?: string };
      if (!res.ok || !data.album) {
        setMessage(data.error || "Failed to save share settings");
        return;
      }
      setShareToken(data.album.shareToken || "");
      setHasPasscode(data.album.hasPasscode);
      setPasscode("");
      setClearPasscode(false);
      setMessage(regenerate ? "New share link generated!" : "Share settings saved.");
      onUpdated();
    } finally {
      setSaving(false);
    }
  };

  const copyLink = async () => {
    if (!shareUrl) return;
    await navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-2xl bg-[var(--surface)] border border-[var(--border)] shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--border)] flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold">Share “{album.name}”</h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Guests can browse all subfolders and use smart search without signing into Google.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-[var(--surface-muted)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-sm">
          <label className="flex items-start justify-between gap-4 cursor-pointer p-3 rounded-xl border border-[var(--border)] bg-[var(--bg)]">
            <div className="flex items-start gap-2.5">
              <Globe className="w-4 h-4 text-[var(--accent)] mt-0.5 shrink-0" />
              <div>
                <div className="font-medium text-xs">Enable Guest Share Link</div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  Shares this folder and all nested sub-albums ({album.totalMediaCount} items)
                </div>
              </div>
            </div>
            <input
              type="checkbox"
              checked={isPublic}
              onChange={(e) => setIsPublic(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-[var(--accent)]"
            />
          </label>

          {shareToken && isPublic && (
            <div className="space-y-1.5">
              <span className="text-xs font-medium text-[var(--text-muted)]">Share URL</span>
              <div className="flex gap-1.5">
                <input
                  readOnly
                  value={shareUrl}
                  className="flex-1 min-w-0 h-9 px-3 rounded-xl border border-[var(--border)] bg-[var(--bg)] text-xs font-mono"
                />
                <button
                  type="button"
                  onClick={copyLink}
                  className="px-3 h-9 rounded-xl border border-[var(--border)] hover:bg-[var(--surface-muted)] inline-flex items-center gap-1 text-xs font-medium"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? "Copied" : "Copy"}
                </button>
                <a
                  href={shareUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="px-2.5 h-9 rounded-xl border border-[var(--border)] hover:bg-[var(--surface-muted)] inline-flex items-center justify-center"
                  title="Open guest preview"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <label className="space-y-1">
              <span className="font-medium text-[var(--text-muted)] inline-flex items-center gap-1">
                <Lock className="w-3 h-3" /> Guest Passcode {hasPasscode ? "(Set)" : "(Optional)"}
              </span>
              <input
                type="password"
                value={passcode}
                onChange={(e) => {
                  setPasscode(e.target.value);
                  setClearPasscode(false);
                }}
                placeholder={hasPasscode ? "Enter new to change" : "Leave blank for open link"}
                className="w-full h-9 px-3 rounded-xl border border-[var(--border)] bg-[var(--bg)]"
              />
              {hasPasscode && (
                <button
                  type="button"
                  onClick={() => setClearPasscode((v) => !v)}
                  className="text-[11px] text-[var(--text-muted)] underline"
                >
                  {clearPasscode ? "Keep existing passcode" : "Remove passcode on save"}
                </button>
              )}
            </label>

            <label className="space-y-1">
              <span className="font-medium text-[var(--text-muted)]">Link Expires (Optional)</span>
              <input
                type="date"
                value={expiresAt}
                onChange={(e) => setExpiresAt(e.target.value)}
                className="w-full h-9 px-3 rounded-xl border border-[var(--border)] bg-[var(--bg)]"
              />
            </label>
          </div>

          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={allowDownload}
              onChange={(e) => setAllowDownload(e.target.checked)}
              className="accent-[var(--accent)]"
            />
            Allow guests to download original full-resolution photos
          </label>

          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={allowUpload}
              onChange={(e) => setAllowUpload(e.target.checked)}
              className="accent-[var(--accent)]"
            />
            Allow guests / photographers to upload photos into this event&apos;s folders
          </label>

          {message && (
            <div className="px-3 py-2 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] text-xs">
              {message}
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-[var(--border)] flex items-center justify-between gap-2">
          {shareToken ? (
            <button
              type="button"
              onClick={() => saveSettings(true)}
              disabled={saving}
              className="inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)] hover:text-[var(--text)]"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Regenerate Link
            </button>
          ) : (
            <span />
          )}

          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 h-9 rounded-xl border border-[var(--border)] text-xs font-medium hover:bg-[var(--surface-muted)]"
            >
              Close
            </button>
            <button
              type="button"
              onClick={() => saveSettings(false)}
              disabled={saving}
              className="px-4 h-9 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-white text-xs font-medium"
            >
              {saving ? "Saving…" : "Save Settings"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
