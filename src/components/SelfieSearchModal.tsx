"use client";

import React from "react";
import { ScanFace, User, X } from "lucide-react";
import type { SearchFacets } from "@/lib/types";

interface SelfieSearchModalProps {
  people: SearchFacets["people"];
  onClose: () => void;
  onSelectPerson: (personId: string) => void;
}

export function SelfieSearchModal({
  people,
  onClose,
  onSelectPerson,
}: SelfieSearchModalProps) {
  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-[var(--surface)] border border-[var(--border)] shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--border)] flex items-center justify-between">
          <h2 className="text-base font-semibold inline-flex items-center gap-2">
            <ScanFace className="w-4 h-4 text-[var(--accent)]" />
            Find Photos of a Person
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-[var(--surface-muted)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          {people.length > 0 ? (
            <div className="space-y-2.5">
              <p className="text-[var(--text-muted)]">
                Pick anyone tagged in this event to jump straight to every photo they appear in:
              </p>
              <div className="grid grid-cols-2 gap-2 max-h-60 overflow-y-auto">
                {people.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      onSelectPerson(p.id);
                      onClose();
                    }}
                    className="flex items-center gap-2.5 p-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] transition-colors text-left"
                  >
                    {p.avatarUrl ? (
                      <img
                        src={p.avatarUrl}
                        alt={p.name}
                        className="w-9 h-9 rounded-full object-cover shrink-0"
                      />
                    ) : (
                      <span className="w-9 h-9 rounded-full bg-[var(--surface-muted)] flex items-center justify-center shrink-0">
                        <User className="w-4 h-4 text-[var(--text-muted)]" />
                      </span>
                    )}
                    <div className="min-w-0">
                      <div className="font-medium truncate">{p.name}</div>
                      <div className="text-[10px] text-[var(--text-muted)]">
                        {p.count} photo{p.count === 1 ? "" : "s"}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <p className="text-[var(--text-muted)] leading-relaxed">
              No people have been tagged in this folder yet. Open any photo and add names under{" "}
              <strong>People</strong> to enable instant person filtering for event guests.
            </p>
          )}

          <div className="p-3 rounded-xl bg-[var(--surface-muted)] text-[var(--text-muted)] leading-relaxed">
            <strong>Selfie Vector Matching API ready:</strong> This server includes{" "}
            <code>POST /api/search/face</code> for comparing 128-d client-side face embeddings
            (e.g., from <code>face-api.js</code> or <code>InsightFace</code>) without storing
            guest selfies on disk.
          </div>
        </div>
      </div>
    </div>
  );
}
