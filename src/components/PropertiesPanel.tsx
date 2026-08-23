import { useRef, useState } from "react";
import { useStore } from "@/store/useStore";
import {
  CAMERA_ANGLES,
  CAMERA_MOVES,
  FRAME_STATUS_LABEL,
  LENS_LOOKS,
  LIGHTING_LOOKS,
  MOODS,
  SHOT_TYPES,
  type Frame,
  type FrameStatus,
  type Scene,
} from "@/types/domain";
import { SelectField, TextArea, TextField, useConfirm } from "@/components/ui";
import { PromptDialog } from "@/components/PromptDialog";

export function PropertiesPanel({
  scene,
  frame,
  onClose,
  onOpenLightbox,
}: {
  scene: Scene;
  frame: Frame;
  onClose: () => void;
  onOpenLightbox: (imageId: string) => void;
}) {
  const project = useStore((s) => s.project);
  const mutate = useStore((s) => s.mutate);
  const imageUrls = useStore((s) => s.imageUrls);
  const attachImage = useStore((s) => s.attachImage);
  const detachImage = useStore((s) => s.detachImage);
  const confirm = useConfirm();
  const inputRef = useRef<HTMLInputElement>(null);
  const [promptOpen, setPromptOpen] = useState(false);

  const patch = (recipe: (f: Frame) => void) =>
    mutate((draft) => {
      const target = draft.scenes
        .find((s) => s.id === scene.id)
        ?.frames.find((f) => f.id === frame.id);
      if (target) recipe(target);
    });

  const index = scene.frames.findIndex((f) => f.id === frame.id);

  return (
    <aside className="props-panel" aria-label="خصائص اللقطة">
      <header className="props-head">
        <div>
          <span className="section-title">خصائص اللقطة</span>
          <h3 className="props-title mono">
            {scene.number}.{index + 1}
          </h3>
        </div>
        <button className="btn btn-quiet btn-icon" onClick={onClose} aria-label="إغلاق اللوحة">
          ✕
        </button>
      </header>

      <div className="props-body">
        <TextField
          label="عنوان اللقطة"
          value={frame.title}
          onChange={(v) => patch((f) => void (f.title = v))}
          placeholder="مثال: تأسيس بوابة المدرسة"
        />

        <TextArea
          label="الوصف البصري"
          value={frame.description}
          onChange={(v) => patch((f) => void (f.description = v))}
          placeholder="ما الذي تراه الكاميرا بالضبط؟"
          rows={3}
        />

        <div className="props-section">
          <span className="section-title">الكاميرا</span>
          <div className="grid-2">
            <SelectField
              label="نوع اللقطة"
              value={frame.shotType}
              options={SHOT_TYPES}
              onChange={(v) => patch((f) => void (f.shotType = v))}
            />
            <SelectField
              label="زاوية الكاميرا"
              value={frame.cameraAngle}
              options={CAMERA_ANGLES}
              onChange={(v) => patch((f) => void (f.cameraAngle = v))}
            />
            <SelectField
              label="حركة الكاميرا"
              value={frame.cameraMove}
              options={CAMERA_MOVES}
              onChange={(v) => patch((f) => void (f.cameraMove = v))}
            />
            <SelectField
              label="العدسة / الطابع"
              value={frame.lens}
              options={LENS_LOOKS}
              onChange={(v) => patch((f) => void (f.lens = v))}
            />
          </div>
        </div>

        <div className="props-section">
          <span className="section-title">الشخصيات</span>
          {project && project.characters.length > 0 ? (
            <div className="check-list">
              {project.characters.map((character) => (
                <label key={character.id} className="check-row">
                  <input
                    type="checkbox"
                    checked={frame.characterIds.includes(character.id)}
                    onChange={(e) =>
                      patch((f) => {
                        f.characterIds = e.target.checked
                          ? [...f.characterIds, character.id]
                          : f.characterIds.filter((id) => id !== character.id);
                      })
                    }
                  />
                  <span>{character.name || "بلا اسم"}</span>
                </label>
              ))}
            </div>
          ) : (
            <p className="field-hint">
              لا توجد شخصيات بعد. أضيفيها من قسم الشخصيات ليظهر وصفها في البرومبتات.
            </p>
          )}
          <TextArea
            label="حركة الشخصيات"
            value={frame.characterAction}
            onChange={(v) => patch((f) => void (f.characterAction = v))}
            placeholder="ماذا تفعل الشخصيات داخل الكادر؟"
            rows={2}
          />
        </div>

        <div className="props-section">
          <span className="section-title">الصوت</span>
          <TextArea
            label="الحوار"
            value={frame.dialogue}
            onChange={(v) => patch((f) => void (f.dialogue = v))}
            rows={3}
            placeholder="اسم الشخصية: نص الحوار"
          />
          <TextArea
            label="التعليق الصوتي"
            value={frame.voiceover}
            onChange={(v) => patch((f) => void (f.voiceover = v))}
            rows={2}
            placeholder="صوت خارج الكادر"
          />
          <TextField
            label="المؤثرات الصوتية"
            value={frame.soundEffects}
            onChange={(v) => patch((f) => void (f.soundEffects = v))}
            placeholder="جرس، خطوات، رياح…"
          />
          <TextField
            label="الموسيقى المقترحة"
            value={frame.music}
            onChange={(v) => patch((f) => void (f.music = v))}
            placeholder="بيانو هادئ، إيقاع متصاعد…"
          />
        </div>

        <div className="props-section">
          <span className="section-title">الجو العام</span>
          <div className="grid-2">
            <SelectField
              label="الإضاءة"
              value={frame.lighting}
              options={LIGHTING_LOOKS}
              onChange={(v) => patch((f) => void (f.lighting = v))}
            />
            <SelectField
              label="الحالة الشعورية"
              value={frame.mood}
              options={MOODS}
              onChange={(v) => patch((f) => void (f.mood = v))}
            />
          </div>
        </div>

        <div className="props-section">
          <span className="section-title">الإنتاج</span>
          <div className="grid-2">
            <TextField
              label="المدة (ثانية)"
              type="number"
              value={String(frame.duration)}
              onChange={(v) => patch((f) => void (f.duration = Math.max(0, Number(v) || 0)))}
            />
            <div className="field">
              <label className="field-label">حالة اللقطة</label>
              <select
                value={frame.status}
                onChange={(e) => patch((f) => void (f.status = e.target.value as FrameStatus))}
              >
                {Object.entries(FRAME_STATUS_LABEL).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <TextArea
            label="ملاحظات الإخراج"
            value={frame.notes}
            onChange={(v) => patch((f) => void (f.notes = v))}
            rows={2}
          />
        </div>

        <div className="props-section">
          <span className="section-title">المراجع البصرية</span>
          <div className="ref-grid">
            {frame.images.map((image, i) => (
              <figure key={image.id} className={`ref-item${i === frame.primaryImage ? " is-primary" : ""}`}>
                <img src={imageUrls[image.id]} alt={image.name} />
                <figcaption>
                  <button
                    className="btn btn-sm btn-quiet"
                    onClick={() => onOpenLightbox(image.id)}
                    title="عرض بملء الشاشة"
                  >
                    ⤢
                  </button>
                  <button
                    className="btn btn-sm btn-quiet"
                    onClick={() => patch((f) => void (f.primaryImage = i))}
                    disabled={i === frame.primaryImage}
                    title="اجعليها الصورة الأساسية"
                  >
                    ★
                  </button>
                  <button
                    className="btn btn-sm btn-quiet"
                    onClick={async () => {
                      const ok = await confirm({
                        title: "حذف هذه الصورة؟",
                        body: "ستُحذف من التخزين نهائيًا ولا يمكن استرجاعها بالتراجع.",
                        confirmLabel: "حذف",
                        destructive: true,
                      });
                      if (ok) {
                        await detachImage(
                          { kind: "frame", sceneId: scene.id, frameId: frame.id },
                          image.id,
                        );
                      }
                    }}
                    title="حذف الصورة"
                  >
                    🗑
                  </button>
                </figcaption>
              </figure>
            ))}
            <button className="ref-add" onClick={() => inputRef.current?.click()}>
              <span aria-hidden="true">＋</span>
              <span>إضافة مرجع</span>
            </button>
          </div>
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            multiple
            className="sr-only"
            onChange={(e) => {
              for (const file of Array.from(e.target.files ?? [])) {
                void attachImage({ kind: "frame", sceneId: scene.id, frameId: frame.id }, file);
              }
              e.target.value = "";
            }}
          />
        </div>

        <button className="btn btn-primary props-prompt" onClick={() => setPromptOpen(true)}>
          إنشاء برومبت لهذه اللقطة
        </button>
      </div>

      <PromptDialog
        open={promptOpen}
        onClose={() => setPromptOpen(false)}
        scene={scene}
        frame={frame}
      />
    </aside>
  );
}
