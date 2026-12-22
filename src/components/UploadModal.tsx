"use client";

import React, { useRef, useState } from "react";
import { CloudUpload, HardDrive, Sparkles, Upload, X } from "lucide-react";
import type { AlbumWithStats, ConnectionStatus } from "@/lib/types";

interface UploadModalProps {
  albums: AlbumWithStats[];
  defaultAlbumId: string | null;
  status: ConnectionStatus | null;
  uploadEndpoint?: string;
  onClose: () => void;
  onUploaded: (albumId: string) => void;
}

export function UploadModal({
  albums,
  defaultAlbumId,
  status,
  uploadEndpoint = "/api/media/upload",
  onClose,
  onUploaded,
}: UploadModalProps) {
  const [albumId, setAlbumId] = useState(defaultAlbumId || albums[0]?.id || "");
  const [files, setFiles] = useState<File[]>([]);
  const [tags, setTags] = useState("");
  const [caption, setCaption] = useState("");
  const [autoAi, setAutoAi] = useState(true);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const addFiles = (list: FileList | null) => {
    if (!list) return;
    const valid = Array.from(list).filter(
      (f) => f.type.startsWith("image/") || f.type.startsWith("video/")
    );
    setFiles((prev) => [...prev, ...valid]);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!albumId) {
      setError("Please create or select a target album/subfolder first.");
      return;
    }
    if (files.length === 0) {
      setError("Select at least one photo or video to upload.");
      return;
    }

    setError(null);
    setUploading(true);
    setProgress(0);

    try {
      // Upload in small batches for reliable progress reporting & Google Photos API friendliness
      const batchSize = 4;
      let done = 0;
      const allErrors: string[] = [];

      for (let i = 0; i < files.length; i += batchSize) {
        const chunk = files.slice(i, i + batchSize);
        const fd = new FormData();
        fd.append("albumId", albumId);
        fd.append("tags", tags);
        fd.append("caption", caption);
        fd.append("autoAi", String(autoAi));
        for (const f of chunk) fd.append("files", f);

        const res = await fetch(uploadEndpoint, {
          method: "POST",
          body: fd,
        });
        const data = (await res.json()) as {
          error?: string;
          errors?: Array<{ filename: string; error: string }>;
        };
        if (!res.ok) {
          allErrors.push(data.error || "Upload batch failed");
        } else if (data.errors?.length) {
          for (const err of data.errors) allErrors.push(`${err.filename}: ${err.error}`);
        }
        done += chunk.length;
        setProgress(Math.round((done / files.length) * 100));
      }

      if (allErrors.length > 0 && done === 0) {
        setError(allErrors.join("\n"));
      } else {
        onUploaded(albumId);
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-xl rounded-2xl bg-[var(--surface)] border border-[var(--border)] shadow-xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-[var(--border)] flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold">Upload Photos & Videos</h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5 inline-flex items-center gap-1.5">
              {status?.activeProvider === "google-photos" ? (
                <>
                  <CloudUpload className="w-3.5 h-3.5 text-[var(--accent)]" />
                  Uploading to <strong>Google Photos</strong> ({status.googleEmail})
                </>
              ) : (
                <>
                  <HardDrive className="w-3.5 h-3.5 text-amber-600" />
                  Local mode — connect Google Photos in Settings to store files in Google
                </>
              )}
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
          {/* Target folder */}
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[var(--text-muted)]">
              Destination Album / Subfolder
            </span>
            <select
              value={albumId}
              onChange={(e) => setAlbumId(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-[var(--border)] bg-[var(--bg)] text-sm"
              required
            >
              {albums.length === 0 && <option value="">No albums yet</option>}
              {albums.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.path.map((p) => p.name).join(" / ")}
                </option>
              ))}
            </select>
          </label>

          {/* Drop zone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              addFiles(e.dataTransfer.files);
            }}
            onClick={() => inputRef.current?.click()}
            className={`border-2 border-dashed rounded-2xl p-6 text-center cursor-pointer transition-colors ${
              dragging
                ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                : "border-[var(--border)] hover:border-[var(--accent)]/60 hover:bg-[var(--surface-muted)]/60"
            }`}
          >
            <Upload className="w-7 h-7 mx-auto text-[var(--accent)] mb-2" />
            <p className="text-sm font-medium">
              Drop photos or videos here, or click to browse
            </p>
            <p className="text-xs text-[var(--text-muted)] mt-1">
              EXIF dates, camera info, GPS & dominant colors are extracted automatically
            </p>
            <input
              ref={inputRef}
              type="file"
              multiple
              accept="image/*,video/*"
              className="hidden"
              onChange={(e) => addFiles(e.target.files)}
            />
          </div>

          {files.length > 0 && (
            <div className="max-h-28 overflow-y-auto rounded-xl border border-[var(--border)] divide-y divide-[var(--border)] text-xs">
              {files.map((f, idx) => (
                <div key={`${f.name}-${idx}`} className="px-3 py-1.5 flex items-center justify-between gap-2">
                  <span className="truncate">{f.name}</span>
                  <div className="flex items-center gap-2 shrink-0 text-[var(--text-muted)]">
                    <span>{(f.size / (1024 * 1024)).toFixed(1)} MB</span>
                    <button
                      type="button"
                      onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                      className="hover:text-[var(--text)]"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Optional tags & caption */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[var(--text-muted)]">
                Default Tags (comma separated)
              </span>
              <input
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                placeholder="ceremony, day-2, outdoor"
                className="w-full h-9 px-3 rounded-xl border border-[var(--border)] bg-[var(--bg)] text-xs"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[var(--text-muted)]">
                Default Caption (optional)
              </span>
              <input
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="Afternoon vows"
                className="w-full h-9 px-3 rounded-xl border border-[var(--border)] bg-[var(--bg)] text-xs"
              />
            </label>
          </div>

          <label className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
            <input
              type="checkbox"
              checked={autoAi && Boolean(status?.aiConfigured)}
              disabled={!status?.aiConfigured}
              onChange={(e) => setAutoAi(e.target.checked)}
              className="accent-[var(--accent)]"
            />
            <Sparkles className="w-3.5 h-3.5 text-[var(--accent)]" />
            <span>
              {status?.aiConfigured
                ? `Auto-tag & index with Gemini AI (${status.aiModel})`
                : "Add GEMINI_API_KEY in .env.local to enable auto AI visual search"}
            </span>
          </label>

          {uploading && (
            <div className="space-y-1">
              <div className="h-2 rounded-full bg-[var(--surface-muted)] overflow-hidden">
                <div
                  className="h-full bg-[var(--accent)] transition-all duration-200"
                  style={{ width: `${progress}%` }}
                />
              </div>
              <p className="text-xs text-[var(--text-muted)]">
                Uploading & indexing… {progress}%
              </p>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-xs text-red-600 dark:text-red-400 whitespace-pre-wrap">
              {error}
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-[var(--border)] flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 h-9 rounded-xl border border-[var(--border)] text-xs font-medium hover:bg-[var(--surface-muted)]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={uploading || files.length === 0 || !albumId}
            className="px-4 h-9 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-white text-xs font-medium"
          >
            {uploading ? `Uploading (${progress}%)…` : `Upload ${files.length || ""} item${files.length === 1 ? "" : "s"}`}
          </button>
        </div>
      </form>
    </div>
  );
}
