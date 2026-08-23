import { describe, it, expect } from "vitest";
import { buildDemoProject } from "./demo-project";

describe("demo project", () => {
  const project = buildDemoProject();

  it("parses into the six written scenes", () => {
    expect(project.scenes).toHaveLength(6);
    expect(project.scenes.map((s) => s.number)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("reads the Kuwaiti locations and times off the slug lines", () => {
    expect(project.scenes[0].location).toContain("بوابة مدرسة");
    expect(project.scenes[0].timeOfDay).toBe("صباحًا");
    expect(project.scenes[3].timeOfDay).toBe("عصرًا");
    expect(project.scenes[5].timeOfDay).toBe("غروبًا");
    expect(project.scenes[2].intExt).toBe("INT");
    expect(project.scenes[3].intExt).toBe("EXT");
  });

  it("finds the three speaking characters and gives each a full sheet", () => {
    const names = project.characters.map((c) => c.name);
    expect(names).toContain("أسماء");
    expect(names).toContain("نورة");
    expect(names).toContain("الأستاذة هدى");

    for (const character of project.characters) {
      expect(character.faceFeatures.length).toBeGreaterThan(10);
      expect(character.wardrobe.length).toBeGreaterThan(5);
      expect(character.consistencyNotes.length).toBeGreaterThan(10);
    }
  });

  it("generates real frames for every scene", () => {
    for (const scene of project.scenes) {
      expect(scene.frames.length).toBeGreaterThanOrEqual(2);
      for (const frame of scene.frames) {
        expect(frame.sceneId).toBe(scene.id);
        expect(frame.shotType).not.toBe("");
        expect(frame.duration).toBeGreaterThan(0);
      }
    }
  });

  it("keeps every line of dialogue somewhere in the board", () => {
    const board = project.scenes
      .flatMap((s) => s.frames.map((f) => f.dialogue))
      .join("\n");
    expect(board).toContain("الزحمة عند الدائري الرابع");
    expect(board).toContain("تأخرتوا خمس دقايق");
    expect(board).toContain("اليوتيوب علّمكم زين");
  });

  it("links frames to the characters in their scene", () => {
    const scene1 = project.scenes[0];
    expect(scene1.frames.every((f) => f.characterIds.length > 0)).toBe(true);
  });

  it("keeps its denormalised counts honest", () => {
    expect(project.sceneCount).toBe(project.scenes.length);
    expect(project.frameCount).toBe(
      project.scenes.reduce((n, s) => n + s.frames.length, 0),
    );
  });
});
