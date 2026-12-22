import {
  getGeminiEmbeddingModel,
  getGeminiVisionModel,
  isGeminiConfigured,
} from "./config";

export interface GeminiAnalysisResult {
  description: string;
  labels: string[];
  ocrText: string;
  locationGuess: string | null;
  embedding: number[] | null;
}

export function floatArrayToBlob(vec: number[]): Buffer {
  const arr = new Float32Array(vec);
  return Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength);
}

export function blobToFloatArray(blob: Uint8Array | Buffer | null | undefined): number[] | null {
  if (!blob || blob.byteLength === 0 || blob.byteLength % 4 !== 0) return null;
  const copy = Buffer.from(blob);
  const floats = new Float32Array(copy.buffer, copy.byteOffset, copy.byteLength / 4);
  return Array.from(floats);
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  if (magA === 0 || magB === 0) return 0;
  return dot / (Math.sqrt(magA) * Math.sqrt(magB));
}

export function euclideanDistance(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return Infinity;
  let sum = 0;
  for (let i = 0; i < len; i++) {
    const d = a[i] - b[i];
    sum += d * d;
  }
  return Math.sqrt(sum);
}

export async function embedTextWithGemini(text: string): Promise<number[] | null> {
  if (!isGeminiConfigured() || !text.trim()) return null;
  const apiKey = process.env.GEMINI_API_KEY!.trim();
  const model = getGeminiEmbeddingModel();

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:embedContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: `models/${model}`,
          content: {
            parts: [{ text: text.slice(0, 4000) }],
          },
        }),
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { embedding?: { values?: number[] } };
    return data.embedding?.values ?? null;
  } catch {
    return null;
  }
}

export async function analyzeImageWithGemini(params: {
  bytes: Buffer;
  mimeType: string;
  albumContext?: string;
}): Promise<GeminiAnalysisResult | null> {
  if (!isGeminiConfigured()) return null;
  const apiKey = process.env.GEMINI_API_KEY!.trim();
  const model = getGeminiVisionModel();

  const prompt = [
    "Analyze this event photo for rich Google-Photos-style search.",
    params.albumContext ? `Album context: ${params.albumContext}.` : "",
    "Return ONLY valid JSON matching this exact shape:",
    '{',
    '  "description": "1-2 vivid sentences describing who, what, setting, lighting, emotions, and key objects",',
    '  "labels": ["10 to 20 lowercase single or two-word searchable tags for objects, clothing, colors, activities, setting, mood"],',
    '  "ocrText": "any readable text on signs, banners, menus, shirts, or empty string",',
    '  "locationGuess": "setting type like indoor banquet hall, garden lawn, beach, stage, or null"',
    '}',
  ]
    .filter(Boolean)
    .join("\n");

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: prompt },
              {
                inlineData: {
                  mimeType: params.mimeType,
                  data: params.bytes.toString("base64"),
                },
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: "application/json",
        },
      }),
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini Vision error (${res.status}): ${errText}`);
  }

  const data = (await res.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };
  const raw = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!raw) return null;

  let parsed: {
    description?: string;
    labels?: string[];
    ocrText?: string;
    locationGuess?: string | null;
  };
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }

  const description = typeof parsed.description === "string" ? parsed.description.trim() : "";
  const labels = Array.isArray(parsed.labels)
    ? Array.from(
        new Set(
          parsed.labels
            .map((l) => String(l).trim().toLowerCase())
            .filter((l) => l.length > 0 && l.length < 48)
        )
      )
    : [];
  const ocrText = typeof parsed.ocrText === "string" ? parsed.ocrText.trim() : "";
  const locationGuess =
    typeof parsed.locationGuess === "string" && parsed.locationGuess.trim()
      ? parsed.locationGuess.trim()
      : null;

  const combinedText = [description, labels.join(" "), ocrText, locationGuess, params.albumContext]
    .filter(Boolean)
    .join(". ");
  const embedding = await embedTextWithGemini(combinedText);

  return { description, labels, ocrText, locationGuess, embedding };
}
