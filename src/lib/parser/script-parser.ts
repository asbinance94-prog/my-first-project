/**
 * Script analysis engine.
 *
 * Pure and framework-free on purpose: the UI imports the result, and the unit
 * tests drive this file directly. Nothing here touches the DOM or the store.
 *
 * Handles two very different inputs:
 *   1. Formatted screenplays — Arabic ("مشهد ٣ — داخلي. الفصل — نهارًا") or
 *      English ("INT. CLASSROOM - DAY").
 *   2. Unformatted prose — segmented by paragraph plus signals that the place,
 *      time, or situation changed.
 */

import type { InteriorExterior } from "@/types/domain";

export interface ParsedCharacter {
  name: string;
  /** How many dialogue cues the character has across the script. */
  lineCount: number;
}

export interface ParsedDialogue {
  character: string;
  text: string;
  /** Parenthetical delivery note, e.g. "(بهدوء)". */
  parenthetical: string;
}

export interface ParsedScene {
  number: number;
  title: string;
  intExt: InteriorExterior;
  location: string;
  timeOfDay: string;
  summary: string;
  characters: string[];
  dialogue: ParsedDialogue[];
  /** Nouns/props worth putting in front of the camera. */
  visualElements: string[];
  suggestedShots: number;
  /** Seconds. */
  estimatedDuration: number;
  rawText: string;
  headingLine: string;
}

export interface ParseResult {
  scenes: ParsedScene[];
  characters: ParsedCharacter[];
  /** True when no real slug lines were found and prose segmentation was used. */
  usedFallbackSegmentation: boolean;
  warnings: string[];
}

/* ------------------------------------------------------------------ */
/* Vocabulary                                                          */
/* ------------------------------------------------------------------ */

const AR_INT = ["داخلي", "داخل"];
const AR_EXT = ["خارجي", "خارج"];

/**
 * JavaScript's `\b` is defined in terms of ASCII `\w`, so it never fires next to
 * an Arabic letter — `/\bصباح\b/` matches nothing useful. These lookarounds are
 * the script-agnostic equivalent and work for Latin and Arabic alike.
 */
const EDGE_BEFORE = String.raw`(?<![\p{L}\p{N}_])`;
const EDGE_AFTER = String.raw`(?![\p{L}\p{N}_])`;

function word(body: string, flags = "u"): RegExp {
  return new RegExp(`${EDGE_BEFORE}(?:${body})${EDGE_AFTER}`, flags);
}

/**
 * Matched against text that has already been through `normalizeArabic`, so the
 * Arabic forms here are written without diacritics ("صباحا", not "صباحًا").
 * The label on the right is what the UI shows.
 */
const TIME_WORDS: Array<[RegExp, string]> = [
  [word("صباحا|الصباح"), "صباحًا"],
  [word("ظهرا|الظهر"), "ظهرًا"],
  [word("عصرا|العصر"), "عصرًا"],
  [word("مغربا|المغرب|غروبا?|الغروب"), "غروبًا"],
  [word("مساء|المساء"), "مساءً"],
  [word("ليلا|الليل"), "ليلًا"],
  [word("فجرا|الفجر"), "فجرًا"],
  [word("نهارا|النهار"), "نهارًا"],
  [word("مستمر"), "مستمر"],
  [word("MORNING", "iu"), "MORNING"],
  [word("AFTERNOON", "iu"), "AFTERNOON"],
  [word("EVENING", "iu"), "EVENING"],
  [word("NIGHT", "iu"), "NIGHT"],
  [word("DAWN", "iu"), "DAWN"],
  [word("DUSK", "iu"), "DUSK"],
  [word("CONTINUOUS", "iu"), "CONTINUOUS"],
  [word("LATER", "iu"), "LATER"],
  [word("DAY", "iu"), "DAY"],
];

/** Words that look like names but never are, so they stay out of the cast. */
const NOT_A_NAME = new Set([
  "قطع",
  "مشهد",
  "نهاية",
  "البداية",
  "النهاية",
  "داخلي",
  "خارجي",
  "صوت",
  "الجميع",
  "ملاحظة",
  "CUT",
  "FADE",
  "END",
  "INT",
  "EXT",
  "TITLE",
  "SUPER",
]);

/** Props/scenery worth surfacing as visual elements per scene. */
const VISUAL_NOUNS = [
  "سبورة",
  "مكتب",
  "كرسي",
  "نافذة",
  "باب",
  "بوابة",
  "ساحة",
  "ممر",
  "درج",
  "حقيبة",
  "دفتر",
  "كتاب",
  "قلم",
  "جرس",
  "علم",
  "شجرة",
  "سيارة",
  "حافلة",
  "لوحة",
  "شاشة",
  "هاتف",
  "كاميرا",
  "ميدالية",
  "كأس",
  "مجسم",
  "ملصق",
  "زي",
  "طاولة",
  "مسرح",
  "ميكروفون",
  "جهاز عرض",
];

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */

const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";

/** Arabic-Indic digits → ASCII, so "مشهد ١٢" and "مشهد 12" behave the same. */
export function normalizeDigits(input: string): string {
  return input.replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)));
}

/** Strips tatweel and the diacritics that would otherwise break word matching. */
export function normalizeArabic(input: string): string {
  return input
    .replace(/[ـ]/g, "")
    .replace(/[ً-ٰٟ]/g, "")
    .replace(/[‏‎؜]/g, "");
}

function clean(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

/** Trims the punctuation screenplays use as separators from both ends. */
function trimSeparators(s: string): string {
  return s.replace(/^[\s\-–—.:,،|/\\]+/u, "").replace(/[\s\-–—.:,،|/\\]+$/u, "");
}

function isBlank(line: string): boolean {
  return line.trim().length === 0;
}

/* ------------------------------------------------------------------ */
/* Scene heading detection                                             */
/* ------------------------------------------------------------------ */

/**
 * A slug line is recognised when a line *starts with* an interior/exterior
 * marker, optionally preceded by a scene number ("مشهد ٣ —", "12."). Requiring
 * the marker up front is what stops prose like "خرج من الفصل" or an English
 * sentence containing "external" from being read as a new scene.
 */
export function matchSceneHeading(rawLine: string): {
  intExt: InteriorExterior;
  number: number | null;
  rest: string;
} | null {
  const line = normalizeArabic(normalizeDigits(rawLine)).trim();
  if (!line || line.length > 120) return null;

  // Optional leading scene number, in either language.
  const numbered = line.match(
    /^(?:(?:مشهد|المشهد|SCENE|SC)\s*[.:#-]?\s*)?(\d{1,3})?\s*[-–—.:)]?\s*(.*)$/iu,
  );
  if (!numbered) return null;

  const explicitNumber = numbered[1] ? Number(numbered[1]) : null;
  let rest = (numbered[2] ?? "").trim();

  // A bare "مشهد 4" heading with the slug on the same or next line.
  const intExt = leadingIntExt(rest);
  if (intExt === null) return null;

  rest = trimSeparators(rest.slice(intExt.consumed));
  return { intExt: intExt.value, number: explicitNumber, rest };
}

/** Reads an INT/EXT marker off the front of a string. */
function leadingIntExt(
  s: string,
): { value: InteriorExterior; consumed: number } | null {
  const t = s.trimStart();
  const offset = s.length - t.length;

  // Combined forms first — "INT./EXT." must not match bare "INT.".
  const combined = t.match(
    /^(?:INT\.?\s*\/\s*EXT\.?|EXT\.?\s*\/\s*INT\.?|I\s*\/\s*E)\.?/iu,
  );
  if (combined) return { value: "INT_EXT", consumed: offset + combined[0].length };

  const arCombined = t.match(
    new RegExp(
      `^(?:(?:${AR_INT.join("|")})\\s*/\\s*(?:${AR_EXT.join("|")})|(?:${AR_EXT.join(
        "|",
      )})\\s*/\\s*(?:${AR_INT.join("|")}))`,
      "u",
    ),
  );
  if (arCombined) return { value: "INT_EXT", consumed: offset + arCombined[0].length };

  const en = t.match(/^(INT|EXT)\.?(?=[\s.\-–—:]|$)/iu);
  if (en) {
    return {
      value: en[1].toUpperCase() === "INT" ? "INT" : "EXT",
      consumed: offset + en[0].length,
    };
  }

  const ar = t.match(
    new RegExp(`^(${[...AR_INT, ...AR_EXT].join("|")})(?=[\\s.\\-–—:،]|$)`, "u"),
  );
  if (ar) {
    return {
      value: AR_INT.includes(ar[1]) ? "INT" : "EXT",
      consumed: offset + ar[0].length,
    };
  }

  return null;
}

/** Pulls the time-of-day out of a slug line's tail and returns both halves. */
export function splitLocationAndTime(rest: string): {
  location: string;
  timeOfDay: string;
} {
  const normalized = normalizeArabic(rest);

  for (const [re, label] of TIME_WORDS) {
    const m = normalized.match(re);
    if (!m) continue;
    // Only treat it as the time slot when it sits in the tail of the line.
    const at = m.index ?? 0;
    if (at < normalized.length * 0.4 && normalized.length > 12) continue;
    const location = trimSeparators(normalized.slice(0, at));
    return { location: clean(location), timeOfDay: label };
  }

  return { location: clean(trimSeparators(normalized)), timeOfDay: "" };
}

/* ------------------------------------------------------------------ */
/* Dialogue + character detection                                      */
/* ------------------------------------------------------------------ */

/**
 * Two dialogue conventions are supported:
 *   "اسم: نص الحوار"           — inline, common in Arabic drafts
 *   "اسم\n(بهدوء)\nنص الحوار"  — screenplay cue block
 */
function extractDialogue(lines: string[]): ParsedDialogue[] {
  const out: ParsedDialogue[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    // Inline "NAME: text"
    const inline = line.match(/^([^:：]{2,40})[:：]\s*(.+)$/u);
    if (inline && looksLikeName(inline[1])) {
      const { text, parenthetical } = splitParenthetical(inline[2]);
      out.push({ character: clean(inline[1]), text: clean(text), parenthetical });
      continue;
    }

    // Cue block: a short name-only line followed by dialogue.
    if (looksLikeCue(line) && i + 1 < lines.length) {
      let j = i + 1;
      let parenthetical = "";
      const par = lines[j]?.trim().match(/^[(（](.+)[)）]$/u);
      if (par) {
        parenthetical = clean(par[1]);
        j++;
      }
      const body: string[] = [];
      while (j < lines.length && !isBlank(lines[j]) && !looksLikeCue(lines[j].trim())) {
        body.push(lines[j].trim());
        j++;
      }
      if (body.length) {
        out.push({
          character: clean(line.replace(/[(（].*$/u, "")),
          text: clean(body.join(" ")),
          parenthetical,
        });
        i = j - 1;
      }
    }
  }

  return out;
}

function splitParenthetical(s: string): { text: string; parenthetical: string } {
  const m = s.match(/^\s*[(（](.+?)[)）]\s*(.*)$/u);
  if (m) return { parenthetical: clean(m[1]), text: m[2] };
  return { parenthetical: "", text: s };
}

function looksLikeName(s: string): boolean {
  const t = clean(normalizeArabic(s));
  if (!t || t.length > 40) return false;
  if (NOT_A_NAME.has(t.toUpperCase())) return false;
  // A name is short and has no sentence punctuation.
  if (/[.!؟?،,]/u.test(t)) return false;
  const words = t.split(/\s+/);
  if (words.length > 4) return false;
  return /[\p{L}]/u.test(t);
}

/** A standalone character cue: a short name-only line, often "اسم (تابع)". */
function looksLikeCue(line: string): boolean {
  const t = clean(normalizeArabic(line)).replace(/[(（].*$/u, "").trim();
  if (!looksLikeName(t)) return false;
  if (t.split(/\s+/).length > 3) return false;
  // English cues are conventionally uppercase; Arabic has no case, so any
  // short standalone line qualifies.
  if (/^[A-Za-z\s.'-]+$/u.test(t)) return t === t.toUpperCase();
  return true;
}

/* ------------------------------------------------------------------ */
/* Per-scene enrichment                                                */
/* ------------------------------------------------------------------ */

function extractVisualElements(text: string): string[] {
  const normalized = normalizeArabic(text);
  const found = new Set<string>();
  for (const noun of VISUAL_NOUNS) {
    if (normalized.includes(noun)) found.add(noun);
  }
  return [...found].slice(0, 8);
}

/**
 * Shot count heuristic: a scene needs at least a wide and a close, then one more
 * shot per dialogue exchange and per chunk of action.
 */
function suggestShotCount(scene: {
  dialogue: ParsedDialogue[];
  actionText: string;
  characters: string[];
}): number {
  const actionWords = scene.actionText.split(/\s+/).filter(Boolean).length;
  let shots = 2;
  shots += Math.min(6, Math.ceil(scene.dialogue.length / 2));
  shots += Math.min(4, Math.floor(actionWords / 45));
  if (scene.characters.length >= 3) shots += 1;
  return Math.max(2, Math.min(12, shots));
}

/**
 * Duration heuristic, in seconds. Arabic dialogue runs ~2.6 words/second when
 * performed; action beats are slower to read than to watch, so they are damped.
 */
function estimateDuration(dialogue: ParsedDialogue[], actionText: string): number {
  const dialogueWords = dialogue.reduce(
    (n, d) => n + d.text.split(/\s+/).filter(Boolean).length,
    0,
  );
  const actionWords = actionText.split(/\s+/).filter(Boolean).length;
  const seconds = dialogueWords / 2.6 + actionWords / 5.5;
  return Math.max(4, Math.round(seconds));
}

function buildSummary(actionText: string, dialogue: ParsedDialogue[]): string {
  const firstAction = actionText.split(/(?<=[.!؟?])\s+/u).filter(Boolean)[0];
  if (firstAction && firstAction.length > 15) return clean(firstAction).slice(0, 220);
  if (dialogue.length) {
    return clean(`${dialogue[0].character} يقول: ${dialogue[0].text}`).slice(0, 220);
  }
  return clean(actionText).slice(0, 220);
}

function titleFor(location: string, timeOfDay: string, index: number): string {
  if (location) return timeOfDay ? `${location} — ${timeOfDay}` : location;
  return `مشهد ${index}`;
}

/* ------------------------------------------------------------------ */
/* Fallback segmentation for unformatted prose                         */
/* ------------------------------------------------------------------ */

/** Phrases that signal the story moved somewhere or somewhen else. */
const SHIFT_MARKERS = [
  word("في اليوم التالي"),
  word("في صباح"),
  word("بعد (?:قليل|ساعة|ساعتين|أيام|يومين|أسبوع)"),
  word("لاحقا"),
  word("وفي\\s+(?:الفصل|الساحة|البيت|المدرسة|الملعب|الممر)"),
  word("(?:انتقل|عاد|وصل|اتجه)(?:ت|وا)?\\s+إلى"),
  word("(?:دخل|خرج)(?:ت|وا)?\\s+\\S+"),
  word("من جهة أخرى"),
  word("في هذه الأثناء"),
  word("في المساء"),
];

function segmentProse(text: string): string[] {
  const paragraphs = text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (paragraphs.length <= 1) {
    // One dense block: split on sentence groups instead of returning a single scene.
    const sentences = text.split(/(?<=[.!؟?])\s+/u).filter((s) => s.trim());
    const chunks: string[] = [];
    for (let i = 0; i < sentences.length; i += 4) {
      chunks.push(sentences.slice(i, i + 4).join(" ").trim());
    }
    return chunks.filter(Boolean);
  }

  // Merge paragraphs until a shift marker or enough material accumulates.
  const chunks: string[] = [];
  let current: string[] = [];
  for (const p of paragraphs) {
    const starts = SHIFT_MARKERS.some((re) => re.test(normalizeArabic(p)));
    const heavy = current.join(" ").split(/\s+/).length > 110;
    if (current.length && (starts || heavy)) {
      chunks.push(current.join("\n\n"));
      current = [];
    }
    current.push(p);
  }
  if (current.length) chunks.push(current.join("\n\n"));
  return chunks;
}

/**
 * Best-effort place guess from prose, used only in fallback mode. Walks every
 * prepositional phrase and takes the first that is not itself a time expression,
 * so "في اليوم التالي" does not get filed as a location.
 */
function guessLocation(text: string): string {
  const t = normalizeArabic(text);
  const re = new RegExp(
    `${EDGE_BEFORE}(?:في|داخل|أمام|عند|قرب|بجانب)\\s+((?:ال)?[\\p{L}]+(?:\\s+(?:ال)?[\\p{L}]+)?)`,
    "gu",
  );
  for (const m of t.matchAll(re)) {
    const candidate = clean(m[1]);
    if (!candidate) continue;
    if (TIME_WORDS.some(([wordRe]) => wordRe.test(candidate))) continue;
    if (/^(?:اليوم|الغد|الأمس|هذه|ذلك|تلك|هذا)\b/u.test(candidate)) continue;
    return candidate;
  }
  return "";
}

function guessTime(text: string): string {
  const t = normalizeArabic(text);
  for (const [re, label] of TIME_WORDS) {
    if (re.test(t)) return label;
  }
  return "";
}

/* ------------------------------------------------------------------ */
/* Entry point                                                         */
/* ------------------------------------------------------------------ */

export function parseScript(input: string): ParseResult {
  const warnings: string[] = [];
  const text = input.replace(/\r\n?/g, "\n");

  if (!text.trim()) {
    return { scenes: [], characters: [], usedFallbackSegmentation: false, warnings };
  }

  const lines = text.split("\n");

  // Pass 1 — locate slug lines.
  const marks: Array<{ line: number; heading: NonNullable<ReturnType<typeof matchSceneHeading>> }> =
    [];
  lines.forEach((line, i) => {
    const heading = matchSceneHeading(line);
    if (heading) marks.push({ line: i, heading });
  });

  const scenes: ParsedScene[] = [];
  let usedFallback = false;

  if (marks.length > 0) {
    // Any text before the first slug line is a preamble, not a scene.
    const preamble = lines.slice(0, marks[0].line).join("\n").trim();
    if (preamble) {
      warnings.push("تم تجاهل نص قبل أول عنوان مشهد واعتباره مقدمة.");
    }

    marks.forEach((mark, idx) => {
      const start = mark.line + 1;
      const end = idx + 1 < marks.length ? marks[idx + 1].line : lines.length;
      const bodyLines = lines.slice(start, end);
      const body = bodyLines.join("\n").trim();

      const { location, timeOfDay } = splitLocationAndTime(mark.heading.rest);
      scenes.push(
        buildScene({
          number: mark.heading.number ?? idx + 1,
          intExt: mark.heading.intExt,
          location,
          timeOfDay,
          bodyLines,
          rawText: `${lines[mark.line].trim()}\n${body}`.trim(),
          headingLine: lines[mark.line].trim(),
          fallbackIndex: idx + 1,
        }),
      );
    });
  } else {
    usedFallback = true;
    warnings.push(
      "لم يُعثر على عناوين مشاهد بصيغة معروفة، فتم التقسيم منطقيًا حسب تغيّر المكان والزمن والحدث. راجعي التقسيم قبل اعتماده.",
    );
    segmentProse(text).forEach((chunk, idx) => {
      const chunkLines = chunk.split("\n");
      scenes.push(
        buildScene({
          number: idx + 1,
          intExt: "",
          location: guessLocation(chunk),
          timeOfDay: guessTime(chunk),
          bodyLines: chunkLines,
          rawText: chunk,
          headingLine: "",
          fallbackIndex: idx + 1,
        }),
      );
    });
  }

  // Renumber sequentially when the script's own numbers are missing or messy.
  const numbersAreSane =
    scenes.every((s, i) => s.number === i + 1) ||
    new Set(scenes.map((s) => s.number)).size === scenes.length;
  if (!numbersAreSane) {
    scenes.forEach((s, i) => (s.number = i + 1));
    warnings.push("أرقام المشاهد في النص كانت مكررة أو غير متسلسلة، فأُعيد ترقيمها.");
  }

  // Roll the cast up across the whole script.
  const tally = new Map<string, number>();
  for (const scene of scenes) {
    for (const d of scene.dialogue) {
      tally.set(d.character, (tally.get(d.character) ?? 0) + 1);
    }
  }
  const characters: ParsedCharacter[] = [...tally.entries()]
    .map(([name, lineCount]) => ({ name, lineCount }))
    .sort((a, b) => b.lineCount - a.lineCount);

  return { scenes, characters, usedFallbackSegmentation: usedFallback, warnings };
}

function buildScene(args: {
  number: number;
  intExt: InteriorExterior;
  location: string;
  timeOfDay: string;
  bodyLines: string[];
  rawText: string;
  headingLine: string;
  fallbackIndex: number;
}): ParsedScene {
  const dialogue = extractDialogue(args.bodyLines);

  // Action = everything that is not a dialogue line, so the summary and the
  // duration estimate do not double-count spoken words.
  const spoken = new Set(dialogue.map((d) => d.text));
  const actionText = args.bodyLines
    .filter((l) => {
      const t = clean(l);
      if (!t) return false;
      if (spoken.has(t)) return false;
      if (/^[^:：]{2,40}[:：]/u.test(t)) return false;
      if (looksLikeCue(t)) return false;
      return true;
    })
    .join(" ");

  const characters = [...new Set(dialogue.map((d) => d.character))];

  return {
    number: args.number,
    title: titleFor(args.location, args.timeOfDay, args.fallbackIndex),
    intExt: args.intExt,
    location: args.location,
    timeOfDay: args.timeOfDay,
    summary: buildSummary(actionText, dialogue),
    characters,
    dialogue,
    visualElements: extractVisualElements(args.rawText),
    suggestedShots: suggestShotCount({ dialogue, actionText, characters }),
    estimatedDuration: estimateDuration(dialogue, actionText),
    rawText: args.rawText,
    headingLine: args.headingLine,
  };
}
