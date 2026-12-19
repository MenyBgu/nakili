import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

async function openAddSheet(page: Page) {
  const fab = page.locator(".fab");
  if (await fab.isVisible()) await fab.click();
  else await page.locator(".add-row").click();
  await expect(page.getByRole("dialog", { name: "משימה חדשה" })).toBeVisible();
}

test("the demo opens the weekly planner", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("contentinfo")).toContainText("כל הזכויות שמורות למני בוגנים");
  await page.getByRole("button", { name: "רק להציץ בדוגמה" }).click();
  await expect(page.getByRole("heading", { name: /שלום/ })).toBeVisible();
  await expect(page.getByRole("contentinfo")).toContainText("כל הזכויות שמורות למני בוגנים");
  await expect(page.getByText("זה בית לדוגמה")).toBeVisible();
  await expect(page.locator(".day-chip")).toHaveCount(7);

  await page.getByRole("button", { name: /^חמישי/ }).click();
  await expect(page.getByText("קניות לבית")).toBeVisible();
  await expect(page.getByText("מכונת כביסה")).toBeVisible();
  await page.getByRole("button", { name: /^שבת/ }).click();
  await expect(page.getByText("סידור המזווה")).toBeVisible();
});

test("adds just the chosen occurrence to a calendar without connecting Google", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "כניסה עם Google" })).toHaveCount(0);
  await page.getByRole("button", { name: "רק להציץ בדוגמה" }).click();
  await page.getByRole("button", { name: /^חמישי/ }).click();
  await page.getByRole("button", { name: "עריכת קניות לבית" }).click();

  const task = page.getByRole("dialog");
  await task.getByText("הוסף ליומן", { exact: true }).click();
  const google = task.getByRole("link", { name: "Google Calendar" });
  const dates = new URL((await google.getAttribute("href"))!).searchParams.get("dates")!;
  expect(dates).toMatch(/^\d{8}\/\d{8}$/);
  expect(new Date(`${dates.slice(0, 4)}-${dates.slice(4, 6)}-${dates.slice(6, 8)}T00:00:00Z`).getUTCDay()).toBe(4);
  await task.getByLabel("שעת התחלה (רשות)").fill("16:30");
  await expect(google).toHaveAttribute("href", /dates=\d{8}T\d{6}Z%2F\d{8}T\d{6}Z/);

  const downloaded = page.waitForEvent("download");
  await task.getByRole("button", { name: "Apple / Outlook" }).click();
  const file = await downloaded;
  expect(file.suggestedFilename()).toBe("argenili-event.ics");
  const contents = await readFile(await file.path(), "utf8");
  expect(contents).toContain("SUMMARY:קניות לבית");
  expect(contents).toMatch(/DTSTART:\d{8}T\d{6}Z/);
  expect(contents).not.toContain("RRULE");
});

test("the public privacy page explains Google permissions without a sign-in", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "פרטיות", exact: true }).click();
  await expect(page.getByRole("heading", { name: "פרטיות בארגני-לי" })).toBeVisible();
  await expect(page.getByText(/כניסה אינה נותנת לארגני-לי גישה ליומן/)).toBeVisible();
  await page.getByRole("link", { name: "חזרה לארגני-לי" }).click();
  await expect(page.getByRole("button", { name: "יצירת בית חדש" })).toBeVisible();
});

test("one code form: a personal code needs no name, an invite code asks for one", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "יש לי קוד" }).click();
  await expect(page.getByRole("heading", { name: "כניסה עם קוד" })).toBeVisible();

  await page.getByLabel("הקוד").fill("nkr-abcde-12345-abcde-12345");
  await expect(page.getByLabel("איך לקרוא לך?")).toHaveCount(0);
  await expect(page.getByText("קוד אישי — תחזרו בדיוק לפרופיל שלכם.")).toBeVisible();
  await expect(page.getByRole("button", { name: "חזרה לבית" })).toBeEnabled();

  await page.getByLabel("הקוד").fill("NKI-7F4K-2P9M");
  await expect(page.getByRole("button", { name: "כניסה לבית" })).toBeDisabled();
  await page.getByLabel("איך לקרוא לך?").fill("אורי");
  await page.getByRole("button", { name: "כניסה לבית" }).click();
  await expect(page.getByRole("heading", { name: "שלום, אורי" })).toBeVisible();
});

test("creating a household shows the code, then tasks can be managed", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "יצירת בית חדש" }).click();
  await page.getByLabel("שם הבית").fill("הבית של דנה");
  await page.getByLabel("איך לקרוא לך?").fill("דנה");
  await page.getByText("להתחיל עם כמה משימות לדוגמה").click();
  await page.getByRole("button", { name: "יצירת הבית" }).click();

  await expect(page.getByRole("heading", { name: "הבית של דנה מוכן!" })).toBeVisible();
  await expect(page.locator(".code-box code")).toHaveText(/^NKI-/);
  await page.getByRole("button", { name: "שמרתי, אפשר להמשיך" }).click();

  await expect(page.getByRole("heading", { name: "שלום, דנה" })).toBeVisible();
  await expect(page.getByText("אין משימות ביום הזה")).toBeVisible();

  await openAddSheet(page);
  await expect(page.getByRole("button", { name: "פעם אחת" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByLabel("תאריך")).toHaveValue(/^\d{4}-\d{2}-\d{2}$/);
  await page.getByRole("button", { name: "כל שבוע" }).click();
  await page.getByText("עוד אפשרויות").click();
  await expect(page.getByLabel("תאריך התחלה")).toHaveValue(/^\d{4}-\d{2}-\d{2}$/);
  await page.getByLabel("מה צריך לעשות?").fill("קניות לשבת");
  await page.getByRole("button", { name: "פעם בשבועיים" }).click();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  const quickDeleteTask = page.locator(".task", { hasText: "קניות לשבת" });
  await expect(quickDeleteTask).toContainText("קניות");
  page.once("dialog", (dialog) => dialog.accept());
  await quickDeleteTask.getByRole("button", { name: "מחיקת קניות לשבת" }).click();
  await expect(quickDeleteTask).toBeHidden();

  await openAddSheet(page);
  await page.getByLabel("מה צריך לעשות?").fill("ניקוי חודשי");
  await page.getByRole("button", { name: "פעם בחודש" }).click();
  await expect(page.getByLabel("תאריך ראשון")).toHaveValue(/^\d{4}-\d{2}-\d{2}$/);
  await expect(page.getByText(/חוזר בכל חודש ב־\d+ לחודש/)).toBeVisible();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.locator(".task", { hasText: "ניקוי חודשי" })).toBeVisible();

  await openAddSheet(page);
  await page.getByLabel("מה צריך לעשות?").fill("השקיית עציצים");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();

  const task = page.locator(".task", { hasText: "השקיית עציצים" });
  await expect(task).toBeVisible();
  await expect(task.locator(".task-icon")).toHaveText("🌿");

  await task.getByRole("button", { name: "סימון כבוצע: השקיית עציצים" }).click();
  await expect(task).toHaveClass(/completed/);
  await task.getByRole("button", { name: "ביטול סימון: השקיית עציצים" }).click();
  await expect(task).not.toHaveClass(/completed/);

  await task.getByRole("button", { name: "דילוג על השקיית עציצים" }).click();
  await expect(task).toHaveClass(/skipped/);
  await task.getByRole("button", { name: "ביטול דילוג: השקיית עציצים" }).click();
  await expect(task).not.toHaveClass(/skipped/);

  await task.getByRole("button", { name: "עריכת השקיית עציצים" }).click();
  await page.getByLabel("מה צריך לעשות?").fill("השקיית עציצים במרפסת");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByText("השקיית עציצים במרפסת")).toBeVisible();

  await page.reload();
  await expect(page.getByText("השקיית עציצים במרפסת")).toBeVisible();

  await page.getByRole("button", { name: "הגדרות" }).click();
  await expect(page.getByRole("heading", { name: "הגדרות" })).toBeVisible();
  await expect(page.getByText("דנה (אני)")).toBeVisible();

  await page.getByRole("button", { name: "הוספת בן/בת בית" }).click();
  await page.getByLabel("שם בן/בת הבית").fill("נועה");
  await page.getByRole("button", { name: "הוספה" }).click();
  await expect(page.locator(".member-name", { hasText: "נועה" })).toBeVisible();

  await page.getByRole("button", { name: "שינוי שם הבית" }).click();
  await page.getByLabel("שינוי שם הבית").fill("הבית החדש של דנה");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.locator(".brand small")).toHaveText("הבית החדש של דנה");

  await page.getByRole("button", { name: "לשבוע" }).click();
  await page.locator(".task", { hasText: "השקיית עציצים במרפסת" }).getByRole("button", { name: /עריכת/ }).click();
  await page.getByText("עוד אפשרויות").click();
  await page.getByRole("button", { name: "נועה" }).click();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.locator(".task", { hasText: "השקיית עציצים במרפסת" })).toContainText("נועה");

  await page.getByRole("button", { name: "הגדרות" }).click();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "הסרת נועה" }).click();
  await expect(page.locator(".member-name", { hasText: "נועה" })).toBeHidden();
});

test("the summary screen reflects completed tasks", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "יצירת בית חדש" }).click();
  await page.getByLabel("שם הבית").fill("הבית של רון");
  await page.getByLabel("איך לקרוא לך?").fill("רון");
  await page.getByText("להתחיל עם כמה משימות לדוגמה").click();
  await page.getByRole("button", { name: "יצירת הבית" }).click();
  await page.getByRole("button", { name: "שמרתי, אפשר להמשיך" }).click();

  await page.getByRole("button", { name: "סיכום" }).click();
  await expect(page.getByRole("heading", { name: "סיכום" })).toBeVisible();
  await expect(page.getByText("עוד לא סומנו משימות")).toBeVisible();
  await page.getByRole("button", { name: "לשבוע" }).click();

  await openAddSheet(page);
  await page.getByLabel("מה צריך לעשות?").fill("שטיפת כלים");
  await page.getByRole("button", { name: "שמירה" }).click();
  await page.getByRole("button", { name: "סימון כבוצע: שטיפת כלים" }).click();

  await page.getByRole("button", { name: "סיכום" }).click();
  await expect(page.getByTestId("stats-completed")).toHaveText("משימה אחת בוצעה");
  await expect(page.locator(".people-list")).toContainText("רון");
  await expect(page.locator(".top-chores")).toContainText("שטיפת כלים");
  await expect(page.getByText("יום מלא אחד")).toBeVisible();

  await page.getByRole("button", { name: "הכול" }).click();
  await expect(page.getByTestId("stats-completed")).toHaveText("משימה אחת בוצעה");
  await page.getByRole("button", { name: "לשבוע" }).click();
  await expect(page.getByRole("heading", { name: "שלום, רון" })).toBeVisible();
});

test("a task note is visible in the list without opening the task", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "יצירת בית חדש" }).click();
  await page.getByLabel("שם הבית").fill("הבית של גל");
  await page.getByLabel("איך לקרוא לך?").fill("גל");
  await page.getByText("להתחיל עם כמה משימות לדוגמה").click();
  await page.getByRole("button", { name: "יצירת הבית" }).click();
  await page.getByRole("button", { name: "שמרתי, אפשר להמשיך" }).click();

  await openAddSheet(page);
  // The note field sits in the main form, not hidden under "more options".
  await expect(page.getByLabel("הערה")).toBeVisible();
  await page.getByLabel("מה צריך לעשות?").fill("הוצאת פחים");
  const longNote = "לא לשכוח את פח הקרטון, הוא יוצא רק ביום שלישי, ולסגור היטב את השקיות כדי שהחתולים לא יפתחו אותן";
  await page.getByLabel("הערה").fill(longNote);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();

  const task = page.locator(".task", { hasText: "הוצאת פחים" });
  const note = task.locator(".task-note");
  await expect(note).toBeVisible();
  await expect(note).toContainText("לא לשכוח את פח הקרטון");
  await expect(note).toHaveAttribute("aria-expanded", "false");

  await note.click();
  await expect(note).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("dialog")).toBeHidden();
  await note.click();
  await expect(note).toHaveAttribute("aria-expanded", "false");

  // Tasks without a note show no note strip, and the note survives a refresh.
  await openAddSheet(page);
  await page.getByLabel("מה צריך לעשות?").fill("השקיית עציצים");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.locator(".task", { hasText: "השקיית עציצים" }).locator(".task-note")).toHaveCount(0);
  await page.reload();
  await expect(page.locator(".task", { hasText: "הוצאת פחים" }).locator(".task-note")).toContainText("פח הקרטון");
});

test("saving with something missing explains what to fix, next to the field", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "יצירת בית חדש" }).click();
  await page.getByLabel("שם הבית").fill("הבית של מור");
  await page.getByLabel("איך לקרוא לך?").fill("מור");
  await page.getByText("להתחיל עם כמה משימות לדוגמה").click();
  await page.getByRole("button", { name: "יצירת הבית" }).click();
  await page.getByRole("button", { name: "שמרתי, אפשר להמשיך" }).click();

  await openAddSheet(page);
  await page.getByRole("button", { name: "שמירה" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.locator(".field-error")).toContainText("כתבו מה צריך לעשות");
  await expect(page.getByLabel("מה צריך לעשות?")).toBeFocused();

  // The message disappears as soon as the field is fixed.
  await page.getByLabel("מה צריך לעשות?").fill("סידור ארון");
  await expect(dialog.locator(".field-error")).toHaveCount(0);

  // Weekly without any day.
  await dialog.getByRole("button", { name: "כל שבוע" }).click();
  const todayName = await dialog.locator(".weekday-picker button[aria-pressed=true]").first().getAttribute("aria-label");
  await dialog.getByRole("button", { name: todayName as string }).click();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(dialog.locator(".field-error")).toContainText("בחרו לפחות יום אחד");
  await dialog.getByRole("button", { name: todayName as string }).click();
  await expect(dialog.locator(".field-error")).toHaveCount(0);

  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator(".task", { hasText: "סידור ארון" })).toBeVisible();
});

test("a rotating promo shows our other live apps with working links", async ({ page }) => {
  await page.clock.install();
  await page.goto("/");

  const promo = page.getByRole("complementary", { name: "עוד אפליקציות מבית מני בוגנים" });
  await expect(promo).toBeVisible();

  const household = promo.locator('[data-promo="household-expenses"]');
  const stocks = promo.locator('[data-promo="meny-stocks"]');
  await expect(household).toBeVisible();
  await expect(stocks).toBeHidden();
  await expect(household).toHaveAttribute("href", "https://household-expenses-indol.vercel.app");
  await expect(household).toHaveAttribute("target", "_blank");
  await expect(household).toHaveAttribute("rel", /noopener/);
  await expect(household.locator("img")).toHaveJSProperty("complete", true);

  await page.clock.fastForward(7500);
  await expect(stocks).toBeVisible();
  await expect(household).toBeHidden();
  await expect(stocks).toHaveAttribute("href", "https://meny-stock-desktop.vercel.app");
  await expect(stocks).toContainText("לא ייעוץ השקעות");
  await expect(stocks.locator("img")).toHaveJSProperty("naturalWidth", 160);

  await promo.getByRole("button", { name: "הצג את הוצאות הבית" }).click();
  await expect(household).toBeVisible();
  await expect(stocks).toBeHidden();

  // Hovering pauses the rotation.
  await promo.hover();
  await page.clock.fastForward(20000);
  await expect(household).toBeVisible();

  // Footer stays below the promo.
  const promoBox = await promo.boundingBox();
  const footerBox = await page.getByRole("contentinfo").boundingBox();
  expect(footerBox!.y).toBeGreaterThanOrEqual(promoBox!.y + promoBox!.height);
});

test("the shopping category gives a numbered product list", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "רק להציץ בדוגמה" }).click();
  await page.getByRole("button", { name: /^חמישי/ }).click();

  // The demo shopping task shows its products numbered 1..N right in the list.
  const demoTask = page.locator(".task", { hasText: "קניות לבית" });
  await expect(demoTask.locator(".task-shopping-head")).toContainText("5 מוצרים");
  await expect(demoTask.locator(".task-shopping li")).toHaveCount(5);
  await expect(demoTask.locator(".task-shopping li .shopping-num")).toHaveText(["1", "2", "3", "4", "5"]);
  await expect(demoTask.locator(".task-shopping li").nth(1)).toContainText("לחם מלא");
  const milkCheck = demoTask.getByRole("button", { name: "סימון חלב" });
  await milkCheck.click();
  await expect(milkCheck).toHaveAttribute("aria-pressed", "true");
  await expect(demoTask.locator(".task-shopping li").first()).toHaveClass(/checked/);
  await milkCheck.click();
  await expect(milkCheck).toHaveAttribute("aria-pressed", "false");

  // The add button under the list is there on every screen size, with the day in its text.
  await expect(page.locator(".add-row")).toBeVisible();
  await expect(page.locator(".add-row")).toContainText("הוספת משימה ליום חמישי");

  // Creating one: typing "קניות" switches to a numbered list editor.
  await page.locator(".add-row").click();
  await expect(page.getByRole("dialog", { name: "משימה חדשה" })).toBeVisible();
  await page.getByLabel("מה צריך לעשות?").fill("קניות לשבת");
  await expect(page.getByLabel("הערה", { exact: true })).toHaveCount(0);
  await page.getByLabel("מוצר 1", { exact: true }).fill("חלב");
  await page.getByLabel("מוצר 1", { exact: true }).press("Enter");
  await page.getByLabel("מוצר 2", { exact: true }).fill("לחם");
  await page.getByLabel("מוצר 2", { exact: true }).press("Enter");
  await page.getByLabel("מוצר 3", { exact: true }).fill("ביצים");
  await page.getByRole("button", { name: "הוספת מוצר" }).click();
  await page.getByLabel("מוצר 4", { exact: true }).fill("גבינה");
  await page.getByLabel("הסרת מוצר 2").click();
  await expect(page.locator(".shopping-row .shopping-num")).toHaveText(["1", "2", "3"]);
  await expect(page.locator(".shopping-count")).toHaveText("3 מוצרים");
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();

  const created = page.locator(".task", { hasText: "קניות לשבת" });
  await expect(created.locator(".task-shopping li")).toHaveText(["1חלב", "2ביצים", "3גבינה"]);
});

test("tasks can be dragged (or moved with the arrow keys) to change their priority", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "רק להציץ בדוגמה" }).click();
  await page.getByRole("button", { name: /^חמישי/ }).click();

  const titles = () => page.locator(".task .task-text strong").allInnerTexts();
  expect(await titles()).toEqual(["מכונת כביסה", "קניות לבית"]);

  // Drag the second task above the first by its grip.
  const grip = page.getByRole("button", { name: /שינוי סדר: קניות לבית/ });
  const first = await page.locator(".task").first().boundingBox();
  const box = (await grip.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y - 30, { steps: 6 });
  await page.mouse.move(box.x + box.width / 2, first!.y + 10, { steps: 10 });
  await page.mouse.up();
  await expect.poll(titles).toEqual(["קניות לבית", "מכונת כביסה"]);

  // The keyboard works too: arrow down moves it back.
  await page.getByRole("button", { name: /שינוי סדר: קניות לבית/ }).focus();
  await page.keyboard.press("ArrowDown");
  await expect.poll(titles).toEqual(["מכונת כביסה", "קניות לבית"]);

  // A single task has nothing to reorder, so no grip.
  await page.getByRole("button", { name: /^ראשון/ }).click();
  await expect(page.locator(".task")).toHaveCount(1);
  await expect(page.locator(".task-grip")).toHaveCount(0);
});

test("moving between weeks starts on the first day, and coming back lands on today", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "רק להציץ בדוגמה" }).click();
  const selectedChip = page.locator(".day-chip[aria-pressed='true']");
  await expect(selectedChip).toHaveClass(/today/);

  await page.getByRole("button", { name: "שבוע הבא" }).click();
  await expect(selectedChip).toHaveCount(1);
  await expect(selectedChip).not.toHaveClass(/today/);
  await expect(selectedChip.locator(".day-chip-label")).toHaveText("א׳");

  await page.getByRole("button", { name: "שבוע הבא" }).click();
  await expect(selectedChip.locator(".day-chip-label")).toHaveText("א׳");

  await page.getByRole("button", { name: "שבוע קודם" }).click();
  await page.getByRole("button", { name: "שבוע קודם" }).click();
  await expect(selectedChip).toHaveClass(/today/);

  await page.getByRole("button", { name: "שבוע קודם" }).click();
  await expect(selectedChip.locator(".day-chip-label")).toHaveText("א׳");
  await page.getByRole("button", { name: "חזרה להיום" }).click();
  await expect(selectedChip).toHaveClass(/today/);
});

test("long task titles wrap instead of being cut off on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/");
  await page.getByRole("button", { name: "רק להציץ בדוגמה" }).click();
  await page.getByRole("button", { name: "הוספת משימה", exact: false }).first().click();
  await page.getByLabel("מה צריך לעשות?").fill("לסגור את הסולארי ולחכות לטכנאי שיגיע לבדוק");
  await page.getByRole("button", { name: "שמירה" }).click();
  const title = page.locator(".task", { hasText: "לסגור את הסולארי" }).locator(".task-text strong");
  await expect(title).toBeVisible();
  const clipped = await title.evaluate((el) => el.scrollHeight > el.clientHeight + 1);
  expect(clipped).toBe(false);
  expect(await title.evaluate((el) => el.clientHeight)).toBeGreaterThan(30); // more than one line
});
