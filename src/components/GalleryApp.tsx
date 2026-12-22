"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  ChevronRight,
  Cloud,
  Folder,
  FolderPlus,
  HardDrive,
  Menu,
  Pencil,
  Settings,
  Share2,
  Sparkles,
  Star,
  Tag,
  Trash2,
  Upload,
  Wand2,
  X,
} from "lucide-react";
import clsx from "clsx";
import type {
  AlbumTreeNode,
  AlbumWithStats,
  ConnectionStatus,
  MediaItemDTO,
  SearchFacets,
} from "@/lib/types";
import { FolderTree } from "./FolderTree";
import { DEFAULT_FILTERS, FilterState, SearchBar } from "./SearchBar";
import { Lightbox } from "./Lightbox";
import { UploadModal } from "./UploadModal";
import { ShareModal } from "./ShareModal";
import { SettingsModal } from "./SettingsModal";
import { AlbumModal } from "./AlbumModal";
import { SelfieSearchModal } from "./SelfieSearchModal";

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

export function GalleryApp() {
  const [status, setStatus] = useState<ConnectionStatus | null>(null);
  const [tree, setTree] = useState<AlbumTreeNode[]>([]);
  const [flatAlbums, setFlatAlbums] = useState<AlbumWithStats[]>([]);
  const [selectedAlbumId, setSelectedAlbumId] = useState<string | null>(null);
  const [filters, setFilters] = useState<FilterState>(DEFAULT_FILTERS);
  const [items, setItems] = useState<MediaItemDTO[]>([]);
  const [total, setTotal] = useState(0);
  const [facets, setFacets] = useState<SearchFacets>(EMPTY_FACETS);
  const [semanticActive, setSemanticActive] = useState(false);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const [ownerLocked, setOwnerLocked] = useState(false);
  const [ownerPassword, setOwnerPassword] = useState("");
  const [ownerError, setOwnerError] = useState<string | null>(null);
  const [guestCodeInput, setGuestCodeInput] = useState("");

  // Selection mode for bulk actions
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkMoveTarget, setBulkMoveTarget] = useState("");
  const [bulkTagInput, setBulkTagInput] = useState("");

  // Modals
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [selfieOpen, setSelfieOpen] = useState(false);
  const [albumModal, setAlbumModal] = useState<{
    mode: "create" | "edit";
    parentId?: string | null;
    album?: AlbumWithStats | null;
  } | null>(null);

  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3200);
  }, []);

  useEffect(() => {
    const saved = typeof window !== "undefined" ? localStorage.getItem("albumtree_dark") : null;
    if (saved === "1") {
      setDarkMode(true);
      document.documentElement.classList.add("dark");
    }
  }, []);

  const toggleDark = () => {
    setDarkMode((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle("dark", next);
      localStorage.setItem("albumtree_dark", next ? "1" : "0");
      return next;
    });
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    if (sp.get("google") === "connected") {
      showToast("Google Photos connected! New uploads will be saved to your Google Photos account.");
      window.history.replaceState({}, "", "/");
    } else if (sp.get("google") === "error") {
      showToast(`Google OAuth error: ${sp.get("message") || "Unknown error"}`);
      window.history.replaceState({}, "", "/");
    }
  }, [showToast]);

  const loadMeta = useCallback(async () => {
    const [statusRes, albumsRes] = await Promise.all([
      fetch("/api/status"),
      fetch("/api/albums"),
    ]);
    if (statusRes.ok) setStatus(await statusRes.json());
    if (albumsRes.status === 401) {
      setOwnerLocked(true);
      setLoading(false);
      return;
    }
    setOwnerLocked(false);
    if (albumsRes.ok) {
      const data = (await albumsRes.json()) as {
        tree: AlbumTreeNode[];
        flat: AlbumWithStats[];
      };
      setTree(data.tree);
      setFlatAlbums(data.flat);
    }
  }, []);

  const loadMedia = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams();
      if (filters.q) sp.set("q", filters.q);
      if (selectedAlbumId) sp.set("albumId", selectedAlbumId);
      sp.set("includeSubfolders", String(filters.includeSubfolders));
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

      const res = await fetch(`/api/search?${sp.toString()}`);
      if (res.ok) {
        const data = (await res.json()) as {
          items: MediaItemDTO[];
          total: number;
          facets: SearchFacets;
          parsedQuery: { semanticActive: boolean };
        };
        setItems(data.items);
        setTotal(data.total);
        setFacets(data.facets);
        setSemanticActive(data.parsedQuery.semanticActive);
      }
    } finally {
      setLoading(false);
    }
  }, [filters, selectedAlbumId]);

  useEffect(() => {
    loadMeta();
  }, [loadMeta]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadMedia();
    }, filters.q ? 220 : 0);
    return () => clearTimeout(timer);
  }, [loadMedia, filters.q]);

  const activeNode = useMemo(
    () => findTreeNode(tree, selectedAlbumId),
    [tree, selectedAlbumId]
  );
  const activeAlbum = useMemo(
    () => flatAlbums.find((a) => a.id === selectedAlbumId) || null,
    [flatAlbums, selectedAlbumId]
  );
  const visibleSubfolders = activeNode ? activeNode.children : selectedAlbumId === null ? tree : [];

  const handleSeedDemo = async () => {
    setSeeding(true);
    try {
      const res = await fetch("/api/demo/seed", { method: "POST" });
      const data = (await res.json()) as {
        rootAlbumId?: string;
        photosCreated?: number;
        albumsCreated?: number;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Failed to load demo");
      await loadMeta();
      if (data.rootAlbumId) setSelectedAlbumId(data.rootAlbumId);
      setFilters(DEFAULT_FILTERS);
      showToast(
        `Loaded sample event (${data.albumsCreated} nested folders, ${data.photosCreated} photos)!`
      );
    } finally {
      setSeeding(false);
    }
  };

  const handleDeleteAlbum = async () => {
    if (!activeAlbum) return;
    const msg =
      activeAlbum.childCount > 0 || activeAlbum.totalMediaCount > 0
        ? `Delete "${activeAlbum.name}" along with its ${activeAlbum.childCount} subfolder(s) and ${activeAlbum.totalMediaCount} item(s)?`
        : `Delete empty folder "${activeAlbum.name}"?`;
    if (!confirm(msg)) return;
    const res = await fetch(`/api/albums/${activeAlbum.id}`, { method: "DELETE" });
    if (res.ok) {
      setSelectedAlbumId(activeAlbum.parentId);
      await loadMeta();
      await loadMedia();
      showToast(`Deleted "${activeAlbum.name}".`);
    }
  };

  const handleBulkAction = async (
    action: "move" | "delete" | "favorite" | "unfavorite" | "addTags",
    extra?: { targetAlbumId?: string; tags?: string[] }
  ) => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    if (action === "delete" && !confirm(`Delete ${ids.length} selected item(s)?`)) return;

    const res = await fetch("/api/media/bulk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, mediaIds: ids, ...extra }),
    });
    if (res.ok) {
      setSelectedIds(new Set());
      setBulkTagInput("");
      await loadMeta();
      await loadMedia();
      showToast(`Updated ${ids.length} item(s).`);
    }
  };

  const toggleSelect = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSetCover = async (albumId: string, mediaId: string) => {
    const res = await fetch(`/api/albums/${albumId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ coverMediaId: mediaId }),
    });
    if (res.ok) {
      await loadMeta();
      showToast("Updated album cover photo.");
    }
  };

  const handleAnalyzeActiveAlbum = async () => {
    const target = selectedAlbumId || "all";
    showToast("Analyzing unindexed photos with Gemini AI…");
    const res = await fetch(`/api/albums/${target}/analyze`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ limit: 20 }),
    });
    const data = (await res.json()) as { analyzed?: number; queued?: number; error?: string };
    if (!res.ok) showToast(data.error || "AI analysis failed");
    else {
      showToast(`AI indexed ${data.analyzed ?? 0} of ${data.queued ?? 0} photos.`);
      await loadMeta();
      await loadMedia();
    }
  };

  if (ownerLocked) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-[var(--bg)]">
        <div className="w-full max-w-md space-y-4">
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-4 shadow-sm">
            <div className="flex items-center gap-2.5">
              <span className="w-9 h-9 rounded-xl bg-[var(--accent)] text-white flex items-center justify-center font-serif text-lg">
                A
              </span>
              <div>
                <h1 className="font-serif text-2xl leading-tight">AlbumTree</h1>
                <p className="text-xs text-[var(--text-muted)]">
                  Nested Google Photos Albums &amp; Event Search
                </p>
              </div>
            </div>

            {/* Guest share link / code jump */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const raw = guestCodeInput.trim();
                if (!raw) return;
                const match = raw.match(/\/s\/([A-Za-z0-9_-]+)/);
                const token = match ? match[1] : raw;
                window.location.href = `/s/${encodeURIComponent(token)}`;
              }}
              className="p-3.5 rounded-xl bg-[var(--bg)] border border-[var(--border)] space-y-2"
            >
              <div className="text-xs font-medium">Visiting an Event Album?</div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={guestCodeInput}
                  onChange={(e) => setGuestCodeInput(e.target.value)}
                  placeholder="Paste share link or code..."
                  className="flex-1 min-w-0 h-9 px-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-xs"
                />
                <button
                  type="submit"
                  className="h-9 px-3.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-medium shrink-0"
                >
                  Open Event
                </button>
              </div>
            </form>

            {/* Owner sign-in */}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setOwnerError(null);
                const res = await fetch("/api/auth/owner", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ action: "login", password: ownerPassword }),
                });
                if (!res.ok) {
                  setOwnerError("Incorrect password");
                  return;
                }
                setOwnerPassword("");
                setOwnerLocked(false);
                await loadMeta();
                await loadMedia();
              }}
              className="space-y-2.5 pt-2 border-t border-[var(--border)]"
            >
              <div className="text-xs font-medium text-[var(--text-muted)]">
                Studio Owner Sign-In
              </div>
              <div className="flex gap-2">
                <input
                  type="password"
                  value={ownerPassword}
                  onChange={(e) => setOwnerPassword(e.target.value)}
                  placeholder="Owner password"
                  className="flex-1 min-w-0 h-9 px-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-xs"
                  required
                />
                <button
                  type="submit"
                  className="h-9 px-3.5 rounded-lg border border-[var(--border)] hover:bg-[var(--surface-muted)] text-xs font-medium shrink-0"
                >
                  Sign In
                </button>
              </div>
              {ownerError && <p className="text-xs text-red-600">{ownerError}</p>}
            </form>
          </div>

          <p className="text-center text-[11px] text-[var(--text-muted)]">
            Want your own private AlbumTree?{" "}
            <a
              href="https://github.com/mrapg/albumtree"
              target="_blank"
              rel="noreferrer"
              className="underline hover:text-[var(--text)]"
            >
              Download for Windows or Deploy on GitHub
            </a>
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex bg-[var(--bg)] text-[var(--text)]">
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={clsx(
          "fixed lg:sticky top-0 left-0 z-40 h-screen w-68 shrink-0 border-r border-[var(--border)] bg-[var(--surface)] flex flex-col transition-transform duration-200",
          sidebarOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        )}
      >
        <div className="h-15 px-4 border-b border-[var(--border)] flex items-center justify-between">
          <button
            type="button"
            onClick={() => {
              setSelectedAlbumId(null);
              setFilters(DEFAULT_FILTERS);
            }}
            className="flex items-center gap-2 text-left"
          >
            <span className="w-7 h-7 rounded-lg bg-[var(--accent)] text-white flex items-center justify-center font-serif text-base font-medium">
              A
            </span>
            <div>
              <div className="font-serif text-[17px] leading-tight tracking-tight">AlbumTree</div>
              <div className="text-[10px] text-[var(--text-muted)] leading-none">
                Nested Google Photos
              </div>
            </div>
          </button>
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
            onSelectAll={() => {
              setSelectedAlbumId(null);
              setFilters((f) => ({ ...f, favorite: false }));
              setSidebarOpen(false);
            }}
            onSelectFavorites={() => {
              setFilters((f) => ({ ...f, favorite: !f.favorite }));
              setSidebarOpen(false);
            }}
            onSelectAlbum={(id) => {
              setSelectedAlbumId(id);
              setFilters((f) => ({ ...f, favorite: false }));
              setSelectedIds(new Set());
              setSidebarOpen(false);
            }}
            onCreateSubfolder={(parentId) =>
              setAlbumModal({ mode: "create", parentId })
            }
          />
        </div>

        {/* Storage status footer */}
        <div className="p-3 border-t border-[var(--border)] space-y-2">
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="w-full px-3 py-2 rounded-xl bg-[var(--surface-muted)] hover:bg-[var(--border)]/60 flex items-center gap-2 text-xs transition-colors text-left"
          >
            {status?.activeProvider === "google-photos" ? (
              <Cloud className="w-4 h-4 text-[var(--accent)] shrink-0" />
            ) : (
              <HardDrive className="w-4 h-4 text-amber-600 shrink-0" />
            )}
            <div className="min-w-0 flex-1">
              <div className="font-medium truncate">
                {status?.activeProvider === "google-photos"
                  ? "Google Photos Live"
                  : "Local Demo Mode"}
              </div>
              <div className="text-[10px] text-[var(--text-muted)] truncate">
                {status?.googleConnected
                  ? status.googleEmail
                  : "Connect Google in Settings"}
              </div>
            </div>
            <Settings className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
          </button>
        </div>
      </aside>

      {/* Main content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top bar */}
        <header className="sticky top-0 z-20 h-15 px-4 lg:px-6 border-b border-[var(--border)] bg-[var(--bg)]/90 backdrop-blur-md flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg hover:bg-[var(--surface-muted)]"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            {/* Breadcrumbs */}
            <nav className="flex items-center gap-1 text-sm min-w-0 overflow-x-auto">
              <button
                type="button"
                onClick={() => setSelectedAlbumId(null)}
                className={clsx(
                  "shrink-0 hover:text-[var(--accent)] transition-colors",
                  selectedAlbumId === null ? "font-semibold" : "text-[var(--text-muted)]"
                )}
              >
                Library
              </button>
              {activeAlbum?.path.map((seg, i, arr) => (
                <React.Fragment key={seg.id}>
                  <ChevronRight className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                  <button
                    type="button"
                    onClick={() => setSelectedAlbumId(seg.id)}
                    className={clsx(
                      "truncate max-w-[160px] hover:text-[var(--accent)]",
                      i === arr.length - 1
                        ? "font-semibold text-[var(--text)]"
                        : "text-[var(--text-muted)]"
                    )}
                  >
                    {seg.name}
                  </button>
                </React.Fragment>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() =>
                setAlbumModal({ mode: "create", parentId: selectedAlbumId })
              }
              className="h-9 px-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] text-xs font-medium inline-flex items-center gap-1.5"
              title="Create subfolder"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">
                {selectedAlbumId ? "New Subfolder" : "New Album"}
              </span>
            </button>

            {activeAlbum && (
              <button
                type="button"
                onClick={() => setShareOpen(true)}
                className="h-9 px-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] text-xs font-medium inline-flex items-center gap-1.5"
              >
                <Share2 className="w-3.5 h-3.5 text-[var(--accent)]" />
                <span className="hidden sm:inline">Share</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setUploadOpen(true)}
              className="h-9 px-3.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-medium inline-flex items-center gap-1.5"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload</span>
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 lg:px-6 py-5 max-w-[1600px] w-full mx-auto space-y-6">
          {/* Active album heading */}
          {activeAlbum && (
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="space-y-1 max-w-2xl">
                <div className="flex items-center gap-2.5">
                  <h1 className="font-serif text-3xl tracking-tight">{activeAlbum.name}</h1>
                  {activeAlbum.isPublic && (
                    <span className="px-2 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] text-[11px] font-medium">
                      Shared
                    </span>
                  )}
                </div>
                {activeAlbum.description && (
                  <p className="text-sm text-[var(--text-muted)]">{activeAlbum.description}</p>
                )}
                <p className="text-xs text-[var(--text-muted)]">
                  {activeAlbum.totalMediaCount} item
                  {activeAlbum.totalMediaCount === 1 ? "" : "s"}
                  {activeAlbum.childCount > 0 &&
                    ` across ${activeAlbum.childCount} subfolder${activeAlbum.childCount === 1 ? "" : "s"}`}
                  {activeAlbum.eventDate && ` · ${activeAlbum.eventDate}`}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {status?.aiConfigured && (
                  <button
                    type="button"
                    onClick={handleAnalyzeActiveAlbum}
                    className="h-8 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] text-xs inline-flex items-center gap-1.5"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[var(--accent)]" /> AI Index
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setAlbumModal({ mode: "edit", album: activeAlbum })}
                  className="h-8 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] text-xs inline-flex items-center gap-1"
                >
                  <Pencil className="w-3 h-3" /> Edit
                </button>
                <button
                  type="button"
                  onClick={handleDeleteAlbum}
                  className="h-8 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] hover:bg-red-500/10 hover:text-red-600 text-xs inline-flex items-center gap-1"
                >
                  <Trash2 className="w-3 h-3" /> Delete
                </button>
              </div>
            </div>
          )}

          {/* Smart Search Bar */}
          <SearchBar
            filters={filters}
            facets={facets}
            semanticActive={semanticActive}
            totalResults={total}
            hasActiveAlbum={Boolean(selectedAlbumId)}
            onChange={setFilters}
            onOpenSelfieSearch={() => setSelfieOpen(true)}
          />

          {/* Nested Subfolder Cards */}
          {visibleSubfolders.length > 0 && !filters.q && !filters.tag && !filters.personId && (
            <section className="space-y-2.5">
              <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                {selectedAlbumId ? "Subfolders" : "Your Events & Albums"}
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3.5">
                {visibleSubfolders.map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => setSelectedAlbumId(sub.id)}
                    className="group rounded-2xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden text-left hover:border-[var(--accent)]/60 hover:shadow-md transition-all"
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
                          <Folder className="w-8 h-8 text-[var(--text-muted)]/50" />
                        </div>
                      )}
                      {sub.childCount > 0 && (
                        <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded-md bg-black/60 backdrop-blur-xs text-white text-[10px] font-medium">
                          {sub.childCount} subfolder{sub.childCount === 1 ? "" : "s"}
                        </span>
                      )}
                    </div>
                    <div className="p-3">
                      <div className="font-medium text-sm truncate">{sub.name}</div>
                      <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                        {sub.totalMediaCount} item{sub.totalMediaCount === 1 ? "" : "s"}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Bulk action bar */}
          {selectedIds.size > 0 && (
            <div className="sticky top-[68px] z-10 p-3 rounded-2xl bg-[var(--text)] text-[var(--bg)] shadow-lg flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 font-medium">
                <span>{selectedIds.size} selected</span>
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="underline opacity-75 hover:opacity-100"
                >
                  Clear
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={bulkMoveTarget}
                  onChange={(e) => setBulkMoveTarget(e.target.value)}
                  className="h-8 px-2 rounded-lg bg-white/15 border border-white/20 text-xs"
                >
                  <option value="" className="text-black">
                    Move to folder…
                  </option>
                  {flatAlbums.map((a) => (
                    <option key={a.id} value={a.id} className="text-black">
                      {a.path.map((p) => p.name).join(" / ")}
                    </option>
                  ))}
                </select>
                {bulkMoveTarget && (
                  <button
                    type="button"
                    onClick={() =>
                      handleBulkAction("move", { targetAlbumId: bulkMoveTarget })
                    }
                    className="h-8 px-2.5 rounded-lg bg-[var(--accent)] text-white font-medium"
                  >
                    Move
                  </button>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const tags = bulkTagInput
                      .split(",")
                      .map((t) => t.trim())
                      .filter(Boolean);
                    if (tags.length > 0) handleBulkAction("addTags", { tags });
                  }}
                  className="flex items-center gap-1"
                >
                  <input
                    value={bulkTagInput}
                    onChange={(e) => setBulkTagInput(e.target.value)}
                    placeholder="Add tag…"
                    className="h-8 w-28 px-2 rounded-lg bg-white/15 border border-white/20 placeholder:text-white/60 text-xs"
                  />
                  <button
                    type="submit"
                    className="h-8 px-2 rounded-lg bg-white/20 hover:bg-white/30"
                    title="Apply tags"
                  >
                    <Tag className="w-3.5 h-3.5" />
                  </button>
                </form>

                <button
                  type="button"
                  onClick={() => handleBulkAction("favorite")}
                  className="h-8 px-2.5 rounded-lg bg-white/15 hover:bg-white/25 inline-flex items-center gap-1"
                >
                  <Star className="w-3.5 h-3.5" /> Favorite
                </button>
                <button
                  type="button"
                  onClick={() => handleBulkAction("delete")}
                  className="h-8 px-2.5 rounded-lg bg-red-600 hover:bg-red-500 text-white inline-flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Delete
                </button>
              </div>
            </div>
          )}

          {/* Photos Masonry Grid */}
          <section className="space-y-3">
            {items.length > 0 && (
              <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                <span>
                  {total} photo{total === 1 ? "" : "s"}
                  {selectedAlbumId && filters.includeSubfolders ? " (including subfolders)" : ""}
                </span>
                {selectedIds.size === 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedIds(new Set(items.map((i) => i.id)))}
                    className="hover:text-[var(--text)] underline-offset-2 hover:underline"
                  >
                    Select all
                  </button>
                )}
              </div>
            )}

            {loading ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
                {Array.from({ length: 8 }).map((_, i) => (
                  <div
                    key={i}
                    className="aspect-[4/3] rounded-xl bg-[var(--surface-muted)] animate-pulse"
                  />
                ))}
              </div>
            ) : items.length > 0 ? (
              <div className="masonry-grid columns-1 sm:columns-2 md:columns-3 xl:columns-4">
                {items.map((item, idx) => {
                  const isSelected = selectedIds.has(item.id);
                  return (
                    <div
                      key={item.id}
                      onClick={() => setLightboxIndex(idx)}
                      className={clsx(
                        "masonry-item group relative rounded-xl overflow-hidden bg-[var(--surface-muted)] cursor-pointer border transition-all",
                        isSelected
                          ? "border-[var(--accent)] ring-2 ring-[var(--accent)]/40"
                          : "border-transparent hover:border-[var(--border)]"
                      )}
                    >
                      <img
                        src={item.thumbUrl}
                        alt={item.caption || item.originalFilename}
                        loading="lazy"
                        className="w-full h-auto block"
                      />

                      {/* Selection checkbox */}
                      <button
                        type="button"
                        onClick={(e) => toggleSelect(item.id, e)}
                        className={clsx(
                          "absolute top-2.5 left-2.5 w-6 h-6 rounded-full flex items-center justify-center border transition-all",
                          isSelected
                            ? "bg-[var(--accent)] border-[var(--accent)] text-white opacity-100"
                            : "bg-black/45 border-white/70 text-transparent opacity-0 group-hover:opacity-100"
                        )}
                        aria-label="Select photo"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>

                      {item.favorite && (
                        <span className="absolute top-2.5 right-2.5 p-1 rounded-full bg-black/45">
                          <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                        </span>
                      )}

                      {/* Hover meta overlay */}
                      <div className="absolute inset-x-0 bottom-0 p-2.5 bg-gradient-to-t from-black/75 via-black/30 to-transparent opacity-0 group-hover:opacity-100 transition-opacity text-white">
                        <div className="text-xs font-medium truncate">
                          {item.caption || item.originalFilename}
                        </div>
                        <div className="text-[10px] text-white/75 flex items-center justify-between gap-2 mt-0.5">
                          <span className="truncate">{item.albumName}</span>
                          {item.people.length > 0 && (
                            <span className="shrink-0">
                              {item.people.map((p) => p.name).join(", ")}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-3xl border border-dashed border-[var(--border)] bg-[var(--surface)] px-6 py-16 text-center max-w-xl mx-auto space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center mx-auto">
                  <Folder className="w-6 h-6" />
                </div>
                {tree.length === 0 ? (
                  <>
                    <h2 className="font-serif text-2xl">Welcome to AlbumTree</h2>
                    <p className="text-sm text-[var(--text-muted)] leading-relaxed">
                      Organize photos with <strong>infinite nested sub-albums</strong>, share guest
                      links with no Google login, and search big events like Google Photos. Try the
                      sample wedding event right now or create your first album.
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                      <button
                        type="button"
                        onClick={handleSeedDemo}
                        disabled={seeding}
                        className="h-10 px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-medium inline-flex items-center gap-2"
                      >
                        <Wand2 className="w-4 h-4" />
                        {seeding ? "Generating sample event…" : "Load Sample Wedding Event"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setAlbumModal({ mode: "create", parentId: null })}
                        className="h-10 px-4 rounded-xl border border-[var(--border)] hover:bg-[var(--surface-muted)] text-xs font-medium inline-flex items-center gap-1.5"
                      >
                        <FolderPlus className="w-4 h-4" /> Create First Album
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <h2 className="font-serif text-xl">No matching photos here</h2>
                    <p className="text-xs text-[var(--text-muted)]">
                      {filters.q || filters.tag || filters.personId
                        ? "Try broadening your search terms or clearing filters."
                        : "Upload photos into this folder or create a subfolder inside it."}
                    </p>
                    <div className="flex justify-center gap-2">
                      {(filters.q || filters.tag || filters.personId) && (
                        <button
                          type="button"
                          onClick={() => setFilters(DEFAULT_FILTERS)}
                          className="h-9 px-3.5 rounded-xl border border-[var(--border)] text-xs font-medium"
                        >
                          Clear Filters
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setUploadOpen(true)}
                        className="h-9 px-3.5 rounded-xl bg-[var(--accent)] text-white text-xs font-medium"
                      >
                        Upload Photos
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
          </section>
        </main>
      </div>

      {/* Modals */}
      {lightboxIndex !== null && (
        <Lightbox
          items={items}
          activeIndex={lightboxIndex}
          allAlbums={flatAlbums}
          onClose={() => setLightboxIndex(null)}
          onNavigate={setLightboxIndex}
          onFilterByTag={(tag) => setFilters((f) => ({ ...f, tag }))}
          onFilterByPerson={(personId) => setFilters((f) => ({ ...f, personId }))}
          onFilterByAlbum={(albumId) => setSelectedAlbumId(albumId)}
          onSetCover={handleSetCover}
          onMediaUpdated={(updated) => {
            setItems((prev) => prev.map((it) => (it.id === updated.id ? updated : it)));
            loadMeta();
          }}
          onMediaDeleted={(id) => {
            setItems((prev) => {
              const next = prev.filter((it) => it.id !== id);
              if (next.length === 0) setLightboxIndex(null);
              else setLightboxIndex((i) => (i !== null ? Math.min(i, next.length - 1) : null));
              return next;
            });
            setTotal((t) => Math.max(0, t - 1));
            loadMeta();
          }}
        />
      )}

      {uploadOpen && (
        <UploadModal
          albums={flatAlbums}
          defaultAlbumId={selectedAlbumId}
          status={status}
          onClose={() => setUploadOpen(false)}
          onUploaded={async (targetAlbumId) => {
            setSelectedAlbumId(targetAlbumId);
            await loadMeta();
            await loadMedia();
            showToast("Upload complete!");
          }}
        />
      )}

      {shareOpen && activeAlbum && (
        <ShareModal
          album={activeAlbum}
          onClose={() => setShareOpen(false)}
          onUpdated={loadMeta}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          status={status}
          darkMode={darkMode}
          onToggleDark={toggleDark}
          onClose={() => setSettingsOpen(false)}
          onRefresh={() => {
            loadMeta();
            loadMedia();
          }}
          onSeedDemo={handleSeedDemo}
        />
      )}

      {albumModal && (
        <AlbumModal
          mode={albumModal.mode}
          allAlbums={flatAlbums}
          defaultParentId={albumModal.parentId}
          album={albumModal.album}
          onClose={() => setAlbumModal(null)}
          onSaved={async (albumId) => {
            await loadMeta();
            setSelectedAlbumId(albumId);
            showToast(albumModal.mode === "edit" ? "Folder updated." : "Folder created.");
          }}
        />
      )}

      {selfieOpen && (
        <SelfieSearchModal
          people={facets.people}
          onClose={() => setSelfieOpen(false)}
          onSelectPerson={(personId) => setFilters((f) => ({ ...f, personId }))}
        />
      )}

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-xl bg-[var(--text)] text-[var(--bg)] text-xs font-medium shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}
