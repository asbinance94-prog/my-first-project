import { describe, it, expect } from "vitest";
import {
  toShotListCsv,
  toProjectJson,
  fromProjectJson,
  shotListRowsToScenes,
  toPromptsText,
  projectStats,
  exportFileName,
} from "./exporters";
import { parseDelimited } from "@/lib/parser/file-import";
import { emptyProject, emptyScene, emptyFrame, emptyCharacter } from "@/lib/model";
import type { Project } from "@/types/domain";

function sample(): Project {
  const project = emptyProject("فيلم المدرسة");
  const character = emptyCharacter("أسماء");
  project.characters = [character];

  const scene = emptyScene(0, 1);
  scene.title = "بوابة المدرسة — صباحًا";
  scene.location = "بوابة المدرسة";
  scene.intExt = "EXT";
  scene.timeOfDay = "صباحًا";

  const frame = emptyFrame(scene.id, 0);
  frame.title = "لقطة تأسيسية";
  frame.dialogue = 'أسماء: قالت "مرحبًا"\nثم صمتت، وابتسمت';
  frame.duration = 8;
  frame.characterIds = [character.id];
  frame.status = "ready";
  scene.frames = [frame];

  project.scenes = [scene];
  return project;
}

describe("toShotListCsv", () => {
  const csv = toShotListCsv(sample());

  it("starts with a BOM so Excel reads Arabic correctly", () => {
    expect(csv.charCodeAt(0)).toBe(0xfeff);
  });

  it("round-trips through the CSV parser without losing fields", () => {
    const rows = parseDelimited(csv);
    expect(rows[0]).toContain("رقم المشهد");
    expect(rows[0]).toContain("نوع اللقطة");
    expect(rows).toHaveLength(2);
  });

  it("escapes quotes and commas inside dialogue", () => {
    const rows = parseDelimited(csv);
    const dialogueCol = rows[0].indexOf("الحوار");
    expect(rows[1][dialogueCol]).toContain('"مرحبًا"');
    expect(rows[1][dialogueCol]).toContain("،");
  });

  it("flattens newlines so a cell never breaks the row", () => {
    const rows = parseDelimited(csv);
    expect(rows).toHaveLength(2);
    const dialogueCol = rows[0].indexOf("الحوار");
    expect(rows[1][dialogueCol]).not.toContain("\n");
  });

  it("resolves character ids to names", () => {
    const rows = parseDelimited(csv);
    const col = rows[0].indexOf("الشخصيات");
    expect(rows[1][col]).toBe("أسماء");
  });
});

describe("shotListRowsToScenes", () => {
  it("reads back a shot list this app wrote", () => {
    const rows = parseDelimited(toShotListCsv(sample()));
    const parsed = shotListRowsToScenes(rows);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].sceneNumber).toBe(1);
    expect(parsed[0].frame.title).toBe("لقطة تأسيسية");
    expect(parsed[0].frame.duration).toBe(8);
  });

  it("returns nothing for a header-only file", () => {
    expect(shotListRowsToScenes([["رقم المشهد"]])).toEqual([]);
  });
});

describe("project JSON round trip", () => {
  it("restores an identical project", () => {
    const original = sample();
    const restored = fromProjectJson(JSON.parse(toProjectJson(original)));
    expect(restored.name).toBe(original.name);
    expect(restored.scenes).toHaveLength(1);
    expect(restored.scenes[0].frames[0].dialogue).toBe(original.scenes[0].frames[0].dialogue);
  });

  it("accepts a bare project object too", () => {
    const restored = fromProjectJson(sample());
    expect(restored.scenes).toHaveLength(1);
  });

  it("rejects a file that is not a project", () => {
    expect(() => fromProjectJson({ hello: "world" })).toThrow(/مشاهد/);
    expect(() => fromProjectJson(null)).toThrow();
  });
});

describe("toPromptsText", () => {
  it("emits one prompt per frame under a scene heading", () => {
    const text = toPromptsText(sample(), "image", "ar");
    expect(text).toContain("فيلم المدرسة");
    expect(text).toContain("مشهد 1");
    expect(text).toContain("لقطة 1.1");
  });
});

describe("projectStats", () => {
  it("counts scenes, frames and ready shots", () => {
    const s = projectStats(sample());
    expect(s.scenes).toBe(1);
    expect(s.frames).toBe(1);
    expect(s.characters).toBe(1);
    expect(s.ready).toBe(1);
    expect(s.withImages).toBe(0);
    expect(s.longestScene?.duration).toBe("8 ث");
  });

  it("handles an empty project without throwing", () => {
    const s = projectStats(emptyProject("فارغ"));
    expect(s.scenes).toBe(0);
    expect(s.longestScene).toBeNull();
  });
});

describe("exportFileName", () => {
  it("keeps ASCII characters from the project name", () => {
    const name = exportFileName("School Film", "shot-list", "csv");
    expect(name).toContain("School-Film");
    expect(name).toContain("shot-list");
    expect(name.endsWith(".csv")).toBe(true);
  });

  it("produces a pure-ASCII name even for an Arabic project", () => {
    // Chromium ignores a `download` value with any non-ASCII character and
    // saves the file as "download", so this is a hard requirement.
    const name = exportFileName("الحصة الأخيرة — فيلم قصير", "shot-list", "csv");
    expect(name).toMatch(/^[\x20-\x7E]+$/);
    expect(name).toMatch(/^shot-list-\d{4}-\d{2}-\d{2}\.csv$/);
  });

  it("strips path separators that would break the save", () => {
    const name = exportFileName('a/b\\c:d*e?f"g<h>i|j', "project", "json");
    expect(name).not.toMatch(/[\\/:*?"<>|]/);
  });

  it("never yields an empty stem", () => {
    expect(exportFileName("", "prompts", "txt")).toMatch(/^prompts-.*\.txt$/);
    expect(exportFileName("مشروع", "prompts", "txt")).toMatch(/^prompts-.*\.txt$/);
  });

  it("caps a very long name", () => {
    const name = exportFileName("x".repeat(200), "project", "json");
    expect(name.length).toBeLessThan(80);
  });
});
