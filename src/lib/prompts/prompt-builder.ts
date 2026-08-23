/**
 * Prompt engine.
 *
 * Produces finished, copy-ready prompts — never a template with gaps. Anything
 * the user has not filled in is omitted rather than emitted as a placeholder,
 * because a prompt containing "[نوع اللقطة]" is worse than one without it.
 *
 * Character identity is locked by repeating the same physical description
 * verbatim in every prompt a character appears in; wardrobe is stated
 * separately so it can change between scenes without the face changing with it.
 */

import type { Character, Frame, Project, Scene } from "@/types/domain";
import { INT_EXT_LABEL } from "@/types/domain";

export type PromptKind = "image" | "animate" | "video";
export type PromptLang = "ar" | "en";

export interface PromptContext {
  project: Project;
  scene: Scene;
  frame: Frame;
  characters: Character[];
}

/* ------------------------------------------------------------------ */
/* Translation tables                                                  */
/* ------------------------------------------------------------------ */

/**
 * Arabic UI vocabulary → the English cinematography terms image and video
 * models are actually trained on. Falls back to the Arabic term when a value is
 * user-authored, which is better than dropping it.
 */
const EN_TERMS: Record<string, string> = {
  // shot size
  "لقطة تأسيسية": "establishing shot",
  "لقطة واسعة جدًا": "extreme wide shot",
  "لقطة واسعة": "wide shot",
  "لقطة عامة": "full shot",
  "لقطة متوسطة واسعة": "medium wide shot",
  "لقطة متوسطة": "medium shot",
  "لقطة متوسطة قريبة": "medium close-up",
  "لقطة قريبة": "close-up",
  "لقطة قريبة جدًا": "extreme close-up",
  "لقطة تفصيلية": "insert detail shot",
  "لقطة عبر الكتف": "over-the-shoulder shot",
  "لقطة ثنائية": "two shot",
  "لقطة جماعية": "group shot",
  "لقطة من وجهة النظر": "POV shot",
  // angle
  "مستوى النظر": "eye-level angle",
  "زاوية مرتفعة": "high angle",
  "زاوية منخفضة": "low angle",
  "زاوية علوية عمودية": "top-down bird's eye angle",
  "زاوية مائلة": "dutch angle",
  "من مستوى الأرض": "ground-level angle",
  "من فوق الكتف": "over-the-shoulder angle",
  // movement
  "ثابتة": "static locked-off camera",
  "بان أفقي": "horizontal pan",
  "تيلت عمودي": "vertical tilt",
  "تتبّع": "tracking shot",
  "دوللي إن": "slow dolly in",
  "دوللي آوت": "slow dolly out",
  "زووم إن": "zoom in",
  "زووم آوت": "zoom out",
  "كرين": "crane move",
  "يد حرة": "handheld camera",
  "ستيدي كام": "steadicam move",
  "درون": "aerial drone move",
  "دوللي زووم": "dolly zoom",
  "دوران حول الشخصية": "orbiting arc around the subject",
  // lens
  "عدسة 24mm واسعة": "24mm wide lens",
  "عدسة 35mm طبيعية": "35mm lens",
  "عدسة 50mm قياسية": "50mm lens",
  "عدسة 85mm بورتريه": "85mm portrait lens",
  "عدسة 135mm تقريب": "135mm telephoto lens",
  "عدسة ماكرو": "macro lens",
  "أنامورفيك سينمائي": "anamorphic cinema lens with subtle horizontal flare",
  "عمق ميدان ضحل": "shallow depth of field",
  "عمق ميدان عميق": "deep focus",
  // light
  "ضوء نهار طبيعي": "natural daylight",
  "ضوء شمس مباشر": "hard direct sunlight",
  "ساعة ذهبية": "golden hour light",
  "ضوء نافذة ناعم": "soft window light",
  "إضاءة فلورسنت داخلية": "overhead fluorescent interior light",
  "إضاءة منخفضة": "low-key lighting",
  "إضاءة خلفية": "backlit rim light",
  "ضوء ليلي بارد": "cool night lighting",
  "ظلال قوية": "strong directional shadows",
  "إضاءة متوازنة مسطحة": "even flat lighting",
  // mood
  "محايد": "neutral",
  "دافئ": "warm",
  "متفائل": "hopeful",
  "متوتر": "tense",
  "حزين": "melancholic",
  "مرح": "playful",
  "مهيب": "solemn",
  "حالم": "dreamlike",
  "غامض": "mysterious",
  "حماسي": "energetic",
  // int/ext
  "داخلي": "interior",
  "خارجي": "exterior",
  "داخلي/خارجي": "interior/exterior",
};

function en(term: string): string {
  const t = term.trim();
  if (!t) return "";
  return EN_TERMS[t] ?? t;
}

const ASPECT_HINT: Record<string, string> = {
  "16:9": "16:9 widescreen",
  "9:16": "9:16 vertical",
  "1:1": "1:1 square",
};

/* ------------------------------------------------------------------ */
/* Character identity block                                            */
/* ------------------------------------------------------------------ */

/**
 * The identity lock. Physical traits go in one sentence that is repeated
 * byte-for-byte across every prompt; wardrobe is appended separately so a
 * costume change never drags the face with it.
 */
export function characterIdentity(character: Character, lang: PromptLang): string {
  const physical = [
    character.age && (lang === "ar" ? `العمر ${character.age}` : `age ${character.age}`),
    character.faceFeatures,
    character.skinTone,
    character.hair,
    character.build,
  ]
    .filter(Boolean)
    .join("، ");

  if (!physical && !character.wardrobe) return "";

  if (lang === "ar") {
    const parts = [`${character.name}`];
    if (physical) parts.push(physical);
    if (character.wardrobe) parts.push(`يرتدي ${character.wardrobe}`);
    if (character.accessories) parts.push(character.accessories);
    return parts.join(" — ");
  }

  const parts = [character.name];
  if (physical) parts.push(physical);
  if (character.wardrobe) parts.push(`wearing ${character.wardrobe}`);
  if (character.accessories) parts.push(character.accessories);
  return parts.join(" — ");
}

function consistencyRules(characters: Character[], lang: PromptLang): string[] {
  const rules: string[] = [];
  for (const c of characters) {
    if (c.consistencyNotes.trim()) rules.push(c.consistencyNotes.trim());
  }
  if (!characters.length) return rules;

  rules.push(
    lang === "ar"
      ? "حافظ على ثبات ملامح الوجه ولون البشرة والشعر ونسب الجسم لكل شخصية تمامًا كما وُصفت أعلاه، دون أي تغيير بين اللقطات. الملابس وحدها هي ما قد يتغير."
      : "Keep every character's facial features, skin tone, hair and body proportions exactly as described above, identical across all shots. Only wardrobe may change.",
  );
  return rules;
}

/* ------------------------------------------------------------------ */
/* Shared scene description                                            */
/* ------------------------------------------------------------------ */

function sceneSetting(ctx: PromptContext, lang: PromptLang): string {
  const { scene } = ctx;
  const place = [
    scene.intExt ? (lang === "ar" ? INT_EXT_LABEL[scene.intExt] : en(INT_EXT_LABEL[scene.intExt])) : "",
    scene.location,
    scene.timeOfDay,
  ]
    .filter(Boolean)
    .join(lang === "ar" ? "، " : ", ");
  return place;
}

function presentCharacters(ctx: PromptContext): Character[] {
  return ctx.characters.filter((c) => ctx.frame.characterIds.includes(c.id));
}

/** Drops empty entries and joins with the right separator for the language. */
function line(label: string, value: string): string | null {
  const v = value.trim();
  return v ? `${label}: ${v}` : null;
}

/* ------------------------------------------------------------------ */
/* Image prompt                                                        */
/* ------------------------------------------------------------------ */

export function buildImagePrompt(ctx: PromptContext, lang: PromptLang): string {
  const { project, scene, frame } = ctx;
  const cast = presentCharacters(ctx);
  const setting = sceneSetting(ctx, lang);

  if (lang === "en") {
    const body = [
      line("Shot", en(frame.shotType)),
      line("Angle", en(frame.cameraAngle)),
      line("Lens", en(frame.lens)),
      line("Setting", setting),
      line("Action", frame.description || frame.characterAction || scene.summary),
      line("Lighting", en(frame.lighting)),
      line("Mood", en(frame.mood)),
      line("Style", project.settings.visualStyle),
      line("Framing", ASPECT_HINT[project.settings.aspectRatio] ?? ""),
    ].filter(Boolean) as string[];

    const identity = cast
      .map((c) => characterIdentity(c, "en"))
      .filter(Boolean)
      .map((s) => `- ${s}`);

    const rules = consistencyRules(cast, "en");

    return [
      `A single cinematic still frame. ${body.join(". ")}.`,
      identity.length ? `\nCharacters in frame:\n${identity.join("\n")}` : "",
      rules.length ? `\nConsistency:\n${rules.map((r) => `- ${r}`).join("\n")}` : "",
      "\nNo text, no watermark, no logo, no subtitles in the image.",
    ]
      .filter(Boolean)
      .join("\n")
      .trim();
  }

  const body = [
    line("نوع اللقطة", frame.shotType),
    line("زاوية الكاميرا", frame.cameraAngle),
    line("العدسة", frame.lens),
    line("المكان والزمن", setting),
    line("الحدث", frame.description || frame.characterAction || scene.summary),
    line("الإضاءة", frame.lighting),
    line("الحالة الشعورية", frame.mood),
    line("الأسلوب البصري", project.settings.visualStyle),
    line("نسبة الإطار", project.settings.aspectRatio),
  ].filter(Boolean) as string[];

  const identity = cast
    .map((c) => characterIdentity(c, "ar"))
    .filter(Boolean)
    .map((s) => `- ${s}`);

  const rules = consistencyRules(cast, "ar");

  return [
    "لقطة سينمائية ثابتة واحدة.",
    body.map((b) => `- ${b}`).join("\n"),
    identity.length ? `\nالشخصيات في الإطار:\n${identity.join("\n")}` : "",
    rules.length ? `\nثبات الهوية:\n${rules.map((r) => `- ${r}`).join("\n")}` : "",
    "\nبدون أي نص أو علامة مائية أو شعار داخل الصورة.",
  ]
    .filter(Boolean)
    .join("\n")
    .trim();
}

/* ------------------------------------------------------------------ */
/* Animate prompt (still → motion)                                     */
/* ------------------------------------------------------------------ */

export function buildAnimatePrompt(ctx: PromptContext, lang: PromptLang): string {
  const { frame } = ctx;
  const move = frame.cameraMove;

  if (lang === "en") {
    const parts = [
      line("Camera", en(move)),
      line("Subject motion", frame.characterAction || frame.description),
      line("Duration", `${frame.duration} seconds`),
      line("Mood", en(frame.mood)),
    ].filter(Boolean) as string[];

    return [
      "Animate this still image into a short cinematic clip.",
      parts.map((p) => `- ${p}`).join("\n"),
      "- Keep the subject's face, proportions and wardrobe identical to the source image.",
      "- Natural motion only, no morphing, no added or removed characters, no text overlays.",
    ].join("\n");
  }

  const parts = [
    line("حركة الكاميرا", move),
    line("حركة العناصر", frame.characterAction || frame.description),
    line("المدة", `${frame.duration} ثانية`),
    line("الحالة الشعورية", frame.mood),
  ].filter(Boolean) as string[];

  return [
    "حرّك هذه الصورة الثابتة إلى مقطع سينمائي قصير.",
    parts.map((p) => `- ${p}`).join("\n"),
    "- حافظ على وجه الشخصية ونسبها وملابسها مطابقة تمامًا للصورة الأصلية.",
    "- حركة طبيعية فقط، بدون تشوّه أو إضافة أو حذف شخصيات، وبدون أي نص على الصورة.",
  ].join("\n");
}

/* ------------------------------------------------------------------ */
/* Video prompt (Veo-shaped)                                           */
/* ------------------------------------------------------------------ */

/**
 * Structured for text-to-video models such as Google Veo, which respond better
 * to explicit subject / action / camera / audio sections than to one long
 * sentence. Dialogue is quoted so the model treats it as spoken audio.
 */
export function buildVideoPrompt(ctx: PromptContext, lang: PromptLang): string {
  const { project, scene, frame } = ctx;
  const cast = presentCharacters(ctx);
  const setting = sceneSetting(ctx, lang);

  const spoken = frame.dialogue.trim();
  const vo = frame.voiceover.trim();

  if (lang === "en") {
    const sections = [
      line("Scene", setting),
      line("Subject", cast.map((c) => characterIdentity(c, "en")).filter(Boolean).join(" | ")),
      line("Action", frame.characterAction || frame.description || scene.summary),
      line("Camera", `${en(frame.shotType)}, ${en(frame.cameraAngle)}, ${en(frame.cameraMove)}`),
      line("Lens", en(frame.lens)),
      line("Lighting", en(frame.lighting)),
      line("Mood", en(frame.mood)),
      line("Style", project.settings.visualStyle),
      line("Aspect ratio", ASPECT_HINT[project.settings.aspectRatio] ?? ""),
      line("Duration", `${frame.duration} seconds`),
      line("Sound design", frame.soundEffects),
      line("Music", frame.music),
    ].filter(Boolean) as string[];

    const audio: string[] = [];
    if (spoken) audio.push(`Dialogue (spoken on camera): "${spoken.replace(/\n/g, " / ")}"`);
    if (vo) audio.push(`Voiceover (off camera): "${vo.replace(/\n/g, " / ")}"`);

    const rules = consistencyRules(cast, "en");

    return [
      sections.map((s) => `${s}`).join("\n"),
      audio.length ? `\n${audio.join("\n")}` : "",
      rules.length ? `\nConsistency:\n${rules.map((r) => `- ${r}`).join("\n")}` : "",
      "\nNegative: no on-screen text, no subtitles, no watermark, no distorted hands or faces.",
    ]
      .filter(Boolean)
      .join("\n")
      .trim();
  }

  const sections = [
    line("المشهد", setting),
    line("الشخصيات", cast.map((c) => characterIdentity(c, "ar")).filter(Boolean).join(" | ")),
    line("الحدث", frame.characterAction || frame.description || scene.summary),
    line("الكاميرا", [frame.shotType, frame.cameraAngle, frame.cameraMove].filter(Boolean).join("، ")),
    line("العدسة", frame.lens),
    line("الإضاءة", frame.lighting),
    line("الحالة الشعورية", frame.mood),
    line("الأسلوب البصري", project.settings.visualStyle),
    line("نسبة الإطار", project.settings.aspectRatio),
    line("المدة", `${frame.duration} ثانية`),
    line("المؤثرات الصوتية", frame.soundEffects),
    line("الموسيقى", frame.music),
  ].filter(Boolean) as string[];

  const audio: string[] = [];
  if (spoken) audio.push(`الحوار (منطوق أمام الكاميرا): "${spoken.replace(/\n/g, " / ")}"`);
  if (vo) audio.push(`التعليق الصوتي (خارج الكادر): "${vo.replace(/\n/g, " / ")}"`);

  const rules = consistencyRules(cast, "ar");

  return [
    sections.join("\n"),
    audio.length ? `\n${audio.join("\n")}` : "",
    rules.length ? `\nثبات الهوية:\n${rules.map((r) => `- ${r}`).join("\n")}` : "",
    "\nاستبعد: أي نص على الشاشة، ترجمة، علامة مائية، أو تشوّه في الأيدي والوجوه.",
  ]
    .filter(Boolean)
    .join("\n")
    .trim();
}

/* ------------------------------------------------------------------ */
/* Dispatch                                                            */
/* ------------------------------------------------------------------ */

export function buildPrompt(kind: PromptKind, ctx: PromptContext, lang: PromptLang): string {
  switch (kind) {
    case "image":
      return buildImagePrompt(ctx, lang);
    case "animate":
      return buildAnimatePrompt(ctx, lang);
    case "video":
      return buildVideoPrompt(ctx, lang);
  }
}

export const PROMPT_KIND_LABEL: Record<PromptKind, string> = {
  image: "برومبت صورة",
  animate: "برومبت تحريك",
  video: "برومبت فيديو",
};

/** Every prompt for a whole scene, for the bulk export. */
export function buildScenePrompts(
  project: Project,
  scene: Scene,
  kind: PromptKind,
  lang: PromptLang,
): Array<{ frame: Frame; prompt: string }> {
  return scene.frames.map((frame) => ({
    frame,
    prompt: buildPrompt(kind, { project, scene, frame, characters: project.characters }, lang),
  }));
}
