import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useStore } from "@/store/useStore";
import { PROJECT_KIND_LABEL, type ProjectKind } from "@/types/domain";
import { EmptyState, Modal, TextField, useConfirm } from "@/components/ui";
import { buildDemoProject } from "@/data/demo-project";
import { repository } from "@/lib/db/repository";
import { fromProjectJson } from "@/lib/export/exporters";
import { importFile } from "@/lib/parser/file-import";
import { newId } from "@/lib/model";

function relativeDate(ts: number): string {
  const days = Math.floor((Date.now() - ts) / 86_400_000);
  if (days === 0) return "اليوم";
  if (days === 1) return "أمس";
  if (days < 30) return `منذ ${days} يومًا`;
  return new Date(ts).toLocaleDateString("ar");
}

function NewProjectModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const createProject = useStore((s) => s.createProject);
  const openProject = useStore((s) => s.openProject);
  const navigate = useNavigate();

  const [name, setName] = useState("");
  const [kind, setKind] = useState<ProjectKind>("film");

  useEffect(() => {
    if (open) {
      setName("");
      setKind("film");
    }
  }, [open]);

  const submit = async () => {
    const finalName = name.trim() || "مشروع بلا اسم";
    const id = await createProject(finalName, kind);
    await openProject(id);
    onClose();
    navigate("/script");
  };

  return (
    <Modal
      open={open}
      title="مشروع جديد"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            إلغاء
          </button>
          <button className="btn btn-primary" onClick={() => void submit()}>
            إنشاء ومتابعة
          </button>
        </>
      }
    >
      <div className="stack">
        <TextField
          label="اسم المشروع"
          value={name}
          onChange={setName}
          placeholder="مثال: الحصة الأخيرة"
        />
        <div className="field">
          <label className="field-label">نوع المشروع</label>
          <select value={kind} onChange={(e) => setKind(e.target.value as ProjectKind)}>
            {Object.entries(PROJECT_KIND_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <p className="field-hint">
          نسبة الأبعاد واللغة والأسلوب البصري يمكن ضبطها بعد الإنشاء من «إعدادات المشروع».
        </p>
      </div>
    </Modal>
  );
}

export default function ProjectsPage() {
  const projects = useStore((s) => s.projects);
  const openProject = useStore((s) => s.openProject);
  const refreshProjects = useStore((s) => s.refreshProjects);
  const duplicateProject = useStore((s) => s.duplicateProject);
  const setArchived = useStore((s) => s.setArchived);
  const deleteProject = useStore((s) => s.deleteProject);
  const toast = useStore((s) => s.toast);
  const navigate = useNavigate();
  const confirm = useConfirm();
  const fileRef = useRef<HTMLInputElement>(null);

  const [newOpen, setNewOpen] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [query, setQuery] = useState("");

  const visible = projects
    .filter((p) => (showArchived ? p.archived : !p.archived))
    .filter((p) => (query.trim() ? p.name.includes(query.trim()) : true));

  const open = async (id: string) => {
    await openProject(id);
    navigate("/storyboard");
  };

  const loadDemo = async () => {
    const demo = buildDemoProject();
    await repository().saveProject(demo);
    await refreshProjects();
    await openProject(demo.id);
    toast("success", "فُتح المشروع التجريبي.");
    navigate("/storyboard");
  };

  const importProject = async (file: File) => {
    try {
      const imported = await importFile(file);
      if (imported.kind !== "json") {
        toast("error", "لاستيراد مشروع كامل اختاري ملف JSON. ملفات CSV تُستورد من صفحة قائمة اللقطات.");
        return;
      }
      const project = fromProjectJson(imported.json);
      // A fresh id, so importing twice does not overwrite the original.
      project.id = newId("prj");
      project.updatedAt = Date.now();
      project.archived = false;
      await repository().saveProject(project);
      await refreshProjects();
      await openProject(project.id);
      toast("success", `استُورد المشروع «${project.name}».`);
      navigate("/storyboard");
    } catch (error) {
      toast("error", error instanceof Error ? error.message : "تعذّر استيراد الملف.");
    }
  };

  return (
    <div className="page page-wide">
      <header className="page-head">
        <div>
          <h2>المشاريع</h2>
          <p className="muted">
            كل مشروع يُحفظ في مخزن هذا المتصفح. لنقله إلى جهاز آخر صدّريه كملف{" "}
            <span className="ltr">JSON</span> واستوردي الملف هناك.
          </p>
        </div>
        <div className="page-actions">
          <button className="btn" onClick={() => fileRef.current?.click()}>
            استيراد مشروع
          </button>
          <button className="btn btn-primary" onClick={() => setNewOpen(true)}>
            + مشروع جديد
          </button>
        </div>
      </header>

      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void importProject(file);
          e.target.value = "";
        }}
      />

      <div className="toolbar">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="بحث بالاسم…"
          aria-label="بحث في المشاريع"
          className="toolbar-search"
        />
        <div className="seg">
          <button
            className={`seg-btn${!showArchived ? " is-active" : ""}`}
            onClick={() => setShowArchived(false)}
          >
            النشطة
          </button>
          <button
            className={`seg-btn${showArchived ? " is-active" : ""}`}
            onClick={() => setShowArchived(true)}
          >
            المؤرشفة
          </button>
        </div>
      </div>

      {visible.length === 0 ? (
        <EmptyState
          icon="▤"
          title={showArchived ? "لا توجد مشاريع مؤرشفة" : "لا توجد مشاريع بعد"}
          body={
            showArchived
              ? "المشاريع التي تؤرشفينها ستظهر هنا، ويمكن استعادتها في أي وقت."
              : "ابدئي بمشروع جديد وألصقي فيه سكريبتك، أو افتحي المشروع التجريبي لترى كيف يبدو تقسيم كامل لفيلم مدرسي."
          }
          action={
            !showArchived && (
              <div className="page-actions">
                <button className="btn btn-primary" onClick={() => setNewOpen(true)}>
                  مشروع جديد
                </button>
                <button className="btn" onClick={() => void loadDemo()}>
                  فتح المشروع التجريبي
                </button>
              </div>
            )
          }
        />
      ) : (
        <div className="project-grid">
          {visible.map((project) => (
            <article key={project.id} className="project-card">
              <button className="project-open" onClick={() => void open(project.id)}>
                <h3>{project.name}</h3>
                <div className="project-meta">
                  <span className="chip">{PROJECT_KIND_LABEL[project.kind]}</span>
                  <span className="chip num">{project.sceneCount} مشهد</span>
                  <span className="chip num">{project.frameCount} لقطة</span>
                </div>
                <p className="faint project-date">آخر تعديل {relativeDate(project.updatedAt)}</p>
              </button>
              <footer className="project-foot">
                <button
                  className="btn btn-sm btn-quiet"
                  onClick={() => void duplicateProject(project.id)}
                >
                  نسخ
                </button>
                <button
                  className="btn btn-sm btn-quiet"
                  onClick={() => void setArchived(project.id, !project.archived)}
                >
                  {project.archived ? "استعادة" : "أرشفة"}
                </button>
                <button
                  className="btn btn-sm btn-quiet danger-text"
                  onClick={async () => {
                    const ok = await confirm({
                      title: `حذف «${project.name}»؟`,
                      body: "سيُحذف المشروع وكل مشاهده وصوره نهائيًا. لا يمكن التراجع عن هذا الإجراء.",
                      confirmLabel: "حذف نهائي",
                      destructive: true,
                    });
                    if (ok) await deleteProject(project.id);
                  }}
                >
                  حذف
                </button>
              </footer>
            </article>
          ))}
        </div>
      )}

      {!showArchived && visible.length > 0 && (
        <p className="demo-hint faint">
          تريدين مثالًا كاملًا؟{" "}
          <button className="link-btn" onClick={() => void loadDemo()}>
            افتحي المشروع التجريبي
          </button>{" "}
          — فيلم مدرسي قصير في الكويت، مقسّم بالكامل إلى مشاهد ولقطات وشخصيات.
        </p>
      )}

      <NewProjectModal open={newOpen} onClose={() => setNewOpen(false)} />
    </div>
  );
}
