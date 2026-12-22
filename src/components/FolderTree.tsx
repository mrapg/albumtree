"use client";

import React, { useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Folder,
  FolderOpen,
  FolderPlus,
  Globe,
  Images,
  Star,
} from "lucide-react";
import clsx from "clsx";
import type { AlbumTreeNode } from "@/lib/types";

interface FolderTreeProps {
  tree: AlbumTreeNode[];
  selectedAlbumId: string | null;
  favoritesOnly?: boolean;
  readOnly?: boolean;
  onSelectAll?: () => void;
  onSelectFavorites?: () => void;
  onSelectAlbum: (albumId: string) => void;
  onCreateSubfolder?: (parentId: string | null) => void;
}

export function FolderTree({
  tree,
  selectedAlbumId,
  favoritesOnly = false,
  readOnly = false,
  onSelectAll,
  onSelectFavorites,
  onSelectAlbum,
  onCreateSubfolder,
}: FolderTreeProps) {
  const [expanded, setExpanded] = useState<Set<string>>(() => {
    const init = new Set<string>();
    const walk = (nodes: AlbumTreeNode[], depth: number) => {
      for (const n of nodes) {
        if (depth < 2) init.add(n.id);
        if (n.children.length > 0) walk(n.children, depth + 1);
      }
    };
    walk(tree, 0);
    return init;
  });

  const toggle = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const renderNode = (node: AlbumTreeNode, depth: number) => {
    const isExpanded = expanded.has(node.id);
    const hasChildren = node.children.length > 0;
    const isSelected = selectedAlbumId === node.id && !favoritesOnly;

    return (
      <div key={node.id}>
        <div
          onClick={() => onSelectAlbum(node.id)}
          style={{ paddingLeft: `${8 + depth * 14}px` }}
          className={clsx(
            "group flex items-center gap-1.5 pr-2 py-1.5 rounded-lg cursor-pointer text-[13px] transition-colors select-none",
            isSelected
              ? "bg-[var(--accent-soft)] text-[var(--accent)] font-medium"
              : "text-[var(--text)] hover:bg-[var(--surface-muted)]"
          )}
        >
          <button
            type="button"
            onClick={(e) => (hasChildren ? toggle(node.id, e) : undefined)}
            className={clsx(
              "w-4 h-4 flex items-center justify-center shrink-0 rounded hover:bg-black/5",
              !hasChildren && "opacity-0 pointer-events-none"
            )}
            aria-label={isExpanded ? "Collapse folder" : "Expand folder"}
          >
            {isExpanded ? (
              <ChevronDown className="w-3.5 h-3.5" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5" />
            )}
          </button>

          {isSelected || (isExpanded && hasChildren) ? (
            <FolderOpen className="w-4 h-4 shrink-0 text-[var(--accent)]" />
          ) : (
            <Folder className="w-4 h-4 shrink-0 text-[var(--text-muted)]" />
          )}

          <span className="truncate flex-1" title={node.name}>
            {node.name}
          </span>

          {node.isPublic && !readOnly && (
            <Globe
              className="w-3 h-3 shrink-0 text-[var(--accent)] opacity-80"
              aria-label="Shared publicly"
            />
          )}

          <span
            className={clsx(
              "text-[11px] tabular-nums shrink-0",
              isSelected ? "text-[var(--accent)]" : "text-[var(--text-muted)]"
            )}
          >
            {node.totalMediaCount}
          </span>

          {!readOnly && onCreateSubfolder && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setExpanded((prev) => new Set(prev).add(node.id));
                onCreateSubfolder(node.id);
              }}
              className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-black/10 transition-opacity shrink-0"
              title={`Add subfolder inside ${node.name}`}
              aria-label={`Add subfolder inside ${node.name}`}
            >
              <FolderPlus className="w-3.5 h-3.5 text-[var(--text-muted)]" />
            </button>
          )}
        </div>

        {hasChildren && isExpanded && (
          <div className="mt-0.5 space-y-0.5">
            {node.children.map((child) => renderNode(child, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  return (
    <nav className="flex flex-col gap-0.5" aria-label="Albums and folders">
      {!readOnly && onSelectAll && (
        <button
          type="button"
          onClick={onSelectAll}
          className={clsx(
            "flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] transition-colors text-left",
            selectedAlbumId === null && !favoritesOnly
              ? "bg-[var(--accent-soft)] text-[var(--accent)] font-medium"
              : "hover:bg-[var(--surface-muted)] text-[var(--text)]"
          )}
        >
          <Images className="w-4 h-4 shrink-0" />
          <span className="flex-1">All Photos</span>
        </button>
      )}

      {onSelectFavorites && (
        <button
          type="button"
          onClick={onSelectFavorites}
          className={clsx(
            "flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] transition-colors text-left",
            favoritesOnly
              ? "bg-[var(--accent-soft)] text-[var(--accent)] font-medium"
              : "hover:bg-[var(--surface-muted)] text-[var(--text)]"
          )}
        >
          <Star className="w-4 h-4 shrink-0" />
          <span className="flex-1">Favorites</span>
        </button>
      )}

      <div className="flex items-center justify-between px-3 pt-4 pb-1.5">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          {readOnly ? "Sub-Albums" : "Albums & Folders"}
        </span>
        {!readOnly && onCreateSubfolder && (
          <button
            type="button"
            onClick={() => onCreateSubfolder(null)}
            className="p-1 rounded hover:bg-[var(--surface-muted)] text-[var(--text-muted)] hover:text-[var(--text)] transition-colors"
            title="New top-level album"
          >
            <FolderPlus className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {tree.length === 0 ? (
        <p className="px-3 py-3 text-xs text-[var(--text-muted)]">
          No albums yet. Create your first event folder to get started.
        </p>
      ) : (
        <div className="space-y-0.5">{tree.map((node) => renderNode(node, 0))}</div>
      )}
    </nav>
  );
}
