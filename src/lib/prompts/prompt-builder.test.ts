import { describe, it, expect } from "vitest";
import {
  buildImagePrompt,
  buildAnimatePrompt,
  buildVideoPrompt,
  characterIdentity,
  type PromptContext,
} from "./prompt-builder";
import { emptyProject, emptyScene, emptyFrame, emptyCharacter } from "@/lib/model";
import type { Character, Frame, Project, Scene } from "@/types/domain";

function fixture(): PromptContext & { character: Character } {
  const project: Project = emptyProject("فيلم مدرسي");
  project.settings.visualStyle = "واقعي سينمائي، ألوان دافئة";
  project.settings.aspectRatio = "16:9";

  const scene: Scene = emptyScene(0, 1);
  scene.intExt = "INT";
  scene.location = "الفصل الدراسي";
  scene.timeOfDay = "نهارًا";
  scene.summary = "المعلمة تكتب على السبورة";

  const character: Character = emptyCharacter("أسماء");
  character.age = "16";
  character.faceFeatures = "وجه بيضاوي، عينان واسعتان";
  character.skinTone = "بشرة قمحية";
  character.hair = "شعر أسود مربوط";
  character.build = "قوام نحيل، طول متوسط";
  character.wardrobe = "زي مدرسي أزرق";
  character.consistencyNotes = "لا تغيّر شكل النظارة أبدًا.";
  project.characters = [character];

  const frame: Frame = emptyFrame(scene.id, 0);
  frame.shotType = "لقطة قريبة";
  frame.cameraAngle = "زاوية منخفضة";
  frame.cameraMove = "دوللي إن";
  frame.lens = "عدسة 85mm بورتريه";
  frame.lighting = "ضوء نافذة ناعم";
  frame.mood = "متوتر";
  frame.description = "أسماء تنظر إلى السبورة بقلق";
  frame.dialogue = "أسماء: لم أستعد للاختبار.";
  frame.soundEffects = "جرس المدرسة، همس الطلاب";
  frame.duration = 6;
  frame.characterIds = [character.id];
  scene.frames = [frame];

  return { project, scene, frame, characters: project.characters, character };
}

describe("characterIdentity", () => {
  it("keeps physical traits and wardrobe in separate clauses", () => {
    const { character } = fixture();
    const ar = characterIdentity(character, "ar");
    expect(ar).toContain("وجه بيضاوي");
    expect(ar).toContain("يرتدي زي مدرسي أزرق");
  });

  it("is byte-identical across calls, which is what locks the identity", () => {
    const { character } = fixture();
    expect(characterIdentity(character, "ar")).toBe(characterIdentity(character, "ar"));
  });

  it("returns empty for a character with nothing filled in", () => {
    expect(characterIdentity(emptyCharacter("بلا وصف"), "ar")).toBe("");
  });
});

describe("buildImagePrompt", () => {
  it("includes every filled cinematic field in Arabic", () => {
    const ctx = fixture();
    const p = buildImagePrompt(ctx, "ar");
    expect(p).toContain("لقطة قريبة");
    expect(p).toContain("زاوية منخفضة");
    expect(p).toContain("عدسة 85mm بورتريه");
    expect(p).toContain("الفصل الدراسي");
    expect(p).toContain("ضوء نافذة ناعم");
    expect(p).toContain("واقعي سينمائي");
    expect(p).toContain("16:9");
  });

  it("translates cinematography terms to English on request", () => {
    const p = buildImagePrompt(fixture(), "en");
    expect(p).toContain("close-up");
    expect(p).toContain("low angle");
    expect(p).toContain("85mm portrait lens");
    expect(p).toContain("soft window light");
  });

  it("carries the character identity and the consistency rule", () => {
    const p = buildImagePrompt(fixture(), "ar");
    expect(p).toContain("أسماء");
    expect(p).toContain("بشرة قمحية");
    expect(p).toContain("لا تغيّر شكل النظارة أبدًا.");
    expect(p).toContain("حافظ على ثبات ملامح الوجه");
  });

  it("emits no placeholder brackets when fields are blank", () => {
    const ctx = fixture();
    ctx.frame.description = "";
    ctx.frame.soundEffects = "";
    ctx.scene.timeOfDay = "";
    const p = buildImagePrompt(ctx, "ar");
    expect(p).not.toMatch(/\[|\]|\{\{|TODO|xxx/i);
    expect(p).not.toContain("undefined");
    expect(p).not.toContain("null");
  });

  it("omits the character block entirely when no one is in frame", () => {
    const ctx = fixture();
    ctx.frame.characterIds = [];
    const p = buildImagePrompt(ctx, "ar");
    expect(p).not.toContain("الشخصيات في الإطار");
    expect(p).not.toContain("ثبات الهوية");
  });
});

describe("buildAnimatePrompt", () => {
  it("states the camera move, the duration and the identity lock", () => {
    const p = buildAnimatePrompt(fixture(), "ar");
    expect(p).toContain("دوللي إن");
    expect(p).toContain("6 ثانية");
    expect(p).toContain("مطابقة تمامًا للصورة الأصلية");
  });

  it("translates the move for English output", () => {
    expect(buildAnimatePrompt(fixture(), "en")).toContain("slow dolly in");
  });
});

describe("buildVideoPrompt", () => {
  it("quotes dialogue as spoken audio", () => {
    const p = buildVideoPrompt(fixture(), "ar");
    expect(p).toContain('"أسماء: لم أستعد للاختبار."');
    expect(p).toContain("الحوار (منطوق أمام الكاميرا)");
  });

  it("separates voiceover from on-camera dialogue", () => {
    const ctx = fixture();
    ctx.frame.voiceover = "كان ذلك أطول يوم في حياتي.";
    const p = buildVideoPrompt(ctx, "ar");
    expect(p).toContain("التعليق الصوتي (خارج الكادر)");
    expect(p).toContain("كان ذلك أطول يوم في حياتي.");
  });

  it("includes sound design, duration and a negative clause", () => {
    const p = buildVideoPrompt(fixture(), "ar");
    expect(p).toContain("جرس المدرسة");
    expect(p).toContain("6 ثانية");
    expect(p).toContain("استبعد:");
  });

  it("produces an English structure suitable for Veo", () => {
    const p = buildVideoPrompt(fixture(), "en");
    expect(p).toContain("Camera:");
    expect(p).toContain("Aspect ratio:");
    expect(p).toContain("Negative:");
    expect(p).toContain("close-up");
  });

  it("drops empty audio sections rather than emitting empty quotes", () => {
    const ctx = fixture();
    ctx.frame.dialogue = "";
    ctx.frame.voiceover = "";
    const p = buildVideoPrompt(ctx, "ar");
    expect(p).not.toContain('""');
    expect(p).not.toContain("الحوار (منطوق");
  });
});
