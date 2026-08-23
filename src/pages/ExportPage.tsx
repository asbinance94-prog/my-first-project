import { useState } from "react";
import { useStore } from "@/store/useStore";
import {
  downloadFrameImages,
  exportFileName,
  downloadPromptsText,
  downloadShotListCsv,
  downloadText,
  projectStats,
  toProjectJson,
  toPromptsText,
} from "@/lib/export/exporters";
import { PROMPT_KIND_LABEL, type PromptKind, type PromptLang } from "@/lib/prompts/prompt-builder";
import { Modal, CopyButton } from "@/components/ui";
import { PrintSheet } from "@/components/PrintSheet";

type PerPage = 2 | 3 | 4;

export default function ExportPage() {
  const project = useStore((s) => s.project);
  const toast = useStore((s) => s.toast);
  const getImageBlob = useStore((s) => s.getImageBlob);

  const [perPage, setPerPage] = useState<PerPage>(3);
  const [includeNotes, setIncludeNotes] = useState(true);
  const [promptKind, setPromptKind] = useState<PromptKind>("image");
  const [promptLang, setPromptLang] = useState<PromptLang>("ar");
  const [fallback, setFallback] = useState<{ title: string; text: string } | null>(null);
  const [imageBusy, setImageBusy] = useState(false);

  if (!project) return null;
  const stats = projectStats(project);

  /** Offers the text for copying when the browser refuses the download. */
  const withFallback = (ok: boolean, title: string, text: string) => {
    if (!ok) setFallback({ title, text });
    else toast("success", "بدأ التنزيل.");
  };

  const printBoard = () => {
    // The print sheet is always mounted but only visible to the print stylesheet,
    // so there is nothing to wait for before calling print().
    window.print();
  };

  return (
    <div className="page page-wide">
      <header className="page-head">
        <div>
          <h2>التصدير</h2>
          <p className="muted">
            كل التصديرات تعمل محليًا في متصفحك — لا يُرفع أي شيء إلى أي خادم.
          </p>
        </div>
      </header>

      <div className="stat-row panel panel-pad">
        <div className="stat">
          <span className="stat-value num">{stats.scenes}</span>
          <span className="stat-label">مشهد</span>
        </div>
        <div className="stat">
          <span className="stat-value num">{stats.frames}</span>
          <span className="stat-label">لقطة</span>
        </div>
        <div className="stat">
          <span className="stat-value num">{stats.characters}</span>
          <span className="stat-label">شخصية</span>
        </div>
        <div className="stat">
          <span className="stat-value num">{stats.withImages}</span>
          <span className="stat-label">لقطة بصورة</span>
        </div>
        <div className="stat">
          <span className="stat-value num">{stats.ready}</span>
          <span className="stat-label">جاهزة</span>
        </div>
        <div className="stat">
          <span className="stat-value mono">{stats.totalDuration}</span>
          <span className="stat-label">المدة</span>
        </div>
      </div>

      <div className="export-grid">
        <section className="panel panel-pad export-card">
          <h3>لوحة Storyboard — PDF</h3>
          <p className="muted">
            تُبنى عبر نافذة الطباعة في متصفحك، ثم اختاري «حفظ كـ PDF». هذه الطريقة تعرض العربية
            بشكل صحيح تمامًا، بعكس مكتبات الـ PDF التي تكسر تشكيل الحروف واتجاهها.
          </p>

          <div className="field">
            <label className="field-label">عدد الإطارات في الصفحة</label>
            <div className="seg">
              {([2, 3, 4] as PerPage[]).map((n) => (
                <button
                  key={n}
                  className={`seg-btn${perPage === n ? " is-active" : ""}`}
                  onClick={() => setPerPage(n)}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>

          <label className="check-row">
            <input
              type="checkbox"
              checked={includeNotes}
              onChange={(e) => setIncludeNotes(e.target.checked)}
            />
            <span>تضمين الحوار والمؤثرات وملاحظات الإخراج</span>
          </label>

          <button className="btn btn-primary" onClick={printBoard} disabled={stats.frames === 0}>
            فتح نافذة الطباعة
          </button>
        </section>

        <section className="panel panel-pad export-card">
          <h3>قائمة اللقطات — CSV</h3>
          <p className="muted">
            جدول كامل بكل الحقول، بترميز يفتح في Excel بالعربية مباشرة دون رموز مشوّشة.
          </p>
          <button
            className="btn btn-primary"
            disabled={stats.frames === 0}
            onClick={() =>
              withFallback(
                downloadShotListCsv(project),
                "قائمة اللقطات (CSV)",
                "",
              )
            }
          >
            تنزيل CSV
          </button>
        </section>

        <section className="panel panel-pad export-card">
          <h3>بيانات المشروع — JSON</h3>
          <p className="muted">
            نسخة كاملة من المشروع لنقله إلى جهاز آخر أو حفظه احتياطيًا. الصور غير مضمّنة في
            الملف — صدّريها بشكل منفصل.
          </p>
          <button
            className="btn btn-primary"
            onClick={() => {
              const json = toProjectJson(project);
              withFallback(
                downloadText(
                  json,
                  exportFileName(project.name, "project", "json"),
                  "application/json",
                ),
                "بيانات المشروع (JSON)",
                json,
              );
            }}
          >
            تنزيل JSON
          </button>
        </section>

        <section className="panel panel-pad export-card">
          <h3>البرومبتات — نص منظم</h3>
          <p className="muted">كل برومبتات المشروع في ملف واحد، مرتبة حسب المشهد واللقطة.</p>

          <div className="export-row">
            <div className="seg">
              {(["image", "animate", "video"] as PromptKind[]).map((k) => (
                <button
                  key={k}
                  className={`seg-btn${promptKind === k ? " is-active" : ""}`}
                  onClick={() => setPromptKind(k)}
                >
                  {PROMPT_KIND_LABEL[k]}
                </button>
              ))}
            </div>
            <div className="seg">
              {(["ar", "en"] as PromptLang[]).map((l) => (
                <button
                  key={l}
                  className={`seg-btn${promptLang === l ? " is-active" : ""}`}
                  onClick={() => setPromptLang(l)}
                >
                  {l === "ar" ? "عربي" : "English"}
                </button>
              ))}
            </div>
          </div>

          <div className="export-row">
            <button
              className="btn btn-primary"
              disabled={stats.frames === 0}
              onClick={() => {
                const text = toPromptsText(project, promptKind, promptLang);
                withFallback(
                  downloadPromptsText(project, promptKind, promptLang),
                  "البرومبتات",
                  text,
                );
              }}
            >
              تنزيل النص
            </button>
            <button
              className="btn"
              disabled={stats.frames === 0}
              onClick={() =>
                setFallback({
                  title: "البرومبتات",
                  text: toPromptsText(project, promptKind, promptLang),
                })
              }
            >
              عرض ونسخ
            </button>
          </div>
        </section>

        <section className="panel panel-pad export-card">
          <h3>الصور المرجعية</h3>
          <p className="muted">
            تنزيل الصورة الأساسية لكل لقطة كملف منفصل، مسمّاة برقم المشهد واللقطة. المتصفح قد
            يطلب إذنًا لتنزيل عدة ملفات.
          </p>
          <button
            className="btn btn-primary"
            disabled={stats.withImages === 0 || imageBusy}
            onClick={async () => {
              setImageBusy(true);
              try {
                const saved = await downloadFrameImages(project, getImageBlob);
                toast(saved ? "success" : "error", saved ? `نُزّلت ${saved} صورة.` : "لم تُنزَّل أي صورة.");
              } finally {
                setImageBusy(false);
              }
            }}
          >
            {imageBusy ? "جارٍ التنزيل…" : `تنزيل ${stats.withImages} صورة`}
          </button>
        </section>

        <section className="panel panel-pad export-card">
          <h3>مشاركة للمراجعة</h3>
          <p className="muted">
            لا يوجد خادم في هذا التطبيق، لذلك لا توجد روابط مشاركة أو صلاحيات مستخدمين. للمراجعة،
            صدّري PDF أو ملف JSON وأرسليه لفريقك — أو انشري نسخة من التطبيق على خادم يدعم الحسابات.
          </p>
          <button className="btn" onClick={printBoard} disabled={stats.frames === 0}>
            نسخة قابلة للطباعة
          </button>
        </section>
      </div>

      {/* Rendered off-screen; the print stylesheet is what reveals it. */}
      <PrintSheet project={project} perPage={perPage} includeNotes={includeNotes} />

      <Modal
        open={fallback !== null}
        title={fallback?.title ?? ""}
        onClose={() => setFallback(null)}
        wide
        footer={
          <>
            <CopyButton text={fallback?.text ?? ""} label="نسخ الكل" className="btn btn-primary" />
            <button className="btn btn-quiet" onClick={() => setFallback(null)}>
              إغلاق
            </button>
          </>
        }
      >
        <p className="field-hint">
          إذا لم يبدأ التنزيل تلقائيًا (بعض العارضات المدمجة تمنعه)، انسخي المحتوى من هنا واحفظيه
          بنفسك.
        </p>
        <textarea
          className="prompt-output"
          readOnly
          rows={18}
          value={fallback?.text ?? ""}
          onFocus={(e) => e.currentTarget.select()}
        />
      </Modal>
    </div>
  );
}
