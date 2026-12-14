import { expect, test, type Page } from "@playwright/test";

const PASSCODE = process.env.RADAR_PASSCODE ?? "e2e-passcode";

async function signIn(page: Page) {
  await page.goto("/sign-in");
  await page.getByLabel("Passcode").fill(PASSCODE);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByTestId("topbar-runway")).toBeVisible();
}

test("company pages need the passcode; the sample brief does not", async ({ page }) => {
  for (const path of ["/", "/briefs", "/watch", "/company", "/simulate", "/runs/anything"]) {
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

test("a sample run can be started, publishes on its own and opens, and a slider changes the runway", async ({ page }) => {
  await signIn(page);
  await page.getByRole("button", { name: "See it with sample data" }).click();
  await expect(page).toHaveURL(/\/runs\//, { timeout: 60_000 });

  const open = page.getByRole("link", { name: "Open your brief" });
  await expect(open).toBeVisible({ timeout: 300_000 });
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

test("your own numbers can be entered, and the site's runway follows them", async ({ page }) => {
  await signIn(page);
  const topbar = page.getByTestId("topbar-runway");
  const before = await topbar.innerText();

  await page.getByRole("link", { name: "Your numbers" }).click();
  await expect(page).toHaveURL(/\/company/);
  await page.getByLabel("Company name").fill("Acme AI");
  await page.getByLabel(/Monthly recurring revenue/).fill("abc");
  await page.getByRole("button", { name: "Save my numbers" }).click();
  await expect(page.locator("#company-error")).toContainText("Monthly recurring revenue needs a number");
  await expect(page.getByLabel("Company name")).toHaveValue("Acme AI"); // what was typed survives a rejected save

  await page.getByLabel(/Monthly recurring revenue/).fill("50000");
  await page.getByLabel(/Cash in the bank/).fill("600000");
  await page.getByLabel(/Net burn a month/).fill("100000");
  await page.getByRole("button", { name: "Save my numbers" }).click();
  await expect(page.getByTestId("company-saved")).toContainText("Acme AI");
  await expect(page.getByRole("banner").getByRole("link", { name: "Acme AI" })).toBeVisible();
  await expect(topbar).not.toHaveText(before);

  await page.goto("/watch");
  await expect(page.getByText("$600k").first()).toBeVisible();

  await page.goto("/company");
  await page.getByRole("button", { name: "Go back to the sample company" }).click();
  await expect(topbar).toHaveText(before);
});

test("a staged change runs on your own numbers and publishes a brief marked as simulated", async ({ page }) => {
  await signIn(page);
  await page.goto("/company");
  await page.getByLabel("Company name").fill("Acme AI");
  await page.getByLabel(/Monthly recurring revenue/).fill("50000");
  await page.getByLabel(/Cash in the bank/).fill("600000");
  await page.getByLabel(/Net burn a month/).fill("100000");
  await page.getByRole("button", { name: "Save my numbers" }).click();
  await expect(page.getByTestId("company-saved")).toBeVisible();
  const baseline = (await page.getByTestId("company-saved").innerText()).match(/runway is ([\d.]+)/)![1];

  await page.getByRole("link", { name: "Stage a change" }).click();
  await page.getByLabel("Competitor").selectOption({ label: "Fireflies.ai" });
  await page.getByLabel("Price cut (%)").fill("0");
  await page.getByRole("button", { name: "Run with this change" }).click();
  await expect(page.locator("#stage-error")).toContainText("between 1 and 90");
  await page.getByLabel("Price cut (%)").fill("40");
  await page.getByRole("button", { name: "Run with this change" }).click();
  await expect(page).toHaveURL(/\/runs\//, { timeout: 60_000 });

  const open = page.getByRole("link", { name: "Open your brief" });
  await expect(open).toBeVisible({ timeout: 280_000 });
  await expect(page.getByText("Fireflies.ai (simulated)").first()).toBeVisible();
  // The runway step started from the numbers that were entered, not the sample company's.
  const raw = (await page.locator("main pre").allTextContents()).join("\n");
  expect(raw).toContain(`"baselineRunway": ${baseline}`);
  await open.click();
  await expect(page.getByText("Fireflies.ai (simulated)").first()).toBeVisible();
  await expect(page.getByText("Sample data").first()).toBeVisible();
});

