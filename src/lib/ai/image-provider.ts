/**
 * Image-generation integration seam.
 *
 * The app works fully without this: prompts are built locally and copied out to
 * whichever tool the user prefers. Generation only becomes available once a
 * provider is configured in Settings, and `isConfigured()` gates the UI so no
 * button is ever shown that cannot do anything.
 *
 * SECURITY: a key entered here is stored in this browser and sent from the
 * browser to the provider. That is acceptable for a personal key on a personal
 * machine; it is NOT acceptable for a shared deployment, where the call must go
 * through a server that holds the key. `generateImage` is the single function a
 * server proxy would replace — point `endpointFor` at your own backend and the
 * key never reaches the client.
 */

import type { AiSettings } from "@/types/domain";

export interface GenerateRequest {
  prompt: string;
  aspectRatio: string;
  /** Reference images as base64 (no data: prefix), for character consistency. */
  references?: Array<{ mime: string; base64: string }>;
}

export interface GenerateResult {
  blob: Blob;
  mime: string;
}

export class AiNotConfiguredError extends Error {
  constructor() {
    super("لم يُضبط مزود توليد الصور بعد. افتحي الإعدادات لإضافته.");
    this.name = "AiNotConfiguredError";
  }
}

export function isConfigured(settings: AiSettings): boolean {
  return settings.provider !== "" && settings.apiKey.trim().length > 0;
}

function endpointFor(settings: AiSettings): string {
  // Swap this for your own server route to keep the key off the client.
  return `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    settings.imageModel,
  )}:generateContent`;
}

/**
 * Calls the configured provider and returns the produced image.
 *
 * NOTE: this path has not been exercised against a live account in development —
 * no key was available. The request shape follows Google's documented
 * `generateContent` image response (inlineData parts). If the provider changes
 * its contract, this function is the only place that needs to change.
 */
export async function generateImage(
  settings: AiSettings,
  request: GenerateRequest,
): Promise<GenerateResult> {
  if (!isConfigured(settings)) throw new AiNotConfiguredError();

  const parts: Array<Record<string, unknown>> = [{ text: request.prompt }];
  for (const ref of request.references ?? []) {
    parts.push({ inlineData: { mimeType: ref.mime, data: ref.base64 } });
  }

  let response: Response;
  try {
    response = await fetch(endpointFor(settings), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": settings.apiKey,
      },
      body: JSON.stringify({ contents: [{ parts }] }),
    });
  } catch {
    throw new Error("تعذّر الاتصال بمزود التوليد. تحققي من الاتصال بالإنترنت.");
  }

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    if (response.status === 401 || response.status === 403) {
      throw new Error("مفتاح الوصول مرفوض. تحققي منه في الإعدادات.");
    }
    if (response.status === 429) {
      throw new Error("تجاوزتِ حد الاستخدام لدى المزود. حاولي بعد قليل.");
    }
    throw new Error(
      `فشل التوليد (${response.status}). ${detail.slice(0, 200)}`.trim(),
    );
  }

  const payload = (await response.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ inlineData?: { mimeType: string; data: string } }> };
    }>;
  };

  const inline = payload.candidates
    ?.flatMap((c) => c.content?.parts ?? [])
    .find((p) => p.inlineData)?.inlineData;

  if (!inline) {
    throw new Error("لم يُرجع المزود صورة. جرّبي تعديل البرومبت.");
  }

  const bytes = Uint8Array.from(atob(inline.data), (ch) => ch.charCodeAt(0));
  const mime = inline.mimeType || "image/png";
  return { blob: new Blob([bytes], { type: mime }), mime };
}
