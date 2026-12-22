export type StorageProvider = "google-photos" | "local";
export type MediaType = "photo" | "video";

export interface AlbumRecord {
  id: string;
  parentId: string | null;
  name: string;
  slug: string;
  description: string;
  eventDate: string | null;
  coverMediaId: string | null;
  googleAlbumId: string | null;
  shareToken: string | null;
  isPublic: boolean;
  shareAllowDownload: boolean;
  shareAllowUpload: boolean;
  hasPasscode: boolean;
  shareExpiresAt: string | null;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface AlbumWithStats extends AlbumRecord {
  directMediaCount: number;
  totalMediaCount: number;
  childCount: number;
  coverUrl: string | null;
  path: Array<{ id: string; name: string }>;
}

export interface AlbumTreeNode extends AlbumWithStats {
  children: AlbumTreeNode[];
}

export interface MediaExif {
  cameraMake: string | null;
  cameraModel: string | null;
  lensModel: string | null;
  focalLength: string | null;
  aperture: string | null;
  iso: number | null;
  shutterSpeed: string | null;
  gpsLat: number | null;
  gpsLng: number | null;
  locationName: string | null;
}

export interface PersonSummary {
  id: string;
  name: string;
  avatarMediaId: string | null;
  avatarUrl: string | null;
  mediaCount: number;
  faceCount: number;
}

export interface FaceDetectionRecord {
  id: string;
  mediaId: string;
  personId: string | null;
  personName: string | null;
  boxX: number;
  boxY: number;
  boxW: number;
  boxH: number;
  confidence: number | null;
  hasDescriptor: boolean;
}

export interface MediaItemDTO {
  id: string;
  albumId: string;
  albumName: string;
  albumPath: Array<{ id: string; name: string }>;
  storageProvider: StorageProvider;
  googleMediaItemId: string | null;
  mediaType: MediaType;
  originalFilename: string;
  mimeType: string;
  fileSize: number;
  width: number;
  height: number;
  durationMs: number | null;
  takenAt: string | null;
  timeOfDay: string | null;
  createdAt: string;
  updatedAt: string;
  caption: string;
  aiDescription: string;
  aiLabels: string[];
  aiOcrText: string;
  aiAnalyzedAt: string | null;
  tags: string[];
  people: Array<{ id: string; name: string }>;
  faces: FaceDetectionRecord[];
  favorite: boolean;
  dominantColor: string | null;
  colorFamily: string | null;
  orientation: "landscape" | "portrait" | "square";
  exif: MediaExif;
  thumbUrl: string;
  previewUrl: string;
  downloadUrl: string;
  score?: number;
}

export interface SearchFacets {
  tags: Array<{ value: string; count: number }>;
  people: Array<{ id: string; name: string; count: number; avatarUrl: string | null }>;
  cameras: Array<{ value: string; count: number }>;
  colors: Array<{ value: string; count: number }>;
  mediaTypes: Array<{ value: MediaType; count: number }>;
  dates: Array<{ value: string; count: number }>;
  subfolders: Array<{ id: string; name: string; count: number }>;
}

export interface SearchQueryInput {
  q?: string;
  albumId?: string | null;
  includeSubfolders?: boolean;
  mediaType?: MediaType | "all";
  favorite?: boolean;
  dateFrom?: string | null;
  dateTo?: string | null;
  tag?: string | null;
  tags?: string[];
  personId?: string | null;
  camera?: string | null;
  color?: string | null;
  orientation?: "landscape" | "portrait" | "square" | null;
  hasLocation?: boolean;
  hasFaces?: boolean;
  sort?: "newest" | "oldest" | "taken_desc" | "taken_asc" | "name_asc" | "favorites" | "relevance";
  limit?: number;
  offset?: number;
}

export interface SearchResponse {
  items: MediaItemDTO[];
  total: number;
  facets: SearchFacets;
  parsedQuery: {
    text: string;
    filters: Array<{ key: string; value: string }>;
    semanticActive: boolean;
  };
}

export interface ConnectionStatus {
  storageMode: "auto" | "google-photos" | "local";
  activeProvider: StorageProvider;
  googleConfigured: boolean;
  googleConnected: boolean;
  googleEmail: string | null;
  googleName: string | null;
  googlePicture: string | null;
  googleScopes: string[];
  rootAlbumTitle: string | null;
  aiConfigured: boolean;
  aiModel: string;
  ownerAuthEnabled: boolean;
  totalAlbums: number;
  totalMedia: number;
  totalPeople: number;
  totalTags: number;
  aiAnalyzedCount: number;
}
