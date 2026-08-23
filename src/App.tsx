import { useEffect } from "react";
import { NavLink, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { useStore } from "@/store/useStore";
import { ConfirmProvider, Toasts } from "@/components/ui";
import { TopBar } from "@/components/TopBar";
import ProjectsPage from "@/pages/ProjectsPage";
import ScriptPage from "@/pages/ScriptPage";
import ScenesPage from "@/pages/ScenesPage";
import StoryboardPage from "@/pages/StoryboardPage";
import CharactersPage from "@/pages/CharactersPage";
import ShotListPage from "@/pages/ShotListPage";
import TimelinePage from "@/pages/TimelinePage";
import ExportPage from "@/pages/ExportPage";
import SettingsPage from "@/pages/SettingsPage";

const NAV = [
  { to: "/projects", label: "المشاريع", icon: "▤", needsProject: false },
  { to: "/script", label: "السكريبت", icon: "✎", needsProject: true },
  { to: "/scenes", label: "المشاهد", icon: "☰", needsProject: true },
  { to: "/storyboard", label: "Storyboard", icon: "▦", needsProject: true },
  { to: "/characters", label: "الشخصيات", icon: "☺", needsProject: true },
  { to: "/shots", label: "قائمة اللقطات", icon: "≡", needsProject: true },
  { to: "/timeline", label: "الجدول الزمني", icon: "⟼", needsProject: true },
  { to: "/export", label: "التصدير", icon: "⤓", needsProject: true },
  { to: "/settings", label: "الإعدادات", icon: "⚙", needsProject: false },
] as const;

function SideNav() {
  const hasProject = useStore((s) => s.project !== null);

  return (
    <nav className="sidenav" aria-label="التنقل الرئيسي">
      <div className="sidenav-brand" title="مِشهد استوديو">
        <span className="sidenav-mark" aria-hidden="true">
          م
        </span>
      </div>
      <ul>
        {NAV.map((item) => {
          const disabled = item.needsProject && !hasProject;
          return (
            <li key={item.to}>
              <NavLink
                to={item.to}
                className={({ isActive }) =>
                  `sidenav-item${isActive ? " is-active" : ""}${disabled ? " is-disabled" : ""}`
                }
                aria-disabled={disabled}
                tabIndex={disabled ? -1 : undefined}
                onClick={(e) => disabled && e.preventDefault()}
                title={disabled ? `${item.label} — افتحي مشروعًا أولًا` : item.label}
              >
                <span className="sidenav-icon" aria-hidden="true">
                  {item.icon}
                </span>
                <span className="sidenav-label">{item.label}</span>
              </NavLink>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Applies the stored theme choice to the document root. */
function useTheme() {
  const theme = useStore((s) => s.theme);
  useEffect(() => {
    const root = document.documentElement;
    if (theme === "system") root.removeAttribute("data-theme");
    else root.setAttribute("data-theme", theme);
  }, [theme]);
}

/** App-wide keyboard shortcuts. */
function useShortcuts() {
  const navigate = useNavigate();
  const undo = useStore((s) => s.undo);
  const redo = useStore((s) => s.redo);
  const saveNow = useStore((s) => s.saveNow);
  const hasProject = useStore((s) => s.project !== null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);

      const mod = e.ctrlKey || e.metaKey;

      if (mod && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void saveNow();
        return;
      }
      if (mod && e.key.toLowerCase() === "z" && !e.shiftKey) {
        if (typing) return;
        e.preventDefault();
        undo();
        return;
      }
      if (mod && (e.key.toLowerCase() === "y" || (e.key.toLowerCase() === "z" && e.shiftKey))) {
        if (typing) return;
        e.preventDefault();
        redo();
        return;
      }

      // Single-key section jumps, only when not typing.
      if (typing || mod || e.altKey) return;
      const map: Record<string, string> = {
        "1": "/projects",
        "2": "/script",
        "3": "/scenes",
        "4": "/storyboard",
        "5": "/characters",
        "6": "/shots",
        "7": "/timeline",
        "8": "/export",
      };
      const to = map[e.key];
      if (to && (hasProject || to === "/projects")) {
        e.preventDefault();
        navigate(to);
      }
    };

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navigate, undo, redo, saveNow, hasProject]);
}

/** Sends anyone who lands on a project screen without a project back to the list. */
function RequireProject({ children }: { children: React.ReactElement }) {
  const ready = useStore((s) => s.ready);
  const hasProject = useStore((s) => s.project !== null);
  if (!ready) return null;
  return hasProject ? children : <Navigate to="/projects" replace />;
}

export default function App() {
  const ready = useStore((s) => s.ready);
  const init = useStore((s) => s.init);
  const location = useLocation();

  useTheme();
  useShortcuts();

  useEffect(() => {
    void init();
  }, [init]);

  // Warn before losing an unsaved edit on reload.
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      const state = useStore.getState();
      if (state.saveState === "dirty" || state.saveState === "saving") {
        e.preventDefault();
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);

  if (!ready) {
    return (
      <div className="boot">
        <div className="boot-mark">مِشهد استوديو</div>
        <div className="boot-hint">جارٍ فتح مخزن المشاريع…</div>
      </div>
    );
  }

  return (
    <ConfirmProvider>
      <div className="app">
        <SideNav />
        <div className="app-main">
          <TopBar />
          <main className="app-content" key={location.pathname}>
            <Routes>
              <Route path="/" element={<Navigate to="/projects" replace />} />
              <Route path="/projects" element={<ProjectsPage />} />
              <Route
                path="/script"
                element={
                  <RequireProject>
                    <ScriptPage />
                  </RequireProject>
                }
              />
              <Route
                path="/scenes"
                element={
                  <RequireProject>
                    <ScenesPage />
                  </RequireProject>
                }
              />
              <Route
                path="/storyboard"
                element={
                  <RequireProject>
                    <StoryboardPage />
                  </RequireProject>
                }
              />
              <Route
                path="/characters"
                element={
                  <RequireProject>
                    <CharactersPage />
                  </RequireProject>
                }
              />
              <Route
                path="/shots"
                element={
                  <RequireProject>
                    <ShotListPage />
                  </RequireProject>
                }
              />
              <Route
                path="/timeline"
                element={
                  <RequireProject>
                    <TimelinePage />
                  </RequireProject>
                }
              />
              <Route
                path="/export"
                element={
                  <RequireProject>
                    <ExportPage />
                  </RequireProject>
                }
              />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="*" element={<Navigate to="/projects" replace />} />
            </Routes>
          </main>
        </div>
        <Toasts />
      </div>
    </ConfirmProvider>
  );
}
