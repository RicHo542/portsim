/**
 * Browser smoke test against a running Portsim stack.
 * Usage: BASE_URL=http://localhost:3000 bun run scripts/smoke.ts
 * Requires a local Chrome/Chromium; set CHROME_PATH if it is not at the macOS default.
 */
import { chromium, type Page } from "playwright-core";
import { existsSync } from "node:fs";

const BASE_URL = (process.env.BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const chromeCandidates = [
  process.env.CHROME_PATH,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
].filter((p): p is string => Boolean(p));
const executablePath = chromeCandidates.find((p) => existsSync(p));
if (!executablePath) {
  console.error("No Chrome/Chromium found. Set CHROME_PATH.");
  process.exit(2);
}

const NAME = "Smoke Test Portfolio";
const consoleErrors: string[] = [];
const pageErrors: string[] = [];

function step(label: string) {
  console.log(`• ${label}`);
}

async function waitForSaved(page: Page, revisionLabel = "Saved as revision") {
  await page.getByText(revisionLabel).first().waitFor({ state: "visible", timeout: 20_000 });
}

const browser = await chromium.launch({ executablePath, headless: true, args: ["--no-first-run"] });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await context.newPage();
page.setDefaultTimeout(20_000);
page.on("console", (msg) => {
  if (msg.type() === "error") consoleErrors.push(msg.text());
});
page.on("pageerror", (err) => pageErrors.push(err.message));

let portfolioId = "";
try {
  step("Open portfolios page");
  await page.goto(`${BASE_URL}/portfolios`, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Portfolios", exact: true }).waitFor();
  await page.getByText("Global Core 80/20", { exact: true }).waitFor();

  step("Create a new portfolio");
  await page.getByRole("button", { name: "New portfolio" }).click();
  await page.getByLabel("Name").fill(NAME);
  await page.getByRole("button", { name: "Create portfolio", exact: true }).click();
  await page.waitForURL(/\/portfolios\/[0-9a-f-]{36}$/);
  portfolioId = page.url().split("/").pop() ?? "";
  if (!portfolioId) throw new Error("portfolio id missing from URL");
  await page.getByText("Portfolio builder").waitFor();

  step("Add SAP.DE as the first real asset");
  await page.getByRole("button", { name: "Add instrument", exact: true }).click();
  const search = page.getByPlaceholder("e.g. VWCE.DE, Apple, IE00B4L5Y983");
  await search.fill("SAP.DE");
  await page.locator('[role="button"]').filter({ hasText: "SAP.DE" }).first().waitFor();
  await page.locator('[role="button"]').filter({ hasText: "SAP.DE" }).first().click();
  await page.getByLabel("SAP.DE weight in percent").waitFor();
  const sapInitial = await page.getByLabel("SAP.DE weight in percent").inputValue();
  if (sapInitial !== "100") throw new Error(`first asset should take over cash weight 100, got ${sapInitial}`);

  step("Add EUNL.DE by ISIN and shape a 70/30 allocation");
  await page.getByRole("button", { name: "Add instrument", exact: true }).click();
  await page.getByPlaceholder("e.g. VWCE.DE, Apple, IE00B4L5Y983").fill("IE00B4L5Y983");
  await page.locator('[role="button"]').filter({ hasText: "EUNL.DE" }).first().waitFor();
  await page.locator('[role="button"]').filter({ hasText: "EUNL.DE" }).first().click();
  await page.getByLabel("EUNL.DE weight in percent").waitFor();
  await page.getByLabel("SAP.DE weight in percent").fill("70");
  await page.getByLabel("EUNL.DE weight in percent").fill("30");
  const totalRow = page.locator("tfoot tr").filter({ hasText: "Total" });
  await totalRow.waitFor();
  const totalRowText = await totalRow.innerText();
  if (!/100\.00%/.test(totalRowText) || !/10,000/.test(totalRowText)) {
    throw new Error(`builder total row should show the value and 100.00%, got: ${totalRowText}`);
  }

  step("Save the allocation and verify the overview shows builder + live exposure charts");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await waitForSaved(page, "Saved as revision 2");
  await page.getByRole("heading", { name: "Regions", exact: true }).waitFor();
  await page.getByRole("img", { name: "Regions live exposure donut chart" }).waitFor();
  await page.getByRole("img", { name: "Countries live exposure donut chart" }).waitFor();
  await page.getByRole("img", { name: "Sectors live exposure donut chart" }).waitFor();
  await page.getByRole("img", { name: "Top companies live exposure donut chart" }).waitFor();
  if ((await page.getByText("Historical performance").count()) > 0) {
    throw new Error("historical performance should live on its own Performance tab");
  }
  if ((await page.getByText("Projected value in 20 years").count()) > 0) {
    throw new Error("the savings projection should live on its own tab, not the overview");
  }

  step("Open the Performance tab and verify historical charts");
  await page.getByRole("tab", { name: "Performance" }).click();
  await page.getByText("Historical performance").waitFor();
  await page.getByText(/Growth of €10,000/).waitFor();
  await page.locator("canvas").first().waitFor();

  step("Change portfolio settings from the header and verify they apply across tabs");
  await page.getByRole("button", { name: "Portfolio settings", exact: true }).click();
  await page.getByLabel("Initial capital").fill("12000");
  await page.getByLabel("Monthly contribution").fill("250");
  await page.getByLabel("Target amount").fill("300000");
  await page.getByLabel("Target duration (years)").fill("20");
  await page.getByRole("button", { name: "Save settings" }).click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  await page.getByText(/start €12,000/).waitFor();
  await page.getByText(/Growth of €12,000/).waitFor();
  await page.getByText(/target €300,000 in 20 years/).waitFor();
  if ((await page.getByRole("button", { name: "Portfolio settings", exact: true }).count()) !== 1) {
    throw new Error("portfolio settings button should be available in the portfolio header");
  }

  step("Verify the savings target tab uses the portfolio settings and shows the bootstrap first");
  await page.getByRole("tab", { name: "Savings target" }).click();
  await page.getByRole("heading", { name: "Savings target" }).waitFor();
  const startingChip = await page.getByText(/20Y horizon/).count();
  if (startingChip < 1) throw new Error("savings target page did not reflect the 20 year portfolio setting");
  await page.getByText("Range of outcomes", { exact: true }).waitFor();
  await page.getByRole("img", { name: /Range of outcomes fan chart/ }).waitFor();
  await page.getByRole("img", { name: "Histogram of simulated ending values" }).waitFor();
  await page.getByText("Chance to reach target", { exact: true }).waitFor();
  const deterministicVisible = await page.getByText(/Projected value in 20 years/).isVisible().catch(() => false);
  if (deterministicVisible) throw new Error("single-rate projection should start collapsed while simulation is available");

  step("Open the bootstrap explanation modal and read the current run details");
  await page.getByRole("button", { name: "How the range of outcomes is calculated" }).click();
  await page.getByRole("dialog").waitFor();
  await page.getByRole("dialog").getByText("How the range of outcomes is calculated").waitFor();
  await page.getByRole("dialog").getByText("This simulation").waitFor();
  await page.getByRole("dialog").getByText(/Build one table of real monthly returns/).waitFor();
  await page.getByRole("dialog").getByRole("button", { name: "Got it" }).click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });

  step("Expand the single-rate projection fallback");
  await page.getByRole("button", { name: /Single-rate projection/ }).click();
  await page.getByText(/Projected value in 20 years/).waitFor();
  await page.getByText("Growth assumptions", { exact: true }).waitFor();

  step("Override SAP's growth assumption and persist it on the savings target page");
  const override = page.getByLabel("Manual annual return for SAP.DE");
  await override.scrollIntoViewIfNeeded();
  await override.fill("5.5");
  await override.press("Enter");
  await page.getByText("Manual override").first().waitFor();
  await page.getByRole("button", { name: "Save overrides" }).click();
  await waitForSaved(page, "Growth assumptions saved as revision 4");
  const projectionAlert = await page.getByText("The projection cannot be calculated yet").count();
  if (projectionAlert > 0) throw new Error("projection unexpectedly invalid after saving target settings");

  step("Open SAP.DE's position overview in the Holdings tab from Growth assumptions");
  await page.getByRole("link", { name: "Open holding history for SAP.DE" }).click();
  await page.waitForURL(/\/holdings\?holding=/);
  await page.getByRole("heading", { name: "Holdings & history" }).waitFor();
  await page.getByRole("heading", { name: "Position overview — SAP.DE" }).waitFor();
  await page.getByRole("img", { name: /SAP\.DE growth of 10,000 over full history/ }).waitFor();
  await page.getByRole("img", { name: /SAP\.DE monthly return distribution/ }).waitFor();
  await page.getByRole("img", { name: /SAP\.DE calendar-year returns/ }).waitFor();
  await page.getByText("Monthly statistics", { exact: true }).waitFor();

  step("Check the look-through exposure page");
  await page.getByRole("tab", { name: "Exposure" }).click();
  await page.getByText("Look-through exposure").waitFor();
  await page.getByText("Exposure map").waitFor();
  await page.getByText("Detailed breakdowns").waitFor();
  await page.getByText("Fund composition sources").waitFor();
  await page.locator("canvas").first().waitFor();
  const compositionMissing = await page.getByText("No ETF composition snapshots are available yet.").count();
  if (compositionMissing > 0) throw new Error("EUNL.DE composition snapshot was not found on exposure page");

  step("Open the rebalancing workspace and verify default targets follow holdings");
  await page.getByRole("tab", { name: "Rebalance" }).click();
  await page.getByText("Target allocation & rebalancing policy").waitFor();
  const sapTarget = page.getByLabel("SAP.DE target weight in percent");
  const eunlTarget = page.getByLabel("EUNL.DE target weight in percent");
  await sapTarget.waitFor();
  const sapTargetVal = await sapTarget.inputValue();
  const eunlTargetVal = await eunlTarget.inputValue();
  if (sapTargetVal !== "70" || eunlTargetVal !== "30") {
    throw new Error(`default policy targets should track holdings (70/30), got SAP=${sapTargetVal}, EUNL=${eunlTargetVal}`);
  }
  await page.getByText("Current check & trade preview").waitFor();
  await page.getByText("Within bands").first().waitFor();

  step("Change targets to 60/40, save the policy and verify the trade preview");
  await sapTarget.fill("60");
  await eunlTarget.fill("40");
  await page.getByText("Unsaved changes").first().waitFor();
  await page.getByRole("button", { name: "Save policy" }).click();
  await page.getByText("Rebalancing policy saved").waitFor();
  await page.getByText("Rebalance indicated").waitFor();
  await page.locator("tr").filter({ hasText: "SAP.DE" }).filter({ hasText: "Sell" }).first().waitFor();
  await page.locator("tr").filter({ hasText: "EUNL.DE" }).filter({ hasText: "Buy" }).first().waitFor();
  await page.getByText("Historical rebalancing simulation").waitFor();
  await page.getByRole("button", { name: "Run simulation" }).click();
  await page.getByText("Simulation uses saved weights").waitFor();

  step("Compare the new portfolio with saved sample portfolios");
  const portfoliosRes = await fetch(`${BASE_URL}/api/portfolios`);
  const portfolios = ((await portfoliosRes.json()) as { items: Array<{ id: string; name: string }> }).items;
  const peers = portfolios.filter((p) => p.id !== portfolioId && p.name !== NAME).slice(0, 2).map((p) => p.id);
  const ids = [portfolioId, ...peers].join(",");
  await page.goto(`${BASE_URL}/compare?ids=${ids}`, { waitUntil: "domcontentloaded" });
  await page.getByText("Side-by-side metrics").waitFor();
  await page.getByText(NAME).first().waitFor();
  await page.getByText(/Savings projection/).first().waitFor();
  await page.locator("canvas").first().waitFor();
  const compareErrors = await page.getByText(/Comparison failed|Could not/).count();
  if (compareErrors > 0) throw new Error("comparison page showed an error");

  step("Inspect the data page");
  await page.goto(`${BASE_URL}/data`, { waitUntil: "domcontentloaded" });
  await page.getByText("Instruments & coverage").waitFor();
  await page.getByText("Import ETF composition (CSV)").waitFor();
  await page.getByText("justETF").first().waitFor();

  step("Delete the smoke-test portfolio from the portfolios page");
  await page.goto(`${BASE_URL}/portfolios`, { waitUntil: "domcontentloaded" });
  await page.getByText(NAME, { exact: true }).waitFor();
  await page.getByRole("button", { name: `Delete ${NAME}` }).click();
  await page.getByRole("button", { name: "Delete portfolio" }).click();
  await page.getByText(NAME, { exact: true }).waitFor({ state: "detached" });

  if (pageErrors.length > 0) throw new Error(`Uncaught page errors: ${pageErrors.join(" | ")}`);
  if (consoleErrors.length > 0) throw new Error(`Console errors: ${consoleErrors.join(" | ")}`);
  console.log("\nSmoke test passed: create → edit/save → projection override → exposure → rebalance/trades → compare → data → delete.");
} catch (err) {
  console.error("\nSmoke test FAILED:", err);
  try {
    await page.screenshot({ path: "/tmp/portsim_e2e_failure.png", fullPage: false });
    console.error("Failure screenshot: /tmp/portsim_e2e_failure.png");
  } catch {
    // ignore screenshot failure
  }
  if (portfolioId) {
    try {
      await fetch(`${BASE_URL}/api/portfolios/${portfolioId}`, { method: "DELETE" });
      console.error("Cleaned up the smoke-test portfolio via API.");
    } catch {
      // ignore cleanup failure
    }
  }
  if (consoleErrors.length) console.error("Console errors:", consoleErrors);
  if (pageErrors.length) console.error("Page errors:", pageErrors);
  process.exitCode = 1;
} finally {
  await browser.close();
}
