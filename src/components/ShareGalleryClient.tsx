"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronRight, Folder, Lock, Menu, Star, Upload, X } from "lucide-react";
import clsx from "clsx";
import type {
  AlbumTreeNode,
  AlbumWithStats,
  MediaItemDTO,
  SearchFacets,
} from "@/lib/types";
import { FolderTree } from "./FolderTree";
import { DEFAULT_FILTERS, FilterState, SearchBar } from "./SearchBar";
import { Lightbox } from "./Lightbox";
import { SelfieSearchModal } from "./SelfieSearchModal";
import { UploadModal } from "./UploadModal";

const EMPTY_FACETS: SearchFacets = {
  tags: [],
  people: [],
  cameras: [],
  colors: [],
  mediaTypes: [],
  dates: [],
  subfolders: [],
};

function findTreeNode(nodes: AlbumTreeNode[], id: string | null): AlbumTreeNode | null {
  if (!id) return null;
  for (const n of nodes) {
    if (n.id === id) return n;
    const found = findTreeNode(n.children, id);
    if (found) return found;
  }
  return null;
}

export function ShareGalleryClient({ token }: { token: string }) {
  const [locked, setLocked] = useState(false);
  const [lockedMeta, setLockedMeta] = useState<{ name: string; description: string } | null>(null);
  const [passcode, setPasscode] = useState("");
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [notFoundError, setNotFoundError] = useState<string | null>(null);

  const [rootAlbumId, setRootAlbumId] = useState<string | null>(null);
  const [selectedAlbumId, setSelectedAlbumId] = useState<string | null>(null);
  const [allowDownload, setAllowDownload] = useState(false);
  const [allowUpload, setAllowUpload] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [tree, setTree] = useState<AlbumTreeNode[]>([]);
  const [flatAlbums, setFlatAlbums] = useState<AlbumWithStats[]>([]);
  const [filters, setFilters] = useState<FilterState>(DEFAULT_FILTERS);
  const [items, setItems] = useState<MediaItemDTO[]>([]);
  const [total, setTotal] = useState(0);
  const [facets, setFacets] = useState<SearchFacets>(EMPTY_FACETS);
  const [loading, setLoading] = useState(true);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [selfieOpen, setSelfieOpen] = useState(false);

  const loadShareMeta = useCallback(async () => {
    const res = await fetch(`/api/share/${token}`);
    const data = (await res.json()) as {
      error?: string;
      locked?: boolean;
      allowDownload?: boolean;
      allowUpload?: boolean;
      rootAlbumId?: string;
      tree?: AlbumTreeNode[];
      flat?: AlbumWithStats[];
      album?: { name: string; description: string };
    };
    if (!res.ok) {
      setNotFoundError(data.error || "Shared album unavailable");
      setLoading(false);
      return;
    }
    if (data.locked) {
      setLocked(true);
      setLockedMeta(data.album || null);
      setLoading(false);
      return;
    }
    setLocked(false);
    setAllowDownload(Boolean(data.allowDownload));
    setAllowUpload(Boolean(data.allowUpload));
    setRootAlbumId(data.rootAlbumId || null);
    setSelectedAlbumId((prev) => prev || data.rootAlbumId || null);
    setTree(data.tree || []);
    setFlatAlbums(data.flat || []);
  }, [token]);

  const loadMedia = useCallback(async () => {
    if (!selectedAlbumId || locked || notFoundError) return;
    setLoading(true);
    try {
      const sp = new URLSearchParams();
      sp.set("albumId", selectedAlbumId);
      sp.set("includeSubfolders", String(filters.includeSubfolders));
      if (filters.q) sp.set("q", filters.q);
      if (filters.mediaType !== "all") sp.set("mediaType", filters.mediaType);
      if (filters.favorite) sp.set("favorite", "true");
      if (filters.dateFrom) sp.set("dateFrom", filters.dateFrom);
      if (filters.dateTo) sp.set("dateTo", filters.dateTo);
      if (filters.tag) sp.set("tag", filters.tag);
      if (filters.personId) sp.set("personId", filters.personId);
      if (filters.camera) sp.set("camera", filters.camera);
      if (filters.color) sp.set("color", filters.color);
      if (filters.orientation) sp.set("orientation", filters.orientation);
      if (filters.hasLocation) sp.set("hasLocation", "true");
      sp.set("sort", filters.sort);

      const res = await fetch(`/api/share/${token}/search?${sp.toString()}`);
      if (res.ok) {
        const data = (await res.json()) as {
          items: MediaItemDTO[];
          total: number;
          facets: SearchFacets;
        };
        setItems(data.items);
        setTotal(data.total);
        setFacets(data.facets);
      }
    } finally {
      setLoading(false);
    }
  }, [token, selectedAlbumId, filters, locked, notFoundError]);

  useEffect(() => {
    loadShareMeta();
  }, [loadShareMeta]);

  useEffect(() => {
    const t = setTimeout(() => {
      loadMedia();
    }, filters.q ? 200 : 0);
    return () => clearTimeout(t);
  }, [loadMedia, filters.q]);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setUnlockError(null);
    const res = await fetch(`/api/share/${token}/unlock`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ passcode }),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      setUnlockError(data.error || "Incorrect passcode");
      return;
    }
    setPasscode("");
    await loadShareMeta();
  };

  const activeNode = useMemo(
    () => findTreeNode(tree, selectedAlbumId),
    [tree, selectedAlbumId]
  );
  const activeAlbum = useMemo(
    () => flatAlbums.find((a) => a.id === selectedAlbumId) || null,
    [flatAlbums, selectedAlbumId]
  );

  if (notFoundError) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-[var(--bg)]">
        <div className="max-w-sm text-center space-y-2">
          <h1 className="font-serif text-2xl">Album Unavailable</h1>
          <p className="text-sm text-[var(--text-muted)]">{notFoundError}</p>
        </div>
      </div>
    );
  }

  if (locked) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-[var(--bg)]">
        <form
          onSubmit={handleUnlock}
          className="w-full max-w-sm rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-4 shadow-sm"
        >
          <div className="w-10 h-10 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center">
            <Lock className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-serif text-2xl">{lockedMeta?.name || "Protected Album"}</h1>
            {lockedMeta?.description && (
              <p className="text-xs text-[var(--text-muted)] mt-1">{lockedMeta.description}</p>
            )}
          </div>
          <input
            type="password"
            value={passcode}
            onChange={(e) => setPasscode(e.target.value)}
            placeholder="Enter guest passcode"
            className="w-full h-10 px-3 rounded-xl border border-[var(--border)] bg-[var(--bg)] text-sm"
            required
          />
          {unlockError && <p className="text-xs text-red-600">{unlockError}</p>}
          <button
            type="submit"
            className="w-full h-10 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-medium"
          >
            Unlock Gallery
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex bg-[var(--bg)] text-[var(--text)]">
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside
        className={clsx(
          "fixed lg:sticky top-0 left-0 z-40 h-screen w-64 shrink-0 border-r border-[var(--border)] bg-[var(--surface)] flex flex-col transition-transform duration-200",
          sidebarOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        )}
      >
        <div className="h-15 px-4 border-b border-[var(--border)] flex items-center justify-between">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-7 h-7 rounded-lg bg-[var(--accent)] text-white flex items-center justify-center font-serif">
              A
            </span>
            <span className="font-serif text-base truncate">{tree[0]?.name || "Shared Album"}</span>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1.5 rounded-lg hover:bg-[var(--surface-muted)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-2.5 py-3">
          <FolderTree
            tree={tree}
            selectedAlbumId={selectedAlbumId}
            favoritesOnly={filters.favorite}
            readOnly
            onSelectFavorites={() => {
              setFilters((f) => ({ ...f, favorite: !f.favorite }));
              setSidebarOpen(false);
            }}
            onSelectAlbum={(id) => {
              setSelectedAlbumId(id);
              setFilters((f) => ({ ...f, favorite: false }));
              setSidebarOpen(false);
            }}
          />
        </div>
      </aside>

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 h-15 px-4 lg:px-6 border-b border-[var(--border)] bg-[var(--bg)]/90 backdrop-blur-md flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg hover:bg-[var(--surface-muted)]"
            >
              <Menu className="w-5 h-5" />
            </button>

            <nav className="flex items-center gap-1 text-sm min-w-0 overflow-x-auto">
              {activeAlbum?.path.map((seg, i, arr) => (
                <React.Fragment key={seg.id}>
                  {i > 0 && <ChevronRight className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />}
                  <button
                    type="button"
                    onClick={() => setSelectedAlbumId(seg.id)}
                    className={clsx(
                      "truncate max-w-[180px] hover:text-[var(--accent)]",
                      i === arr.length - 1 ? "font-semibold" : "text-[var(--text-muted)]"
                    )}
                  >
                    {seg.name}
                  </button>
                </React.Fragment>
              ))}
            </nav>
          </div>

          {allowUpload && (
            <button
              type="button"
              onClick={() => setUploadOpen(true)}
              className="h-9 px-3.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-medium inline-flex items-center gap-1.5 shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Contribute Photos</span>
            </button>
          )}
        </header>

        <main className="flex-1 px-4 lg:px-6 py-5 max-w-[1500px] w-full mx-auto space-y-6">
          {activeAlbum && (
            <div className="space-y-1">
              <h1 className="font-serif text-3xl tracking-tight">{activeAlbum.name}</h1>
              {activeAlbum.description && (
                <p className="text-sm text-[var(--text-muted)] max-w-2xl">
                  {activeAlbum.description}
                </p>
              )}
              <p className="text-xs text-[var(--text-muted)]">
                {activeAlbum.totalMediaCount} item{activeAlbum.totalMediaCount === 1 ? "" : "s"}
                {activeAlbum.eventDate && ` · ${activeAlbum.eventDate}`}
              </p>
            </div>
          )}

          <SearchBar
            filters={filters}
            facets={facets}
            totalResults={total}
            hasActiveAlbum={Boolean(rootAlbumId)}
            onChange={setFilters}
            onOpenSelfieSearch={() => setSelfieOpen(true)}
          />

          {activeNode && activeNode.children.length > 0 && !filters.q && !filters.tag && !filters.personId && (
            <section className="space-y-2.5">
              <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Subfolders
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5">
                {activeNode.children.map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => setSelectedAlbumId(sub.id)}
                    className="group rounded-2xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden text-left hover:border-[var(--accent)]/60 transition-all"
                  >
                    <div className="aspect-[16/10] bg-[var(--surface-muted)] relative overflow-hidden">
                      {sub.coverUrl ? (
                        <img
                          src={sub.coverUrl}
                          alt={sub.name}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center">
                          <Folder className="w-7 h-7 text-[var(--text-muted)]/50" />
                        </div>
                      )}
                    </div>
                    <div className="p-3">
                      <div className="font-medium text-sm truncate">{sub.name}</div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        {sub.totalMediaCount} item{sub.totalMediaCount === 1 ? "" : "s"}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {loading ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
              {Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className="aspect-[4/3] rounded-xl bg-[var(--surface-muted)] animate-pulse"
                />
              ))}
            </div>
          ) : items.length > 0 ? (
            <div className="masonry-grid columns-1 sm:columns-2 md:columns-3 xl:columns-4">
              {items.map((item, idx) => (
                <div
                  key={item.id}
                  onClick={() => setLightboxIndex(idx)}
                  className="masonry-item group relative rounded-xl overflow-hidden bg-[var(--surface-muted)] cursor-pointer"
                >
                  <img
                    src={item.thumbUrl}
                    alt={item.caption || item.originalFilename}
                    loading="lazy"
                    className="w-full h-auto block"
                  />
                  {item.favorite && (
                    <span className="absolute top-2.5 right-2.5 p-1 rounded-full bg-black/45">
                      <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                    </span>
                  )}
                  <div className="absolute inset-x-0 bottom-0 p-2.5 bg-gradient-to-t from-black/70 to-transparent opacity-0 group-hover:opacity-100 transition-opacity text-white">
                    <div className="text-xs font-medium truncate">
                      {item.caption || item.originalFilename}
                    </div>
                    <div className="text-[10px] text-white/75 truncate">{item.albumName}</div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-[var(--text-muted)] text-center py-12">
              No matching photos found in this shared event.
            </p>
          )}
        </main>
      </div>

      {lightboxIndex !== null && (
        <Lightbox
          items={items}
          activeIndex={lightboxIndex}
          readOnly
          allowDownload={allowDownload}
          onClose={() => setLightboxIndex(null)}
          onNavigate={setLightboxIndex}
          onFilterByTag={(tag) => setFilters((f) => ({ ...f, tag }))}
          onFilterByPerson={(personId) => setFilters((f) => ({ ...f, personId }))}
          onFilterByAlbum={(albumId) => setSelectedAlbumId(albumId)}
        />
      )}

      {selfieOpen && (
        <SelfieSearchModal
          people={facets.people}
          onClose={() => setSelfieOpen(false)}
          onSelectPerson={(personId) => setFilters((f) => ({ ...f, personId }))}
        />
      )}

      {uploadOpen && allowUpload && (
        <UploadModal
          albums={flatAlbums}
          defaultAlbumId={selectedAlbumId || rootAlbumId}
          status={null}
          uploadEndpoint={`/api/share/${token}/upload`}
          onClose={() => setUploadOpen(false)}
          onUploaded={async (targetAlbumId) => {
            setSelectedAlbumId(targetAlbumId);
            await loadShareMeta();
            await loadMedia();
          }}
        />
      )}
    </div>
  );
}
