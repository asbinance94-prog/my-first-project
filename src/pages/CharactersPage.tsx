import { useEffect, useRef, useState } from "react";
import { useStore } from "@/store/useStore";
import { EmptyState, TextArea, TextField, CopyButton, useConfirm } from "@/components/ui";
import { characterIdentity } from "@/lib/prompts/prompt-builder";
import type { Character } from "@/types/domain";

/** How many frames across the project reference this character. */
function useAppearances(characterId: string): number {
  return useStore((s) => {
    let n = 0;
    for (const scene of s.project?.scenes ?? []) {
      for (const frame of scene.frames) {
        if (frame.characterIds.includes(characterId)) n++;
      }
    }
    return n;
  });
}

function CharacterSheet({ character }: { character: Character }) {
  const mutate = useStore((s) => s.mutate);
  const imageUrls = useStore((s) => s.imageUrls);
  const attachImage = useStore((s) => s.attachImage);
  const detachImage = useStore((s) => s.detachImage);
  const removeCharacter = useStore((s) => s.removeCharacter);
  const confirm = useConfirm();
  const inputRef = useRef<HTMLInputElement>(null);
  const appearances = useAppearances(character.id);

  const patch = (recipe: (c: Character) => void) =>
    mutate((draft) => {
      const target = draft.characters.find((c) => c.id === character.id);
      if (target) recipe(target);
    });

  const identity = characterIdentity(character, "ar");

  return (
    <article className="character-sheet panel">
      <header className="character-head">
        <input
          className="character-name"
          value={character.name}
          placeholder="اسم الشخصية"
          aria-label="اسم الشخصية"
          onChange={(e) => patch((c) => void (c.name = e.target.value))}
        />
        <div className="character-head-tail">
          <span className="chip num" title="عدد اللقطات التي تظهر فيها">
            {appearances} لقطة
          </span>
          <button
            className="btn btn-quiet btn-icon btn-sm danger-text"
            aria-label="حذف الشخصية"
            title="حذف الشخصية"
            onClick={async () => {
              const ok = await confirm({
                title: `حذف «${character.name || "الشخصية"}»؟`,
                body: `ستُزال من ${appearances} لقطة أيضًا. يمكن التراجع بـ Ctrl+Z.`,
                confirmLabel: "حذف",
                destructive: true,
              });
              if (ok) removeCharacter(character.id);
            }}
          >
            🗑
          </button>
        </div>
      </header>

      <div className="character-body">
        <div className="character-refs">
          {character.images.map((image) => (
            <figure key={image.id} className="ref-item">
              <img src={imageUrls[image.id]} alt={image.name} />
              <figcaption>
                <button
                  className="btn btn-sm btn-quiet"
                  onClick={async () => {
                    const ok = await confirm({
                      title: "حذف هذه الصورة؟",
                      body: "ستُحذف نهائيًا من التخزين.",
                      confirmLabel: "حذف",
                      destructive: true,
                    });
                    if (ok) await detachImage({ kind: "character", characterId: character.id }, image.id);
                  }}
                >
                  🗑
                </button>
              </figcaption>
            </figure>
          ))}
          <button className="ref-add" onClick={() => inputRef.current?.click()}>
            <span aria-hidden="true">＋</span>
            <span>مرجع بصري</span>
          </button>
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            multiple
            className="sr-only"
            onChange={(e) => {
              for (const file of Array.from(e.target.files ?? [])) {
                void attachImage({ kind: "character", characterId: character.id }, file);
              }
              e.target.value = "";
            }}
          />
        </div>

        <div className="character-fields">
          <div className="grid-2">
            <TextField
              label="الدور في العمل"
              value={character.role}
              onChange={(v) => patch((c) => void (c.role = v))}
              placeholder="البطلة، صديقة، معلمة…"
            />
            <TextField
              label="العمر التقريبي"
              value={character.age}
              onChange={(v) => patch((c) => void (c.age = v))}
              placeholder="16 سنة"
            />
          </div>

          <TextArea
            label="ملامح الوجه"
            value={character.faceFeatures}
            onChange={(v) => patch((c) => void (c.faceFeatures = v))}
            rows={2}
            placeholder="شكل الوجه، العينان، الحاجبان، التعابير الغالبة"
          />

          <div className="grid-2">
            <TextField
              label="لون البشرة"
              value={character.skinTone}
              onChange={(v) => patch((c) => void (c.skinTone = v))}
            />
            <TextField
              label="الشعر وتصفيفته"
              value={character.hair}
              onChange={(v) => patch((c) => void (c.hair = v))}
            />
          </div>

          <TextField
            label="هيئة الجسم ونسبه"
            value={character.build}
            onChange={(v) => patch((c) => void (c.build = v))}
            placeholder="الطول، البنية، طريقة الوقوف"
          />

          <TextArea
            label="الملابس الأساسية"
            value={character.wardrobe}
            onChange={(v) => patch((c) => void (c.wardrobe = v))}
            rows={2}
            hint="تُكتب منفصلة عن الملامح، حتى يمكن تغيير الزي بين المشاهد دون تغيّر الهوية."
          />

          <TextField
            label="الإكسسوارات"
            value={character.accessories}
            onChange={(v) => patch((c) => void (c.accessories = v))}
            placeholder="نظارة، ساعة، حقيبة…"
          />

          <TextField
            label="الأسلوب البصري"
            value={character.visualStyle}
            onChange={(v) => patch((c) => void (c.visualStyle = v))}
            placeholder="واقعي، رسوم، ثلاثي الأبعاد…"
          />

          <TextArea
            label="تعليمات ثبات الهوية"
            value={character.consistencyNotes}
            onChange={(v) => patch((c) => void (c.consistencyNotes = v))}
            rows={2}
            hint="تُضاف حرفيًا إلى كل برومبت تظهر فيه هذه الشخصية."
          />

          {identity && (
            <div className="identity-preview">
              <div className="identity-head">
                <span className="section-title">سطر الهوية كما سيظهر في البرومبت</span>
                <CopyButton text={identity} />
              </div>
              <p className="identity-text">{identity}</p>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}

export default function CharactersPage() {
  const project = useStore((s) => s.project);
  const addCharacter = useStore((s) => s.addCharacter);
  const loadImageUrls = useStore((s) => s.loadImageUrls);
  const [query, setQuery] = useState("");

  useEffect(() => {
    void loadImageUrls();
  }, [loadImageUrls]);

  if (!project) return null;

  const term = query.trim();
  const visible = term
    ? project.characters.filter((c) => `${c.name} ${c.role}`.includes(term))
    : project.characters;

  return (
    <div className="page page-wide">
      <header className="page-head">
        <div>
          <h2>الشخصيات</h2>
          <p className="muted">
            ورقة مرجعية لكل شخصية. ما تكتبينه هنا يُدرَج حرفيًا في كل برومبت تظهر فيه الشخصية،
            وهو ما يحافظ على ثبات ملامحها بين اللقطات.
          </p>
        </div>
        <div className="page-actions">
          <button className="btn btn-primary" onClick={() => addCharacter()}>
            + شخصية
          </button>
        </div>
      </header>

      {project.characters.length === 0 ? (
        <EmptyState
          icon="☺"
          title="لا توجد شخصيات بعد"
          body="الشخصيات تُستخرج تلقائيًا من حوار السكريبت عند تحليله، ويمكنك إضافتها يدويًا أيضًا."
          action={
            <button className="btn btn-primary" onClick={() => addCharacter()}>
              إضافة شخصية
            </button>
          }
        />
      ) : (
        <>
          <div className="toolbar">
            <input
              type="search"
              className="toolbar-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="بحث بالاسم أو الدور…"
              aria-label="بحث في الشخصيات"
            />
            <span className="faint num">
              {visible.length} من {project.characters.length}
            </span>
          </div>

          <div className="character-list">
            {visible.map((character) => (
              <CharacterSheet key={character.id} character={character} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
