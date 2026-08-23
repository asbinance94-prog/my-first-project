import { describe, it, expect } from "vitest";
import {
  parseScript,
  matchSceneHeading,
  splitLocationAndTime,
  normalizeDigits,
} from "./script-parser";

describe("normalizeDigits", () => {
  it("converts Arabic-Indic digits to ASCII", () => {
    expect(normalizeDigits("مشهد ١٢")).toBe("مشهد 12");
  });
});

describe("matchSceneHeading", () => {
  it("reads an Arabic slug line with a scene number", () => {
    const m = matchSceneHeading("مشهد ١ — خارجي. بوابة المدرسة — صباحًا");
    expect(m).not.toBeNull();
    expect(m!.intExt).toBe("EXT");
    expect(m!.number).toBe(1);
  });

  it("reads an English slug line", () => {
    const m = matchSceneHeading("INT. CLASSROOM - DAY");
    expect(m).not.toBeNull();
    expect(m!.intExt).toBe("INT");
  });

  it("reads combined interior/exterior in both languages", () => {
    expect(matchSceneHeading("INT./EXT. CAR - NIGHT")!.intExt).toBe("INT_EXT");
    expect(matchSceneHeading("داخلي/خارجي - سيارة - ليلًا")!.intExt).toBe("INT_EXT");
  });

  it("reads a numbered English heading", () => {
    const m = matchSceneHeading("12. EXT. SCHOOL GATE - MORNING");
    expect(m!.number).toBe(12);
    expect(m!.intExt).toBe("EXT");
  });

  it("rejects prose that merely contains a location word", () => {
    expect(matchSceneHeading("خرجت أسماء من الفصل مسرعة")).toBeNull();
    expect(matchSceneHeading("He plugged in an external drive")).toBeNull();
    expect(matchSceneHeading("الطلاب يلعبون في الساحة الخارجية")).toBeNull();
  });

  it("rejects an over-long line even when it starts with a marker", () => {
    const long = "داخلي " + "كلمة ".repeat(40);
    expect(matchSceneHeading(long)).toBeNull();
  });
});

describe("splitLocationAndTime", () => {
  it("separates the time of day from the location", () => {
    const r = splitLocationAndTime("بوابة المدرسة — صباحًا");
    expect(r.location).toBe("بوابة المدرسة");
    expect(r.timeOfDay).toBe("صباحًا");
  });

  it("handles English slugs", () => {
    const r = splitLocationAndTime("CLASSROOM - DAY");
    expect(r.location).toBe("CLASSROOM");
    expect(r.timeOfDay).toBe("DAY");
  });

  it("leaves the time blank when the slug has none", () => {
    const r = splitLocationAndTime("غرفة المعلمات");
    expect(r.location).toBe("غرفة المعلمات");
    expect(r.timeOfDay).toBe("");
  });
});

const ARABIC_SCRIPT = `مشهد ١ — خارجي. بوابة المدرسة — صباحًا

تقف أسماء أمام البوابة وتنظر إلى ساعتها. الطلاب يتدفقون من الحافلة.
تحمل حقيبة وكاميرا صغيرة.

أسماء: تأخرنا يا نورة، الجرس رنّ.

نورة: (تلهث) انتظريني!

مشهد ٢ — داخلي. الفصل الدراسي — نهارًا

المعلمة تكتب على السبورة. الطلاب يجلسون بهدوء.

المعلمة: افتحوا الكتاب على صفحة عشرين.
`;

describe("parseScript — formatted Arabic", () => {
  const result = parseScript(ARABIC_SCRIPT);

  it("finds both scenes", () => {
    expect(result.scenes).toHaveLength(2);
    expect(result.usedFallbackSegmentation).toBe(false);
  });

  it("extracts interior/exterior, location and time", () => {
    const [s1, s2] = result.scenes;
    expect(s1.intExt).toBe("EXT");
    expect(s1.location).toBe("بوابة المدرسة");
    expect(s1.timeOfDay).toBe("صباحًا");
    expect(s2.intExt).toBe("INT");
    expect(s2.location).toBe("الفصل الدراسي");
    expect(s2.timeOfDay).toBe("نهارًا");
  });

  it("extracts dialogue with its speaker and parenthetical", () => {
    const s1 = result.scenes[0];
    expect(s1.dialogue).toHaveLength(2);
    expect(s1.dialogue[0].character).toBe("أسماء");
    expect(s1.dialogue[0].text).toContain("الجرس");
    expect(s1.dialogue[1].character).toBe("نورة");
    expect(s1.dialogue[1].parenthetical).toBe("تلهث");
    expect(s1.dialogue[1].text).toBe("انتظريني!");
  });

  it("rolls the cast up across the script, most-spoken first", () => {
    const names = result.characters.map((c) => c.name);
    expect(names).toContain("أسماء");
    expect(names).toContain("نورة");
    expect(names).toContain("المعلمة");
  });

  it("keeps action out of the character list", () => {
    expect(result.characters.map((c) => c.name)).not.toContain("تقف أسماء أمام البوابة");
  });

  it("picks up visual elements from the action", () => {
    expect(result.scenes[0].visualElements).toContain("حقيبة");
    expect(result.scenes[0].visualElements).toContain("بوابة");
    expect(result.scenes[1].visualElements).toContain("سبورة");
  });

  it("suggests a sane shot count and duration", () => {
    for (const scene of result.scenes) {
      expect(scene.suggestedShots).toBeGreaterThanOrEqual(2);
      expect(scene.suggestedShots).toBeLessThanOrEqual(12);
      expect(scene.estimatedDuration).toBeGreaterThan(0);
    }
  });

  it("stores the scene's own slice of the script", () => {
    expect(result.scenes[0].rawText).toContain("بوابة المدرسة");
    expect(result.scenes[0].rawText).not.toContain("السبورة");
  });
});

describe("parseScript — formatted English with cue blocks", () => {
  const result = parseScript(`INT. SCHOOL CORRIDOR - DAY

Students hurry between classes. A bell rings.

SARA
(quietly)
We are going to be late.

EXT. SCHOOL GATE - NIGHT

A car waits by the gate.
`);

  it("finds both scenes", () => {
    expect(result.scenes).toHaveLength(2);
    expect(result.scenes[0].location).toBe("SCHOOL CORRIDOR");
    expect(result.scenes[1].timeOfDay).toBe("NIGHT");
  });

  it("reads an uppercase cue block", () => {
    const d = result.scenes[0].dialogue;
    expect(d).toHaveLength(1);
    expect(d[0].character).toBe("SARA");
    expect(d[0].parenthetical).toBe("quietly");
    expect(d[0].text).toBe("We are going to be late.");
  });
});

describe("parseScript — unformatted prose", () => {
  const result = parseScript(`كانت أسماء تجهز مشروع الفيلم المدرسي في غرفة الأنشطة. رتبت الكاميرا على الطاولة وراجعت قائمة اللقطات.

في اليوم التالي، اجتمع الفريق في ساحة المدرسة صباحًا. وزّعت المهام على الطلاب وبدأ التصوير.

بعد ساعة انتقلوا إلى الفصل الدراسي لتصوير مشهد الحوار الأخير.`);

  it("falls back to logical segmentation and says so", () => {
    expect(result.usedFallbackSegmentation).toBe(true);
    expect(result.warnings.join(" ")).toContain("راجعي التقسيم");
  });

  it("splits on the shift markers rather than returning one blob", () => {
    expect(result.scenes.length).toBeGreaterThanOrEqual(3);
  });

  it("guesses a location and time where it can", () => {
    expect(result.scenes.some((s) => s.location.length > 0)).toBe(true);
    expect(result.scenes.some((s) => s.timeOfDay === "صباحًا")).toBe(true);
  });
});

describe("parseScript — edge cases", () => {
  it("returns nothing for empty input", () => {
    const r = parseScript("   \n  ");
    expect(r.scenes).toHaveLength(0);
  });

  it("splits a single dense paragraph instead of yielding one scene", () => {
    const dense = Array.from(
      { length: 12 },
      (_, i) => `هذه جملة رقم ${i} في نص متصل بلا فقرات.`,
    ).join(" ");
    const r = parseScript(dense);
    expect(r.scenes.length).toBeGreaterThan(1);
  });

  it("renumbers when the script repeats a scene number", () => {
    const r = parseScript(
      "مشهد ١ — داخلي. غرفة — نهارًا\nحدث.\n\nمشهد ١ — خارجي. ساحة — ليلًا\nحدث آخر.",
    );
    expect(r.scenes.map((s) => s.number)).toEqual([1, 2]);
    expect(r.warnings.join(" ")).toContain("أُعيد ترقيمها");
  });

  it("notes a preamble before the first slug line", () => {
    const r = parseScript("عنوان الفيلم: رحلة\n\nداخلي. غرفة — نهارًا\nحدث.");
    expect(r.scenes).toHaveLength(1);
    expect(r.warnings.join(" ")).toContain("مقدمة");
  });

  it("does not treat an action line ending in a colon as dialogue", () => {
    const r = parseScript(
      "داخلي. غرفة — نهارًا\nتنظر أسماء إلى اللوحة، ثم تقرأ ما كُتب عليها بصوت مسموع: الحلم يبدأ هنا.",
    );
    expect(r.scenes[0].dialogue).toHaveLength(0);
  });
});
