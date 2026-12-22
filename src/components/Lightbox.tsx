"use client";

import React, { useEffect, useState } from "react";
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Download,
  Folder,
  Image as ImageIcon,
  Info,
  MapPin,
  Plus,
  Sparkles,
  Star,
  Tag,
  Trash2,
  UserPlus,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import clsx from "clsx";
import type { AlbumWithStats, MediaItemDTO } from "@/lib/types";

interface LightboxProps {
  items: MediaItemDTO[];
  activeIndex: number;
  readOnly?: boolean;
  allowDownload?: boolean;
  allAlbums?: AlbumWithStats[];
  onClose: () => void;
  onNavigate: (nextIndex: number) => void;
  onFilterByTag?: (tag: string) => void;
  onFilterByPerson?: (personId: string) => void;
  onFilterByAlbum?: (albumId: string) => void;
  onMediaUpdated?: (updated: MediaItemDTO) => void;
  onMediaDeleted?: (id: string) => void;
  onSetCover?: (albumId: string, mediaId: string) => void;
}

export function Lightbox({
  items,
  activeIndex,
  readOnly = false,
  allowDownload = true,
  allAlbums = [],
  onClose,
  onNavigate,
  onFilterByTag,
  onFilterByPerson,
  onFilterByAlbum,
  onMediaUpdated,
  onMediaDeleted,
  onSetCover,
}: LightboxProps) {
  const item = items[activeIndex];
  const [showInfo, setShowInfo] = useState(true);
  const [zoomed, setZoomed] = useState(false);
  const [captionDraft, setCaptionDraft] = useState(item?.caption || "");
  const [locationDraft, setLocationDraft] = useState(item?.exif.locationName || "");
  const [tagInput, setTagInput] = useState("");
  const [personInput, setPersonInput] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setCaptionDraft(item?.caption || "");
    setLocationDraft(item?.exif.locationName || "");
    setZoomed(false);
  }, [item?.id, item?.caption, item?.exif.locationName]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowLeft" && activeIndex > 0) onNavigate(activeIndex - 1);
      else if (e.key === "ArrowRight" && activeIndex < items.length - 1) onNavigate(activeIndex + 1);
      else if (e.key.toLowerCase() === "i") setShowInfo((v) => !v);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeIndex, items.length, onClose, onNavigate]);

  if (!item) return null;

  const patchItem = async (body: Record<string, unknown>) => {
    setSaving(true);
    try {
      const res = await fetch(`/api/media/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (res.ok) {
        const data = (await res.json()) as { item: MediaItemDTO };
        onMediaUpdated?.(data.item);
      }
    } finally {
      setSaving(false);
    }
  };

  const addTag = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = tagInput.trim().toLowerCase().replace(/^#/, "");
    if (!cleaned) return;
    setTagInput("");
    const next = Array.from(new Set([...item.tags, cleaned]));
    await patchItem({ tags: next });
  };

  const removeTag = async (tag: string) => {
    await patchItem({ tags: item.tags.filter((t) => t !== tag) });
  };

  const addPerson = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = personInput.trim();
    if (!name) return;
    setPersonInput("");
    setSaving(true);
    try {
      const res = await fetch(`/api/media/${item.id}/faces`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ personName: name }),
      });
      if (res.ok) {
        const data = (await res.json()) as { item: MediaItemDTO };
        onMediaUpdated?.(data.item);
      }
    } finally {
      setSaving(false);
    }
  };

  const removePerson = async (personId: string) => {
    const res = await fetch(`/api/media/${item.id}/faces?personId=${personId}`, {
      method: "DELETE",
    });
    if (res.ok) {
      const data = (await res.json()) as { item: MediaItemDTO };
      onMediaUpdated?.(data.item);
    }
  };

  const handleDelete = async () => {
    if (!confirm(`Delete "${item.originalFilename}" from AlbumTree?`)) return;
    const res = await fetch(`/api/media/${item.id}`, { method: "DELETE" });
    if (res.ok) {
      onMediaDeleted?.(item.id);
    }
  };

  const formattedDate = item.takenAt
    ? new Date(item.takenAt).toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "Unknown date";

  return (
    <div className="fixed inset-0 z-50 bg-black/95 text-white flex flex-col">
      {/* Top bar */}
      <div className="h-14 px-4 flex items-center justify-between border-b border-white/10 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full hover:bg-white/10"
            aria-label="Close viewer"
          >
            <X className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <div className="text-sm font-medium truncate">{item.originalFilename}</div>
            <div className="text-[11px] text-white/60 truncate">
              {activeIndex + 1} / {items.length} ·{" "}
              {item.albumPath.map((p) => p.name).join(" / ")}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setZoomed((z) => !z)}
            className="p-2 rounded-full hover:bg-white/10"
            title="Toggle zoom"
          >
            {zoomed ? <ZoomOut className="w-4 h-4" /> : <ZoomIn className="w-4 h-4" />}
          </button>
          {!readOnly && (
            <button
              type="button"
              onClick={() => patchItem({ favorite: !item.favorite })}
              className="p-2 rounded-full hover:bg-white/10"
              title="Toggle favorite"
            >
              <Star
                className={clsx(
                  "w-4 h-4",
                  item.favorite ? "fill-amber-400 text-amber-400" : "text-white"
                )}
              />
            </button>
          )}
          {allowDownload && (
            <a
              href={item.downloadUrl}
              download={item.originalFilename}
              className="p-2 rounded-full hover:bg-white/10"
              title="Download original"
            >
              <Download className="w-4 h-4" />
            </a>
          )}
          <button
            type="button"
            onClick={() => setShowInfo((v) => !v)}
            className={clsx(
              "p-2 rounded-full hover:bg-white/10",
              showInfo && "bg-white/15"
            )}
            title="Toggle details (I)"
          >
            <Info className="w-4 h-4" />
          </button>
          {!readOnly && (
            <button
              type="button"
              onClick={handleDelete}
              className="p-2 rounded-full hover:bg-red-500/30 text-red-300"
              title="Delete photo"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Main area */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Media stage */}
        <div className="relative flex-1 flex items-center justify-center p-4 overflow-auto">
          {activeIndex > 0 && (
            <button
              type="button"
              onClick={() => onNavigate(activeIndex - 1)}
              className="absolute left-3 top-1/2 -translate-y-1/2 z-10 w-10 h-10 rounded-full bg-black/50 hover:bg-black/80 flex items-center justify-center"
              aria-label="Previous photo"
            >
              <ChevronLeft className="w-6 h-6" />
            </button>
          )}

          {item.mediaType === "video" ? (
            <video
              src={item.previewUrl}
              controls
              className="max-h-full max-w-full rounded-lg"
            />
          ) : (
            <img
              src={item.previewUrl}
              alt={item.caption || item.originalFilename}
              onClick={() => setZoomed((z) => !z)}
              className={clsx(
                "rounded-lg transition-transform duration-200 select-none",
                zoomed
                  ? "max-w-none max-h-none cursor-zoom-out scale-125"
                  : "max-h-full max-w-full object-contain cursor-zoom-in"
              )}
            />
          )}

          {activeIndex < items.length - 1 && (
            <button
              type="button"
              onClick={() => onNavigate(activeIndex + 1)}
              className="absolute right-3 top-1/2 -translate-y-1/2 z-10 w-10 h-10 rounded-full bg-black/50 hover:bg-black/80 flex items-center justify-center"
              aria-label="Next photo"
            >
              <ChevronRight className="w-6 h-6" />
            </button>
          )}
        </div>

        {/* Info sidebar */}
        {showInfo && (
          <aside className="w-80 shrink-0 border-l border-white/10 bg-[#141619] p-4 overflow-y-auto space-y-5 text-xs">
            {/* Album path & move */}
            <div className="space-y-2">
              <div className="text-[10px] uppercase tracking-wider text-white/50 font-semibold flex items-center gap-1.5">
                <Folder className="w-3 h-3" /> Folder Location
              </div>
              <div className="flex flex-wrap gap-1 items-center text-white/85">
                {item.albumPath.map((seg, i) => (
                  <React.Fragment key={seg.id}>
                    {i > 0 && <span className="text-white/35">/</span>}
                    <button
                      type="button"
                      onClick={() => {
                        onFilterByAlbum?.(seg.id);
                        onClose();
                      }}
                      className="hover:text-teal-300 underline-offset-2 hover:underline"
                    >
                      {seg.name}
                    </button>
                  </React.Fragment>
                ))}
              </div>
              {!readOnly && allAlbums.length > 0 && (
                <select
                  value={item.albumId}
                  onChange={(e) => patchItem({ albumId: e.target.value })}
                  disabled={saving}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-white/5 border border-white/15 text-white text-xs"
                >
                  {allAlbums.map((a) => (
                    <option key={a.id} value={a.id} className="bg-[#141619]">
                      Move to: {a.path.map((p) => p.name).join(" / ")}
                    </option>
                  ))}
                </select>
              )}
              {!readOnly && onSetCover && (
                <button
                  type="button"
                  onClick={() => onSetCover(item.albumId, item.id)}
                  className="text-[11px] text-teal-300 hover:text-teal-200 inline-flex items-center gap-1"
                >
                  <ImageIcon className="w-3 h-3" /> Set as album cover
                </button>
              )}
            </div>

            {/* Caption */}
            <div className="space-y-1.5">
              <div className="text-[10px] uppercase tracking-wider text-white/50 font-semibold">
                Caption
              </div>
              {readOnly ? (
                <p className="text-white/85 leading-relaxed">
                  {item.caption || item.aiDescription || "No caption"}
                </p>
              ) : (
                <textarea
                  value={captionDraft}
                  onChange={(e) => setCaptionDraft(e.target.value)}
                  onBlur={() => {
                    if (captionDraft !== item.caption) patchItem({ caption: captionDraft });
                  }}
                  rows={2}
                  placeholder="Add a searchable caption..."
                  className="w-full px-2.5 py-1.5 rounded-lg bg-white/5 border border-white/15 text-white placeholder:text-white/35 resize-none"
                />
              )}
            </div>

            {/* AI visual description & OCR */}
            {(item.aiDescription || item.aiOcrText || item.aiLabels.length > 0) && (
              <div className="space-y-2 p-3 rounded-xl bg-teal-500/10 border border-teal-400/20">
                <div className="text-[10px] uppercase tracking-wider text-teal-300 font-semibold flex items-center gap-1">
                  <Sparkles className="w-3 h-3" /> AI Search Index
                </div>
                {item.aiDescription && (
                  <p className="text-white/80 leading-relaxed">{item.aiDescription}</p>
                )}
                {item.aiOcrText && (
                  <div className="text-[11px] text-white/70">
                    <span className="text-white/45">Text in image:</span> “{item.aiOcrText}”
                  </div>
                )}
                {item.aiLabels.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {item.aiLabels.slice(0, 12).map((lbl) => (
                      <span
                        key={lbl}
                        className="px-1.5 py-0.5 rounded bg-white/10 text-[10px] text-white/80"
                      >
                        {lbl}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* People */}
            <div className="space-y-2">
              <div className="text-[10px] uppercase tracking-wider text-white/50 font-semibold flex items-center gap-1">
                <UserPlus className="w-3 h-3" /> People
              </div>
              <div className="flex flex-wrap gap-1.5">
                {item.people.map((p) => (
                  <span
                    key={p.id}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/10 text-white"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onFilterByPerson?.(p.id);
                        onClose();
                      }}
                      className="hover:text-teal-300"
                    >
                      {p.name}
                    </button>
                    {!readOnly && (
                      <button
                        type="button"
                        onClick={() => removePerson(p.id)}
                        className="text-white/50 hover:text-white"
                        aria-label={`Remove ${p.name}`}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </span>
                ))}
                {item.people.length === 0 && (
                  <span className="text-white/45">No people tagged yet</span>
                )}
              </div>
              {!readOnly && (
                <form onSubmit={addPerson} className="flex gap-1.5">
                  <input
                    value={personInput}
                    onChange={(e) => setPersonInput(e.target.value)}
                    placeholder="Tag person name..."
                    className="flex-1 min-w-0 px-2 py-1 rounded-lg bg-white/5 border border-white/15 text-white placeholder:text-white/35"
                  />
                  <button
                    type="submit"
                    className="px-2 py-1 rounded-lg bg-teal-600 hover:bg-teal-500 text-white"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </form>
              )}
            </div>

            {/* Tags */}
            <div className="space-y-2">
              <div className="text-[10px] uppercase tracking-wider text-white/50 font-semibold flex items-center gap-1">
                <Tag className="w-3 h-3" /> Tags
              </div>
              <div className="flex flex-wrap gap-1.5">
                {item.tags.map((t) => (
                  <span
                    key={t}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/10 text-white/90"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onFilterByTag?.(t);
                        onClose();
                      }}
                      className="hover:text-teal-300"
                    >
                      #{t}
                    </button>
                    {!readOnly && (
                      <button
                        type="button"
                        onClick={() => removeTag(t)}
                        className="text-white/50 hover:text-white"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </span>
                ))}
              </div>
              {!readOnly && (
                <form onSubmit={addTag} className="flex gap-1.5">
                  <input
                    value={tagInput}
                    onChange={(e) => setTagInput(e.target.value)}
                    placeholder="Add tag..."
                    className="flex-1 min-w-0 px-2 py-1 rounded-lg bg-white/5 border border-white/15 text-white placeholder:text-white/35"
                  />
                  <button
                    type="submit"
                    className="px-2 py-1 rounded-lg bg-teal-600 hover:bg-teal-500 text-white"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </form>
              )}
            </div>

            {/* EXIF & Details */}
            <div className="space-y-2 pt-3 border-t border-white/10">
              <div className="text-[10px] uppercase tracking-wider text-white/50 font-semibold flex items-center gap-1">
                <Camera className="w-3 h-3" /> Details & EXIF
              </div>
              <dl className="space-y-1.5 text-white/75">
                <div className="flex justify-between gap-2">
                  <dt className="text-white/45">Taken</dt>
                  <dd className="text-right">{formattedDate}</dd>
                </div>
                {item.exif.cameraModel && (
                  <div className="flex justify-between gap-2">
                    <dt className="text-white/45">Camera</dt>
                    <dd className="text-right">{item.exif.cameraModel}</dd>
                  </div>
                )}
                {item.exif.lensModel && (
                  <div className="flex justify-between gap-2">
                    <dt className="text-white/45">Lens</dt>
                    <dd className="text-right">{item.exif.lensModel}</dd>
                  </div>
                )}
                {(item.exif.focalLength || item.exif.aperture || item.exif.iso) && (
                  <div className="flex justify-between gap-2">
                    <dt className="text-white/45">Exposure</dt>
                    <dd className="text-right">
                      {[item.exif.focalLength, item.exif.aperture, item.exif.shutterSpeed, item.exif.iso ? `ISO ${item.exif.iso}` : null]
                        .filter(Boolean)
                        .join(" · ")}
                    </dd>
                  </div>
                )}
                {item.width > 0 && (
                  <div className="flex justify-between gap-2">
                    <dt className="text-white/45">Dimensions</dt>
                    <dd>
                      {item.width} × {item.height}
                    </dd>
                  </div>
                )}
                <div className="flex justify-between gap-2">
                  <dt className="text-white/45">Storage</dt>
                  <dd className="capitalize">
                    {item.storageProvider === "google-photos" ? "Google Photos" : "Local Demo"}
                  </dd>
                </div>
                {item.dominantColor && (
                  <div className="flex justify-between items-center gap-2">
                    <dt className="text-white/45">Color</dt>
                    <dd className="inline-flex items-center gap-1.5 capitalize">
                      <span
                        className="w-3 h-3 rounded-full border border-white/25"
                        style={{ backgroundColor: item.dominantColor }}
                      />
                      {item.colorFamily || item.dominantColor}
                    </dd>
                  </div>
                )}
              </dl>

              {/* Location */}
              <div className="pt-1.5 space-y-1">
                <div className="text-white/45 inline-flex items-center gap-1">
                  <MapPin className="w-3 h-3" /> Location
                </div>
                {readOnly ? (
                  <div className="text-white/80">
                    {item.exif.locationName ||
                      (item.exif.gpsLat != null
                        ? `${item.exif.gpsLat.toFixed(4)}, ${item.exif.gpsLng?.toFixed(4)}`
                        : "—")}
                  </div>
                ) : (
                  <input
                    value={locationDraft}
                    onChange={(e) => setLocationDraft(e.target.value)}
                    onBlur={() => {
                      if (locationDraft !== (item.exif.locationName || "")) {
                        patchItem({ locationName: locationDraft || null });
                      }
                    }}
                    placeholder="Add venue or city..."
                    className="w-full px-2 py-1 rounded-lg bg-white/5 border border-white/15 text-white placeholder:text-white/35"
                  />
                )}
              </div>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
