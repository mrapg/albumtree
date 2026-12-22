import fs from "node:fs";
import path from "node:path";
import exifr from "exifr";
import sharp from "sharp";
import { getThumbsDir } from "./config";

export interface ExtractedMediaMeta {
  width: number;
  height: number;
  orientation: "landscape" | "portrait" | "square";
  takenAt: string | null;
  timeOfDay: string | null;
  cameraMake: string | null;
  cameraModel: string | null;
  lensModel: string | null;
  focalLength: string | null;
  aperture: string | null;
  iso: number | null;
  shutterSpeed: string | null;
  gpsLat: number | null;
  gpsLng: number | null;
  dominantColor: string | null;
  colorFamily: string | null;
  thumbRelativePath: string | null;
}

function rgbToHex(r: number, g: number, b: number): string {
  return (
    "#" +
    [r, g, b]
      .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0"))
      .join("")
  );
}

export function classifyColorFamily(r: number, g: number, b: number): string {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  const lightness = (max + min) / 2 / 255;

  if (delta < 20) {
    if (lightness < 0.22) return "black";
    if (lightness > 0.82) return "white";
    return "gray";
  }

  let hue = 0;
  if (max === r) hue = ((g - b) / delta) % 6;
  else if (max === g) hue = (b - r) / delta + 2;
  else hue = (r - g) / delta + 4;
  hue = Math.round(hue * 60);
  if (hue < 0) hue += 360;

  if (hue < 18 || hue >= 340) return "red";
  if (hue < 42) return "orange";
  if (hue < 68) return "yellow";
  if (hue < 160) return "green";
  if (hue < 250) return "blue";
  if (hue < 290) return "purple";
  return "pink";
}

function deriveTimeOfDay(isoDate: string | null): string | null {
  if (!isoDate) return null;
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return null;
  const hour = d.getHours();
  if (hour >= 5 && hour < 12) return "morning";
  if (hour >= 12 && hour < 16) return "afternoon";
  if (hour >= 16 && hour < 19) return "golden hour";
  if (hour >= 19 && hour < 22) return "evening";
  return "night";
}

function formatShutterSpeed(exposureTime: unknown): string | null {
  if (typeof exposureTime !== "number" || !Number.isFinite(exposureTime) || exposureTime <= 0) {
    return null;
  }
  if (exposureTime >= 1) return `${exposureTime.toFixed(1)}s`;
  return `1/${Math.round(1 / exposureTime)}s`;
}

export function computeOrientation(w: number, h: number): "landscape" | "portrait" | "square" {
  if (!w || !h) return "landscape";
  const ratio = w / h;
  if (ratio > 1.12) return "landscape";
  if (ratio < 0.89) return "portrait";
  return "square";
}

export async function extractMediaMetadata(params: {
  id: string;
  buffer: Buffer;
  mimeType: string;
  generateThumb: boolean;
}): Promise<ExtractedMediaMeta> {
  const isImage = params.mimeType.startsWith("image/");
  const result: ExtractedMediaMeta = {
    width: 0,
    height: 0,
    orientation: "landscape",
    takenAt: null,
    timeOfDay: null,
    cameraMake: null,
    cameraModel: null,
    lensModel: null,
    focalLength: null,
    aperture: null,
    iso: null,
    shutterSpeed: null,
    gpsLat: null,
    gpsLng: null,
    dominantColor: null,
    colorFamily: null,
    thumbRelativePath: null,
  };

  if (!isImage) return result;

  // Parse EXIF safely
  try {
    const exif = (await exifr.parse(params.buffer, {
      tiff: true,
      exif: true,
      gps: true,
      translateValues: false,
    })) as Record<string, unknown> | undefined;

    if (exif) {
      const dt = exif.DateTimeOriginal || exif.CreateDate || exif.ModifyDate;
      if (dt instanceof Date && !Number.isNaN(dt.getTime())) {
        result.takenAt = dt.toISOString();
      } else if (typeof dt === "string") {
        const parsed = new Date(dt);
        if (!Number.isNaN(parsed.getTime())) result.takenAt = parsed.toISOString();
      }

      if (typeof exif.Make === "string") result.cameraMake = exif.Make.trim();
      if (typeof exif.Model === "string") result.cameraModel = exif.Model.trim();
      if (typeof exif.LensModel === "string") result.lensModel = exif.LensModel.trim();
      if (typeof exif.FocalLength === "number") {
        result.focalLength = `${Math.round(exif.FocalLength)}mm`;
      }
      if (typeof exif.FNumber === "number") {
        result.aperture = `f/${exif.FNumber.toFixed(1).replace(/\.0$/, "")}`;
      }
      if (typeof exif.ISO === "number") {
        result.iso = Math.round(exif.ISO);
      }
      result.shutterSpeed = formatShutterSpeed(exif.ExposureTime);

      if (typeof exif.latitude === "number" && typeof exif.longitude === "number") {
        result.gpsLat = exif.latitude;
        result.gpsLng = exif.longitude;
      }
    }
  } catch {
    // Some formats/screenshots have no EXIF
  }

  result.timeOfDay = deriveTimeOfDay(result.takenAt);

  // Dimensions, dominant color, and thumbnail generation via sharp
  try {
    const img = sharp(params.buffer, { failOn: "none" }).rotate();
    const meta = await img.metadata();
    if (meta.width) result.width = meta.width;
    if (meta.height) result.height = meta.height;
    result.orientation = computeOrientation(result.width, result.height);

    const stats = await sharp(params.buffer, { failOn: "none" }).stats();
    if (stats.dominant) {
      const { r, g, b } = stats.dominant;
      result.dominantColor = rgbToHex(r, g, b);
      result.colorFamily = classifyColorFamily(r, g, b);
    }

    if (params.generateThumb) {
      const thumbName = `${params.id}.webp`;
      const thumbFullPath = path.join(getThumbsDir(), thumbName);
      await sharp(params.buffer, { failOn: "none" })
        .rotate()
        .resize(640, 640, { fit: "inside", withoutEnlargement: true })
        .webp({ quality: 80 })
        .toFile(thumbFullPath);
      if (fs.existsSync(thumbFullPath)) {
        result.thumbRelativePath = thumbName;
      }
    }
  } catch {
    // Non-fatal fallback
  }

  return result;
}
