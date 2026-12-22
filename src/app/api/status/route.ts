import { NextResponse } from "next/server";
import {
  getConfiguredStorageMode,
  getGeminiVisionModel,
  isGeminiConfigured,
  isGoogleOAuthConfigured,
} from "@/lib/config";
import { isOwnerAuthRequired } from "@/lib/auth";
import { getDb } from "@/lib/db";
import {
  getConnectedGoogleAccount,
  resolveActiveStorageProvider,
} from "@/lib/google-photos";
import type { ConnectionStatus } from "@/lib/types";

export async function GET() {
  const db = getDb();
  const account = getConnectedGoogleAccount();

  const totalAlbums = Number(
    (db.prepare("SELECT COUNT(*) as c FROM albums").get() as { c: number }).c
  );
  const totalMedia = Number(
    (db.prepare("SELECT COUNT(*) as c FROM media_items").get() as { c: number }).c
  );
  const totalPeople = Number(
    (db.prepare("SELECT COUNT(*) as c FROM people").get() as { c: number }).c
  );
  const totalTags = Number(
    (db.prepare("SELECT COUNT(*) as c FROM tags").get() as { c: number }).c
  );
  const aiAnalyzedCount = Number(
    (
      db
        .prepare("SELECT COUNT(*) as c FROM media_items WHERE ai_analyzed_at IS NOT NULL")
        .get() as { c: number }
    ).c
  );

  const status: ConnectionStatus = {
    storageMode: getConfiguredStorageMode(),
    activeProvider: resolveActiveStorageProvider(),
    googleConfigured: isGoogleOAuthConfigured(),
    googleConnected: Boolean(account),
    googleEmail: account?.email ?? null,
    googleName: account?.name ?? null,
    googlePicture: account?.picture ?? null,
    googleScopes: account ? account.scopes.split(/\s+/).filter(Boolean) : [],
    rootAlbumTitle: account?.root_album_title ?? null,
    aiConfigured: isGeminiConfigured(),
    aiModel: getGeminiVisionModel(),
    ownerAuthEnabled: isOwnerAuthRequired(),
    totalAlbums,
    totalMedia,
    totalPeople,
    totalTags,
    aiAnalyzedCount,
  };

  return NextResponse.json(status);
}
