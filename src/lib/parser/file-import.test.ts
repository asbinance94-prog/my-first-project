import { describe, it, expect } from "vitest";
import { parseDelimited, detectKind } from "./file-import";

describe("detectKind", () => {
  it("maps known extensions", () => {
    expect(detectKind("script.txt")).toBe("txt");
    expect(detectKind("SCRIPT.DOCX")).toBe("docx");
    expect(detectKind("board.pdf")).toBe("pdf");
    expect(detectKind("shots.csv")).toBe("csv");
    expect(detectKind("shots.xlsx")).toBe("xlsx");
    expect(detectKind("project.json")).toBe("json");
  });

  it("returns null for anything else", () => {
    expect(detectKind("clip.mp4")).toBeNull();
    expect(detectKind("noextension")).toBeNull();
  });
});

describe("parseDelimited", () => {
  it("parses a simple comma file", () => {
    expect(parseDelimited("a,b,c\n1,2,3")).toEqual([
      ["a", "b", "c"],
      ["1", "2", "3"],
    ]);
  });

  it("keeps commas inside quoted fields", () => {
    expect(parseDelimited('name,note\n"أسماء","تدخل، ثم تجلس"')).toEqual([
      ["name", "note"],
      ["أسماء", "تدخل، ثم تجلس"],
    ]);
  });

  it("unescapes doubled quotes", () => {
    expect(parseDelimited('a\n"قالت ""مرحبًا"" ثم خرجت"')).toEqual([
      ["a"],
      ['قالت "مرحبًا" ثم خرجت'],
    ]);
  });

  it("keeps newlines inside quoted fields", () => {
    expect(parseDelimited('a,b\n"سطر\nثانٍ",x')).toEqual([
      ["a", "b"],
      ["سطر\nثانٍ", "x"],
    ]);
  });

  it("strips a UTF-8 BOM so the first header is not corrupted", () => {
    expect(parseDelimited("﻿رقم,عنوان\n1,بداية")[0]).toEqual(["رقم", "عنوان"]);
  });

  it("auto-detects tab separation", () => {
    expect(parseDelimited("a\tb\n1\t2")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });

  it("drops fully blank rows", () => {
    expect(parseDelimited("a,b\n\n,\n1,2")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });
});
