"use client";

import React, { useState } from "react";
import {
  Camera,
  Calendar,
  MapPin,
  ScanFace,
  Search,
  SlidersHorizontal,
  Sparkles,
  Tag,
  User,
  X,
} from "lucide-react";
import clsx from "clsx";
import type { SearchFacets } from "@/lib/types";

export interface FilterState {
  q: string;
  includeSubfolders: boolean;
  mediaType: "all" | "photo" | "video";
  favorite: boolean;
  dateFrom: string;
  dateTo: string;
  tag: string;
  personId: string;
  camera: string;
  color: string;
  orientation: "" | "landscape" | "portrait" | "square";
  hasLocation: boolean;
  sort: "taken_desc" | "taken_asc" | "newest" | "name_asc" | "favorites" | "relevance";
}

export const DEFAULT_FILTERS: FilterState = {
  q: "",
  includeSubfolders: true,
  mediaType: "all",
  favorite: false,
  dateFrom: "",
  dateTo: "",
  tag: "",
  personId: "",
  camera: "",
  color: "",
  orientation: "",
  hasLocation: false,
  sort: "taken_desc",
};

const COLOR_SWATCHES: Array<{ name: string; hex: string }> = [
  { name: "red", hex: "#dc2626" },
  { name: "orange", hex: "#ea580c" },
  { name: "yellow", hex: "#eab308" },
  { name: "green", hex: "#16a34a" },
  { name: "blue", hex: "#2563eb" },
  { name: "purple", hex: "#7c3aed" },
  { name: "pink", hex: "#db2777" },
  { name: "black", hex: "#1f2937" },
  { name: "gray", hex: "#9ca3af" },
  { name: "white", hex: "#f5f5f4" },
];

const QUICK_TOKENS = [
  "person:Meera",
  "tag:cake",
  "color:blue",
  "fav:true",
  "type:video",
  "has:location",
];

interface SearchBarProps {
  filters: FilterState;
  facets: SearchFacets;
  semanticActive?: boolean;
  totalResults: number;
  hasActiveAlbum: boolean;
  onChange: (next: FilterState) => void;
  onOpenSelfieSearch?: () => void;
}

export function SearchBar({
  filters,
  facets,
  semanticActive = false,
  totalResults,
  hasActiveAlbum,
  onChange,
  onOpenSelfieSearch,
}: SearchBarProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);

  const activeFilterCount = [
    filters.mediaType !== "all",
    filters.favorite,
    Boolean(filters.dateFrom),
    Boolean(filters.dateTo),
    Boolean(filters.tag),
    Boolean(filters.personId),
    Boolean(filters.camera),
    Boolean(filters.color),
    Boolean(filters.orientation),
    filters.hasLocation,
  ].filter(Boolean).length;

  const update = (patch: Partial<FilterState>) => onChange({ ...filters, ...patch });

  const clearAll = () =>
    onChange({
      ...DEFAULT_FILTERS,
      includeSubfolders: filters.includeSubfolders,
    });

  const selectedPerson = facets.people.find((p) => p.id === filters.personId);

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={filters.q}
            onChange={(e) => update({ q: e.target.value })}
            placeholder='Search photos, captions, text in images, or try "person:Meera cake"...'
            className="w-full h-10 pl-10 pr-20 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-sm text-[var(--text)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/30 focus:border-[var(--accent)] transition-all"
          />
          <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
            {semanticActive && (
              <span
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-[var(--accent-soft)] text-[var(--accent)]"
                title="Semantic AI vector search active"
              >
                <Sparkles className="w-2.5 h-2.5" /> AI
              </span>
            )}
            {filters.q && (
              <button
                type="button"
                onClick={() => update({ q: "" })}
                className="p-1 rounded-full hover:bg-[var(--surface-muted)] text-[var(--text-muted)]"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {onOpenSelfieSearch && (
          <button
            type="button"
            onClick={onOpenSelfieSearch}
            className="h-10 px-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] text-xs font-medium text-[var(--text)] inline-flex items-center gap-1.5 transition-colors"
            title="Find photos of a specific person"
          >
            <ScanFace className="w-4 h-4 text-[var(--accent)]" />
            <span className="hidden sm:inline">Find Me</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setDrawerOpen((v) => !v)}
          className={clsx(
            "h-10 px-3 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 transition-colors",
            drawerOpen || activeFilterCount > 0
              ? "bg-[var(--accent-soft)] border-[var(--accent)]/40 text-[var(--accent)]"
              : "bg-[var(--surface)] border-[var(--border)] text-[var(--text)] hover:bg-[var(--surface-muted)]"
          )}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span>Filters</span>
          {activeFilterCount > 0 && (
            <span className="px-1.5 py-0.2 rounded-full bg-[var(--accent)] text-white text-[10px]">
              {activeFilterCount}
            </span>
          )}
        </button>

        <select
          value={filters.sort}
          onChange={(e) =>
            update({ sort: e.target.value as FilterState["sort"] })
          }
          className="h-10 px-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
          aria-label="Sort photos"
        >
          <option value="taken_desc">Newest taken</option>
          <option value="taken_asc">Oldest taken</option>
          <option value="newest">Recently added</option>
          <option value="name_asc">Filename A–Z</option>
          <option value="favorites">Favorites first</option>
          <option value="relevance">Best match</option>
        </select>
      </div>

      {/* People avatar chips (Google-Photos-style quick face filter) */}
      {(facets.people.length > 0 || activeFilterCount > 0 || filters.q) && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {hasActiveAlbum && (
            <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-[var(--border)] bg-[var(--surface)] cursor-pointer select-none text-[var(--text-muted)] hover:text-[var(--text)]">
              <input
                type="checkbox"
                checked={filters.includeSubfolders}
                onChange={(e) => update({ includeSubfolders: e.target.checked })}
                className="accent-[var(--accent)]"
              />
              Include subfolders
            </label>
          )}

          {facets.people.slice(0, 8).map((person) => {
            const active = filters.personId === person.id;
            return (
              <button
                key={person.id}
                type="button"
                onClick={() => update({ personId: active ? "" : person.id })}
                className={clsx(
                  "inline-flex items-center gap-1.5 pl-1 pr-2.5 py-0.5 rounded-full border transition-colors",
                  active
                    ? "bg-[var(--accent)] text-white border-[var(--accent)]"
                    : "bg-[var(--surface)] border-[var(--border)] text-[var(--text)] hover:border-[var(--accent)]/50"
                )}
              >
                {person.avatarUrl ? (
                  <img
                    src={person.avatarUrl}
                    alt={person.name}
                    className="w-5 h-5 rounded-full object-cover"
                  />
                ) : (
                  <User className="w-3.5 h-3.5 ml-1" />
                )}
                <span>{person.name}</span>
                <span className={clsx("text-[10px]", active ? "text-white/80" : "text-[var(--text-muted)]")}>
                  {person.count}
                </span>
              </button>
            );
          })}

          {activeFilterCount > 0 || filters.q ? (
            <button
              type="button"
              onClick={clearAll}
              className="px-2 py-1 text-[var(--text-muted)] hover:text-[var(--text)] underline-offset-2 hover:underline"
            >
              Clear all ({totalResults})
            </button>
          ) : null}
        </div>
      )}

      {/* Expandable multi-facet filter drawer */}
      {drawerOpen && (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
            {/* Media Type & Flags */}
            <div className="space-y-2">
              <div className="font-semibold text-[var(--text-muted)] uppercase tracking-wider text-[10px]">
                Type & Flags
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(["all", "photo", "video"] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => update({ mediaType: t })}
                    className={clsx(
                      "px-2.5 py-1 rounded-lg border capitalize",
                      filters.mediaType === t
                        ? "bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)] font-medium"
                        : "border-[var(--border)] hover:bg-[var(--surface-muted)]"
                    )}
                  >
                    {t === "all" ? "All media" : `${t}s`}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => update({ favorite: !filters.favorite })}
                  className={clsx(
                    "px-2.5 py-1 rounded-lg border",
                    filters.favorite
                      ? "bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)] font-medium"
                      : "border-[var(--border)] hover:bg-[var(--surface-muted)]"
                  )}
                >
                  ★ Favorites
                </button>
                <button
                  type="button"
                  onClick={() => update({ hasLocation: !filters.hasLocation })}
                  className={clsx(
                    "px-2.5 py-1 rounded-lg border inline-flex items-center gap-1",
                    filters.hasLocation
                      ? "bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)] font-medium"
                      : "border-[var(--border)] hover:bg-[var(--surface-muted)]"
                  )}
                >
                  <MapPin className="w-3 h-3" /> Location
                </button>
              </div>
            </div>

            {/* Date range */}
            <div className="space-y-2">
              <div className="font-semibold text-[var(--text-muted)] uppercase tracking-wider text-[10px] inline-flex items-center gap-1">
                <Calendar className="w-3 h-3" /> Date Range
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  value={filters.dateFrom}
                  onChange={(e) => update({ dateFrom: e.target.value })}
                  className="flex-1 min-w-0 px-2 py-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-[var(--text)]"
                />
                <span className="text-[var(--text-muted)]">–</span>
                <input
                  type="date"
                  value={filters.dateTo}
                  onChange={(e) => update({ dateTo: e.target.value })}
                  className="flex-1 min-w-0 px-2 py-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-[var(--text)]"
                />
              </div>
              {facets.dates.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {facets.dates.slice(0, 4).map((d) => (
                    <button
                      key={d.value}
                      type="button"
                      onClick={() => update({ dateFrom: d.value, dateTo: d.value })}
                      className="px-1.5 py-0.5 rounded bg-[var(--surface-muted)] text-[10px] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
                    >
                      {d.value} ({d.count})
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Camera & Orientation */}
            <div className="space-y-2">
              <div className="font-semibold text-[var(--text-muted)] uppercase tracking-wider text-[10px] inline-flex items-center gap-1">
                <Camera className="w-3 h-3" /> Camera & Frame
              </div>
              <select
                value={filters.camera}
                onChange={(e) => update({ camera: e.target.value })}
                className="w-full px-2 py-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-[var(--text)]"
              >
                <option value="">Any camera</option>
                {facets.cameras.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.value} ({c.count})
                  </option>
                ))}
              </select>
              <div className="flex gap-1">
                {(["", "landscape", "portrait", "square"] as const).map((o) => (
                  <button
                    key={o || "any"}
                    type="button"
                    onClick={() => update({ orientation: o })}
                    className={clsx(
                      "px-2 py-0.5 rounded border text-[10px] capitalize",
                      filters.orientation === o
                        ? "bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)] font-medium"
                        : "border-[var(--border)] hover:bg-[var(--surface-muted)]"
                    )}
                  >
                    {o || "Any"}
                  </button>
                ))}
              </div>
            </div>

            {/* Dominant Color */}
            <div className="space-y-2">
              <div className="font-semibold text-[var(--text-muted)] uppercase tracking-wider text-[10px]">
                Dominant Color
              </div>
              <div className="flex flex-wrap gap-1.5">
                {COLOR_SWATCHES.map((sw) => {
                  const active = filters.color === sw.name;
                  return (
                    <button
                      key={sw.name}
                      type="button"
                      onClick={() => update({ color: active ? "" : sw.name })}
                      title={sw.name}
                      className={clsx(
                        "w-6 h-6 rounded-full border-2 transition-transform",
                        active ? "scale-110 border-[var(--accent)] ring-2 ring-[var(--accent)]/30" : "border-[var(--border)] hover:scale-105"
                      )}
                      style={{ backgroundColor: sw.hex }}
                      aria-label={`Filter by color ${sw.name}`}
                    />
                  );
                })}
              </div>
            </div>
          </div>

          {/* Tags strip */}
          {facets.tags.length > 0 && (
            <div className="space-y-1.5 pt-2 border-t border-[var(--border)]">
              <div className="font-semibold text-[var(--text-muted)] uppercase tracking-wider text-[10px] inline-flex items-center gap-1">
                <Tag className="w-3 h-3" /> Tags & Labels
              </div>
              <div className="flex flex-wrap gap-1.5">
                {facets.tags.slice(0, 20).map((t) => {
                  const active = filters.tag === t.value;
                  return (
                    <button
                      key={t.value}
                      type="button"
                      onClick={() => update({ tag: active ? "" : t.value })}
                      className={clsx(
                        "px-2 py-0.5 rounded-full text-[11px] border transition-colors",
                        active
                          ? "bg-[var(--accent)] text-white border-[var(--accent)]"
                          : "bg-[var(--bg)] border-[var(--border)] text-[var(--text)] hover:border-[var(--accent)]/50"
                      )}
                    >
                      #{t.value} <span className="opacity-65">{t.count}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Smart token hints */}
          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[var(--border)] text-[11px] text-[var(--text-muted)]">
            <span className="font-medium">Power search syntax:</span>
            {QUICK_TOKENS.map((tok) => (
              <button
                key={tok}
                type="button"
                onClick={() => update({ q: filters.q ? `${filters.q} ${tok}` : tok })}
                className="px-1.5 py-0.5 rounded bg-[var(--surface-muted)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] font-mono text-[10px]"
              >
                {tok}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Selected person banner */}
      {selectedPerson && (
        <div className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] text-xs">
          <span>
            Showing photos featuring <strong>{selectedPerson.name}</strong>
          </span>
          <button
            type="button"
            onClick={() => update({ personId: "" })}
            className="underline hover:opacity-80"
          >
            Clear
          </button>
        </div>
      )}
    </div>
  );
}
