import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { createAlbum, updateAlbum } from "./albums";
import { createId, getLocalMediaDir, getThumbsDir } from "./config";
import { getDb, syncMediaFts } from "./db";
import { computeOrientation } from "./image-meta";
import { setMediaTags } from "./media-service";

interface DemoPhotoSpec {
  albumKey: string;
  filename: string;
  title: string;
  subtitle: string;
  bgStart: string;
  bgEnd: string;
  accent: string;
  colorFamily: string;
  dominantColor: string;
  width: number;
  height: number;
  takenAt: string;
  timeOfDay: string;
  cameraMake: string;
  cameraModel: string;
  lensModel: string;
  focalLength: string;
  aperture: string;
  iso: number;
  shutterSpeed: string;
  locationName: string;
  caption: string;
  aiDescription: string;
  aiLabels: string[];
  aiOcrText: string;
  tags: string[];
  people: string[];
  favorite: boolean;
  motif: "arch" | "cake" | "lights" | "rings" | "dance" | "portrait" | "flowers" | "stage" | "toast" | "car";
}

function buildSceneSvg(spec: DemoPhotoSpec): string {
  const { width: w, height: h, bgStart, bgEnd, accent, motif, title, subtitle } = spec;
  const cx = w / 2;
  const cy = h / 2;

  let artwork = "";
  switch (motif) {
    case "arch":
      artwork = `
        <path d="M ${cx - 260} ${h} L ${cx - 260} ${cy - 60} A 260 260 0 0 1 ${cx + 260} ${cy - 60} L ${cx + 260} ${h}" fill="none" stroke="${accent}" stroke-width="18" opacity="0.85"/>
        <path d="M ${cx - 210} ${h} L ${cx - 210} ${cy - 50} A 210 210 0 0 1 ${cx + 210} ${cy - 50} L ${cx + 210} ${h}" fill="${accent}" fill-opacity="0.16"/>
        <circle cx="${cx - 190}" cy="${cy - 180}" r="38" fill="#ffffff" opacity="0.28"/>
        <circle cx="${cx + 190}" cy="${cy - 180}" r="32" fill="#ffffff" opacity="0.22"/>
        <circle cx="${cx}" cy="${cy - 305}" r="46" fill="#ffd9c4" opacity="0.45"/>
        <ellipse cx="${cx - 48}" cy="${cy + 140}" rx="42" ry="95" fill="#1f1b18" opacity="0.32"/>
        <ellipse cx="${cx + 48}" cy="${cy + 148}" rx="40" ry="88" fill="#fff8f0" opacity="0.58"/>
      `;
      break;
    case "lights":
      artwork = Array.from({ length: 24 }, (_, i) => {
        const x = ((i * 137) % w) * 0.9 + w * 0.05;
        const y = ((i * 89) % (h * 0.7)) + h * 0.06;
        const r = 18 + (i % 5) * 14;
        return `<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${r}" fill="${i % 2 === 0 ? accent : "#fff3cf"}" opacity="${(0.18 + (i % 4) * 0.08).toFixed(2)}"/>`;
      }).join("");
      artwork += `<path d="M 0 ${h * 0.18} Q ${cx} ${h * 0.42} ${w} ${h * 0.16}" fill="none" stroke="#fff3cf" stroke-width="3" opacity="0.5"/>`;
      break;
    case "cake":
      artwork = `
        <rect x="${cx - 170}" y="${cy + 60}" width="340" height="120" rx="18" fill="#fffdf8" opacity="0.92"/>
        <rect x="${cx - 125}" y="${cy - 40}" width="250" height="106" rx="16" fill="#fff7ec" opacity="0.92"/>
        <rect x="${cx - 80}" y="${cy - 128}" width="160" height="94" rx="14" fill="#fffdf8" opacity="0.95"/>
        <circle cx="${cx - 24}" cy="${cy - 146}" r="22" fill="${accent}" opacity="0.8"/>
        <circle cx="${cx + 22}" cy="${cy - 140}" r="18" fill="#d97f8d" opacity="0.78"/>
        <rect x="${cx - 220}" y="${cy + 180}" width="440" height="18" rx="9" fill="${accent}" opacity="0.7"/>
      `;
      break;
    case "rings":
      artwork = `
        <circle cx="${cx - 65}" cy="${cy - 10}" r="110" fill="none" stroke="#f7d88b" stroke-width="26" opacity="0.9"/>
        <circle cx="${cx + 65}" cy="${cy + 10}" r="110" fill="none" stroke="${accent}" stroke-width="24" opacity="0.82"/>
        <polygon points="${cx - 65},${cy - 150} ${cx - 42},${cy - 122} ${cx - 65},${cy - 108} ${cx - 88},${cy - 122}" fill="#ffffff" opacity="0.9"/>
      `;
      break;
    case "dance":
      artwork = `
        <circle cx="${cx}" cy="${cy - 140}" r="190" fill="${accent}" opacity="0.22"/>
        <circle cx="${cx - 220}" cy="${cy + 40}" r="140" fill="#ffd166" opacity="0.22"/>
        <circle cx="${cx + 230}" cy="${cy - 20}" r="160" fill="#72efdd" opacity="0.18"/>
        <path d="M ${cx - 320} ${h} L ${cx - 120} ${cy - 40} L ${cx + 40} ${h} Z" fill="#ffffff" opacity="0.08"/>
        <path d="M ${cx + 310} ${h} L ${cx + 120} ${cy - 80} L ${cx - 20} ${h} Z" fill="#ffffff" opacity="0.08"/>
      `;
      break;
    case "toast":
      artwork = `
        <path d="M ${cx - 130} ${cy - 120} L ${cx - 35} ${cy - 145} L ${cx - 50} ${cy + 10} Q ${cx - 95} ${cy + 50} ${cx - 130} ${cy + 10} Z" fill="#ffe8a3" opacity="0.72"/>
        <path d="M ${cx + 130} ${cy - 120} L ${cx + 35} ${cy - 145} L ${cx + 50} ${cy + 10} Q ${cx + 95} ${cy + 50} ${cx + 130} ${cy + 10} Z" fill="#ffe8a3" opacity="0.72"/>
        <line x1="${cx - 90}" y1="${cy + 40}" x2="${cx - 110}" y2="${cy + 190}" stroke="#fff" stroke-width="10" opacity="0.65"/>
        <line x1="${cx + 90}" y1="${cy + 40}" x2="${cx + 110}" y2="${cy + 190}" stroke="#fff" stroke-width="10" opacity="0.65"/>
        <circle cx="${cx}" cy="${cy - 140}" r="18" fill="#ffffff" opacity="0.85"/>
      `;
      break;
    case "stage":
      artwork = `
        <rect x="0" y="${h * 0.68}" width="${w}" height="${h * 0.32}" fill="#000" opacity="0.26"/>
        <polygon points="${cx * 0.4},0 ${cx * 0.9},${h * 0.72} ${cx * 0.1},${h * 0.72}" fill="${accent}" opacity="0.22"/>
        <polygon points="${w - cx * 0.4},0 ${w - cx * 0.1},${h * 0.72} ${w - cx * 0.9},${h * 0.72}" fill="#ffd166" opacity="0.22"/>
        <circle cx="${cx}" cy="${cy - 30}" r="150" fill="#ffffff" opacity="0.14"/>
      `;
      break;
    case "car":
      artwork = `
        <rect x="${cx - 260}" y="${cy + 20}" width="520" height="110" rx="34" fill="#fffdf8" opacity="0.82"/>
        <path d="M ${cx - 150} ${cy + 20} Q ${cx - 60} ${cy - 110} ${cx + 120} ${cy - 70} L ${cx + 180} ${cy + 20} Z" fill="#fffdf8" opacity="0.72"/>
        <circle cx="${cx - 160}" cy="${cy + 130}" r="54" fill="#1e1b18" opacity="0.85"/>
        <circle cx="${cx + 160}" cy="${cy + 130}" r="54" fill="#1e1b18" opacity="0.85"/>
        <circle cx="${cx - 160}" cy="${cy + 130}" r="24" fill="${accent}" opacity="0.85"/>
        <circle cx="${cx + 160}" cy="${cy + 130}" r="24" fill="${accent}" opacity="0.85"/>
      `;
      break;
    case "flowers":
      artwork = Array.from({ length: 7 }, (_, i) => {
        const angle = (i / 7) * Math.PI * 2;
        const fx = cx + Math.cos(angle) * 145;
        const fy = cy + Math.sin(angle) * 105 - 20;
        return `<circle cx="${fx.toFixed(0)}" cy="${fy.toFixed(0)}" r="${54 + (i % 2) * 18}" fill="${i % 2 === 0 ? accent : "#fff4ec"}" opacity="0.68"/>`;
      }).join("");
      artwork += `<circle cx="${cx}" cy="${cy - 20}" r="66" fill="#ffd9a0" opacity="0.78"/>`;
      break;
    default:
      artwork = `
        <circle cx="${cx}" cy="${cy - 70}" r="120" fill="${accent}" opacity="0.28"/>
        <ellipse cx="${cx}" cy="${cy + 165}" rx="170" ry="110" fill="#fff" opacity="0.2"/>
        <circle cx="${cx}" cy="${cy - 55}" r="68" fill="#fff8f0" opacity="0.48"/>
      `;
  }

  return `
  <svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${bgStart}" />
        <stop offset="100%" stop-color="${bgEnd}" />
      </linearGradient>
      <linearGradient id="scrim" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="55%" stop-color="#000000" stop-opacity="0" />
        <stop offset="100%" stop-color="#000000" stop-opacity="0.58" />
      </linearGradient>
    </defs>
    <rect width="${w}" height="${h}" fill="url(#g)" />
    <circle cx="${w * 0.16}" cy="${h * 0.2}" r="${Math.min(w, h) * 0.28}" fill="#ffffff" opacity="0.08"/>
    <circle cx="${w * 0.84}" cy="${h * 0.78}" r="${Math.min(w, h) * 0.34}" fill="${accent}" opacity="0.16"/>
    ${artwork}
    <rect width="${w}" height="${h}" fill="url(#scrim)" />
    <text x="${Math.round(w * 0.06)}" y="${Math.round(h * 0.86)}" font-family="Georgia, serif" font-size="${Math.round(Math.min(w, h) * 0.055)}" fill="#ffffff" opacity="0.96">${escapeXml(title)}</text>
    <text x="${Math.round(w * 0.06)}" y="${Math.round(h * 0.925)}" font-family="sans-serif" font-size="${Math.round(Math.min(w, h) * 0.028)}" fill="#f5efe6" opacity="0.82">${escapeXml(subtitle)}</text>
  </svg>`;
}

function escapeXml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const DEMO_PHOTOS: DemoPhotoSpec[] = [
  {
    albumKey: "sangeet",
    filename: "SANGEET_STAGE_001.jpg",
    title: "Opening Stage Lights",
    subtitle: "Day 1 · Sangeet · Courtyard Stage",
    bgStart: "#24193d",
    bgEnd: "#7b2d5f",
    accent: "#f4a261",
    colorFamily: "purple",
    dominantColor: "#6d2e5c",
    width: 1400,
    height: 940,
    takenAt: "2026-12-18T19:42:00.000Z",
    timeOfDay: "evening",
    cameraMake: "Sony",
    cameraModel: "Sony A7 IV",
    lensModel: "FE 24-70mm f/2.8 GM II",
    focalLength: "35mm",
    aperture: "f/2.8",
    iso: 1600,
    shutterSpeed: "1/200s",
    locationName: "Jaipur Courtyard Stage",
    caption: "Grand stage lighting just before the family sangeet performances kicked off.",
    aiDescription: "Dramatic evening stage illuminated with purple and amber spotlights inside an outdoor wedding courtyard.",
    aiLabels: ["stage", "spotlight", "sangeet", "music", "evening", "concert", "celebration", "lights"],
    aiOcrText: "MEERA & ARJUN · SANGEET NIGHT",
    tags: ["stage", "sangeet", "lights", "day-1"],
    people: ["Meera", "Arjun"],
    favorite: true,
    motif: "stage",
  },
  {
    albumKey: "sangeet",
    filename: "SANGEET_FAIRY_002.jpg",
    title: "Fairy Lights Canopy",
    subtitle: "Day 1 · Sangeet · Garden Path",
    bgStart: "#1b263b",
    bgEnd: "#415a77",
    accent: "#ffd166",
    colorFamily: "blue",
    dominantColor: "#334d68",
    width: 1200,
    height: 1500,
    takenAt: "2026-12-18T20:18:00.000Z",
    timeOfDay: "evening",
    cameraMake: "Canon",
    cameraModel: "Canon EOS R6 II",
    lensModel: "RF 50mm f/1.2L",
    focalLength: "50mm",
    aperture: "f/1.4",
    iso: 2000,
    shutterSpeed: "1/125s",
    locationName: "Garden Walkway",
    caption: "Warm string lights glowing over the entrance walkway.",
    aiDescription: "Overhead canopy of golden bokeh fairy lights glowing against a deep twilight blue sky.",
    aiLabels: ["fairy lights", "bokeh", "night", "decor", "garden", "golden", "outdoor", "lights"],
    aiOcrText: "WELCOME TO OUR CELEBRATION",
    tags: ["decor", "lights", "bokeh", "day-1"],
    people: [],
    favorite: false,
    motif: "lights",
  },
  {
    albumKey: "ceremony",
    filename: "CEREMONY_MANDAP_101.jpg",
    title: "Vows Under the Arch",
    subtitle: "Day 2 · Ceremony · Main Lawn",
    bgStart: "#7f4f24",
    bgEnd: "#b08968",
    accent: "#e07a5f",
    colorFamily: "orange",
    dominantColor: "#9c6d48",
    width: 1440,
    height: 960,
    takenAt: "2026-12-19T10:15:00.000Z",
    timeOfDay: "morning",
    cameraMake: "Sony",
    cameraModel: "Sony A7 IV",
    lensModel: "FE 85mm f/1.4 GM",
    focalLength: "85mm",
    aperture: "f/2",
    iso: 200,
    shutterSpeed: "1/1000s",
    locationName: "Heritage Palace Lawn",
    caption: "Meera and Arjun exchanging vows under the terracotta floral arch.",
    aiDescription: "Couple standing beneath a large arched floral ceremony frame bathed in warm morning sunlight.",
    aiLabels: ["ceremony", "vows", "arch", "couple", "bride", "groom", "flowers", "outdoor", "morning"],
    aiOcrText: "",
    tags: ["ceremony", "vows", "couple", "day-2"],
    people: ["Meera", "Arjun"],
    favorite: true,
    motif: "arch",
  },
  {
    albumKey: "ceremony",
    filename: "CEREMONY_RINGS_104.jpg",
    title: "The Ring Exchange",
    subtitle: "Day 2 · Ceremony · Close-up",
    bgStart: "#3d405b",
    bgEnd: "#6c584c",
    accent: "#f2cc8f",
    colorFamily: "yellow",
    dominantColor: "#8b7355",
    width: 1200,
    height: 1200,
    takenAt: "2026-12-19T10:48:00.000Z",
    timeOfDay: "morning",
    cameraMake: "Canon",
    cameraModel: "Canon EOS R6 II",
    lensModel: "RF 100mm Macro",
    focalLength: "100mm",
    aperture: "f/4",
    iso: 320,
    shutterSpeed: "1/400s",
    locationName: "Heritage Palace Lawn",
    caption: "Macro shot of the gold wedding bands resting on velvet.",
    aiDescription: "Close-up of two intertwined golden wedding rings sparkling with diamond detail.",
    aiLabels: ["rings", "jewelry", "gold", "diamond", "macro", "detail", "wedding"],
    aiOcrText: "",
    tags: ["rings", "detail", "macro", "ceremony"],
    people: ["Meera", "Arjun"],
    favorite: true,
    motif: "rings",
  },
  {
    albumKey: "details",
    filename: "DETAIL_BOUQUET_202.jpg",
    title: "Marigold & Rose Bouquet",
    subtitle: "Day 2 · Details & Decor",
    bgStart: "#2f4f3f",
    bgEnd: "#52796f",
    accent: "#f4a261",
    colorFamily: "green",
    dominantColor: "#466a5c",
    width: 1120,
    height: 1400,
    takenAt: "2026-12-19T08:40:00.000Z",
    timeOfDay: "morning",
    cameraMake: "Fujifilm",
    cameraModel: "Fujifilm X-T5",
    lensModel: "XF 35mm f/1.4",
    focalLength: "35mm",
    aperture: "f/2",
    iso: 160,
    shutterSpeed: "1/640s",
    locationName: "Bridal Suite",
    caption: "Fresh peach roses and marigolds arranged before the ceremony.",
    aiDescription: "Hand-tied floral bouquet with warm orange roses and creamy blossoms against deep eucalyptus greens.",
    aiLabels: ["bouquet", "flowers", "roses", "marigold", "decor", "floral", "green", "orange"],
    aiOcrText: "",
    tags: ["flowers", "bouquet", "decor"],
    people: [],
    favorite: false,
    motif: "flowers",
  },
  {
    albumKey: "portraits",
    filename: "PORTRAIT_GOLDEN_301.jpg",
    title: "Golden Hour Portrait",
    subtitle: "Day 2 · Portraits · Terrace",
    bgStart: "#b56576",
    bgEnd: "#e56b6f",
    accent: "#ffd166",
    colorFamily: "pink",
    dominantColor: "#c96872",
    width: 1100,
    height: 1450,
    takenAt: "2026-12-19T17:12:00.000Z",
    timeOfDay: "golden hour",
    cameraMake: "Sony",
    cameraModel: "Sony A7 IV",
    lensModel: "FE 85mm f/1.4 GM",
    focalLength: "85mm",
    aperture: "f/1.4",
    iso: 100,
    shutterSpeed: "1/1600s",
    locationName: "Palace West Terrace",
    caption: "Sunset portrait with Priya and Meera overlooking the courtyard.",
    aiDescription: "Warm golden hour portrait framed in glowing sunset pink and amber tones.",
    aiLabels: ["portrait", "golden hour", "sunset", "smiling", "family", "terrace", "pink"],
    aiOcrText: "",
    tags: ["portrait", "golden-hour", "family", "day-2"],
    people: ["Meera", "Priya"],
    favorite: true,
    motif: "portrait",
  },
  {
    albumKey: "portraits",
    filename: "PORTRAIT_GROOMSMEN_309.jpg",
    title: "Vintage Car Exit",
    subtitle: "Day 2 · Portraits · Driveway",
    bgStart: "#264653",
    bgEnd: "#2a9d8f",
    accent: "#e9c46a",
    colorFamily: "green",
    dominantColor: "#2b7370",
    width: 1440,
    height: 920,
    takenAt: "2026-12-19T16:35:00.000Z",
    timeOfDay: "golden hour",
    cameraMake: "Fujifilm",
    cameraModel: "Fujifilm X-T5",
    lensModel: "XF 23mm f/1.4",
    focalLength: "23mm",
    aperture: "f/2.8",
    iso: 250,
    shutterSpeed: "1/800s",
    locationName: "Main Driveway",
    caption: "Arjun and Kabir posing beside the classic white convertible.",
    aiDescription: "Classic cream vintage car decorated for the wedding driveway send-off against deep teal tones.",
    aiLabels: ["car", "vintage", "send-off", "friends", "outdoor", "classic", "groomsmen"],
    aiOcrText: "JUST MARRIED",
    tags: ["car", "friends", "send-off", "portrait"],
    people: ["Arjun", "Kabir"],
    favorite: false,
    motif: "car",
  },
  {
    albumKey: "dinner",
    filename: "RECEPTION_CAKE_401.jpg",
    title: "Three-Tier Floral Cake",
    subtitle: "Reception · Dinner & Toasts",
    bgStart: "#5c3d46",
    bgEnd: "#a97178",
    accent: "#f2e1c1",
    colorFamily: "red",
    dominantColor: "#8a5a63",
    width: 1200,
    height: 1450,
    takenAt: "2026-12-19T20:10:00.000Z",
    timeOfDay: "evening",
    cameraMake: "Canon",
    cameraModel: "Canon EOS R6 II",
    lensModel: "RF 50mm f/1.2L",
    focalLength: "50mm",
    aperture: "f/2",
    iso: 800,
    shutterSpeed: "1/160s",
    locationName: "Grand Ballroom",
    caption: "Cake cutting moment surrounded by family cheering.",
    aiDescription: "Tall three-tier ivory wedding cake decorated with blush florals lit by soft banquet hall candles.",
    aiLabels: ["cake", "dessert", "cake cutting", "reception", "indoor", "candles", "floral", "white"],
    aiOcrText: "TABLE 1 · FAMILY",
    tags: ["cake", "reception", "dinner", "dessert"],
    people: ["Meera", "Arjun", "Priya"],
    favorite: true,
    motif: "cake",
  },
  {
    albumKey: "dinner",
    filename: "RECEPTION_TOAST_408.jpg",
    title: "Best Man Champagne Toast",
    subtitle: "Reception · Dinner & Toasts",
    bgStart: "#1f1d2b",
    bgEnd: "#574b44",
    accent: "#f4d35e",
    colorFamily: "yellow",
    dominantColor: "#463d3c",
    width: 1440,
    height: 960,
    takenAt: "2026-12-19T20:46:00.000Z",
    timeOfDay: "evening",
    cameraMake: "Sony",
    cameraModel: "Sony A7 IV",
    lensModel: "FE 35mm f/1.4 GM",
    focalLength: "35mm",
    aperture: "f/1.8",
    iso: 1250,
    shutterSpeed: "1/200s",
    locationName: "Grand Ballroom",
    caption: "Kabir raising a champagne glass during his heartfelt speech.",
    aiDescription: "Two raised champagne flutes clinking in warm golden candlelight during a dinner toast.",
    aiLabels: ["toast", "champagne", "speech", "glasses", "cheers", "dinner", "celebration", "reception"],
    aiOcrText: "CHEERS TO FOREVER",
    tags: ["toast", "speech", "champagne", "reception"],
    people: ["Kabir", "Arjun", "Meera"],
    favorite: false,
    motif: "toast",
  },
  {
    albumKey: "dance",
    filename: "DANCE_FLOOR_501.jpg",
    title: "Midnight Dance Floor",
    subtitle: "Reception · Dance Floor",
    bgStart: "#0b132b",
    bgEnd: "#3a506b",
    accent: "#ff6b6b",
    colorFamily: "blue",
    dominantColor: "#233652",
    width: 1440,
    height: 960,
    takenAt: "2026-12-19T23:05:00.000Z",
    timeOfDay: "night",
    cameraMake: "Sony",
    cameraModel: "Sony A7 IV",
    lensModel: "FE 24-70mm f/2.8 GM II",
    focalLength: "24mm",
    aperture: "f/2.8",
    iso: 3200,
    shutterSpeed: "1/250s",
    locationName: "Grand Ballroom Dance Floor",
    caption: "Everyone packing the dance floor for the final DJ set.",
    aiDescription: "High-energy wedding dance floor illuminated with glowing coral, gold, and teal beams late at night.",
    aiLabels: ["dance", "party", "dj", "night", "crowd", "fun", "lights", "reception", "celebration"],
    aiOcrText: "",
    tags: ["dance", "party", "night", "dj"],
    people: ["Meera", "Arjun", "Priya", "Kabir"],
    favorite: true,
    motif: "dance",
  },
  {
    albumKey: "dance",
    filename: "DANCE_SPARKLERS_509.jpg",
    title: "Sparkler Finale",
    subtitle: "Reception · Dance Floor",
    bgStart: "#1a1423",
    bgEnd: "#3d314a",
    accent: "#ffbe0b",
    colorFamily: "black",
    dominantColor: "#2c2236",
    width: 1400,
    height: 930,
    takenAt: "2026-12-19T23:48:00.000Z",
    timeOfDay: "night",
    cameraMake: "Fujifilm",
    cameraModel: "Fujifilm X-T5",
    lensModel: "XF 23mm f/1.4",
    focalLength: "23mm",
    aperture: "f/1.6",
    iso: 4000,
    shutterSpeed: "1/160s",
    locationName: "Palace Forecourt",
    caption: "Late-night sparkler exit closing out the wedding weekend.",
    aiDescription: "Sparkling golden lights shining against a dark midnight sky at the end of a wedding reception.",
    aiLabels: ["sparklers", "finale", "night", "exit", "celebration", "lights", "gold", "party"],
    aiOcrText: "THANK YOU FOR COMING",
    tags: ["sparklers", "finale", "night", "party"],
    people: ["Meera", "Arjun", "Priya"],
    favorite: true,
    motif: "lights",
  },
  {
    albumKey: "details",
    filename: "DETAIL_MENU_215.jpg",
    title: "Printed Reception Menu",
    subtitle: "Day 2 · Details & Decor",
    bgStart: "#6c757d",
    bgEnd: "#adb5bd",
    accent: "#d4a373",
    colorFamily: "gray",
    dominantColor: "#8f969d",
    width: 1120,
    height: 1400,
    takenAt: "2026-12-19T18:10:00.000Z",
    timeOfDay: "golden hour",
    cameraMake: "Canon",
    cameraModel: "Canon EOS R6 II",
    lensModel: "RF 50mm f/1.2L",
    focalLength: "50mm",
    aperture: "f/2.8",
    iso: 400,
    shutterSpeed: "1/320s",
    locationName: "Banquet Table",
    caption: "Table setting detail with printed dinner menu and linen napkin.",
    aiDescription: "Minimalist banquet place setting with warm gold accents and a neutral stone palette.",
    aiLabels: ["menu", "table setting", "decor", "stationery", "dinner", "minimal", "gray"],
    aiOcrText: "DINNER MENU · SAFFRON RISOTTO · MANGO TART",
    tags: ["menu", "table", "decor", "dinner"],
    people: [],
    favorite: false,
    motif: "flowers",
  },
];

export async function seedSampleEvent(): Promise<{
  rootAlbumId: string;
  shareToken: string;
  photosCreated: number;
  albumsCreated: number;
}> {
  const db = getDb();
  const root = createAlbum({
    name: "Meera & Arjun Wedding",
    description: "Two-day celebration in Jaipur — organized into nested sub-albums so guests can browse or search effortlessly.",
    eventDate: "2026-12-19",
  });

  const shared = updateAlbum(root.id, {
    isPublic: true,
    shareAllowDownload: true,
  });

  const sangeet = createAlbum({
    name: "Day 1 · Sangeet",
    parentId: root.id,
    description: "Evening performances, courtyard lights, and music.",
    eventDate: "2026-12-18",
  });
  const ceremony = createAlbum({
    name: "Day 2 · Ceremony",
    parentId: root.id,
    description: "Morning vows, ring exchange, and lawn rituals.",
    eventDate: "2026-12-19",
  });
  const reception = createAlbum({
    name: "Day 2 · Reception",
    parentId: root.id,
    description: "Evening banquet split into Dinner & Dance Floor subfolders.",
    eventDate: "2026-12-19",
  });
  const dinner = createAlbum({
    name: "Dinner & Toasts",
    parentId: reception.id,
    description: "Cake cutting, family speeches, and champagne toasts.",
    eventDate: "2026-12-19",
  });
  const dance = createAlbum({
    name: "Dance Floor",
    parentId: reception.id,
    description: "DJ set, midnight energy, and sparkler send-off.",
    eventDate: "2026-12-19",
  });
  const portraits = createAlbum({
    name: "Portraits",
    parentId: root.id,
    description: "Golden hour couple, family, and vintage car portraits.",
    eventDate: "2026-12-19",
  });
  const details = createAlbum({
    name: "Details & Decor",
    parentId: root.id,
    description: "Bouquets, table menus, and venue styling.",
    eventDate: "2026-12-19",
  });

  const albumMap: Record<string, string> = {
    sangeet: sangeet.id,
    ceremony: ceremony.id,
    reception: reception.id,
    dinner: dinner.id,
    dance: dance.id,
    portraits: portraits.id,
    details: details.id,
  };

  // Pre-create people records
  const personIds = new Map<string, string>();
  const ensurePerson = (name: string, avatarMediaId?: string): string => {
    const existing = personIds.get(name);
    if (existing) return existing;
    const found = db.prepare("SELECT id FROM people WHERE LOWER(name) = ?").get(name.toLowerCase()) as
      | { id: string }
      | undefined;
    if (found) {
      personIds.set(name, found.id);
      return found.id;
    }
    const id = createId("per");
    const now = new Date().toISOString();
    db.prepare(
      "INSERT INTO people (id, name, avatar_media_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)"
    ).run(id, name, avatarMediaId ?? null, now, now);
    personIds.set(name, id);
    return id;
  };

  const mediaDir = getLocalMediaDir();
  const thumbsDir = getThumbsDir();
  let photosCreated = 0;
  let coverId: string | null = null;

  for (const spec of DEMO_PHOTOS) {
    const mediaId = createId("med");
    const svg = buildSceneSvg(spec);
    const jpegBuffer = await sharp(Buffer.from(svg)).jpeg({ quality: 88 }).toBuffer();

    const localFile = `${mediaId}.jpg`;
    const localThumb = `${mediaId}.webp`;
    fs.writeFileSync(path.join(mediaDir, localFile), jpegBuffer);
    await sharp(jpegBuffer)
      .resize(640, 640, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 80 })
      .toFile(path.join(thumbsDir, localThumb));

    const now = new Date().toISOString();
    const albumId = albumMap[spec.albumKey] || root.id;

    db.prepare(
      `INSERT INTO media_items (
        id, album_id, storage_provider, local_file_path, local_thumb_path,
        media_type, original_filename, mime_type, file_size, width, height,
        taken_at, time_of_day, camera_make, camera_model, lens_model,
        focal_length, aperture, iso, shutter_speed, location_name,
        caption, ai_description, ai_labels_json, ai_ocr_text, ai_analyzed_at,
        favorite, dominant_color, color_family, orientation, created_at, updated_at
      ) VALUES (?, ?, 'local', ?, ?, 'photo', ?, 'image/jpeg', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      mediaId,
      albumId,
      localFile,
      localThumb,
      spec.filename,
      jpegBuffer.byteLength,
      spec.width,
      spec.height,
      spec.takenAt,
      spec.timeOfDay,
      spec.cameraMake,
      spec.cameraModel,
      spec.lensModel,
      spec.focalLength,
      spec.aperture,
      spec.iso,
      spec.shutterSpeed,
      spec.locationName,
      spec.caption,
      spec.aiDescription,
      JSON.stringify(spec.aiLabels),
      spec.aiOcrText,
      now,
      spec.favorite ? 1 : 0,
      spec.dominantColor,
      spec.colorFamily,
      computeOrientation(spec.width, spec.height),
      spec.takenAt,
      now
    );

    setMediaTags(mediaId, spec.tags, "manual");

    spec.people.forEach((personName, idx) => {
      const pid = ensurePerson(personName, mediaId);
      // Fill avatar if missing
      db.prepare(
        "UPDATE people SET avatar_media_id = COALESCE(avatar_media_id, ?) WHERE id = ?"
      ).run(mediaId, pid);
      const boxX = 0.22 + idx * 0.18;
      db.prepare(
        `INSERT INTO face_detections (id, media_id, person_id, box_x, box_y, box_w, box_h, confidence, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(createId("face"), mediaId, pid, Math.min(0.75, boxX), 0.26, 0.16, 0.24, 0.96, now);
    });

    syncMediaFts(mediaId);
    if (spec.albumKey === "ceremony" && !coverId) coverId = mediaId;
    photosCreated++;
  }

  if (coverId) {
    updateAlbum(root.id, { coverMediaId: coverId });
  }

  return {
    rootAlbumId: root.id,
    shareToken: shared.shareToken!,
    photosCreated,
    albumsCreated: 8,
  };
}
