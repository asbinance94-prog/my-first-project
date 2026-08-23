import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useStore } from "@/store/useStore";
import { INT_EXT_LABEL, type InteriorExterior, type Scene } from "@/types/domain";
import { formatDuration, sceneDuration, sceneProgress } from "@/lib/model";
import { EmptyState, useConfirm } from "@/components/ui";

export default function ScenesPage() {
  const project = useStore((s) => s.project);
  const mutate = useStore((s) => s.mutate);
  const addScene = useStore((s) => s.addScene);
  const removeScene = useStore((s) => s.removeScene);
  const moveScene = useStore((s) => s.moveScene);
  const setActiveScene = useStore((s) => s.setActiveScene);
  const navigate = useNavigate();
  const confirm = useConfirm();

  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);

  if (!project) return null;

  const term = query.trim();
  const visible = term
    ? project.scenes.filter((s) =>
        [s.title, s.location, s.summary, s.rawText, s.timeOfDay].join(" ").includes(term),
      )
    : project.scenes;

  const patch = (sceneId: string, recipe: (s: Scene) => void) =>
    mutate((draft) => {
      const target = draft.scenes.find((s) => s.id === sceneId);
      if (target) recipe(target);
    });

  return (
    <div className="page page-wide">
      <header className="page-head">
        <div>
          <h2>المشاهد</h2>
          <p className="muted">
            تحرير بيانات كل مشهد، وإعادة ترتيبها، والانتقال إلى لوحة اللقطات الخاصة به.
          </p>
        </div>
        <div className="page-actions">
          <button className="btn btn-primary" onClick={addScene}>
            + مشهد
          </button>
        </div>
      </header>

      {project.scenes.length === 0 ? (
        <EmptyState
          icon="☰"
          title="لا توجد مشاهد"
          body="استوردي سكريبتًا ليقسّمه النظام تلقائيًا، أو أضيفي مشهدًا يدويًا وابدئي منه."
          action={
            <button className="btn btn-primary" onClick={() => navigate("/script")}>
              الذهاب إلى السكريبت
            </button>
          }
        />
      ) : (
        <>
          <div className="toolbar">
            <input
              type="search"
              className="toolbar-search"
              value={query}
              placeholder="بحث في المشاهد والنص الأصلي…"
              aria-label="بحث في المشاهد"
              onChange={(e) => setQuery(e.target.value)}
            />
            <span className="faint num">
              {visible.length} من {project.scenes.length}
            </span>
          </div>

          <div className="scenes-table panel">
            {visible.map((scene) => {
              const index = project.scenes.indexOf(scene);
              const progress = sceneProgress(scene);
              const open = expanded === scene.id;

              return (
                <div key={scene.id} className="scene-editor">
                  <div className="scene-editor-main">
                    <span className="scene-editor-num num">{scene.number}</span>

                    <div className="scene-editor-fields">
                      <input
                        value={scene.title}
                        placeholder={`عنوان المشهد ${scene.number}`}
                        aria-label="عنوان المشهد"
                        onChange={(e) => patch(scene.id, (s) => void (s.title = e.target.value))}
                      />
                      <div className="scene-editor-row">
                        <select
                          value={scene.intExt}
                          aria-label="داخلي أو خارجي"
                          onChange={(e) =>
                            patch(
                              scene.id,
                              (s) => void (s.intExt = e.target.value as InteriorExterior),
                            )
                          }
                        >
                          {(["", "INT", "EXT", "INT_EXT"] as const).map((v) => (
                            <option key={v} value={v}>
                              {INT_EXT_LABEL[v]}
                            </option>
                          ))}
                        </select>
                        <input
                          value={scene.location}
                          placeholder="الموقع"
                          aria-label="الموقع"
                          onChange={(e) =>
                            patch(scene.id, (s) => void (s.location = e.target.value))
                          }
                        />
                        <input
                          value={scene.timeOfDay}
                          placeholder="الوقت"
                          aria-label="الوقت"
                          onChange={(e) =>
                            patch(scene.id, (s) => void (s.timeOfDay = e.target.value))
                          }
                        />
                      </div>
                    </div>

                    <div className="scene-editor-stats">
                      <span className="chip num">{scene.frames.length} لقطة</span>
                      <span className="chip mono">{formatDuration(sceneDuration(scene))}</span>
                      <span
                        className={`chip${progress === 1 ? " chip-ok" : progress > 0 ? " chip-warn" : ""}`}
                      >
                        {Math.round(progress * 100)}٪
                      </span>
                    </div>

                    <div className="scene-editor-actions">
                      <button
                        className="btn btn-quiet btn-icon btn-sm"
                        disabled={index === 0}
                        onClick={() => moveScene(index, index - 1)}
                        aria-label="تحريك لأعلى"
                        title="تحريك لأعلى"
                      >
                        ↑
                      </button>
                      <button
                        className="btn btn-quiet btn-icon btn-sm"
                        disabled={index === project.scenes.length - 1}
                        onClick={() => moveScene(index, index + 1)}
                        aria-label="تحريك لأسفل"
                        title="تحريك لأسفل"
                      >
                        ↓
                      </button>
                      <button
                        className="btn btn-sm"
                        onClick={() => {
                          setActiveScene(scene.id);
                          navigate("/storyboard");
                        }}
                      >
                        اللقطات
                      </button>
                      <button
                        className="btn btn-quiet btn-icon btn-sm"
                        onClick={() => setExpanded(open ? null : scene.id)}
                        aria-label={open ? "طيّ التفاصيل" : "عرض التفاصيل"}
                        title={open ? "طيّ التفاصيل" : "عرض التفاصيل"}
                      >
                        {open ? "▴" : "▾"}
                      </button>
                      <button
                        className="btn btn-quiet btn-icon btn-sm danger-text"
                        onClick={async () => {
                          const ok = await confirm({
                            title: `حذف المشهد ${scene.number}؟`,
                            body: `سيُحذف المشهد و${scene.frames.length} لقطة بداخله. يمكن التراجع بـ Ctrl+Z.`,
                            confirmLabel: "حذف",
                            destructive: true,
                          });
                          if (ok) removeScene(scene.id);
                        }}
                        aria-label="حذف المشهد"
                        title="حذف المشهد"
                      >
                        🗑
                      </button>
                    </div>
                  </div>

                  {open && (
                    <div className="scene-editor-detail">
                      <div className="field">
                        <label className="field-label">ملخص الحدث</label>
                        <textarea
                          rows={2}
                          value={scene.summary}
                          onChange={(e) =>
                            patch(scene.id, (s) => void (s.summary = e.target.value))
                          }
                        />
                      </div>
                      {scene.rawText && (
                        <details className="raw-script">
                          <summary>النص الأصلي لهذا المشهد</summary>
                          <pre>{scene.rawText}</pre>
                        </details>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
