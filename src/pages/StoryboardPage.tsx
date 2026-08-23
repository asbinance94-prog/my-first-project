import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useStore, useActiveScene, useActiveFrame } from "@/store/useStore";
import { ScenePanel } from "@/components/ScenePanel";
import { FrameCard, FrameThumb } from "@/components/FrameCard";
import { PropertiesPanel } from "@/components/PropertiesPanel";
import { EmptyState } from "@/components/ui";
import { INT_EXT_LABEL, FRAME_STATUS_LABEL, type FrameStatus } from "@/types/domain";
import { formatDuration, sceneDuration } from "@/lib/model";

type View = "grid" | "list" | "strip";

function Lightbox({ imageId, onClose }: { imageId: string | null; onClose: () => void }) {
  const imageUrls = useStore((s) => s.imageUrls);

  useEffect(() => {
    if (!imageId) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [imageId, onClose]);

  if (!imageId || !imageUrls[imageId]) return null;

  return (
    <div className="lightbox" onClick={onClose} role="dialog" aria-modal="true" aria-label="عرض الصورة">
      <img src={imageUrls[imageId]} alt="" />
      <button className="btn lightbox-close" onClick={onClose} aria-label="إغلاق">
        ✕
      </button>
    </div>
  );
}

export default function StoryboardPage() {
  const project = useStore((s) => s.project);
  const scene = useActiveScene();
  const frame = useActiveFrame();
  const setActiveFrame = useStore((s) => s.setActiveFrame);
  const setActiveScene = useStore((s) => s.setActiveScene);
  const addFrame = useStore((s) => s.addFrame);
  const moveFrame = useStore((s) => s.moveFrame);
  const mutate = useStore((s) => s.mutate);
  const loadImageUrls = useStore((s) => s.loadImageUrls);

  const [view, setView] = useState<View>("grid");
  const [columns, setColumns] = useState(3);
  const [lightbox, setLightbox] = useState<string | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);
  const [statusFilter, setStatusFilter] = useState<FrameStatus | "all">("all");

  useEffect(() => {
    void loadImageUrls();
  }, [loadImageUrls, project?.id]);

  if (!project) return null;

  const patchScene = (recipe: (s: NonNullable<typeof scene>) => void) =>
    mutate((draft) => {
      const target = draft.scenes.find((s) => s.id === scene?.id);
      if (target) recipe(target);
    });

  const frames = (scene?.frames ?? []).filter(
    (f) => statusFilter === "all" || f.status === statusFilter,
  );

  return (
    <div className="board-layout">
      <ScenePanel />

      <section className="board">
        {!scene ? (
          <EmptyState
            icon="▦"
            title={project.scenes.length ? "اختاري مشهدًا" : "لا توجد مشاهد بعد"}
            body={
              project.scenes.length
                ? "اختاري مشهدًا من القائمة لعرض لقطاته."
                : "استوردي سكريبتًا من صفحة السكريبت ليقسّمه النظام تلقائيًا، أو أضيفي مشهدًا يدويًا."
            }
            action={
              !project.scenes.length && (
                <Link className="btn btn-primary" to="/script">
                  الذهاب إلى السكريبت
                </Link>
              )
            }
          />
        ) : (
          <>
            <header className="board-head">
              <div className="board-scene-fields">
                <input
                  className="board-scene-title"
                  value={scene.title}
                  placeholder={`مشهد ${scene.number}`}
                  aria-label="عنوان المشهد"
                  onChange={(e) => patchScene((s) => void (s.title = e.target.value))}
                />
                <div className="board-scene-row">
                  <select
                    aria-label="داخلي أو خارجي"
                    value={scene.intExt}
                    onChange={(e) =>
                      patchScene((s) => void (s.intExt = e.target.value as typeof s.intExt))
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
                    onChange={(e) => patchScene((s) => void (s.location = e.target.value))}
                  />
                  <input
                    value={scene.timeOfDay}
                    placeholder="الوقت"
                    aria-label="الوقت"
                    onChange={(e) => patchScene((s) => void (s.timeOfDay = e.target.value))}
                  />
                  <span className="chip mono">{formatDuration(sceneDuration(scene))}</span>
                </div>
              </div>

              <div className="board-controls">
                <div className="seg" role="tablist" aria-label="طريقة العرض">
                  {(
                    [
                      ["grid", "شبكة"],
                      ["list", "قائمة"],
                      ["strip", "شريط"],
                    ] as Array<[View, string]>
                  ).map(([v, label]) => (
                    <button
                      key={v}
                      role="tab"
                      aria-selected={view === v}
                      className={`seg-btn${view === v ? " is-active" : ""}`}
                      onClick={() => setView(v)}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {view === "grid" && (
                  <label className="col-control">
                    <span className="faint">أعمدة</span>
                    <input
                      type="range"
                      min={1}
                      max={6}
                      value={columns}
                      onChange={(e) => setColumns(Number(e.target.value))}
                      aria-label="عدد الأعمدة"
                    />
                    <span className="num">{columns}</span>
                  </label>
                )}

                <select
                  aria-label="تصفية بالحالة"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as FrameStatus | "all")}
                >
                  <option value="all">كل الحالات</option>
                  {Object.entries(FRAME_STATUS_LABEL).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>

                <button className="btn btn-primary btn-sm" onClick={() => addFrame(scene.id)}>
                  + لقطة
                </button>
              </div>
            </header>

            {scene.summary && <p className="board-summary muted">{scene.summary}</p>}

            {frames.length === 0 ? (
              <EmptyState
                icon="▢"
                title={statusFilter === "all" ? "لا توجد لقطات" : "لا لقطات بهذه الحالة"}
                body={
                  statusFilter === "all"
                    ? "أضيفي أول لقطة لهذا المشهد."
                    : "غيّري التصفية لرؤية بقية اللقطات."
                }
                action={
                  statusFilter === "all" && (
                    <button className="btn btn-primary" onClick={() => addFrame(scene.id)}>
                      إضافة لقطة
                    </button>
                  )
                }
              />
            ) : view === "strip" ? (
              <div className="strip scroll-x">
                {frames.map((f, i) => (
                  <button
                    key={f.id}
                    className={`strip-item${f.id === frame?.id ? " is-selected" : ""}`}
                    onClick={() => setActiveFrame(f.id)}
                  >
                    <FrameThumb
                      frame={f}
                      sceneId={scene.id}
                      aspect={project.settings.aspectRatio}
                    />
                    <span className="strip-label mono">
                      {scene.number}.{i + 1}
                    </span>
                    <span className="strip-dur mono faint">{f.duration}ث</span>
                  </button>
                ))}
              </div>
            ) : (
              <div
                className={view === "grid" ? "frames-grid" : "frames-list"}
                style={
                  view === "grid"
                    ? { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }
                    : undefined
                }
              >
                {frames.map((f) => {
                  const index = scene.frames.indexOf(f);
                  return (
                    <FrameCard
                      key={f.id}
                      scene={scene}
                      frame={f}
                      index={index}
                      selected={f.id === frame?.id}
                      onSelect={() => setActiveFrame(f.id)}
                      onOpenLightbox={setLightbox}
                      dropTarget={overIndex === index && dragIndex !== index}
                      onDragStart={(e) => {
                        setDragIndex(index);
                        e.dataTransfer.setData(
                          "application/x-frame",
                          JSON.stringify({ frameId: f.id, sceneId: scene.id }),
                        );
                        e.dataTransfer.effectAllowed = "move";
                      }}
                      onDragOver={(e) => {
                        if (e.dataTransfer.types.includes("Files")) return;
                        e.preventDefault();
                        setOverIndex(index);
                      }}
                      onDrop={() => {
                        if (dragIndex !== null && dragIndex !== index) {
                          moveFrame(scene.id, dragIndex, index);
                        }
                        setDragIndex(null);
                        setOverIndex(null);
                      }}
                    />
                  );
                })}
              </div>
            )}

            <nav className="board-pager">
              <button
                className="btn btn-sm"
                disabled={scene.order === 0}
                onClick={() => setActiveScene(project.scenes[scene.order - 1]?.id ?? null)}
              >
                ← المشهد السابق
              </button>
              <span className="faint num">
                {scene.order + 1} من {project.scenes.length}
              </span>
              <button
                className="btn btn-sm"
                disabled={scene.order >= project.scenes.length - 1}
                onClick={() => setActiveScene(project.scenes[scene.order + 1]?.id ?? null)}
              >
                المشهد التالي →
              </button>
            </nav>
          </>
        )}
      </section>

      {scene && frame && (
        <PropertiesPanel
          scene={scene}
          frame={frame}
          onClose={() => setActiveFrame(null)}
          onOpenLightbox={setLightbox}
        />
      )}

      <Lightbox imageId={lightbox} onClose={() => setLightbox(null)} />
    </div>
  );
}
