import { test, expect, type Page } from "@playwright/test";

/**
 * Drives the exact path named in the brief:
 * create project → paste script → split into scenes → generate frames →
 * edit a shot → upload a reference image → build a prompt → save → export.
 */

const SCRIPT = `مشهد ١ — خارجي. بوابة المدرسة — صباحًا

تقف أسماء أمام البوابة وتحمل كاميرا صغيرة. نورة تركض نحوها.

أسماء: تأخرنا، الجرس رنّ.

نورة: (تلهث) انتظريني!

مشهد ٢ — داخلي. الفصل الدراسي — نهارًا

المعلمة تكتب على السبورة. الطالبات يجلسن بهدوء.

الأستاذة هدى: افتحوا الكتاب على صفحة عشرين.
`;

/** A 2×2 PNG, enough to prove the upload → IndexedDB → render path works. */
const PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFElEQVR4nGP8z8Dwn4GBgYGJAQoAEasCAxsFPBwAAAAASUVORK5CYII=";

async function failOnPageErrors(page: Page, sink: string[]) {
  page.on("pageerror", (e) => sink.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    // The sandbox has no outbound access to the Google Fonts hosts, so the
    // stylesheet request fails here and would otherwise mask real errors. The
    // page is designed to fall back to system fonts, so this is not a defect.
    if (m.text().includes("Failed to load resource")) return;
    sink.push(`console.error: ${m.text()}`);
  });
}

test.describe("المسار الأساسي", () => {
  test("من إنشاء المشروع حتى التصدير", async ({ page }) => {
    const errors: string[] = [];
    await failOnPageErrors(page, errors);

    // --- 1. open the app --------------------------------------------------
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "المشاريع" })).toBeVisible();

    // --- 2. create a project ---------------------------------------------
    await page.getByRole("button", { name: "+ مشروع جديد" }).click();
    await page.getByLabel("اسم المشروع").fill("اختبار المسار");
    await page.getByRole("button", { name: "إنشاء ومتابعة" }).click();

    // Lands on the script screen with the project open in the top bar.
    await expect(page.getByRole("heading", { name: "السكريبت" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "اختبار المسار" })).toBeVisible();

    // --- 3. paste the script and analyse ---------------------------------
    await page.locator(".script-input").fill(SCRIPT);
    await page.getByRole("button", { name: "تحليل السكريبت" }).click();

    // The review step must show what it found before writing anything.
    await expect(page.locator(".review-scene")).toHaveCount(2);
    await expect(page.getByText("بوابة المدرسة").first()).toBeVisible();
    await expect(page.getByText("الفصل الدراسي").first()).toBeVisible();

    // Characters were detected from the dialogue.
    const summary = page.locator(".review-summary");
    await expect(summary).toContainText("3");

    // --- 4. accept the breakdown, generating frames ----------------------
    await page.getByRole("button", { name: "اعتماد التقسيم" }).click();
    await expect(page).toHaveURL(/#\/storyboard/);

    // Two scenes in the panel, each with generated frames.
    await expect(page.locator(".scene-row")).toHaveCount(2);
    const frameCount = await page.locator(".frame-card").count();
    expect(frameCount).toBeGreaterThanOrEqual(2);

    // --- 5. edit a shot ---------------------------------------------------
    const firstCard = page.locator(".frame-card").first();
    await firstCard.click();
    await expect(page.locator(".props-panel")).toBeVisible();

    await page.locator(".props-panel").getByLabel("عنوان اللقطة").fill("لقطة الافتتاح");
    await page.locator(".props-panel").getByLabel("الوصف البصري").fill("بوابة زرقاء وشمس صباح");
    await page.locator(".props-panel").getByLabel("نوع اللقطة").selectOption("لقطة قريبة");
    await page.locator(".props-panel").getByLabel("حركة الكاميرا").selectOption("دوللي إن");
    await page.locator(".props-panel").getByLabel("المدة (ثانية)").fill("7");

    // The card reflects the edit immediately.
    await expect(firstCard).toContainText("لقطة قريبة");
    await expect(firstCard).toContainText("بوابة زرقاء وشمس صباح");

    // --- 6. upload a reference image -------------------------------------
    await page.locator(".props-panel .ref-add").click();
    await page.locator('.props-panel input[type="file"]').setInputFiles({
      name: "ref.png",
      mimeType: "image/png",
      buffer: Buffer.from(PNG_BASE64, "base64"),
    });
    await expect(page.locator(".props-panel .ref-item img")).toHaveCount(1);
    // And it renders on the board card too.
    await expect(firstCard.locator(".frame-thumb img")).toBeVisible();

    // --- 7. build a prompt ------------------------------------------------
    await page.getByRole("button", { name: "إنشاء برومبت لهذه اللقطة" }).click();
    const promptBox = page.getByLabel("نص البرومبت");
    await expect(promptBox).toBeVisible();

    const imagePrompt = await promptBox.inputValue();
    expect(imagePrompt).toContain("لقطة قريبة");
    expect(imagePrompt).toContain("بوابة زرقاء وشمس صباح");
    // A finished prompt, not a template with holes.
    expect(imagePrompt).not.toMatch(/\[|\]|undefined|null/);

    // The video prompt is Veo-shaped and carries the dialogue as audio.
    await page.getByRole("tab", { name: "برومبت فيديو" }).click();
    const videoPrompt = await promptBox.inputValue();
    expect(videoPrompt).toContain("الكاميرا:");
    expect(videoPrompt).toContain("استبعد:");

    // English output translates the cinematography terms.
    await page.getByRole("tab", { name: "English" }).click();
    expect(await promptBox.inputValue()).toContain("close-up");

    // With no provider configured there must be no generate button.
    await expect(page.getByRole("button", { name: "توليد صورة" })).toHaveCount(0);
    await expect(page.getByText("التوليد المباشر غير مُفعّل")).toBeHidden();

    await page.getByRole("button", { name: "إغلاق" }).last().click();

    // --- 8. save and verify persistence ----------------------------------
    await page.keyboard.press("Control+s");
    await expect(page.locator(".topbar")).toContainText("محفوظ");

    // Reload: IndexedDB must still hold everything, including the image.
    await page.reload();
    await expect(page.getByRole("heading", { name: "المشاريع" })).toBeVisible();
    await page.getByRole("button", { name: /اختبار المسار/ }).click();
    await expect(page).toHaveURL(/#\/storyboard/);
    await expect(page.locator(".scene-row")).toHaveCount(2);
    await expect(page.locator(".frame-card").first()).toContainText("لقطة قريبة");
    await expect(page.locator(".frame-card").first().locator(".frame-thumb img")).toBeVisible();

    // --- 9. shot list and timeline read the same data --------------------
    await page.locator(".sidenav-item", { hasText: "قائمة اللقطات" }).click();
    await expect(page.locator(".shot-table tbody tr").first()).toBeVisible();
    // The title cell is an editable input, so assert its value rather than text.
    await expect(
      page.locator(".shot-table tbody tr").first().getByLabel("عنوان اللقطة"),
    ).toHaveValue("لقطة الافتتاح");

    await page.locator(".sidenav-item", { hasText: "الجدول الزمني" }).click();
    await expect(page.locator(".timeline-scene")).toHaveCount(2);
    await expect(page.locator(".timeline-clip").first()).toBeVisible();

    // --- 10. export -------------------------------------------------------
    await page.locator(".sidenav-item", { hasText: "التصدير" }).click();
    await expect(page.getByRole("heading", { name: "التصدير" })).toBeVisible();

    const csv = page.waitForEvent("download");
    await page.getByRole("button", { name: "تنزيل CSV" }).click();
    const csvFile = await csv;
    expect(csvFile.suggestedFilename()).toContain(".csv");

    const json = page.waitForEvent("download");
    await page.getByRole("button", { name: "تنزيل JSON" }).click();
    const jsonFile = await json;
    expect(jsonFile.suggestedFilename()).toContain(".json");

    // The prompts export renders every frame's prompt.
    await page.getByRole("button", { name: "عرض ونسخ" }).click();
    const bulk = page.locator(".modal textarea");
    await expect(bulk).toBeVisible();
    expect(await bulk.inputValue()).toContain("لقطة الافتتاح");

    expect(errors, `أخطاء في المتصفح:\n${errors.join("\n")}`).toEqual([]);
  });

  test("المشروع التجريبي يفتح بمحتوى كامل", async ({ page }) => {
    const errors: string[] = [];
    await failOnPageErrors(page, errors);

    await page.goto("/");
    await page.getByRole("button", { name: /المشروع التجريبي/ }).click();

    await expect(page).toHaveURL(/#\/storyboard/);
    await expect(page.locator(".scene-row")).toHaveCount(6);

    // Character sheets came through with real detail.
    await page.locator(".sidenav-item", { hasText: "الشخصيات" }).click();
    await expect(page.locator(".character-sheet")).toHaveCount(3);
    await expect(page.locator(".identity-preview").first()).toContainText("بشرة");

    expect(errors, `أخطاء في المتصفح:\n${errors.join("\n")}`).toEqual([]);
  });

  test("النص غير المنسق يُقسَّم منطقيًا مع تحذير", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "+ مشروع جديد" }).click();
    await page.getByLabel("اسم المشروع").fill("نص حر");
    await page.getByRole("button", { name: "إنشاء ومتابعة" }).click();

    await page.locator(".script-input").fill(
      `كانت أسماء تجهز مشروع الفيلم في غرفة الأنشطة ورتبت الكاميرا على الطاولة.

في اليوم التالي اجتمع الفريق في ساحة المدرسة صباحًا وبدأ التصوير.

بعد ساعة انتقلوا إلى الفصل الدراسي لتصوير المشهد الأخير.`,
    );
    await page.getByRole("button", { name: "تحليل السكريبت" }).click();

    await expect(page.locator(".notice-warn")).toContainText("راجعي التقسيم");
    expect(await page.locator(".review-scene").count()).toBeGreaterThanOrEqual(3);
  });
});
