/**
 * Export layer.
 *
 * The storyboard PDF goes through the browser's own print pipeline rather than
 * a JS PDF library on purpose: canvas-based PDF writers need an embedded Arabic
 * font and still routinely break bidirectional text and letter joining. Printing
 * a real RTL document hands typesetting to the browser, which gets Arabic right.
 */

import type { Frame, Project, Scene } from "@/types/domain";
import { FRAME_STATUS_LABEL, INT_EXT_LABEL } from "@/types/domain";
import { formatDuration, projectDuration, sceneDuration } from "@/lib/model";
import { buildPrompt, type PromptKind, type PromptLang } from "@/lib/prompts/prompt-builder";

/* ------------------------------------------------------------------ */
/* Download helper                                                     */
/* ------------------------------------------------------------------ */

/**
 * Triggers a file download. Returns false when the environment blocked it
 * (sandboxed viewers do), so callers can offer a copyable fallback instead of
 * silently doing nothing.
 */
export function downloadBlob(blob: Blob, filename: string): boolean {
  try {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    // Detaching the anchor in the same tick can race the browser's handling of
    // the click, which then falls back to naming the file "download". Both the
    // removal and the revoke have to wait a turn.
    setTimeout(() => {
      a.remove();
      URL.revokeObjectURL(url);
    }, 2000);
    return true;
  } catch {
    return false;
  }
}

export function downloadText(text: string, filename: string, mime = "text/plain"): boolean {
  return downloadBlob(new Blob([text], { type: `${mime};charset=utf-8` }), filename);
}

/**
 * Builds a download filename.
 *
 * Chromium drops a `download` value containing ANY non-ASCII character and
 * saves the file as "download" with no extension — verified in this project's
 * e2e probe for Arabic, Hebrew, CJK and even "café". For an Arabic-first app
 * that would make every export unusable, so the name is assembled from an ASCII
 * stem plus whatever ASCII survives from the project name, and the date keeps
 * successive exports distinguishable. The Arabic project name still appears in
 * the UI and inside the exported file itself.
 */
export function exportFileName(projectName: string, stem: string, ext: string): string {
  const asciiFromName = projectName
    .normalize("NFKD")
    .replace(/[^\x20-\x7E]/g, "")
    .replace(/[\\/:*?"<>|]/g, " ")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 40)
    .replace(/^-+|-+$/g, "");

  const date = new Date().toISOString().slice(0, 10);
  const parts = [asciiFromName, stem, date].filter(Boolean);
  return `${parts.join("-")}.${ext}`;
}

/* ------------------------------------------------------------------ */
/* JSON                                                                */
/* ------------------------------------------------------------------ */

export interface ProjectExport {
  format: "mashhad-studio/project";
  version: 1;
  exportedAt: string;
  project: Project;
}

export function toProjectJson(project: Project): string {
  const payload: ProjectExport = {
    format: "mashhad-studio/project",
    version: 1,
    exportedAt: new Date().toISOString(),
    project,
  };
  return JSON.stringify(payload, null, 2);
}

/** Accepts both the wrapped export and a bare project object. */
export function fromProjectJson(raw: unknown): Project {
  const candidate =
    raw && typeof raw === "object" && "project" in (raw as Record<string, unknown>)
      ? (raw as ProjectExport).project
      : (raw as Project);

  if (!candidate || typeof candidate !== "object") {
    throw new Error("الملف لا يحتوي على مشروع صالح.");
  }
  if (!Array.isArray((candidate as Project).scenes)) {
    throw new Error("الملف لا يحتوي على مشاهد — تأكدي أنه ملف مشروع مِشهد استوديو.");
  }
  return candidate as Project;
}

/* ------------------------------------------------------------------ */
/* CSV                                                                 */
/* ------------------------------------------------------------------ */

const SHOT_LIST_HEADERS = [
  "رقم المشهد",
  "عنوان المشهد",
  "رقم اللقطة",
  "عنوان اللقطة",
  "داخلي/خارجي",
  "الموقع",
  "الوقت",
  "الشخصيات",
  "نوع اللقطة",
  "زاوية الكاميرا",
  "حركة الكاميرا",
  "العدسة",
  "الإضاءة",
  "الحوار",
  "التعليق الصوتي",
  "المؤثرات الصوتية",
  "المدة (ثانية)",
  "الحالة",
  "ملاحظات الإنتاج",
];

function csvCell(value: string | number): string {
  const s = String(value ?? "");
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toShotListCsv(project: Project): string {
  const rows: string[] = [SHOT_LIST_HEADERS.map(csvCell).join(",")];

  for (const scene of project.scenes) {
    scene.frames.forEach((frame, i) => {
      const names = frame.characterIds
        .map((id) => project.characters.find((c) => c.id === id)?.name)
        .filter(Boolean)
        .join(" / ");

      rows.push(
        [
          scene.number,
          scene.title,
          i + 1,
          frame.title,
          INT_EXT_LABEL[scene.intExt],
          scene.location,
          scene.timeOfDay,
          names,
          frame.shotType,
          frame.cameraAngle,
          frame.cameraMove,
          frame.lens,
          frame.lighting,
          frame.dialogue.replace(/\n/g, " / "),
          frame.voiceover.replace(/\n/g, " / "),
          frame.soundEffects,
          frame.duration,
          FRAME_STATUS_LABEL[frame.status],
          frame.notes.replace(/\n/g, " / "),
        ]
          .map(csvCell)
          .join(","),
      );
    });
  }

  // Excel only detects UTF-8 in a CSV when the BOM is present; without it every
  // Arabic column opens as mojibake.
  return `﻿${rows.join("\r\n")}`;
}

export function downloadShotListCsv(project: Project): boolean {
  return downloadBlob(
    new Blob([toShotListCsv(project)], { type: "text/csv;charset=utf-8" }),
    exportFileName(project.name, "shot-list", "csv"),
  );
}

/** Reads a shot list back in, matching the header names this app writes. */
export function shotListRowsToScenes(rows: string[][]): Array<{
  sceneNumber: number;
  sceneTitle: string;
  frame: Partial<Frame>;
}> {
  if (rows.length < 2) return [];
  const header = rows[0].map((h) => h.trim());
  const at = (name: string) => header.indexOf(name);

  const idx = {
    sceneNumber: at("رقم المشهد"),
    sceneTitle: at("عنوان المشهد"),
    title: at("عنوان اللقطة"),
    shotType: at("نوع اللقطة"),
    cameraAngle: at("زاوية الكاميرا"),
    cameraMove: at("حركة الكاميرا"),
    lens: at("العدسة"),
    lighting: at("الإضاءة"),
    dialogue: at("الحوار"),
    voiceover: at("التعليق الصوتي"),
    soundEffects: at("المؤثرات الصوتية"),
    duration: at("المدة (ثانية)"),
    notes: at("ملاحظات الإنتاج"),
  };

  const cell = (row: string[], i: number) => (i >= 0 ? (row[i] ?? "").trim() : "");

  return rows.slice(1).map((row) => ({
    sceneNumber: Number(cell(row, idx.sceneNumber)) || 1,
    sceneTitle: cell(row, idx.sceneTitle),
    frame: {
      title: cell(row, idx.title),
      shotType: cell(row, idx.shotType),
      cameraAngle: cell(row, idx.cameraAngle),
      cameraMove: cell(row, idx.cameraMove),
      lens: cell(row, idx.lens),
      lighting: cell(row, idx.lighting),
      dialogue: cell(row, idx.dialogue),
      voiceover: cell(row, idx.voiceover),
      soundEffects: cell(row, idx.soundEffects),
      duration: Number(cell(row, idx.duration)) || 4,
      notes: cell(row, idx.notes),
    },
  }));
}

/* ------------------------------------------------------------------ */
/* Prompts                                                             */
/* ------------------------------------------------------------------ */

export function toPromptsText(
  project: Project,
  kind: PromptKind,
  lang: PromptLang,
): string {
  const out: string[] = [
    `# ${project.name}`,
    `النوع: ${kind === "image" ? "برومبتات صور" : kind === "animate" ? "برومبتات تحريك" : "برومبتات فيديو"}`,
    `اللغة: ${lang === "ar" ? "العربية" : "الإنجليزية"}`,
    `التاريخ: ${new Date().toLocaleDateString("ar")}`,
    "",
  ];

  for (const scene of project.scenes) {
    out.push(`\n${"=".repeat(60)}`);
    out.push(`مشهد ${scene.number} — ${scene.title || scene.location}`);
    out.push("=".repeat(60));

    scene.frames.forEach((frame, i) => {
      out.push(`\n--- لقطة ${scene.number}.${i + 1}${frame.title ? ` — ${frame.title}` : ""} ---\n`);
      out.push(
        buildPrompt(kind, { project, scene, frame, characters: project.characters }, lang),
      );
    });
  }

  return out.join("\n");
}

export function downloadPromptsText(
  project: Project,
  kind: PromptKind,
  lang: PromptLang,
): boolean {
  return downloadText(
    toPromptsText(project, kind, lang),
    exportFileName(project.name, `prompts-${kind}-${lang}`, "txt"),
  );
}

/* ------------------------------------------------------------------ */
/* Images                                                              */
/* ------------------------------------------------------------------ */

/**
 * Saves each frame's primary image individually. Browsers throttle rapid
 * successive downloads, so the calls are spaced out.
 */
export async function downloadFrameImages(
  project: Project,
  loadImage: (id: string) => Promise<Blob | undefined>,
  onProgress?: (done: number, total: number) => void,
): Promise<number> {
  const targets: Array<{ scene: Scene; frame: Frame; index: number }> = [];
  for (const scene of project.scenes) {
    scene.frames.forEach((frame, index) => {
      if (frame.images.length) targets.push({ scene, frame, index });
    });
  }

  let saved = 0;
  for (const { scene, frame, index } of targets) {
    const ref = frame.images[frame.primaryImage] ?? frame.images[0];
    const blob = await loadImage(ref.id);
    if (blob) {
      const ext = (ref.mime.split("/")[1] || "png").replace("jpeg", "jpg");
      const shot = `s${String(scene.number).padStart(2, "0")}-f${String(index + 1).padStart(2, "0")}`;
      downloadBlob(blob, exportFileName(project.name, shot, ext));
      saved++;
      onProgress?.(saved, targets.length);
      await new Promise((r) => setTimeout(r, 320));
    }
  }
  return saved;
}

/* ------------------------------------------------------------------ */
/* Summary used by the export screen                                   */
/* ------------------------------------------------------------------ */

export interface ProjectStats {
  scenes: number;
  frames: number;
  characters: number;
  withImages: number;
  ready: number;
  totalDuration: string;
  longestScene: { title: string; duration: string } | null;
}

export function projectStats(project: Project): ProjectStats {
  const frames = project.scenes.flatMap((s) => s.frames);
  const longest = [...project.scenes].sort(
    (a, b) => sceneDuration(b) - sceneDuration(a),
  )[0];

  return {
    scenes: project.scenes.length,
    frames: frames.length,
    characters: project.characters.length,
    withImages: frames.filter((f) => f.images.length > 0).length,
    ready: frames.filter((f) => f.status === "ready").length,
    totalDuration: formatDuration(projectDuration(project)),
    longestScene: longest
      ? {
          title: longest.title || `مشهد ${longest.number}`,
          duration: formatDuration(sceneDuration(longest)),
        }
      : null,
  };
}
