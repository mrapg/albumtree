"use client";

import React, { useState } from "react";
import { FolderPlus, X } from "lucide-react";
import type { AlbumWithStats } from "@/lib/types";

interface AlbumModalProps {
  mode: "create" | "edit";
  allAlbums: AlbumWithStats[];
  defaultParentId?: string | null;
  album?: AlbumWithStats | null;
  onClose: () => void;
  onSaved: (albumId: string) => void;
}

export function AlbumModal({
  mode,
  allAlbums,
  defaultParentId = null,
  album = null,
  onClose,
  onSaved,
}: AlbumModalProps) {
  const [name, setName] = useState(mode === "edit" ? album?.name || "" : "");
  const [description, setDescription] = useState(
    mode === "edit" ? album?.description || "" : ""
  );
  const [eventDate, setEventDate] = useState(
    mode === "edit" ? album?.eventDate || "" : ""
  );
  const [parentId, setParentId] = useState<string>(
    mode === "edit" ? album?.parentId || "" : defaultParentId || ""
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const validParents = allAlbums.filter((a) => {
    if (mode !== "edit" || !album) return true;
    if (a.id === album.id) return false;
    return !a.path.some((seg) => seg.id === album.id);
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError("Album name is required.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const url = mode === "edit" && album ? `/api/albums/${album.id}` : "/api/albums";
      const method = mode === "edit" ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim(),
          eventDate: eventDate || null,
          parentId: parentId || null,
        }),
      });
      const data = (await res.json()) as { album?: { id: string }; error?: string };
      if (!res.ok || !data.album) {
        setError(data.error || "Could not save album");
        return;
      }
      onSaved(data.album.id);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-2xl bg-[var(--surface)] border border-[var(--border)] shadow-xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-[var(--border)] flex items-center justify-between">
          <h2 className="text-base font-semibold inline-flex items-center gap-2">
            <FolderPlus className="w-4 h-4 text-[var(--accent)]" />
            {mode === "edit" ? "Edit Album / Folder" : "New Album or Subfolder"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-[var(--surface-muted)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3.5 text-xs">
          <label className="block space-y-1">
            <span className="font-medium text-[var(--text-muted)]">Name</span>
            <input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Reception, Dance Floor, Portraits"
              className="w-full h-10 px-3 rounded-xl border border-[var(--border)] bg-[var(--bg)] text-sm"
              required
            />
          </label>

          <label className="block space-y-1">
            <span className="font-medium text-[var(--text-muted)]">
              Parent Folder (leave empty for top-level event)
            </span>
            <select
              value={parentId}
              onChange={(e) => setParentId(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-[var(--border)] bg-[var(--bg)] text-xs"
            >
              <option value="">Top-level (no parent)</option>
              {validParents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.path.map((p) => p.name).join(" / ")}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="font-medium text-[var(--text-muted)]">Event Date (Optional)</span>
            <input
              type="date"
              value={eventDate}
              onChange={(e) => setEventDate(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-[var(--border)] bg-[var(--bg)] text-xs"
            />
          </label>

          <label className="block space-y-1">
            <span className="font-medium text-[var(--text-muted)]">Description (Optional)</span>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              placeholder="Short note shown to guests browsing this album"
              className="w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] text-xs resize-none"
            />
          </label>

          {error && (
            <div className="p-2.5 rounded-xl bg-red-500/10 text-red-600 dark:text-red-400">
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
            disabled={saving}
            className="px-4 h-9 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-white text-xs font-medium"
          >
            {saving ? "Saving…" : mode === "edit" ? "Save Changes" : "Create Folder"}
          </button>
        </div>
      </form>
    </div>
  );
}
