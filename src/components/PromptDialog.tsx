import { useMemo, useState } from "react";
import { Modal, CopyButton } from "@/components/ui";
import { useStore } from "@/store/useStore";
import {
  buildPrompt,
  PROMPT_KIND_LABEL,
  type PromptKind,
  type PromptLang,
} from "@/lib/prompts/prompt-builder";
import { isConfigured } from "@/lib/ai/image-provider";
import { generateImage } from "@/lib/ai/image-provider";
import type { Frame, Scene } from "@/types/domain";
import { Link } from "react-router-dom";

export function PromptDialog({
  open,
  onClose,
  scene,
  frame,
}: {
  open: boolean;
  onClose: () => void;
  scene: Scene | null;
  frame: Frame | null;
}) {
  const project = useStore((s) => s.project);
  const ai = useStore((s) => s.ai);
  const toast = useStore((s) => s.toast);
  const attachImageBlob = useStore((s) => s.attachImageBlob);

  const [kind, setKind] = useState<PromptKind>("image");
  const [lang, setLang] = useState<PromptLang>(project?.settings.language ?? "ar");
  const [busy, setBusy] = useState(false);

  const prompt = useMemo(() => {
    if (!project || !scene || !frame) return "";
    return buildPrompt(kind, { project, scene, frame, characters: project.characters }, lang);
  }, [project, scene, frame, kind, lang]);

  if (!project || !scene || !frame) return null;

  const canGenerate = kind === "image" && isConfigured(ai);

  const runGenerate = async () => {
    setBusy(true);
    try {
      const result = await generateImage(ai, {
        prompt,
        aspectRatio: project.settings.aspectRatio,
      });
      await attachImageBlob(
        { kind: "frame", sceneId: scene.id, frameId: frame.id },
        result.blob,
        `مولّدة - ${scene.number}.${frame.order + 1}.png`,
      );
      toast("success", "أُضيفت الصورة المولّدة إلى اللقطة.");
      onClose();
    } catch (error) {
      toast("error", error instanceof Error ? error.message : "فشل التوليد.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      title={`${PROMPT_KIND_LABEL[kind]} — لقطة ${scene.number}.${frame.order + 1}`}
      onClose={onClose}
      wide
      footer={
        <>
          <CopyButton text={prompt} label="نسخ البرومبت" className="btn btn-primary" />
          {canGenerate && (
            <button className="btn" onClick={() => void runGenerate()} disabled={busy}>
              {busy ? "جارٍ التوليد…" : "توليد صورة"}
            </button>
          )}
          <button className="btn btn-quiet" onClick={onClose}>
            إغلاق
          </button>
        </>
      }
    >
      <div className="prompt-controls">
        <div className="seg" role="tablist" aria-label="نوع البرومبت">
          {(["image", "animate", "video"] as PromptKind[]).map((k) => (
            <button
              key={k}
              role="tab"
              aria-selected={kind === k}
              className={`seg-btn${kind === k ? " is-active" : ""}`}
              onClick={() => setKind(k)}
            >
              {PROMPT_KIND_LABEL[k]}
            </button>
          ))}
        </div>
        <div className="seg" role="tablist" aria-label="لغة البرومبت">
          {(["ar", "en"] as PromptLang[]).map((l) => (
            <button
              key={l}
              role="tab"
              aria-selected={lang === l}
              className={`seg-btn${lang === l ? " is-active" : ""}`}
              onClick={() => setLang(l)}
            >
              {l === "ar" ? "عربي" : "English"}
            </button>
          ))}
        </div>
      </div>

      <textarea
        className="prompt-output"
        readOnly
        value={prompt}
        rows={16}
        dir={lang === "ar" ? "rtl" : "ltr"}
        aria-label="نص البرومبت"
        onFocus={(e) => e.currentTarget.select()}
      />

      {kind === "video" && (
        <p className="field-hint">
          مبنيّ بصيغة أقسام تناسب نماذج النص-إلى-فيديو مثل <span className="ltr">Google Veo</span>.
        </p>
      )}

      {kind === "image" && !isConfigured(ai) && (
        <div className="notice notice-info">
          <strong>التوليد المباشر غير مُفعّل.</strong>
          <p>
            لم يُضبط مزود توليد صور بعد، لذلك لا يوجد زر توليد هنا. انسخي البرومبت واستخدميه في
            الأداة التي تفضلينها، أو أضيفي مزودًا من{" "}
            <Link to="/settings" onClick={onClose}>
              الإعدادات
            </Link>
            .
          </p>
        </div>
      )}
    </Modal>
  );
}
