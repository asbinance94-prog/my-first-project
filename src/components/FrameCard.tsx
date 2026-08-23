import { useRef, useState } from "react";
import { useStore } from "@/store/useStore";
import { FRAME_STATUS_LABEL, type Frame, type FrameStatus, type Scene } from "@/types/domain";
import { useConfirm } from "@/components/ui";

const STATUS_CLASS: Record<FrameStatus, string> = {
  draft: "chip",
  in_progress: "chip chip-warn",
  ready: "chip chip-ok",
};

const ASPECT_STYLE: Record<string, string> = {
  "16:9": "16 / 9",
  "9:16": "9 / 16",
  "1:1": "1 / 1",
};

export function FrameThumb({
  frame,
  sceneId,
  aspect,
  onOpenLightbox,
}: {
  frame: Frame;
  sceneId: string;
  aspect: string;
  onOpenLightbox?: (imageId: string) => void;
}) {
  const imageUrls = useStore((s) => s.imageUrls);
  const attachImage = useStore((s) => s.attachImage);
  const inputRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  const ref = frame.images[frame.primaryImage] ?? frame.images[0];
  const url = ref ? imageUrls[ref.id] : undefined;

  const takeFiles = (files: FileList | null) => {
    const file = files?.[0];
    if (file) void attachImage({ kind: "frame", sceneId, frameId: frame.id }, file);
  };

  return (
    <div
      className={`frame-thumb${over ? " is-over" : ""}`}
      style={{ aspectRatio: ASPECT_STYLE[aspect] ?? "16 / 9" }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setOver(true);
        }
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setOver(false);
          takeFiles(e.dataTransfer.files);
        }
      }}
    >
      {url ? (
        <>
          <img src={url} alt={frame.title || "مرجع اللقطة"} loading="lazy" />
          {onOpenLightbox && (
            <button
              className="thumb-expand"
              onClick={() => onOpenLightbox(ref.id)}
              aria-label="عرض بملء الشاشة"
              title="عرض بملء الشاشة"
            >
              ⤢
            </button>
          )}
          {frame.images.length > 1 && (
            <span className="thumb-count" title={`${frame.images.length} مراجع بصرية`}>
              {frame.images.length}
            </span>
          )}
        </>
      ) : (
        <button className="thumb-drop" onClick={() => inputRef.current?.click()}>
          <span className="thumb-drop-icon" aria-hidden="true">
            ⬒
          </span>
          <span>إضافة صورة مرجعية</span>
          <span className="faint thumb-drop-hint">أو أفلتي صورة هنا</span>
        </button>
      )}
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="sr-only"
        onChange={(e) => {
          takeFiles(e.target.files);
          e.target.value = "";
        }}
      />
    </div>
  );
}

export function FrameCard({
  scene,
  frame,
  index,
  selected,
  onSelect,
  onOpenLightbox,
  onDragStart,
  onDragOver,
  onDrop,
  dropTarget,
}: {
  scene: Scene;
  frame: Frame;
  index: number;
  selected: boolean;
  onSelect: () => void;
  onOpenLightbox: (imageId: string) => void;
  onDragStart: (e: React.DragEvent) => void;
  onDragOver: (e: React.DragEvent) => void;
  onDrop: () => void;
  dropTarget: boolean;
}) {
  const project = useStore((s) => s.project);
  const mutate = useStore((s) => s.mutate);
  const removeFrame = useStore((s) => s.removeFrame);
  const duplicateFrame = useStore((s) => s.duplicateFrame);
  const confirm = useConfirm();

  const cast = frame.characterIds
    .map((id) => project?.characters.find((c) => c.id === id)?.name)
    .filter(Boolean);

  const patch = (recipe: (f: Frame) => void) =>
    mutate((draft) => {
      const target = draft.scenes
        .find((s) => s.id === scene.id)
        ?.frames.find((f) => f.id === frame.id);
      if (target) recipe(target);
    });

  return (
    <article
      className={`frame-card${selected ? " is-selected" : ""}${dropTarget ? " is-drop-target" : ""}`}
      onClick={onSelect}
      draggable
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      aria-label={`لقطة ${scene.number}.${index + 1}`}
    >
      <header className="frame-head">
        <span className="frame-id mono">
          {scene.number}.{index + 1}
        </span>
        <input
          className="frame-title-input"
          value={frame.title}
          placeholder="عنوان اللقطة"
          aria-label="عنوان اللقطة"
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => patch((f) => void (f.title = e.target.value))}
        />
        <span className="frame-tools">
          <button
            className="btn btn-quiet btn-icon btn-sm"
            title="تكرار اللقطة"
            aria-label="تكرار اللقطة"
            onClick={(e) => {
              e.stopPropagation();
              duplicateFrame(scene.id, frame.id);
            }}
          >
            ⧉
          </button>
          <button
            className="btn btn-quiet btn-icon btn-sm"
            title="حذف اللقطة"
            aria-label="حذف اللقطة"
            onClick={async (e) => {
              e.stopPropagation();
              if (scene.frames.length === 1) return;
              const ok = await confirm({
                title: "حذف هذه اللقطة؟",
                body: "يمكن التراجع عن الحذف بـ Ctrl+Z.",
                confirmLabel: "حذف",
                destructive: true,
              });
              if (ok) removeFrame(scene.id, frame.id);
            }}
            disabled={scene.frames.length === 1}
          >
            🗑
          </button>
        </span>
      </header>

      <FrameThumb
        frame={frame}
        sceneId={scene.id}
        aspect={project?.settings.aspectRatio ?? "16:9"}
        onOpenLightbox={onOpenLightbox}
      />

      <div className="frame-body">
        <p className="frame-desc">
          {frame.description || <span className="faint">لا يوجد وصف بصري بعد.</span>}
        </p>

        <div className="frame-tags">
          <span className="chip chip-accent">{frame.shotType}</span>
          <span className="chip">{frame.cameraMove}</span>
          <span className="chip mono">{frame.duration} ث</span>
        </div>

        {(frame.dialogue || frame.voiceover) && (
          <p className="frame-dialogue">
            {frame.dialogue || frame.voiceover}
          </p>
        )}

        {cast.length > 0 && (
          <p className="frame-cast faint">{cast.join(" · ")}</p>
        )}
      </div>

      <footer className="frame-foot">
        <select
          className={`${STATUS_CLASS[frame.status]} frame-status`}
          value={frame.status}
          aria-label="حالة اللقطة"
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => patch((f) => void (f.status = e.target.value as FrameStatus))}
        >
          {Object.entries(FRAME_STATUS_LABEL).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        {frame.soundEffects && (
          <span className="frame-sfx faint" title={frame.soundEffects}>
            ♪ {frame.soundEffects}
          </span>
        )}
      </footer>
    </article>
  );
}
