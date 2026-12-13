import { expect, test, type Page } from "@playwright/test";

const PASSCODE = process.env.RADAR_PASSCODE ?? "e2e-passcode";

async function signIn(page: Page) {
  await page.goto("/sign-in");
  await page.getByLabel("Passcode").fill(PASSCODE);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByTestId("topbar-runway")).toBeVisible();
}

test("company pages need the passcode; the sample brief does not", async ({ page }) => {
  for (const path of ["/", "/briefs", "/watch", "/runs/anything"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/sign-in/);
  }
  await page.goto("/briefs/sample");
  await expect(page.getByTestId("headline")).toBeVisible();
  await expect(page.getByText("Sample data").first()).toBeVisible();
});

test("the first chain is visible without scrolling at 1280 by 800", async ({ page }) => {
  await page.goto("/briefs/sample");
  const box = await page.getByTestId("first-chain").boundingBox();
  expect(box).not.toBeNull();
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.y + box!.height).toBeLessThanOrEqual(800);
  await page.screenshot({ path: "test-results/brief-1280x800.png" });
});

test("a sample run can be started, approved and opened, and a slider changes the runway", async ({ page }) => {
  await signIn(page);
  await page.getByRole("button", { name: "See it with sample data" }).click();
  await expect(page).toHaveURL(/\/runs\//, { timeout: 60_000 });

  const panel = page.getByTestId("approval-panel");
  await expect(panel).toBeVisible({ timeout: 240_000 });
  await expect(page.getByTestId("step-5-status")).toContainText("Needs your approval");
  await panel.getByRole("button", { name: "Publish" }).click();

  const open = page.getByRole("link", { name: "Open your brief" });
  await expect(open).toBeVisible({ timeout: 120_000 });
  await expect(page.getByTestId("step-5-status")).toContainText("Done");
  await open.click();

  const runway = page.getByTestId("headline-runway");
  await expect(runway).toBeVisible();
  const before = await runway.innerText();
  await page.getByRole("slider").first().focus();
  for (let i = 0; i < 40; i++) await page.keyboard.press("ArrowRight");
  await expect(runway).not.toHaveText(before);
  await expect(page).toHaveURL(/[?&]a=/);
});
