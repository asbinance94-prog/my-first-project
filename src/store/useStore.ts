/**
 * Application store.
 *
 * One project is "open" at a time. Every mutation goes through `mutate`, which
 * pushes the previous state onto an undo stack, marks the project dirty, and
 * schedules the autosave — so no call site has to remember to do any of that.
 */

import { create } from "zustand";
import type {
  AiSettings,
  Character,
  Frame,
  Id,
  Project,
  ProjectKind,
  ProjectMeta,
  Scene,
} from "@/types/domain";
import { DEFAULT_AI_SETTINGS } from "@/types/domain";
import { repository } from "@/lib/db/repository";
import {
  emptyCharacter,
  emptyFrame,
  emptyProject,
  emptyScene,
  frameCount,
  newId,
  resequence,
} from "@/lib/model";

export type SaveState = "idle" | "dirty" | "saving" | "saved" | "error";
export type ThemeChoice = "system" | "light" | "dark";

export interface Toast {
  id: string;
  kind: "success" | "error" | "info";
  message: string;
}

const AUTOSAVE_DELAY = 700;
const UNDO_LIMIT = 40;

interface StoreState {
  ready: boolean;
  projects: ProjectMeta[];
  project: Project | null;

  activeSceneId: Id | null;
  activeFrameId: Id | null;

  saveState: SaveState;
  lastSavedAt: number | null;
  toasts: Toast[];

  undoStack: Project[];
  redoStack: Project[];

  ai: AiSettings;
  theme: ThemeChoice;

  /** Object URLs for loaded images, keyed by image id. */
  imageUrls: Record<Id, string>;

  init: () => Promise<void>;
  refreshProjects: () => Promise<void>;

  createProject: (name: string, kind: ProjectKind) => Promise<Id>;
  openProject: (id: Id) => Promise<void>;
  closeProject: () => void;
  duplicateProject: (id: Id) => Promise<void>;
  setArchived: (id: Id, archived: boolean) => Promise<void>;
  deleteProject: (id: Id) => Promise<void>;
  saveNow: () => Promise<void>;
  snapshot: (label: string) => Promise<void>;

  mutate: (recipe: (draft: Project) => void, options?: { silent?: boolean }) => void;
  undo: () => void;
  redo: () => void;

  setActiveScene: (id: Id | null) => void;
  setActiveFrame: (id: Id | null) => void;

  addScene: () => void;
  removeScene: (id: Id) => void;
  moveScene: (from: number, to: number) => void;

  addFrame: (sceneId: Id, atIndex?: number) => Id | null;
  removeFrame: (sceneId: Id, frameId: Id) => void;
  duplicateFrame: (sceneId: Id, frameId: Id) => void;
  moveFrame: (sceneId: Id, from: number, to: number) => void;
  moveFrameToScene: (frameId: Id, fromSceneId: Id, toSceneId: Id) => void;

  addCharacter: (name?: string) => Id | null;
  removeCharacter: (id: Id) => void;

  attachImage: (target: { kind: "frame"; sceneId: Id; frameId: Id } | { kind: "character"; characterId: Id }, file: File) => Promise<void>;
  attachImageBlob: (target: { kind: "frame"; sceneId: Id; frameId: Id } | { kind: "character"; characterId: Id }, blob: Blob, name: string) => Promise<void>;
  detachImage: (target: { kind: "frame"; sceneId: Id; frameId: Id } | { kind: "character"; characterId: Id }, imageId: Id) => Promise<void>;
  loadImageUrls: () => Promise<void>;
  getImageBlob: (id: Id) => Promise<Blob | undefined>;

  setAi: (patch: Partial<AiSettings>) => Promise<void>;
  setTheme: (theme: ThemeChoice) => Promise<void>;

  toast: (kind: Toast["kind"], message: string) => void;
  dismissToast: (id: string) => void;
}

let autosaveTimer: ReturnType<typeof setTimeout> | null = null;

/** Reads an image's intrinsic size; falls back to 0×0 if it cannot be decoded. */
async function measure(blob: Blob): Promise<{ width: number; height: number }> {
  try {
    const bitmap = await createImageBitmap(blob);
    const size = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return size;
  } catch {
    return { width: 0, height: 0 };
  }
}

export const useStore = create<StoreState>((set, get) => ({
  ready: false,
  projects: [],
  project: null,
  activeSceneId: null,
  activeFrameId: null,
  saveState: "idle",
  lastSavedAt: null,
  toasts: [],
  undoStack: [],
  redoStack: [],
  ai: DEFAULT_AI_SETTINGS,
  theme: "system",
  imageUrls: {},

  async init() {
    const repo = repository();
    const [ai, theme] = await Promise.all([
      repo.getSetting<AiSettings>("ai"),
      repo.getSetting<ThemeChoice>("theme"),
    ]);
    set({
      ai: { ...DEFAULT_AI_SETTINGS, ...(ai ?? {}) },
      theme: theme ?? "system",
      ready: true,
    });
    await get().refreshProjects();
  },

  async refreshProjects() {
    set({ projects: await repository().listProjects(true) });
  },

  async createProject(name, kind) {
    const project = emptyProject(name, kind);
    await repository().saveProject(project);
    await get().refreshProjects();
    return project.id;
  },

  async openProject(id) {
    const project = await repository().getProject(id);
    if (!project) {
      get().toast("error", "لم يُعثر على المشروع.");
      return;
    }
    // Release URLs from the previously open project.
    for (const url of Object.values(get().imageUrls)) URL.revokeObjectURL(url);

    set({
      project,
      imageUrls: {},
      activeSceneId: project.scenes[0]?.id ?? null,
      activeFrameId: null,
      undoStack: [],
      redoStack: [],
      saveState: "idle",
    });
    await get().loadImageUrls();
  },

  closeProject() {
    for (const url of Object.values(get().imageUrls)) URL.revokeObjectURL(url);
    set({
      project: null,
      imageUrls: {},
      activeSceneId: null,
      activeFrameId: null,
      undoStack: [],
      redoStack: [],
    });
  },

  async duplicateProject(id) {
    const source = await repository().getProject(id);
    if (!source) return;

    // New ids throughout, but the image ids are shared — the blobs are
    // immutable and reference-counted only by deletion of the whole project.
    const copy: Project = structuredClone(source);
    copy.id = newId("prj");
    copy.name = `${source.name} — نسخة`;
    copy.createdAt = Date.now();
    copy.updatedAt = Date.now();
    copy.archived = false;
    copy.scenes = copy.scenes.map((scene) => {
      const sceneId = newId("scn");
      return {
        ...scene,
        id: sceneId,
        frames: scene.frames.map((f) => ({ ...f, id: newId("frm"), sceneId })),
      };
    });

    await repository().saveProject(copy);
    await get().refreshProjects();
    get().toast("success", "أُنشئت نسخة من المشروع.");
  },

  async setArchived(id, archived) {
    const project = await repository().getProject(id);
    if (!project) return;
    project.archived = archived;
    project.updatedAt = Date.now();
    await repository().saveProject(project);
    if (get().project?.id === id) set({ project });
    await get().refreshProjects();
  },

  async deleteProject(id) {
    await repository().deleteProject(id);
    if (get().project?.id === id) get().closeProject();
    await get().refreshProjects();
    get().toast("success", "حُذف المشروع.");
  },

  async saveNow() {
    const project = get().project;
    if (!project) return;
    set({ saveState: "saving" });
    try {
      const stamped: Project = {
        ...project,
        updatedAt: Date.now(),
        sceneCount: project.scenes.length,
        frameCount: frameCount(project),
      };
      await repository().saveProject(stamped);
      set({ project: stamped, saveState: "saved", lastSavedAt: Date.now() });
      await get().refreshProjects();
    } catch (error) {
      set({ saveState: "error" });
      get().toast(
        "error",
        error instanceof Error && /quota/i.test(error.message)
          ? "امتلأت مساحة التخزين في المتصفح. احذفي صورًا أو مشاريع قديمة."
          : "تعذّر الحفظ. تحققي من مساحة التخزين في المتصفح.",
      );
    }
  },

  async snapshot(label) {
    const project = get().project;
    if (!project) return;
    await repository().putRevision({
      id: newId("rev"),
      projectId: project.id,
      createdAt: Date.now(),
      label,
      snapshot: project,
    });
  },

  mutate(recipe, options) {
    const current = get().project;
    if (!current) return;

    const previous = structuredClone(current);
    const next = structuredClone(current);
    recipe(next);

    const undoStack = options?.silent
      ? get().undoStack
      : [...get().undoStack, previous].slice(-UNDO_LIMIT);

    set({
      project: next,
      undoStack,
      redoStack: options?.silent ? get().redoStack : [],
      saveState: "dirty",
    });

    if (autosaveTimer) clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(() => void get().saveNow(), AUTOSAVE_DELAY);
  },

  undo() {
    const { undoStack, project } = get();
    if (!undoStack.length || !project) return;
    const previous = undoStack[undoStack.length - 1];
    set({
      project: previous,
      undoStack: undoStack.slice(0, -1),
      redoStack: [...get().redoStack, project].slice(-UNDO_LIMIT),
      saveState: "dirty",
    });
    void get().saveNow();
  },

  redo() {
    const { redoStack, project } = get();
    if (!redoStack.length || !project) return;
    const next = redoStack[redoStack.length - 1];
    set({
      project: next,
      redoStack: redoStack.slice(0, -1),
      undoStack: [...get().undoStack, project].slice(-UNDO_LIMIT),
      saveState: "dirty",
    });
    void get().saveNow();
  },

  setActiveScene(id) {
    set({ activeSceneId: id, activeFrameId: null });
  },

  setActiveFrame(id) {
    set({ activeFrameId: id });
  },

  addScene() {
    const project = get().project;
    if (!project) return;
    const scene = emptyScene(project.scenes.length, project.scenes.length + 1);
    get().mutate((draft) => {
      draft.scenes.push(scene);
    });
    set({ activeSceneId: scene.id });
  },

  removeScene(id) {
    const project = get().project;
    if (!project) return;
    const index = project.scenes.findIndex((s) => s.id === id);
    get().mutate((draft) => {
      draft.scenes = resequence(draft.scenes.filter((s) => s.id !== id));
    });
    const remaining = get().project?.scenes ?? [];
    set({
      activeSceneId: remaining[index]?.id ?? remaining[index - 1]?.id ?? null,
      activeFrameId: null,
    });
  },

  moveScene(from, to) {
    get().mutate((draft) => {
      if (from === to || from < 0 || to < 0) return;
      if (from >= draft.scenes.length || to >= draft.scenes.length) return;
      const [moved] = draft.scenes.splice(from, 1);
      draft.scenes.splice(to, 0, moved);
      draft.scenes = resequence(draft.scenes);
    });
  },

  addFrame(sceneId, atIndex) {
    const project = get().project;
    const scene = project?.scenes.find((s) => s.id === sceneId);
    if (!scene) return null;

    const frame = emptyFrame(sceneId, atIndex ?? scene.frames.length);
    get().mutate((draft) => {
      const target = draft.scenes.find((s) => s.id === sceneId);
      if (!target) return;
      const at = atIndex ?? target.frames.length;
      target.frames.splice(at, 0, frame);
      target.frames.forEach((f, i) => (f.order = i));
    });
    return frame.id;
  },

  removeFrame(sceneId, frameId) {
    get().mutate((draft) => {
      const scene = draft.scenes.find((s) => s.id === sceneId);
      if (!scene) return;
      scene.frames = scene.frames.filter((f) => f.id !== frameId);
      scene.frames.forEach((f, i) => (f.order = i));
    });
    if (get().activeFrameId === frameId) set({ activeFrameId: null });
  },

  duplicateFrame(sceneId, frameId) {
    get().mutate((draft) => {
      const scene = draft.scenes.find((s) => s.id === sceneId);
      if (!scene) return;
      const index = scene.frames.findIndex((f) => f.id === frameId);
      if (index < 0) return;
      const copy: Frame = { ...structuredClone(scene.frames[index]), id: newId("frm") };
      scene.frames.splice(index + 1, 0, copy);
      scene.frames.forEach((f, i) => (f.order = i));
    });
  },

  moveFrame(sceneId, from, to) {
    get().mutate((draft) => {
      const scene = draft.scenes.find((s) => s.id === sceneId);
      if (!scene) return;
      if (from === to || from < 0 || to < 0) return;
      if (from >= scene.frames.length || to >= scene.frames.length) return;
      const [moved] = scene.frames.splice(from, 1);
      scene.frames.splice(to, 0, moved);
      scene.frames.forEach((f, i) => (f.order = i));
    });
  },

  moveFrameToScene(frameId, fromSceneId, toSceneId) {
    if (fromSceneId === toSceneId) return;
    get().mutate((draft) => {
      const from = draft.scenes.find((s) => s.id === fromSceneId);
      const to = draft.scenes.find((s) => s.id === toSceneId);
      if (!from || !to) return;
      const index = from.frames.findIndex((f) => f.id === frameId);
      if (index < 0) return;
      const [moved] = from.frames.splice(index, 1);
      moved.sceneId = toSceneId;
      to.frames.push(moved);
      from.frames.forEach((f, i) => (f.order = i));
      to.frames.forEach((f, i) => (f.order = i));
    });
    get().toast("success", "نُقلت اللقطة إلى المشهد الآخر.");
  },

  addCharacter(name) {
    const project = get().project;
    if (!project) return null;
    const character = emptyCharacter(name ?? "");
    get().mutate((draft) => {
      draft.characters.push(character);
    });
    return character.id;
  },

  removeCharacter(id) {
    get().mutate((draft) => {
      draft.characters = draft.characters.filter((c) => c.id !== id);
      // Drop the reference everywhere, or frames keep pointing at a ghost.
      for (const scene of draft.scenes) {
        scene.characterIds = scene.characterIds.filter((c) => c !== id);
        for (const frame of scene.frames) {
          frame.characterIds = frame.characterIds.filter((c) => c !== id);
        }
      }
    });
  },

  async attachImage(target, file) {
    if (!file.type.startsWith("image/")) {
      get().toast("error", "الملف المختار ليس صورة.");
      return;
    }
    await get().attachImageBlob(target, file, file.name);
  },

  async attachImageBlob(target, blob, name) {
    const project = get().project;
    if (!project) return;

    const id = newId("img");
    const { width, height } = await measure(blob);

    try {
      await repository().putImage(id, blob);
    } catch {
      get().toast("error", "تعذّر حفظ الصورة — قد تكون مساحة التخزين ممتلئة.");
      return;
    }

    const url = URL.createObjectURL(blob);
    set({ imageUrls: { ...get().imageUrls, [id]: url } });

    get().mutate((draft) => {
      const ref = { id, name, mime: blob.type || "image/png", width, height };
      if (target.kind === "frame") {
        const scene = draft.scenes.find((s) => s.id === target.sceneId);
        const frame = scene?.frames.find((f) => f.id === target.frameId);
        if (frame) frame.images.push(ref);
      } else {
        const character = draft.characters.find((c) => c.id === target.characterId);
        if (character) character.images.push(ref);
      }
    });
  },

  async detachImage(target, imageId) {
    get().mutate((draft) => {
      if (target.kind === "frame") {
        const scene = draft.scenes.find((s) => s.id === target.sceneId);
        const frame = scene?.frames.find((f) => f.id === target.frameId);
        if (!frame) return;
        const index = frame.images.findIndex((i) => i.id === imageId);
        frame.images = frame.images.filter((i) => i.id !== imageId);
        // Keep the primary pointer inside the array after a removal.
        if (frame.primaryImage >= frame.images.length) {
          frame.primaryImage = Math.max(0, frame.images.length - 1);
        } else if (index < frame.primaryImage) {
          frame.primaryImage -= 1;
        }
      } else {
        const character = draft.characters.find((c) => c.id === target.characterId);
        if (character) character.images = character.images.filter((i) => i.id !== imageId);
      }
    });

    await repository().deleteImage(imageId);
    const urls = { ...get().imageUrls };
    if (urls[imageId]) {
      URL.revokeObjectURL(urls[imageId]);
      delete urls[imageId];
      set({ imageUrls: urls });
    }
  },

  async loadImageUrls() {
    const project = get().project;
    if (!project) return;

    const ids = new Set<Id>();
    for (const scene of project.scenes) {
      for (const frame of scene.frames) for (const img of frame.images) ids.add(img.id);
    }
    for (const character of project.characters) {
      for (const img of character.images) ids.add(img.id);
    }

    const existing = get().imageUrls;
    const next: Record<Id, string> = { ...existing };
    await Promise.all(
      [...ids]
        .filter((id) => !existing[id])
        .map(async (id) => {
          const blob = await repository().getImage(id);
          if (blob) next[id] = URL.createObjectURL(blob);
        }),
    );
    set({ imageUrls: next });
  },

  async getImageBlob(id) {
    return repository().getImage(id);
  },

  async setAi(patch) {
    const ai = { ...get().ai, ...patch };
    set({ ai });
    await repository().putSetting("ai", ai);
  },

  async setTheme(theme) {
    set({ theme });
    await repository().putSetting("theme", theme);
  },

  toast(kind, message) {
    const id = newId("tst");
    set({ toasts: [...get().toasts, { id, kind, message }] });
    setTimeout(() => get().dismissToast(id), 4200);
  },

  dismissToast(id) {
    set({ toasts: get().toasts.filter((t) => t.id !== id) });
  },
}));

/* ------------------------------------------------------------------ */
/* Selectors                                                           */
/* ------------------------------------------------------------------ */

export function useActiveScene(): Scene | null {
  return useStore((s) => s.project?.scenes.find((sc) => sc.id === s.activeSceneId) ?? null);
}

export function useActiveFrame(): Frame | null {
  return useStore((s) => {
    if (!s.activeFrameId) return null;
    for (const scene of s.project?.scenes ?? []) {
      const frame = scene.frames.find((f) => f.id === s.activeFrameId);
      if (frame) return frame;
    }
    return null;
  });
}

export function useCharacter(id: Id | null): Character | null {
  return useStore((s) => (id ? s.project?.characters.find((c) => c.id === id) ?? null : null));
}
