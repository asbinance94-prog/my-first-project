/**
 * The printable storyboard.
 *
 * Always mounted but hidden on screen; `print.css` is what reveals it and hides
 * the app around it. Printing a real RTL document is what gets Arabic right —
 * letter joining, bidi runs, and line breaking all come from the browser's own
 * text engine rather than a canvas rasteriser.
 */

import { useStore } from "@/store/useStore";
import {
  FRAME_STATUS_LABEL,
  INT_EXT_LABEL,
  PROJECT_KIND_LABEL,
  type Project,
} from "@/types/domain";
import { formatDuration, projectDuration, sceneDuration } from "@/lib/model";

export function PrintSheet({
  project,
  perPage,
  includeNotes,
}: {
  project: Project;
  perPage: number;
  includeNotes: boolean;
}) {
  const imageUrls = useStore((s) => s.imageUrls);
  const characterName = (id: string) =>
    project.characters.find((c) => c.id === id)?.name ?? "";

  return (
    <div className="print-sheet" aria-hidden="true" data-per-page={perPage}>
      <header className="print-cover">
        <h1>{project.name}</h1>
        <p className="print-cover-meta">
          {PROJECT_KIND_LABEL[project.kind]} · {project.settings.aspectRatio} ·{" "}
          {project.scenes.length} مشهد ·{" "}
          {project.scenes.reduce((n, s) => n + s.frames.length, 0)} لقطة ·{" "}
          {formatDuration(projectDuration(project))}
        </p>
        <p className="print-cover-date">
          لوحة التصوير — {new Date().toLocaleDateString("ar")}
        </p>
      </header>

      {project.scenes.map((scene) => (
        <section key={scene.id} className="print-scene">
          <h2 className="print-scene-head">
            <span>
              مشهد {scene.number} — {scene.title || scene.location || "بلا عنوان"}
            </span>
            <span className="print-scene-meta">
              {[
                scene.intExt ? INT_EXT_LABEL[scene.intExt] : "",
                scene.location,
                scene.timeOfDay,
                formatDuration(sceneDuration(scene)),
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </h2>

          {scene.summary && <p className="print-scene-summary">{scene.summary}</p>}

          <div
            className="print-frames"
            style={{ gridTemplateColumns: `repeat(${perPage >= 4 ? 2 : 1}, 1fr)` }}
          >
            {scene.frames.map((frame, i) => {
              const ref = frame.images[frame.primaryImage] ?? frame.images[0];
              const url = ref ? imageUrls[ref.id] : undefined;
              const cast = frame.characterIds.map(characterName).filter(Boolean);

              return (
                <article key={frame.id} className="print-frame">
                  <div className="print-frame-img">
                    {url ? (
                      <img src={url} alt="" />
                    ) : (
                      <span className="print-frame-placeholder">
                        {scene.number}.{i + 1}
                      </span>
                    )}
                  </div>

                  <div className="print-frame-body">
                    <h3>
                      <span className="print-frame-id">
                        {scene.number}.{i + 1}
                      </span>
                      {frame.title || "بلا عنوان"}
                    </h3>

                    {frame.description && (
                      <p className="print-frame-desc">{frame.description}</p>
                    )}

                    <dl className="print-frame-specs">
                      <div>
                        <dt>نوع اللقطة</dt>
                        <dd>{frame.shotType}</dd>
                      </div>
                      <div>
                        <dt>الزاوية</dt>
                        <dd>{frame.cameraAngle}</dd>
                      </div>
                      <div>
                        <dt>الحركة</dt>
                        <dd>{frame.cameraMove}</dd>
                      </div>
                      <div>
                        <dt>العدسة</dt>
                        <dd>{frame.lens}</dd>
                      </div>
                      <div>
                        <dt>الإضاءة</dt>
                        <dd>{frame.lighting}</dd>
                      </div>
                      <div>
                        <dt>المدة</dt>
                        <dd>{frame.duration} ث</dd>
                      </div>
                      {cast.length > 0 && (
                        <div>
                          <dt>الشخصيات</dt>
                          <dd>{cast.join(" · ")}</dd>
                        </div>
                      )}
                      <div>
                        <dt>الحالة</dt>
                        <dd>{FRAME_STATUS_LABEL[frame.status]}</dd>
                      </div>
                    </dl>

                    {includeNotes && (
                      <>
                        {frame.dialogue && (
                          <p className="print-frame-note">
                            <strong>الحوار:</strong> {frame.dialogue}
                          </p>
                        )}
                        {frame.voiceover && (
                          <p className="print-frame-note">
                            <strong>تعليق صوتي:</strong> {frame.voiceover}
                          </p>
                        )}
                        {frame.soundEffects && (
                          <p className="print-frame-note">
                            <strong>مؤثرات:</strong> {frame.soundEffects}
                          </p>
                        )}
                        {frame.notes && (
                          <p className="print-frame-note">
                            <strong>ملاحظات:</strong> {frame.notes}
                          </p>
                        )}
                      </>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
