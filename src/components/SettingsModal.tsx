"use client";

import React, { useState } from "react";
import {
  CheckCircle2,
  Cloud,
  Database,
  Info,
  LogOut,
  Moon,
  Sparkles,
  Sun,
  Wand2,
  X,
} from "lucide-react";
import type { ConnectionStatus } from "@/lib/types";

interface SettingsModalProps {
  status: ConnectionStatus | null;
  darkMode: boolean;
  onToggleDark: () => void;
  onClose: () => void;
  onRefresh: () => void;
  onSeedDemo: () => Promise<void>;
}

export function SettingsModal({
  status,
  darkMode,
  onToggleDark,
  onClose,
  onRefresh,
  onSeedDemo,
}: SettingsModalProps) {
  const [analyzing, setAnalyzing] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [savingKeys, setSavingKeys] = useState(false);
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [geminiKey, setGeminiKey] = useState("");
  const [notice, setNotice] = useState<string | null>(null);

  const callbackUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/api/auth/google/callback`
      : "http://localhost:3000/api/auth/google/callback";

  const handleSaveGoogleKeys = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientId.trim() || !clientSecret.trim()) {
      setNotice("Both Google Client ID and Client Secret are required.");
      return;
    }
    setSavingKeys(true);
    setNotice(null);
    try {
      const res = await fetch("/api/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          googleClientId: clientId.trim(),
          googleClientSecret: clientSecret.trim(),
          geminiApiKey: geminiKey.trim() || undefined,
        }),
      });
      if (!res.ok) {
        setNotice("Failed to save credentials.");
        return;
      }
      window.location.href = "/api/auth/google";
    } finally {
      setSavingKeys(false);
    }
  };

  const handleDisconnect = async () => {
    if (!confirm("Disconnect Google Photos? Existing metadata stays intact.")) return;
    await fetch("/api/auth/google/disconnect", { method: "POST" });
    onRefresh();
    setNotice("Disconnected Google Photos.");
  };

  const handleBulkAnalyze = async () => {
    setAnalyzing(true);
    setNotice(null);
    try {
      const res = await fetch("/api/albums/all/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ limit: 25 }),
      });
      const data = (await res.json()) as {
        error?: string;
        analyzed?: number;
        queued?: number;
      };
      if (!res.ok) setNotice(data.error || "Analysis failed");
      else setNotice(`Analyzed ${data.analyzed ?? 0} of ${data.queued ?? 0} unindexed photos.`);
      onRefresh();
    } finally {
      setAnalyzing(false);
    }
  };

  const handleDemo = async () => {
    setSeeding(true);
    setNotice(null);
    try {
      await onSeedDemo();
      setNotice("Loaded sample event: Meera & Arjun Wedding (8 nested albums, 12 photos)!");
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Failed to load demo");
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-xl rounded-2xl bg-[var(--surface)] border border-[var(--border)] shadow-xl overflow-hidden max-h-[90vh] flex flex-col">
        <div className="px-5 py-4 border-b border-[var(--border)] flex items-center justify-between shrink-0">
          <div>
            <h2 className="text-base font-semibold">Settings & Connections</h2>
            <p className="text-xs text-[var(--text-muted)]">
              Storage backend, Gemini AI visual search, and demo tools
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

        <div className="p-5 space-y-5 overflow-y-auto text-xs">
          {/* Google Photos */}
          <section className="p-4 rounded-xl border border-[var(--border)] bg-[var(--bg)] space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <Cloud className="w-4 h-4 text-[var(--accent)]" />
                <h3 className="font-semibold text-sm">Google Photos Storage</h3>
              </div>
              {status?.googleConnected ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-medium">
                  <CheckCircle2 className="w-3 h-3" /> Connected
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 font-medium">
                  Using Local Storage
                </span>
              )}
            </div>

            {status?.googleConnected ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="font-medium text-sm">{status.googleName || status.googleEmail}</div>
                    <div className="text-[var(--text-muted)]">{status.googleEmail}</div>
                  </div>
                  <button
                    type="button"
                    onClick={handleDisconnect}
                    className="px-3 h-8 rounded-lg border border-[var(--border)] hover:bg-[var(--surface-muted)] inline-flex items-center gap-1.5"
                  >
                    <LogOut className="w-3.5 h-3.5" /> Disconnect
                  </button>
                </div>
                <p className="text-[var(--text-muted)] leading-relaxed">
                  New uploads go straight to your Google Photos account under{" "}
                  <code>appcreateddata</code>. AlbumTree refreshes expiring{" "}
                  <code>baseUrl</code>s automatically on the server so guest share links keep working.
                </p>
              </div>
            ) : status?.googleConfigured ? (
              <div className="space-y-2.5">
                <p className="text-[var(--text-muted)] leading-relaxed">
                  OAuth credentials detected! Click below to authorize the post-March-2025 scopes (
                  <code>photoslibrary.appendonly</code>,{" "}
                  <code>photoslibrary.readonly.appcreateddata</code>,{" "}
                  <code>photoslibrary.edit.appcreateddata</code>).
                </p>
                <a
                  href="/api/auth/google"
                  className="inline-flex items-center gap-2 px-4 h-9 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white font-medium"
                >
                  <Cloud className="w-4 h-4" /> Connect Google Photos
                </a>
              </div>
            ) : (
              <form onSubmit={handleSaveGoogleKeys} className="space-y-2.5 text-[var(--text-muted)] leading-relaxed">
                <p className="flex gap-1.5 items-start">
                  <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[var(--accent)]" />
                  <span>
                    Paste your Google OAuth Web Client credentials (add redirect URI{" "}
                    <code className="text-[11px] select-all">{callbackUrl}</code> in Google Cloud Console)
                    to sign in with Google Photos immediately:
                  </span>
                </p>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-[var(--text)]">
                    Quick Setup:
                  </span>
                  <label className="cursor-pointer px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] text-[11px] font-medium text-[var(--text)]">
                    Import client_secret.json
                    <input
                      type="file"
                      accept=".json,application/json"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        try {
                          const parsed = JSON.parse(await file.text()) as {
                            web?: { client_id?: string; client_secret?: string };
                            installed?: { client_id?: string; client_secret?: string };
                          };
                          const creds = parsed.web || parsed.installed;
                          if (creds?.client_id && creds?.client_secret) {
                            setClientId(creds.client_id);
                            setClientSecret(creds.client_secret);
                            setNotice("Imported Client ID & Secret from JSON! Click Save & Sign In with Google.");
                          } else {
                            setNotice("Could not find web.client_id and web.client_secret in that JSON file.");
                          }
                        } catch {
                          setNotice("Invalid JSON file.");
                        }
                      }}
                    />
                  </label>
                </div>
                <div className="grid grid-cols-1 gap-2">
                  <input
                    type="text"
                    value={clientId}
                    onChange={(e) => setClientId(e.target.value)}
                    placeholder="Google Client ID (*.apps.googleusercontent.com)"
                    className="w-full h-9 px-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                  />
                  <input
                    type="password"
                    value={clientSecret}
                    onChange={(e) => setClientSecret(e.target.value)}
                    placeholder="Google Client Secret"
                    className="w-full h-9 px-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                  />
                  <input
                    type="password"
                    value={geminiKey}
                    onChange={(e) => setGeminiKey(e.target.value)}
                    placeholder="Gemini API Key (optional, for AI visual search)"
                    className="w-full h-9 px-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingKeys}
                  className="inline-flex items-center gap-2 px-4 h-9 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-white font-medium"
                >
                  <Cloud className="w-4 h-4" />
                  {savingKeys ? "Saving…" : "Save & Sign In with Google"}
                </button>
              </form>
            )}
          </section>

          {/* Gemini AI Search */}
          <section className="p-4 rounded-xl border border-[var(--border)] bg-[var(--bg)] space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[var(--accent)]" />
                <h3 className="font-semibold text-sm">AI Visual Search (Gemini)</h3>
              </div>
              <span
                className={`px-2 py-0.5 rounded-full font-medium ${
                  status?.aiConfigured
                    ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                    : "bg-[var(--surface-muted)] text-[var(--text-muted)]"
                }`}
              >
                {status?.aiConfigured ? "Ready" : "Optional"}
              </span>
            </div>
            <p className="text-[var(--text-muted)] leading-relaxed">
              When <code>GEMINI_API_KEY</code> is set, every uploaded photo gets an automatic
              natural-language caption, 10–20 object/scene tags, OCR text extraction (signs, menus,
              banners), and vector embeddings for semantic search.
            </p>
            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="text-[var(--text-muted)]">
                Indexed: <strong>{status?.aiAnalyzedCount ?? 0}</strong> /{" "}
                {status?.totalMedia ?? 0} items
              </span>
              <button
                type="button"
                onClick={handleBulkAnalyze}
                disabled={analyzing || !status?.aiConfigured}
                className="px-3 h-8 rounded-lg border border-[var(--border)] hover:bg-[var(--surface-muted)] disabled:opacity-50 inline-flex items-center gap-1.5 font-medium"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {analyzing ? "Analyzing…" : "Analyze Unindexed"}
              </button>
            </div>
          </section>

          {/* Sample Event + Appearance */}
          <section className="p-4 rounded-xl border border-[var(--border)] bg-[var(--bg)] space-y-3">
            <div className="flex items-center gap-2">
              <Database className="w-4 h-4 text-[var(--accent)]" />
              <h3 className="font-semibold text-sm">Library & Appearance</h3>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
              <div className="p-2 rounded-lg bg-[var(--surface)] border border-[var(--border)]">
                <div className="text-base font-semibold">{status?.totalAlbums ?? 0}</div>
                <div className="text-[10px] text-[var(--text-muted)]">Albums</div>
              </div>
              <div className="p-2 rounded-lg bg-[var(--surface)] border border-[var(--border)]">
                <div className="text-base font-semibold">{status?.totalMedia ?? 0}</div>
                <div className="text-[10px] text-[var(--text-muted)]">Media</div>
              </div>
              <div className="p-2 rounded-lg bg-[var(--surface)] border border-[var(--border)]">
                <div className="text-base font-semibold">{status?.totalPeople ?? 0}</div>
                <div className="text-[10px] text-[var(--text-muted)]">People</div>
              </div>
              <div className="p-2 rounded-lg bg-[var(--surface)] border border-[var(--border)]">
                <div className="text-base font-semibold">{status?.totalTags ?? 0}</div>
                <div className="text-[10px] text-[var(--text-muted)]">Tags</div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={handleDemo}
                disabled={seeding}
                className="px-3 h-8 rounded-lg border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] inline-flex items-center gap-1.5 font-medium"
              >
                <Wand2 className="w-3.5 h-3.5 text-[var(--accent)]" />
                {seeding ? "Loading sample…" : "Load Sample Wedding Event"}
              </button>

              <button
                type="button"
                onClick={onToggleDark}
                className="px-3 h-8 rounded-lg border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] inline-flex items-center gap-1.5 font-medium"
              >
                {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                {darkMode ? "Light mode" : "Dark mode"}
              </button>
            </div>
          </section>

          {notice && (
            <div className="p-3 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
              {notice}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
