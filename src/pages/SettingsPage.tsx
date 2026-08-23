import { useEffect, useState } from "react";
import { useStore, type ThemeChoice } from "@/store/useStore";
import { TextField } from "@/components/ui";
import { storageEstimate } from "@/lib/db/indexeddb";
import { isConfigured } from "@/lib/ai/image-provider";

const SHORTCUTS: Array<[string, string]> = [
  ["Ctrl / ⌘ + S", "حفظ فوري"],
  ["Ctrl / ⌘ + Z", "تراجع"],
  ["Ctrl / ⌘ + Y", "إعادة"],
  ["Esc", "إغلاق النافذة المفتوحة"],
  ["1 … 8", "الانتقال بين أقسام التطبيق"],
];

export default function SettingsPage() {
  const ai = useStore((s) => s.ai);
  const setAi = useStore((s) => s.setAi);
  const theme = useStore((s) => s.theme);
  const setTheme = useStore((s) => s.setTheme);
  const projects = useStore((s) => s.projects);
  const toast = useStore((s) => s.toast);

  const [storage, setStorage] = useState<{ usedMb: number; quotaMb: number } | null>(null);
  const [showKey, setShowKey] = useState(false);

  useEffect(() => {
    void storageEstimate().then(setStorage);
  }, [projects]);

  const configured = isConfigured(ai);

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h2>الإعدادات</h2>
          <p className="muted">إعدادات عامة تنطبق على كل المشاريع في هذا المتصفح.</p>
        </div>
      </header>

      <section className="panel panel-pad settings-section">
        <h3>المظهر</h3>
        <div className="seg">
          {(
            [
              ["system", "حسب النظام"],
              ["light", "فاتح"],
              ["dark", "داكن"],
            ] as Array<[ThemeChoice, string]>
          ).map(([value, label]) => (
            <button
              key={value}
              className={`seg-btn${theme === value ? " is-active" : ""}`}
              onClick={() => void setTheme(value)}
            >
              {label}
            </button>
          ))}
        </div>
      </section>

      <section className="panel panel-pad settings-section">
        <h3>توليد الصور بالذكاء الاصطناعي</h3>

        <div className={`notice ${configured ? "notice-ok" : "notice-info"}`}>
          {configured ? (
            <>
              <strong>مُفعّل.</strong>
              <p>
                سيظهر زر «توليد صورة» داخل نافذة البرومبت لكل لقطة. البرومبتات تعمل في الحالتين.
              </p>
            </>
          ) : (
            <>
              <strong>غير مُفعّل — والتطبيق يعمل بالكامل بدونه.</strong>
              <p>
                بناء البرومبتات وتقسيم المشاهد والتصدير كلها تعمل محليًا. أضيفي مزودًا هنا فقط إذا
                أردتِ توليد الصور داخل التطبيق بدل نسخ البرومبت إلى أداة خارجية.
              </p>
            </>
          )}
        </div>

        <div className="field">
          <label className="field-label">المزود</label>
          <select
            value={ai.provider}
            onChange={(e) => void setAi({ provider: e.target.value as "" | "gemini" })}
          >
            <option value="">بدون — نسخ البرومبت يدويًا</option>
            <option value="gemini">Google Gemini</option>
          </select>
        </div>

        {ai.provider !== "" && (
          <>
            <div className="field">
              <label className="field-label">مفتاح الوصول</label>
              <div className="key-row">
                <input
                  type={showKey ? "text" : "password"}
                  value={ai.apiKey}
                  dir="ltr"
                  placeholder="AIza…"
                  onChange={(e) => void setAi({ apiKey: e.target.value })}
                />
                <button className="btn btn-sm" onClick={() => setShowKey(!showKey)}>
                  {showKey ? "إخفاء" : "إظهار"}
                </button>
              </div>
            </div>

            <TextField
              label="اسم النموذج"
              value={ai.imageModel}
              onChange={(v) => void setAi({ imageModel: v })}
            />

            <div className="notice notice-warn">
              <strong>تنبيه أمني مهم.</strong>
              <p>
                المفتاح يُحفظ في هذا المتصفح ويُرسل منه مباشرة إلى المزود. هذا مقبول لمفتاح شخصي
                على جهازك الخاص، وغير مقبول إذا نشرتِ التطبيق ليستخدمه آخرون — عندها يجب أن يمر
                الطلب عبر خادم يحتفظ بالمفتاح. راجعي ملف{" "}
                <span className="ltr">README</span> لموضع التبديل في الكود.
              </p>
            </div>

            <p className="field-hint">
              مسار التوليد لم يُختبر مقابل حساب فعلي أثناء التطوير لعدم توفر مفتاح. إذا واجهتِ خطأً
              من المزود، رسالة الخطأ ستظهر كما هي لتسهيل التشخيص.
            </p>

            <button
              className="btn btn-danger btn-sm"
              onClick={() => {
                void setAi({ provider: "", apiKey: "" });
                toast("info", "أُزيلت بيانات المزود من هذا المتصفح.");
              }}
            >
              إزالة المفتاح
            </button>
          </>
        )}
      </section>

      <section className="panel panel-pad settings-section">
        <h3>التخزين</h3>
        <p className="muted">
          المشاريع والصور تُحفظ في قاعدة <span className="ltr">IndexedDB</span> داخل هذا المتصفح.
          البيانات تبقى بعد إغلاق المتصفح وإعادة تشغيل الجهاز، لكنها لا تنتقل تلقائيًا إلى متصفح
          أو جهاز آخر — استخدمي تصدير <span className="ltr">JSON</span> لذلك.
        </p>
        {storage ? (
          <>
            <div className="storage-bar">
              <span
                style={{
                  width: `${Math.min(100, (storage.usedMb / Math.max(1, storage.quotaMb)) * 100)}%`,
                }}
              />
            </div>
            <p className="field-hint num">
              مستخدَم {storage.usedMb.toFixed(1)} ميجابايت من {storage.quotaMb.toFixed(0)} متاحة ·{" "}
              {projects.length} مشروع
            </p>
          </>
        ) : (
          <p className="field-hint">المتصفح لا يوفّر تقديرًا لحجم التخزين.</p>
        )}
      </section>

      <section className="panel panel-pad settings-section">
        <h3>اختصارات لوحة المفاتيح</h3>
        <table className="table shortcut-table">
          <tbody>
            {SHORTCUTS.map(([keys, description]) => (
              <tr key={keys}>
                <td className="mono ltr">{keys}</td>
                <td>{description}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
