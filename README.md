# AlbumTree

**Open-source Google Photos wrapper with infinite nested sub-albums, guest share links, and Google-Photos-grade event search.**

Upload your event photos *through* AlbumTree so the actual media files live in your **Google Photos** account (using post-March-2025 `appcreateddata` scopes), while AlbumTree stores the things Google Photos doesn't support:

- **Infinite nested albums & subfolders** (`Wedding → Day 2 → Reception → Dinner & Toasts / Dance Floor`)
- **Guest share links (`/s/<token>`)** — viewers browse subfolders and search freely **without a Google account** (with optional passcode, expiration date, and download toggle)
- **Google-Photos-grade search inside big events**:
  - Full-text search (SQLite **FTS5**) across filenames, captions, manual tags, AI descriptions, visible text (**OCR**), people names, camera models, venues, and nested folder paths
  - Power query syntax: `person:Meera`, `tag:cake`, `camera:Sony`, `color:blue`, `type:video`, `fav:true`, `after:2026-12-01`, `before:2026-12-31`, `ext:jpg`, `has:location`, `has:faces`
  - Facet filters: include/exclude subfolders, date range, dominant color swatches, people avatars, camera/lens, orientation, media type, favorites
  - Optional **Google Gemini Vision + Embedding** integration (`GEMINI_API_KEY`) for automatic photo descriptions, 10–20 object/scene tags, OCR text extraction, and semantic vector search
  - **People tagging & face-vector matching API** (`POST /api/search/face`) for "Find My Photos"
- **Instant Demo / Local Mode**: Clone and run with zero API keys to explore the full app with one-click sample event generation (*Meera & Arjun Wedding*).

---

## Why Upload Through AlbumTree? (Google Photos API 2025+ Note)

On **March 31, 2025**, Google permanently deprecated broad Google Photos Library API read/share scopes (`photoslibrary.readonly`, `photoslibrary`, and `photoslibrary.sharing`). Third-party apps can no longer automatically read photos uploaded directly into the Google Photos app.

AlbumTree is designed specifically for the surviving official API model:

1. Requests only the valid scopes:
   - `https://www.googleapis.com/auth/photoslibrary.appendonly`
   - `https://www.googleapis.com/auth/photoslibrary.readonly.appcreateddata`
   - `https://www.googleapis.com/auth/photoslibrary.edit.appcreateddata`
2. Stores every permanent `google_media_item_id` (never hardcodes expiring `baseUrl`s).
3. Refreshes expiring Google Photos `baseUrl`s server-side (proactively every 40 min via batched `mediaItems:batchGet` calls, up to 50 items per request) and proxies images to your browser and guest share links — so guests never need OAuth or hit broken URLs.

---

## Architecture

```text
Browser (Owner Studio / Guest Share View /s/[token])
        │
        ▼
Next.js App Router (API + UI, TypeScript)
  ├── SQLite (built-in node:sqlite + FTS5)  ── Nested albums, EXIF, tags, people, AI vectors, share tokens
  ├── Local Thumbnail Cache (sharp → WebP)  ── Fast masonry grids
  ├── Encrypted OAuth Token Store (AES-256) ── Server-side Google Photos baseUrl refresh & proxy
  ├── Google Photos Library API             ── Media storage (appcreateddata)
  └── Optional Google Gemini API            ── Auto captions, tags, OCR & semantic embeddings
```

---

## Quick Start

### Option A: Windows 1-Click Installer (No Terminal Needed)
1. Click **Code → Download ZIP** on GitHub and unzip the folder anywhere on your Windows PC.
2. Double-click **`AlbumTree.bat`**.
3. A Windows setup dialog opens:
   - Automatically checks/installs **Node.js 22 LTS** if missing (via `winget`).
   - Optionally paste your **Google OAuth Client ID & Client Secret** (and optional Gemini API key) right in the dialog — or leave blank to configure inside **Settings** later.
   - Installs dependencies, builds the app, optionally creates a Desktop shortcut, starts the server, and **opens your browser straight to Google Sign-In** (if Google OAuth keys were provided) or the AlbumTree studio.

### Option B: Developer / CLI Start

**Requirements:** Node.js **22.13+** (Node 24 recommended — uses built-in `node:sqlite`, zero native SQLite compilation).

```bash
git clone <your-repo-url> albumtree
cd albumtree
npm install
cp .env.example .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) and click **Load Sample Wedding Event** to explore nested sub-albums, power search, people filters, the lightbox, and guest sharing immediately.

---

## Connect Real Google Photos Storage

1. Open [Google Cloud Console](https://console.cloud.google.com/) and create (or select) a project.
2. Enable **Photos Library API** under *APIs & Services → Library*.
3. Configure the **OAuth consent screen**:
   - User Type: External (Testing mode is fine for personal/event use).
   - Add your Google email under **Test users**.
4. Create **Credentials → OAuth client ID → Web application**:
   - Authorized redirect URI: `http://localhost:3000/api/auth/google/callback` (replace with your production domain when deployed).
5. Add your credentials to `.env.local`:
   ```env
   APP_URL=http://localhost:3000
   APP_SECRET=<generate-with-crypto-randomBytes-32>
   GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
   GOOGLE_CLIENT_SECRET=your-client-secret
   GOOGLE_REDIRECT_URI=http://localhost:3000/api/auth/google/callback
   ```
6. Restart `npm run dev`, open **Settings** inside AlbumTree, and click **Connect Google Photos**.

From then on, every upload through AlbumTree is stored directly inside your Google Photos account under an `AlbumTree · <Event Name>` album, while nested subfolders, tags, captions, people, and guest share links are managed by AlbumTree.

---

## Enable AI Visual Search & OCR (Optional)

Add a Gemini API key (free tier available at [Google AI Studio](https://aistudio.google.com/apikey)):

```env
GEMINI_API_KEY=your-gemini-api-key
GEMINI_VISION_MODEL=gemini-2.5-flash
GEMINI_EMBEDDING_MODEL=text-embedding-004
```

Every newly uploaded photo is automatically analyzed for:
- Rich natural-language **caption/description**
- 10–20 **object, clothing, mood, and scene tags**
- **Visible text (OCR)** on signs, banners, menus, and shirts
- **Vector embeddings** for semantic similarity search

You can also click **AI Index** on any album to analyze previously uploaded photos in batches.

---

## Power Search Syntax

Combine free text with filter tokens right inside the search bar:

| Token | Example | Matches |
| :--- | :--- | :--- |
| `person:` / `who:` | `person:Meera` | Photos tagged with a person |
| `tag:` | `tag:cake` | Specific manual or AI tag |
| `camera:` | `camera:Sony` | Camera make, model, or lens |
| `color:` | `color:blue` | Dominant color family |
| `type:` | `type:video` | `photo` or `video` |
| `fav:` | `fav:true` | Starred favorites |
| `after:` / `before:` | `after:2026-12-19` | Capture date range |
| `ext:` | `ext:jpg` | File extension |
| `has:` | `has:location` / `has:faces` | Items with GPS/venue or tagged faces |

Example: `person:Meera cake color:red after:2026-12-18`

---

## Key API Endpoints

- `GET /api/status` — Active storage provider, Google/AI config, library counts
- `GET /api/albums` & `POST /api/albums` — Nested folder tree & creation
- `PATCH /api/albums/[id]` & `DELETE /api/albums/[id]` — Rename, move, share settings, delete subtree
- `POST /api/media/upload` — Multipart upload → EXIF + thumbnail → Google Photos / local → optional AI
- `GET /api/media/[id]/file?size=thumb|preview|full&download=1` — Cached thumbnail / refreshing Google Photos proxy
- `GET /api/search` — Combined FTS5 + metadata + semantic vector search + facet counts
- `POST /api/search/face` — Euclidean distance matching against stored face descriptor vectors
- `GET /api/share/[token]` / `POST /api/share/[token]/unlock` / `GET /api/share/[token]/search` — Strictly scoped guest viewer endpoints

---

## Security Notes

- OAuth access/refresh tokens are encrypted at rest with **AES-256-GCM** using `APP_SECRET`.
- Guest share passcodes are hashed with **scrypt** and verified with `crypto.timingSafeEqual`.
- Guest media endpoints (`/api/share/[token]/media/[id]/file`) strictly verify the requested photo belongs to the shared folder's subtree and enforce `shareAllowDownload`.
- Set `OWNER_PASSWORD` in `.env.local` before hosting publicly so only you can access the admin studio while guests keep using `/s/<token>`.
- `.env.local` and `data/` (your SQLite database & tokens) are excluded in `.gitignore`.

---

## License

MIT — see [LICENSE](LICENSE).
