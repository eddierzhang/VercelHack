import { expect, test, type Page } from "@playwright/test";

// There is no sign-in. The first visit to the home address lands on the front door once.
async function openApp(page: Page) {
  await page.goto("/");
  await expect(page).toHaveURL(/\/welcome$/);
  await page.goto("/");
  await expect(page.getByTestId("topbar-runway")).toBeVisible();
}

test("a first visit lands on the front door, which leads to the sample brief and the app", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/welcome$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("runway");
  await expect(page.getByRole("heading", { name: "Built with" })).toBeVisible();
  await page.goto("/briefs/sample");
  await expect(page.getByTestId("headline")).toBeVisible();
  await page.goto("/");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("link", { name: "Home" })).toBeVisible();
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
  await openApp(page);
  // The demo is started from the landing page; Home offers only the real run.
  await expect(page.getByRole("button", { name: "Run the demo" })).toHaveCount(0);
  await page.goto("/welcome");
  await page.getByRole("button", { name: "Run the live demo" }).first().click();
  // The demo asks for the visitor's business before it starts.
  await expect(page).toHaveURL(/\/start$/, { timeout: 30_000 });
  await page.getByRole("button", { name: "Find my competitors" }).click();
  await expect(page).toHaveURL(/\/start$/); // nothing entered: the browser keeps the visitor on the form
  await page.getByLabel("Company name").fill("Acme AI");
  await page.getByLabel("What does your business do?").fill("AI contract review for small law firms, sold per seat.");
  await page.getByLabel(/Cash in the bank/).fill("600000");
  await page.getByRole("button", { name: "Find my competitors" }).click();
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
  await openApp(page);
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
  // Staging needs a competitor the agent has already chosen, which is kept in the Blob store; there is none on a developer's machine.
  test.skip(!process.env.BLOB_STORE_ID && !process.env.BLOB_READ_WRITE_TOKEN, "needs a stored watchlist");
  await openApp(page);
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
  await page.getByLabel("What changed").selectOption("price");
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

