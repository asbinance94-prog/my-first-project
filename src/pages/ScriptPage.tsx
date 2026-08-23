import { useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useStore } from "@/store/useStore";
import { parseScript, type ParseResult } from "@/lib/parser/script-parser";
import { buildFromParse } from "@/lib/model";
import { importFile } from "@/lib/parser/file-import";
import { INT_EXT_LABEL } from "@/types/domain";
import { formatDuration } from "@/lib/model";
import { useConfirm } from "@/components/ui";
import { DEMO_SCRIPT } from "@/data/demo-project";

type Stage = "edit" | "review";

export default function ScriptPage() {
  const project = useStore((s) => s.project);
  const mutate = useStore((s) => s.mutate);
  const setActiveScene = useStore((s) => s.setActiveScene);
  const toast = useStore((s) => s.toast);
  const snapshot = useStore((s) => s.snapshot);
  const navigate = useNavigate();
  const confirm = useConfirm();
  const fileRef = useRef<HTMLInputElement>(null);

  const [text, setText] = useState(project?.scriptText ?? "");
  const [stage, setStage] = useState<Stage>("edit");
  const [generateFrames, setGenerateFrames] = useState(true);
  const [busy, setBusy] = useState(false);
  const [excluded, setExcluded] = useState<Set<number>>(new Set());

  const parsed: ParseResult | null = useMemo(
    () => (stage === "review" && text.trim() ? parseScript(text) : null),
    [stage, text],
  );

  if (!project) return null;

  const analyse = () => {
    if (!text.trim()) {
      toast("error", "الصقي نص السكريبت أولًا.");
      return;
    }
    const result = parseScript(text);
    if (!result.scenes.length) {
      toast("error", "لم أتمكن من استخراج أي مشهد من هذا النص.");
      return;
    }
    setExcluded(new Set());
    setStage("review");
  };

  const apply = async () => {
    if (!parsed) return;
    setBusy(true);
    try {
      const kept = {
        ...parsed,
        scenes: parsed.scenes.filter((_, i) => !excluded.has(i)),
      };
      if (!kept.scenes.length) {
        toast("error", "لم يبق أي مشهد بعد الاستبعاد.");
        return;
      }

      const replacing = project.scenes.length > 0;
      if (replacing) {
        const ok = await confirm({
          title: "استبدال المشاهد الحالية؟",
          body: `المشروع يحتوي على ${project.scenes.length} مشهد. سيُستبدل بالكامل بـ ${kept.scenes.length} مشهد من هذا التحليل. يمكن التراجع بـ Ctrl+Z، وسنحفظ نسخة في سجل النسخ أولًا.`,
          confirmLabel: "استبدال",
          destructive: true,
        });
        if (!ok) return;
        await snapshot("قبل استبدال المشاهد بتحليل جديد");
      }

      const { scenes, characters } = buildFromParse(kept, { generateFrames });

      mutate((draft) => {
        draft.scriptText = text;
        draft.scenes = scenes;
        // Keep characters the user already wrote sheets for; add only the new names.
        const existing = new Map(draft.characters.map((c) => [c.name, c]));
        for (const character of characters) {
          if (!existing.has(character.name)) draft.characters.push(character);
        }
        // Re-point scene/frame references at the surviving character records.
        const idByName = new Map(draft.characters.map((c) => [c.name, c.id]));
        const nameById = new Map(characters.map((c) => [c.id, c.name]));
        const remap = (ids: string[]) =>
          ids
            .map((id) => idByName.get(nameById.get(id) ?? "") ?? id)
            .filter((id) => draft.characters.some((c) => c.id === id));
        for (const scene of draft.scenes) {
          scene.characterIds = remap(scene.characterIds);
          for (const frame of scene.frames) frame.characterIds = remap(frame.characterIds);
        }
      });

      setActiveScene(scenes[0]?.id ?? null);
      toast(
        "success",
        `تم إنشاء ${scenes.length} مشهد و${scenes.reduce((n, s) => n + s.frames.length, 0)} لقطة.`,
      );
      navigate("/storyboard");
    } finally {
      setBusy(false);
    }
  };

  const loadFile = async (file: File) => {
    setBusy(true);
    try {
      const result = await importFile(file);
      if (result.text === undefined) {
        toast(
          "error",
          "هذا الملف ليس نصًا. ملفات CSV و Excel تُستورد من صفحة قائمة اللقطات، وملفات JSON من صفحة المشاريع.",
        );
        return;
      }
      if (!result.text.trim()) {
        toast("error", "الملف فارغ أو لا يحتوي على نص قابل للاستخراج.");
        return;
      }
      setText(result.text);
      setStage("edit");
      toast("success", `قُرئ الملف «${file.name}».`);
    } catch (error) {
      toast("error", error instanceof Error ? error.message : "تعذّرت قراءة الملف.");
    } finally {
      setBusy(false);
    }
  };

  const words = text.trim() ? text.trim().split(/\s+/).length : 0;

  return (
    <div className="page page-wide">
      <header className="page-head">
        <div>
          <h2>السكريبت</h2>
          <p className="muted">
            الصقي النص أو ارفعي ملفًا، ثم راجعي التقسيم قبل اعتماده. لا شيء يُكتب في المشروع قبل
            ضغطك «اعتماد التقسيم».
          </p>
        </div>
        <div className="page-actions">
          <button className="btn" onClick={() => fileRef.current?.click()} disabled={busy}>
            رفع ملف
          </button>
          {stage === "edit" ? (
            <button className="btn btn-primary" onClick={analyse} disabled={busy || !text.trim()}>
              تحليل السكريبت
            </button>
          ) : (
            <>
              <button className="btn" onClick={() => setStage("edit")}>
                رجوع للتحرير
              </button>
              <button className="btn btn-primary" onClick={() => void apply()} disabled={busy}>
                اعتماد التقسيم
              </button>
            </>
          )}
        </div>
      </header>

      <input
        ref={fileRef}
        type="file"
        accept=".txt,.md,.fountain,.fdx,.docx,.pdf,text/plain"
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void loadFile(file);
          e.target.value = "";
        }}
      />

      {stage === "edit" ? (
        <div className="script-editor panel">
          <div className="script-editor-bar">
            <span className="faint num">
              {words} كلمة · {text.split("\n").length} سطر
            </span>
            <div className="page-actions">
              <button
                className="btn btn-sm btn-quiet"
                onClick={() => setText(DEMO_SCRIPT)}
                title="تعبئة نص تجريبي لتجربة التحليل"
              >
                نص تجريبي
              </button>
              <button
                className="btn btn-sm btn-quiet"
                onClick={() => setText("")}
                disabled={!text}
              >
                مسح
              </button>
            </div>
          </div>
          <textarea
            className="script-input"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={`مشهد ١ — خارجي. بوابة المدرسة — صباحًا\n\nتقف أسماء أمام البوابة وتنظر إلى ساعتها.\n\nأسماء: تأخرنا.\n\nمشهد ٢ — داخلي. الفصل الدراسي — نهارًا\n…`}
            spellCheck={false}
          />
          <p className="field-hint script-help">
            الصيغ المدعومة: <span className="ltr">مشهد ١ — داخلي. المكان — نهارًا</span> ·{" "}
            <span className="ltr">INT. CLASSROOM - DAY</span> ·{" "}
            <span className="ltr">EXT. SCHOOL GATE - MORNING</span>. النص غير المنسق يُقسّم منطقيًا
            حسب تغيّر المكان والزمن والحدث.
          </p>
        </div>
      ) : (
        parsed && (
          <div className="review">
            <div className="review-summary panel panel-pad">
              <div className="stat-row">
                <div className="stat">
                  <span className="stat-value num">{parsed.scenes.length - excluded.size}</span>
                  <span className="stat-label">مشهد سيُنشأ</span>
                </div>
                <div className="stat">
                  <span className="stat-value num">
                    {parsed.scenes
                      .filter((_, i) => !excluded.has(i))
                      .reduce((n, s) => n + (generateFrames ? s.suggestedShots : 1), 0)}
                  </span>
                  <span className="stat-label">لقطة</span>
                </div>
                <div className="stat">
                  <span className="stat-value num">{parsed.characters.length}</span>
                  <span className="stat-label">شخصية</span>
                </div>
                <div className="stat">
                  <span className="stat-value num">
                    {formatDuration(
                      parsed.scenes
                        .filter((_, i) => !excluded.has(i))
                        .reduce((n, s) => n + s.estimatedDuration, 0),
                    )}
                  </span>
                  <span className="stat-label">مدة تقديرية</span>
                </div>
              </div>

              <label className="check-row">
                <input
                  type="checkbox"
                  checked={generateFrames}
                  onChange={(e) => setGenerateFrames(e.target.checked)}
                />
                <span>
                  توليد لقطات مقترحة لكل مشهد تلقائيًا
                  <span className="faint"> — بدلًا من لقطة فارغة واحدة</span>
                </span>
              </label>

              {parsed.warnings.map((warning, i) => (
                <div key={i} className="notice notice-warn">
                  {warning}
                </div>
              ))}
            </div>

            <div className="review-list">
              {parsed.scenes.map((scene, i) => {
                const off = excluded.has(i);
                return (
                  <article key={i} className={`review-scene panel${off ? " is-off" : ""}`}>
                    <header>
                      <label className="check-row">
                        <input
                          type="checkbox"
                          checked={!off}
                          onChange={(e) => {
                            const next = new Set(excluded);
                            if (e.target.checked) next.delete(i);
                            else next.add(i);
                            setExcluded(next);
                          }}
                        />
                        <span className="review-scene-title">
                          <span className="num">مشهد {scene.number}</span>
                          {" — "}
                          {scene.title || scene.location || "بلا عنوان"}
                        </span>
                      </label>
                      <div className="review-chips">
                        {scene.intExt && <span className="chip">{INT_EXT_LABEL[scene.intExt]}</span>}
                        {scene.timeOfDay && <span className="chip">{scene.timeOfDay}</span>}
                        <span className="chip chip-accent num">{scene.suggestedShots} لقطة</span>
                        <span className="chip mono">{formatDuration(scene.estimatedDuration)}</span>
                      </div>
                    </header>

                    {scene.summary && <p className="review-summary-text">{scene.summary}</p>}

                    <div className="review-details">
                      {scene.characters.length > 0 && (
                        <div>
                          <span className="section-title">الشخصيات</span>
                          <p>{scene.characters.join(" · ")}</p>
                        </div>
                      )}
                      {scene.visualElements.length > 0 && (
                        <div>
                          <span className="section-title">عناصر بصرية</span>
                          <p>{scene.visualElements.join(" · ")}</p>
                        </div>
                      )}
                      {scene.dialogue.length > 0 && (
                        <div>
                          <span className="section-title">الحوار ({scene.dialogue.length})</span>
                          <p className="faint">
                            {scene.dialogue[0].character}: {scene.dialogue[0].text.slice(0, 70)}
                            {scene.dialogue.length > 1 && ` … +${scene.dialogue.length - 1}`}
                          </p>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        )
      )}
    </div>
  );
}
