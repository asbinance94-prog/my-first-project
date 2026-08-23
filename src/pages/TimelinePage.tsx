import { useNavigate } from "react-router-dom";
import { useStore } from "@/store/useStore";
import { formatDuration, projectDuration, sceneDuration } from "@/lib/model";
import { EmptyState } from "@/components/ui";
import { FRAME_STATUS_LABEL, type FrameStatus } from "@/types/domain";

const STATUS_VAR: Record<FrameStatus, string> = {
  draft: "var(--n-400)",
  in_progress: "var(--warn-fg)",
  ready: "var(--accent-2)",
};

export default function TimelinePage() {
  const project = useStore((s) => s.project);
  const setActiveScene = useStore((s) => s.setActiveScene);
  const setActiveFrame = useStore((s) => s.setActiveFrame);
  const imageUrls = useStore((s) => s.imageUrls);
  const navigate = useNavigate();

  if (!project) return null;

  const total = projectDuration(project);

  if (!project.scenes.length) {
    return (
      <div className="page page-wide">
        <header className="page-head">
          <h2>الجدول الزمني</h2>
        </header>
        <EmptyState
          icon="⟼"
          title="لا يوجد ما يُعرض بعد"
          body="أنشئي مشاهد ولقطات، وسيظهر هنا تسلسلها الزمني بمددها الفعلية."
          action={
            <button className="btn btn-primary" onClick={() => navigate("/script")}>
              الذهاب إلى السكريبت
            </button>
          }
        />
      </div>
    );
  }

  let elapsed = 0;

  return (
    <div className="page page-wide">
      <header className="page-head">
        <div>
          <h2>الجدول الزمني</h2>
          <p className="muted">
            تسلسل المشاهد واللقطات بمددها. عرض كل شريحة يتناسب مع مدتها الفعلية.
          </p>
        </div>
        <div className="timeline-total">
          <span className="stat-value mono">{formatDuration(total)}</span>
          <span className="stat-label">المدة الإجمالية</span>
        </div>
      </header>

      <div className="timeline-legend">
        {(Object.keys(FRAME_STATUS_LABEL) as FrameStatus[]).map((status) => (
          <span key={status} className="legend-item">
            <span className="legend-swatch" style={{ background: STATUS_VAR[status] }} />
            {FRAME_STATUS_LABEL[status]}
          </span>
        ))}
      </div>

      <div className="timeline">
        {project.scenes.map((scene) => {
          const duration = sceneDuration(scene);
          const start = elapsed;
          elapsed += duration;

          return (
            <section key={scene.id} className="timeline-scene">
              <header className="timeline-scene-head">
                <button
                  className="timeline-scene-title"
                  onClick={() => {
                    setActiveScene(scene.id);
                    navigate("/storyboard");
                  }}
                >
                  <span className="num">مشهد {scene.number}</span>
                  <span>{scene.title || scene.location || "بلا عنوان"}</span>
                </button>
                <span className="timeline-times mono faint">
                  {formatDuration(start)} ← {formatDuration(start + duration)}
                  <span className="timeline-dur"> ({formatDuration(duration)})</span>
                </span>
              </header>

              <div className="timeline-track">
                {scene.frames.map((frame, i) => {
                  const ref = frame.images[frame.primaryImage] ?? frame.images[0];
                  const url = ref ? imageUrls[ref.id] : undefined;
                  return (
                    <button
                      key={frame.id}
                      className="timeline-clip"
                      style={{
                        flexGrow: Math.max(1, frame.duration),
                        borderBottomColor: STATUS_VAR[frame.status],
                      }}
                      title={`${scene.number}.${i + 1} — ${frame.title || "بلا عنوان"} · ${
                        frame.duration
                      } ثانية · ${FRAME_STATUS_LABEL[frame.status]}`}
                      onClick={() => {
                        setActiveScene(scene.id);
                        setActiveFrame(frame.id);
                        navigate("/storyboard");
                      }}
                    >
                      {url ? (
                        <img src={url} alt="" className="timeline-clip-img" />
                      ) : (
                        <span className="timeline-clip-blank" aria-hidden="true" />
                      )}
                      <span className="timeline-clip-label mono">
                        {i + 1}
                        <span className="faint"> · {frame.duration}ث</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
