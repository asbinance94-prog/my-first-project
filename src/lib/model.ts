/**
 * Factories and the bridge from parser output to persisted domain objects.
 * Pure functions only — no store, no DOM.
 */

import {
  DEFAULT_PROJECT_SETTINGS,
  SHOT_TYPES,
  CAMERA_ANGLES,
  CAMERA_MOVES,
  LENS_LOOKS,
  LIGHTING_LOOKS,
  MOODS,
  type Character,
  type Frame,
  type Id,
  type Project,
  type ProjectKind,
  type Scene,
} from "@/types/domain";
import type { ParsedScene, ParseResult } from "./parser/script-parser";

export function newId(prefix = "id"): Id {
  const rand =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}${rand}`;
}

export function emptyFrame(sceneId: Id, order: number): Frame {
  return {
    id: newId("frm"),
    sceneId,
    order,
    title: "",
    description: "",
    shotType: SHOT_TYPES[5],
    cameraAngle: CAMERA_ANGLES[0],
    cameraMove: CAMERA_MOVES[0],
    lens: LENS_LOOKS[2],
    characterIds: [],
    characterAction: "",
    dialogue: "",
    voiceover: "",
    soundEffects: "",
    music: "",
    lighting: LIGHTING_LOOKS[0],
    mood: MOODS[0],
    duration: 4,
    notes: "",
    status: "draft",
    images: [],
    primaryImage: 0,
  };
}

export function emptyScene(order: number, number: number): Scene {
  const id = newId("scn");
  return {
    id,
    order,
    number,
    title: "",
    intExt: "",
    location: "",
    timeOfDay: "",
    summary: "",
    characterIds: [],
    rawText: "",
    frames: [emptyFrame(id, 0)],
  };
}

export function emptyCharacter(name = ""): Character {
  return {
    id: newId("chr"),
    name,
    role: "",
    age: "",
    faceFeatures: "",
    skinTone: "",
    hair: "",
    build: "",
    wardrobe: "",
    accessories: "",
    visualStyle: "",
    consistencyNotes: "",
    images: [],
  };
}

export function emptyProject(name: string, kind: ProjectKind = "film"): Project {
  const now = Date.now();
  return {
    id: newId("prj"),
    name,
    kind,
    createdAt: now,
    updatedAt: now,
    archived: false,
    sceneCount: 0,
    frameCount: 0,
    settings: { ...DEFAULT_PROJECT_SETTINGS },
    scriptText: "",
    scenes: [],
    characters: [],
  };
}

/* ------------------------------------------------------------------ */
/* Parser output → domain                                              */
/* ------------------------------------------------------------------ */

/**
 * Builds the shots for one parsed scene.
 *
 * Coverage follows the way a scene is actually blocked: open on the widest
 * shot that establishes the space, then alternate coverage across whoever is
 * speaking, and close on a beat. Dialogue is distributed across the shots so no
 * line is lost, which is what makes the result editable rather than decorative.
 */
function framesForScene(
  scene: ParsedScene,
  sceneId: Id,
  characterIdByName: Map<string, Id>,
): Frame[] {
  const count = scene.suggestedShots;
  const frames: Frame[] = [];
  const perFrame = scene.estimatedDuration / count;

  // Spread the dialogue evenly over the middle shots.
  const dialogueSlots: string[][] = Array.from({ length: count }, () => []);
  scene.dialogue.forEach((line, i) => {
    const slot = Math.min(count - 1, 1 + (i % Math.max(1, count - 1)));
    const prefix = line.parenthetical ? `(${line.parenthetical}) ` : "";
    dialogueSlots[slot].push(`${line.character}: ${prefix}${line.text}`);
  });

  for (let i = 0; i < count; i++) {
    const frame = emptyFrame(sceneId, i);
    const isOpening = i === 0;
    const isClosing = i === count - 1 && count > 2;

    if (isOpening) {
      frame.title = "لقطة تأسيسية للمكان";
      frame.shotType = scene.intExt === "EXT" ? SHOT_TYPES[0] : SHOT_TYPES[2];
      frame.cameraMove = CAMERA_MOVES[0];
      frame.description = scene.summary || `تأسيس ${scene.location || "المكان"}.`;
    } else if (isClosing) {
      frame.title = "لقطة ختام المشهد";
      frame.shotType = SHOT_TYPES[7];
      frame.cameraMove = CAMERA_MOVES[4];
      frame.description = "إغلاق المشهد على ردّ فعل الشخصية.";
    } else {
      const speaker = dialogueSlots[i][0]?.split(":")[0]?.trim();
      frame.title = speaker ? `تغطية ${speaker}` : `لقطة ${i + 1}`;
      // Alternate medium / close so the cut has somewhere to go.
      frame.shotType = i % 2 === 1 ? SHOT_TYPES[5] : SHOT_TYPES[7];
      frame.cameraAngle = CAMERA_ANGLES[0];
      frame.description = speaker ? `${speaker} في إطار الحوار.` : scene.summary;
    }

    frame.dialogue = dialogueSlots[i].join("\n");
    frame.lighting = lightingFor(scene.timeOfDay, scene.intExt);
    frame.duration = Math.max(2, Math.round(perFrame));
    frame.characterIds = scene.characters
      .map((n) => characterIdByName.get(n))
      .filter((v): v is Id => Boolean(v));

    frames.push(frame);
  }

  return frames;
}

function lightingFor(timeOfDay: string, intExt: string): string {
  const t = timeOfDay.toLowerCase();
  if (/ليل|night/.test(t)) return "ضوء ليلي بارد";
  if (/غروب|dusk|مغرب/.test(t)) return "ساعة ذهبية";
  if (/فجر|dawn|صباح|morning/.test(t)) return "ضوء نافذة ناعم";
  if (intExt === "EXT") return "ضوء شمس مباشر";
  return "ضوء نهار طبيعي";
}

export interface BuildOptions {
  /** Create a frame set per scene, rather than a single blank frame. */
  generateFrames: boolean;
}

/**
 * Turns a `ParseResult` into scenes + characters ready to merge into a project.
 * Characters found in the script get a stub sheet so the Characters section has
 * something real to open with.
 */
export function buildFromParse(
  parsed: ParseResult,
  options: BuildOptions = { generateFrames: true },
): { scenes: Scene[]; characters: Character[] } {
  const characters = parsed.characters.map((c) => emptyCharacter(c.name));
  const idByName = new Map(characters.map((c) => [c.name, c.id]));

  const scenes = parsed.scenes.map<Scene>((p, index) => {
    const id = newId("scn");
    return {
      id,
      order: index,
      number: p.number,
      title: p.title,
      intExt: p.intExt,
      location: p.location,
      timeOfDay: p.timeOfDay,
      summary: p.summary,
      characterIds: p.characters
        .map((n) => idByName.get(n))
        .filter((v): v is Id => Boolean(v)),
      rawText: p.rawText,
      frames: options.generateFrames
        ? framesForScene(p, id, idByName)
        : [emptyFrame(id, 0)],
    };
  });

  return { scenes, characters };
}

/* ------------------------------------------------------------------ */
/* Derived values                                                      */
/* ------------------------------------------------------------------ */

export function sceneDuration(scene: Scene): number {
  return scene.frames.reduce((n, f) => n + (f.duration || 0), 0);
}

export function projectDuration(project: Project): number {
  return project.scenes.reduce((n, s) => n + sceneDuration(s), 0);
}

export function frameCount(project: Project): number {
  return project.scenes.reduce((n, s) => n + s.frames.length, 0);
}

/** Share of a scene's frames marked ready, 0–1. */
export function sceneProgress(scene: Scene): number {
  if (!scene.frames.length) return 0;
  return scene.frames.filter((f) => f.status === "ready").length / scene.frames.length;
}

export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return m > 0 ? `${m}:${String(s).padStart(2, "0")}` : `${s} ث`;
}

/** Renumbers scenes and reindexes frames after any reorder. */
export function resequence(scenes: Scene[]): Scene[] {
  return scenes.map((scene, i) => ({
    ...scene,
    order: i,
    number: i + 1,
    frames: scene.frames.map((frame, j) => ({ ...frame, order: j, sceneId: scene.id })),
  }));
}
