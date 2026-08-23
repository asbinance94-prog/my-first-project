import { useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useStore } from "@/store/useStore";
import {
  FRAME_STATUS_LABEL,
  SHOT_TYPES,
  CAMERA_MOVES,
  type FrameStatus,
} from "@/types/domain";
import { EmptyState } from "@/components/ui";
import { downloadShotListCsv, shotListRowsToScenes } from "@/lib/export/exporters";
import { importFile } from "@/lib/parser/file-import";

type SortKey = "order" | "duration" | "status" | "shotType" | "location";

interface Row {
  sceneId: string;
  sceneNumber: number;
  sceneTitle: string;
  location: string;
  frameId: string;
  frameIndex: number;
  title: string;
  shotType: string;
  cameraMove: string;
  duration: number;
  status: FrameStatus;
  characters: string;
  notes: string;
}

export default function ShotListPage() {
  const project = useStore((s) => s.project);
  const mutate = useStore((s) => s.mutate);
  const setActiveScene = useStore((s) => s.setActiveScene);
  const setActiveFrame = useStore((s) => s.setActiveFrame);
  const toast = useStore((s) => s.toast);
  const navigate = useNavigate();
  const fileRef = useRef<HTMLInputElement>(null);

  const [sortKey, setSortKey] = useState<SortKey>("order");
  const [ascending, setAscending] = useState(true);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<FrameStatus | "all">("all");
  const [locationFilter, setLocationFilter] = useState("all");
  const [characterFilter, setCharacterFilter] = useState("all");

  const rows: Row[] = useMemo(() => {
    if (!project) return [];
    const out: Row[] = [];
    for (const scene of project.scenes) {
      scene.frames.forEach((frame, i) => {
        out.push({
          sceneId: scene.id,
          sceneNumber: scene.number,
          sceneTitle: scene.title || `مشهد ${scene.number}`,
          location: scene.location,
          frameId: frame.id,
          frameIndex: i,
          title: frame.title,
          shotType: frame.shotType,
          cameraMove: frame.cameraMove,
          duration: frame.duration,
          status: frame.status,
          characters: frame.characterIds
            .map((id) => project.characters.find((c) => c.id === id)?.name)
            .filter(Boolean)
            .join(" · "),
          notes: frame.notes,
        });
      });
    }
    return out;
  }, [project]);

  const locations = useMemo(
    () => [...new Set(rows.map((r) => r.location).filter(Boolean))],
    [rows],
  );

  const filtered = useMemo(() => {
    const term = query.trim();
    const result = rows.filter((r) => {
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      if (locationFilter !== "all" && r.location !== locationFilter) return false;
      if (characterFilter !== "all" && !r.characters.includes(characterFilter)) return false;
      if (term && ![r.title, r.sceneTitle, r.location, r.characters, r.notes, r.shotType].join(" ").includes(term))
        return false;
      return true;
    });

    const direction = ascending ? 1 : -1;
    return [...result].sort((a, b) => {
      switch (sortKey) {
        case "duration":
          return (a.duration - b.duration) * direction;
        case "status":
          return a.status.localeCompare(b.status) * direction;
        case "shotType":
          return a.shotType.localeCompare(b.shotType, "ar") * direction;
        case "location":
          return a.location.localeCompare(b.location, "ar") * direction;
        default:
          return (
            (a.sceneNumber - b.sceneNumber || a.frameIndex - b.frameIndex) * direction
          );
      }
    });
  }, [rows, query, statusFilter, locationFilter, characterFilter, sortKey, ascending]);

  if (!project) return null;

  const patch = (row: Row, recipe: (f: NonNullable<typeof project>["scenes"][number]["frames"][number]) => void) =>
    mutate((draft) => {
      const frame = draft.scenes
        .find((s) => s.id === row.sceneId)
        ?.frames.find((f) => f.id === row.frameId);
      if (frame) recipe(frame);
    });

  const sortBy = (key: SortKey) => {
    if (sortKey === key) setAscending(!ascending);
    else {
      setSortKey(key);
      setAscending(true);
    }
  };

  const header = (key: SortKey, label: string) => (
    <th>
      <button className="th-sort" onClick={() => sortBy(key)}>
        {label}
        {sortKey === key && <span aria-hidden="true">{ascending ? " ▲" : " ▼"}</span>}
      </button>
    </th>
  );

  const importShotList = async (file: File) => {
    try {
      const result = await importFile(file);
      if (!result.rows) {
        toast("error", "اختاري ملف CSV أو Excel يحتوي على قائمة لقطات.");
        return;
      }
      const parsed = shotListRowsToScenes(result.rows);
      if (!parsed.length) {
        toast("error", "لم أجد صفوف لقطات في هذا الملف.");
        return;
      }

      let updated = 0;
      let added = 0;
      mutate((draft) => {
        for (const entry of parsed) {
          let scene = draft.scenes.find((s) => s.number === entry.sceneNumber);
          if (!scene) {
            // Unknown scene number: append rather than silently dropping the row.
            const id = `scn_${Math.random().toString(36).slice(2, 10)}`;
            scene = {
              id,
              order: draft.scenes.length,
              number: entry.sceneNumber,
              title: entry.sceneTitle,
              intExt: "",
              location: "",
              timeOfDay: "",
              summary: "",
              characterIds: [],
              rawText: "",
              frames: [],
            };
            draft.scenes.push(scene);
          }
          const existing = scene.frames.find((f) => f.title === entry.frame.title);
          if (existing) {
            Object.assign(existing, entry.frame);
            updated++;
          } else {
            const base = {
              id: `frm_${Math.random().toString(36).slice(2, 10)}`,
              sceneId: scene.id,
              order: scene.frames.length,
              title: "",
              description: "",
              shotType: SHOT_TYPES[5],
              cameraAngle: "مستوى النظر",
              cameraMove: CAMERA_MOVES[0],
              lens: "عدسة 50mm قياسية",
              characterIds: [],
              characterAction: "",
              dialogue: "",
              voiceover: "",
              soundEffects: "",
              music: "",
              lighting: "ضوء نهار طبيعي",
              mood: "محايد",
              duration: 4,
              notes: "",
              status: "draft" as FrameStatus,
              images: [],
              primaryImage: 0,
            };
            scene.frames.push({ ...base, ...entry.frame });
            added++;
          }
        }
        draft.scenes.sort((a, b) => a.number - b.number);
        draft.scenes.forEach((s, i) => {
          s.order = i;
          s.frames.forEach((f, j) => (f.order = j));
        });
      });

      toast("success", `استُوردت القائمة: ${added} لقطة جديدة، ${updated} محدّثة.`);
    } catch (error) {
      toast("error", error instanceof Error ? error.message : "تعذّر استيراد الملف.");
    }
  };

  return (
    <div className="page page-wide">
      <header className="page-head">
        <div>
          <h2>قائمة اللقطات</h2>
          <p className="muted">
            كل لقطات المشروع في جدول واحد قابل للفرز والتصفية والتحرير المباشر.
          </p>
        </div>
        <div className="page-actions">
          <button className="btn" onClick={() => fileRef.current?.click()}>
            استيراد CSV / Excel
          </button>
          <button
            className="btn btn-primary"
            onClick={() => {
              if (!downloadShotListCsv(project)) {
                toast("error", "منع المتصفح التنزيل. جرّبي من صفحة التصدير.");
              }
            }}
            disabled={rows.length === 0}
          >
            تصدير CSV
          </button>
        </div>
      </header>

      <input
        ref={fileRef}
        type="file"
        accept=".csv,.tsv,.xlsx"
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void importShotList(file);
          e.target.value = "";
        }}
      />

      {rows.length === 0 ? (
        <EmptyState
          icon="≡"
          title="لا توجد لقطات"
          body="أنشئي مشاهد ولقطات أولًا، أو استوردي قائمة لقطات جاهزة من ملف CSV أو Excel."
          action={
            <button className="btn btn-primary" onClick={() => navigate("/script")}>
              الذهاب إلى السكريبت
            </button>
          }
        />
      ) : (
        <>
          <div className="toolbar toolbar-wrap">
            <input
              type="search"
              className="toolbar-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="بحث في اللقطات…"
              aria-label="بحث في اللقطات"
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as FrameStatus | "all")}
              aria-label="تصفية بالحالة"
            >
              <option value="all">كل الحالات</option>
              {Object.entries(FRAME_STATUS_LABEL).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
            <select
              value={locationFilter}
              onChange={(e) => setLocationFilter(e.target.value)}
              aria-label="تصفية بالموقع"
            >
              <option value="all">كل المواقع</option>
              {locations.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
            <select
              value={characterFilter}
              onChange={(e) => setCharacterFilter(e.target.value)}
              aria-label="تصفية بالشخصية"
            >
              <option value="all">كل الشخصيات</option>
              {project.characters.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name || "بلا اسم"}
                </option>
              ))}
            </select>
            <span className="faint num">
              {filtered.length} من {rows.length}
            </span>
          </div>

          <div className="panel scroll-x">
            <table className="table shot-table">
              <thead>
                <tr>
                  {header("order", "المشهد")}
                  <th>اللقطة</th>
                  <th>العنوان</th>
                  {header("location", "الموقع")}
                  <th>الشخصيات</th>
                  {header("shotType", "نوع اللقطة")}
                  <th>حركة الكاميرا</th>
                  {header("duration", "المدة")}
                  {header("status", "الحالة")}
                  <th>ملاحظات الإنتاج</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {filtered.map((row) => (
                  <tr key={row.frameId}>
                    <td className="num">{row.sceneNumber}</td>
                    <td className="mono">
                      {row.sceneNumber}.{row.frameIndex + 1}
                    </td>
                    <td>
                      <input
                        className="cell-input"
                        value={row.title}
                        aria-label="عنوان اللقطة"
                        onChange={(e) => patch(row, (f) => void (f.title = e.target.value))}
                      />
                    </td>
                    <td className="faint">{row.location || "—"}</td>
                    <td className="faint">{row.characters || "—"}</td>
                    <td>
                      <select
                        className="cell-input"
                        value={row.shotType}
                        aria-label="نوع اللقطة"
                        onChange={(e) => patch(row, (f) => void (f.shotType = e.target.value))}
                      >
                        {!SHOT_TYPES.includes(row.shotType as (typeof SHOT_TYPES)[number]) && (
                          <option value={row.shotType}>{row.shotType}</option>
                        )}
                        {SHOT_TYPES.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <select
                        className="cell-input"
                        value={row.cameraMove}
                        aria-label="حركة الكاميرا"
                        onChange={(e) => patch(row, (f) => void (f.cameraMove = e.target.value))}
                      >
                        {!CAMERA_MOVES.includes(row.cameraMove as (typeof CAMERA_MOVES)[number]) && (
                          <option value={row.cameraMove}>{row.cameraMove}</option>
                        )}
                        {CAMERA_MOVES.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <input
                        type="number"
                        className="cell-input cell-num"
                        value={row.duration}
                        aria-label="المدة بالثواني"
                        onChange={(e) =>
                          patch(row, (f) => void (f.duration = Math.max(0, Number(e.target.value) || 0)))
                        }
                      />
                    </td>
                    <td>
                      <select
                        className="cell-input"
                        value={row.status}
                        aria-label="حالة اللقطة"
                        onChange={(e) =>
                          patch(row, (f) => void (f.status = e.target.value as FrameStatus))
                        }
                      >
                        {Object.entries(FRAME_STATUS_LABEL).map(([v, l]) => (
                          <option key={v} value={v}>
                            {l}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <input
                        className="cell-input"
                        value={row.notes}
                        aria-label="ملاحظات الإنتاج"
                        onChange={(e) => patch(row, (f) => void (f.notes = e.target.value))}
                      />
                    </td>
                    <td>
                      <button
                        className="btn btn-sm btn-quiet"
                        onClick={() => {
                          setActiveScene(row.sceneId);
                          setActiveFrame(row.frameId);
                          navigate("/storyboard");
                        }}
                        title="فتح في لوحة الستوري بورد"
                      >
                        ↗
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
