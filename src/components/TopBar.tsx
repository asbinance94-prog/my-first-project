import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useStore } from "@/store/useStore";
import { PROJECT_KIND_LABEL, type AspectRatio, type ProjectKind } from "@/types/domain";
import { Modal, SelectField, TextField, copyText } from "@/components/ui";
import { formatDuration } from "@/lib/model";
import { projectDuration } from "@/lib/model";

const SAVE_LABEL: Record<string, string> = {
  idle: "لا تغييرات",
  dirty: "تغييرات غير محفوظة",
  saving: "جارٍ الحفظ…",
  saved: "محفوظ",
  error: "فشل الحفظ",
};

function SaveIndicator() {
  const saveState = useStore((s) => s.saveState);
  const lastSavedAt = useStore((s) => s.lastSavedAt);
  const [, tick] = useState(0);

  // Re-render so the "منذ N" label stays truthful without a store write.
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 20_000);
    return () => clearInterval(t);
  }, []);

  const relative = () => {
    if (!lastSavedAt) return "";
    const seconds = Math.round((Date.now() - lastSavedAt) / 1000);
    if (seconds < 10) return "الآن";
    if (seconds < 60) return `منذ ${seconds} ثانية`;
    const minutes = Math.round(seconds / 60);
    if (minutes < 60) return `منذ ${minutes} دقيقة`;
    return new Date(lastSavedAt).toLocaleTimeString("ar", {
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const cls =
    saveState === "error" ? "chip chip-danger" : saveState === "saved" ? "chip chip-ok" : "chip";

  return (
    <span className={cls} title={lastSavedAt ? `آخر حفظ ${relative()}` : undefined}>
      <span className="chip-dot" />
      {SAVE_LABEL[saveState]}
      {saveState === "saved" && lastSavedAt && (
        <span className="faint"> · {relative()}</span>
      )}
    </span>
  );
}

function ProjectSettingsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const project = useStore((s) => s.project);
  const mutate = useStore((s) => s.mutate);
  if (!project) return null;

  return (
    <Modal
      open={open}
      title="إعدادات المشروع"
      onClose={onClose}
      footer={
        <button className="btn btn-primary" onClick={onClose}>
          تم
        </button>
      }
    >
      <div className="stack">
        <TextField
          label="اسم المشروع"
          value={project.name}
          onChange={(name) => mutate((d) => void (d.name = name))}
        />
        <div className="grid-2">
          <div className="field">
            <label className="field-label">نوع المشروع</label>
            <select
              value={project.kind}
              onChange={(e) =>
                mutate((d) => void (d.kind = e.target.value as ProjectKind))
              }
            >
              {Object.entries(PROJECT_KIND_LABEL).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label className="field-label">نسبة الأبعاد</label>
            <select
              value={project.settings.aspectRatio}
              onChange={(e) =>
                mutate(
                  (d) => void (d.settings.aspectRatio = e.target.value as AspectRatio),
                )
              }
            >
              <option value="16:9">16:9 — أفقي</option>
              <option value="9:16">9:16 — عمودي</option>
              <option value="1:1">1:1 — مربع</option>
            </select>
          </div>
        </div>
        <div className="grid-2">
          <SelectField
            label="لغة البرومبتات الافتراضية"
            value={project.settings.language === "ar" ? "العربية" : "الإنجليزية"}
            options={["العربية", "الإنجليزية"]}
            onChange={(v) =>
              mutate(
                (d) => void (d.settings.language = v === "العربية" ? "ar" : "en"),
              )
            }
          />
          <TextField
            label="عدد الإطارات في الثانية"
            type="number"
            value={String(project.settings.fps)}
            onChange={(v) => mutate((d) => void (d.settings.fps = Number(v) || 25))}
          />
        </div>
        <TextField
          label="الأسلوب البصري العام"
          value={project.settings.visualStyle}
          onChange={(v) => mutate((d) => void (d.settings.visualStyle = v))}
          hint="يُضاف إلى كل برومبت يُنشأ في هذا المشروع."
        />
      </div>
    </Modal>
  );
}

export function TopBar() {
  const navigate = useNavigate();
  const project = useStore((s) => s.project);
  const saveNow = useStore((s) => s.saveNow);
  const closeProject = useStore((s) => s.closeProject);
  const undo = useStore((s) => s.undo);
  const redo = useStore((s) => s.redo);
  const canUndo = useStore((s) => s.undoStack.length > 0);
  const canRedo = useStore((s) => s.redoStack.length > 0);
  const toast = useStore((s) => s.toast);
  const theme = useStore((s) => s.theme);
  const setTheme = useStore((s) => s.setTheme);

  const [settingsOpen, setSettingsOpen] = useState(false);

  const cycleTheme = () => {
    const next = theme === "system" ? "light" : theme === "light" ? "dark" : "system";
    void setTheme(next);
  };
  const themeIcon = theme === "light" ? "☀" : theme === "dark" ? "☾" : "◐";
  const themeTitle =
    theme === "light" ? "الوضع الفاتح" : theme === "dark" ? "الوضع الداكن" : "حسب النظام";

  if (!project) {
    return (
      <header className="topbar">
        <div className="topbar-title">
          <h1 className="wordmark">مِشهد استوديو</h1>
          <span className="faint topbar-sub">من السكريبت إلى لوحة التصوير</span>
        </div>
        <div className="topbar-actions">
          <button className="btn btn-quiet btn-icon" onClick={cycleTheme} title={themeTitle}>
            {themeIcon}
          </button>
        </div>
      </header>
    );
  }

  const duration = formatDuration(projectDuration(project));

  return (
    <header className="topbar">
      <div className="topbar-title">
        <h1 title={project.name}>{project.name}</h1>
        <div className="topbar-meta">
          <span className="chip">{PROJECT_KIND_LABEL[project.kind]}</span>
          <span className="chip">{project.settings.aspectRatio}</span>
          <span className="chip mono">{duration}</span>
          <SaveIndicator />
        </div>
      </div>

      <div className="topbar-actions">
        <button
          className="btn btn-quiet btn-icon"
          onClick={undo}
          disabled={!canUndo}
          title="تراجع (Ctrl+Z)"
        >
          ↷
        </button>
        <button
          className="btn btn-quiet btn-icon"
          onClick={redo}
          disabled={!canRedo}
          title="إعادة (Ctrl+Y)"
        >
          ↶
        </button>

        <span className="topbar-divider" aria-hidden="true" />

        <button className="btn btn-sm" onClick={() => void saveNow()} title="حفظ (Ctrl+S)">
          حفظ
        </button>
        <button className="btn btn-sm" onClick={() => setSettingsOpen(true)}>
          إعدادات المشروع
        </button>
        <button
          className="btn btn-sm"
          onClick={async () => {
            const ok = await copyText(window.location.href);
            toast(
              ok ? "info" : "error",
              ok
                ? "نُسخ رابط هذه الشاشة. المشروع نفسه محفوظ في هذا المتصفح فقط — للمشاركة صدّري ملف JSON من صفحة التصدير."
                : "تعذّر نسخ الرابط.",
            );
          }}
        >
          مشاركة
        </button>
        <button className="btn btn-primary btn-sm" onClick={() => navigate("/export")}>
          تصدير
        </button>

        <span className="topbar-divider" aria-hidden="true" />

        <button className="btn btn-quiet btn-icon" onClick={cycleTheme} title={themeTitle}>
          {themeIcon}
        </button>
        <button
          className="btn btn-quiet btn-sm"
          onClick={async () => {
            await saveNow();
            closeProject();
            navigate("/projects");
          }}
          title="حفظ وإغلاق المشروع"
        >
          إغلاق
        </button>
      </div>

      <ProjectSettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </header>
  );
}
