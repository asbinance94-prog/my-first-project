/**
 * Domain model for مِشهد استوديو.
 *
 * Every persisted entity carries a plain, serialisable shape so the same objects
 * can move between IndexedDB, a JSON export, and (later) a server API without a
 * translation layer.
 */

export type Id = string;

export type ProjectKind = "film" | "ad" | "educational" | "short" | "comic";
export type AspectRatio = "16:9" | "9:16" | "1:1";
export type Lang = "ar" | "en";
export type FrameStatus = "draft" | "in_progress" | "ready";
export type InteriorExterior = "INT" | "EXT" | "INT_EXT" | "";

export const PROJECT_KIND_LABEL: Record<ProjectKind, string> = {
  film: "فيلم",
  ad: "إعلان",
  educational: "محتوى تعليمي",
  short: "فيديو قصير",
  comic: "قصة مصورة",
};

export const FRAME_STATUS_LABEL: Record<FrameStatus, string> = {
  draft: "مسودة",
  in_progress: "قيد التنفيذ",
  ready: "جاهز",
};

export const INT_EXT_LABEL: Record<InteriorExterior, string> = {
  INT: "داخلي",
  EXT: "خارجي",
  INT_EXT: "داخلي/خارجي",
  "": "—",
};

/** Shot size, ordered widest → tightest so pickers read naturally. */
export const SHOT_TYPES = [
  "لقطة تأسيسية",
  "لقطة واسعة جدًا",
  "لقطة واسعة",
  "لقطة عامة",
  "لقطة متوسطة واسعة",
  "لقطة متوسطة",
  "لقطة متوسطة قريبة",
  "لقطة قريبة",
  "لقطة قريبة جدًا",
  "لقطة تفصيلية",
  "لقطة عبر الكتف",
  "لقطة ثنائية",
  "لقطة جماعية",
  "لقطة من وجهة النظر",
] as const;

export const CAMERA_ANGLES = [
  "مستوى النظر",
  "زاوية مرتفعة",
  "زاوية منخفضة",
  "زاوية علوية عمودية",
  "زاوية مائلة",
  "من مستوى الأرض",
  "من فوق الكتف",
] as const;

export const CAMERA_MOVES = [
  "ثابتة",
  "بان أفقي",
  "تيلت عمودي",
  "تتبّع",
  "دوللي إن",
  "دوللي آوت",
  "زووم إن",
  "زووم آوت",
  "كرين",
  "يد حرة",
  "ستيدي كام",
  "درون",
  "دوللي زووم",
  "دوران حول الشخصية",
] as const;

export const LENS_LOOKS = [
  "عدسة 24mm واسعة",
  "عدسة 35mm طبيعية",
  "عدسة 50mm قياسية",
  "عدسة 85mm بورتريه",
  "عدسة 135mm تقريب",
  "عدسة ماكرو",
  "أنامورفيك سينمائي",
  "عمق ميدان ضحل",
  "عمق ميدان عميق",
] as const;

export const LIGHTING_LOOKS = [
  "ضوء نهار طبيعي",
  "ضوء شمس مباشر",
  "ساعة ذهبية",
  "ضوء نافذة ناعم",
  "إضاءة فلورسنت داخلية",
  "إضاءة منخفضة",
  "إضاءة خلفية",
  "ضوء ليلي بارد",
  "ظلال قوية",
  "إضاءة متوازنة مسطحة",
] as const;

export const MOODS = [
  "محايد",
  "دافئ",
  "متفائل",
  "متوتر",
  "حزين",
  "مرح",
  "مهيب",
  "حالم",
  "غامض",
  "حماسي",
] as const;

export type ShotType = (typeof SHOT_TYPES)[number];
export type CameraAngle = (typeof CAMERA_ANGLES)[number];
export type CameraMove = (typeof CAMERA_MOVES)[number];

/** A reference image. The bytes live in a separate object store keyed by id. */
export interface ImageRef {
  id: Id;
  name: string;
  mime: string;
  width: number;
  height: number;
  /** Set at runtime from the stored blob; never persisted. */
  url?: string;
}

export interface Frame {
  id: Id;
  sceneId: Id;
  /** Position inside its scene; the array order is authoritative, this mirrors it. */
  order: number;
  title: string;
  description: string;
  shotType: string;
  cameraAngle: string;
  cameraMove: string;
  lens: string;
  characterIds: Id[];
  characterAction: string;
  dialogue: string;
  voiceover: string;
  soundEffects: string;
  music: string;
  lighting: string;
  mood: string;
  /** Seconds. */
  duration: number;
  notes: string;
  status: FrameStatus;
  images: ImageRef[];
  /** Index into `images` for the frame's primary visual. */
  primaryImage: number;
}

export interface Scene {
  id: Id;
  order: number;
  number: number;
  title: string;
  intExt: InteriorExterior;
  location: string;
  timeOfDay: string;
  summary: string;
  characterIds: Id[];
  /** The scene's own slice of the original script, kept for reference. */
  rawText: string;
  frames: Frame[];
}

export interface Character {
  id: Id;
  name: string;
  role: string;
  age: string;
  faceFeatures: string;
  skinTone: string;
  hair: string;
  build: string;
  wardrobe: string;
  accessories: string;
  visualStyle: string;
  /** Free-text rules appended verbatim to every prompt this character appears in. */
  consistencyNotes: string;
  images: ImageRef[];
}

export interface ProjectSettings {
  aspectRatio: AspectRatio;
  language: Lang;
  /** Applied to every generated prompt as a global look. */
  visualStyle: string;
  fps: number;
}

export interface ProjectMeta {
  id: Id;
  name: string;
  kind: ProjectKind;
  createdAt: number;
  updatedAt: number;
  archived: boolean;
  /** Denormalised for the projects list, so it need not load every project. */
  sceneCount: number;
  frameCount: number;
}

export interface Project extends ProjectMeta {
  settings: ProjectSettings;
  scriptText: string;
  scenes: Scene[];
  characters: Character[];
}

/** A point-in-time copy kept for the revision history. */
export interface Revision {
  id: Id;
  projectId: Id;
  createdAt: number;
  label: string;
  snapshot: Project;
}

export interface AiSettings {
  /** Empty means "not configured" — the UI must not offer generation. */
  provider: "" | "gemini";
  apiKey: string;
  imageModel: string;
}

export const DEFAULT_AI_SETTINGS: AiSettings = {
  provider: "",
  apiKey: "",
  imageModel: "gemini-2.5-flash-image",
};

export const DEFAULT_PROJECT_SETTINGS: ProjectSettings = {
  aspectRatio: "16:9",
  language: "ar",
  visualStyle: "واقعي سينمائي، ألوان طبيعية، إضاءة ناعمة",
  fps: 25,
};
