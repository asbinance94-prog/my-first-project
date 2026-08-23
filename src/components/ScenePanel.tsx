import { useState } from "react";
import { useStore } from "@/store/useStore";
import { INT_EXT_LABEL, type Scene } from "@/types/domain";
import { formatDuration, sceneDuration, sceneProgress } from "@/lib/model";
import { useConfirm } from "@/components/ui";

function SceneRow({
  scene,
  index,
  active,
  onSelect,
  onDragStart,
  onDragOver,
  onDrop,
  dragging,
  dropTarget,
}: {
  scene: Scene;
  index: number;
  active: boolean;
  onSelect: () => void;
  onDragStart: () => void;
  onDragOver: (e: React.DragEvent) => void;
  onDrop: () => void;
  dragging: boolean;
  dropTarget: boolean;
}) {
  const removeScene = useStore((s) => s.removeScene);
  const moveFrameToScene = useStore((s) => s.moveFrameToScene);
  const confirm = useConfirm();

  const progress = sceneProgress(scene);
  const ready = progress === 1 && scene.frames.length > 0;

  return (
    <li
      className={`scene-row${active ? " is-active" : ""}${dragging ? " is-dragging" : ""}${
        dropTarget ? " is-drop-target" : ""
      }`}
      draggable
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={(e) => {
        // A frame dragged from the board lands on a scene to move between scenes.
        const payload = e.dataTransfer.getData("application/x-frame");
        if (payload) {
          e.preventDefault();
          const { frameId, sceneId } = JSON.parse(payload) as {
            frameId: string;
            sceneId: string;
          };
          moveFrameToScene(frameId, sceneId, scene.id);
          return;
        }
        onDrop();
      }}
      onClick={onSelect}
    >
      <span className="scene-grip" aria-hidden="true">
        ⠿
      </span>
      <span className="scene-number num">{scene.number}</span>
      <span className="scene-info">
        <span className="scene-heading">
          {scene.title || scene.location || `مشهد ${scene.number}`}
        </span>
        <span className="scene-sub">
          {[
            scene.intExt ? INT_EXT_LABEL[scene.intExt] : null,
            scene.timeOfDay || null,
            formatDuration(sceneDuration(scene)),
          ]
            .filter(Boolean)
            .join(" · ")}
        </span>
      </span>
      <span className="scene-tail">
        <span
          className={`chip chip-sm${ready ? " chip-ok" : ""}`}
          title={`${scene.frames.filter((f) => f.status === "ready").length} من ${
            scene.frames.length
          } جاهزة`}
        >
          {scene.frames.length}
        </span>
        <button
          className="btn btn-quiet btn-icon btn-sm scene-del"
          aria-label={`حذف المشهد ${scene.number}`}
          onClick={async (e) => {
            e.stopPropagation();
            const ok = await confirm({
              title: `حذف المشهد ${scene.number}؟`,
              body: `سيُحذف المشهد و${scene.frames.length} لقطة بداخله. يمكن التراجع بـ Ctrl+Z.`,
              confirmLabel: "حذف",
              destructive: true,
            });
            if (ok) removeScene(scene.id);
          }}
        >
          🗑
        </button>
      </span>
      <span
        className="scene-progress"
        style={{ transform: `scaleX(${progress})` }}
        aria-hidden="true"
      />
      <span className="sr-only">{`ترتيب ${index + 1}`}</span>
    </li>
  );
}

export function ScenePanel() {
  const project = useStore((s) => s.project);
  const activeSceneId = useStore((s) => s.activeSceneId);
  const setActiveScene = useStore((s) => s.setActiveScene);
  const addScene = useStore((s) => s.addScene);
  const moveScene = useStore((s) => s.moveScene);

  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);
  const [query, setQuery] = useState("");

  if (!project) return null;

  const term = query.trim();
  const visible = term
    ? project.scenes.filter((s) =>
        [s.title, s.location, s.summary, s.timeOfDay, String(s.number)]
          .join(" ")
          .includes(term),
      )
    : project.scenes;

  return (
    <aside className="scene-panel" aria-label="قائمة المشاهد">
      <div className="scene-panel-head">
        <span className="section-title">المشاهد ({project.scenes.length})</span>
        <button className="btn btn-sm" onClick={addScene}>
          + مشهد
        </button>
      </div>

      <div className="scene-panel-search">
        <input
          type="search"
          value={query}
          placeholder="بحث في المشاهد…"
          aria-label="بحث في المشاهد"
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      {project.scenes.length === 0 ? (
        <p className="scene-panel-empty faint">
          لا توجد مشاهد بعد. أضيفي مشهدًا يدويًا، أو استوردي سكريبتًا من صفحة السكريبت.
        </p>
      ) : visible.length === 0 ? (
        <p className="scene-panel-empty faint">لا نتائج مطابقة لبحثك.</p>
      ) : (
        <ul className="scene-list">
          {visible.map((scene) => {
            const index = project.scenes.indexOf(scene);
            return (
              <SceneRow
                key={scene.id}
                scene={scene}
                index={index}
                active={scene.id === activeSceneId}
                dragging={dragIndex === index}
                dropTarget={overIndex === index && dragIndex !== index}
                onSelect={() => setActiveScene(scene.id)}
                onDragStart={() => setDragIndex(index)}
                onDragOver={(e) => {
                  e.preventDefault();
                  setOverIndex(index);
                }}
                onDrop={() => {
                  if (dragIndex !== null && dragIndex !== index) moveScene(dragIndex, index);
                  setDragIndex(null);
                  setOverIndex(null);
                }}
              />
            );
          })}
        </ul>
      )}
    </aside>
  );
}
