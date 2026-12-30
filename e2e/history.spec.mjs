import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "@playwright/test";
import { spawn, execFileSync } from "node:child_process";
import { createInterface } from "node:readline";
import { readFileSync, writeFileSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
test.use({ launchOptions: { executablePath: process.env.CHROMIUM_PATH } });

test("inspect regressions, recover a version and capture an existing index", async ({
  page,
}) => {
  test.setTimeout(100000);
  page.setDefaultTimeout(12000);
  const child = spawn(process.execPath, ["dist/cli.js", "demo", "--trace"]);
  let cwd;
  try {
    for await (const line of createInterface({ input: child.stdout })) {
      if (line.startsWith("Demo repository: ")) cwd = line.slice(17);
      if (line.startsWith("Open ")) {
        await page.goto(line.slice(5));
        break;
      }
    }
    const button = (name) => page.getByRole("button", { name, exact: true });
    async function checkAccessibility() {
      const { violations } = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      expect
        .soft(
          violations.map((v) => [
            v.id,
            v.nodes.slice(0, 3).map((n) => [n.target, n.failureSummary]),
          ]),
        )
        .toEqual([]);
    }
    await page.getByTitle("Compare snapshots").click();
    const from = page.getByLabel("From snapshot"),
      to = page.getByLabel("To snapshot");
    await expect(from).toHaveValue("base");
    await expect(to).toHaveValue("1");
    await expect(page.locator(".traceSteps button")).toHaveCount(6);
    await expect(page.locator(".historicalFile")).toContainText("query.trim");
    await checkAccessibility();
    const download = page.waitForEvent("download");
    await page.locator(".historyDownloads button").first().click();
    expect(readFileSync(await (await download).path())).toEqual(
      execFileSync("git", ["show", "main:src/search.js"], { cwd }),
    );
    await page.locator(".traceSteps button").last().click();
    await expect(from).toHaveValue("3");
    await expect(to).toHaveValue("4");
    await expect(page.locator(".historicalFile")).toContainText("??");
    await from.selectOption("base");
    await expect(page.locator(".historyView .caution")).toContainText(
      "personal",
    );
    await page.getByTitle("Swap snapshots").click();
    await expect(to).toHaveValue("base");
    await expect(page.locator(".historicalFile")).toContainText("My notes");
    await page.keyboard.press("Escape");
    await page.getByTitle("Toggle theme").click();
    await page.setViewportSize({ width: 360, height: 780 });
    await button("Compare").click();
    await expect(page.locator(".historicalFile")).toBeVisible();
    await checkAccessibility();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(360);
    await page.keyboard.press("Escape");
    await page.setViewportSize({ width: 1280, height: 850 });
    await page.getByTitle("Manage sessions").click();
    await page.getByLabel("Session name").fill("imported");
    await button("Create session").click();
    await expect(page.locator(".firstRun")).toBeVisible();
    await checkAccessibility();
    const file = join(cwd, "new.txt");
    writeFileSync(file, "stage me");
    execFileSync("git", ["add", "new.txt"], { cwd });
    writeFileSync(file, "later edit");
    await button("Capture existing changes").click();
    await button("Staged only").click();
    await expect(page.locator(".historicalFile")).toContainText("stage me");
    await expect(page.locator(".historicalFile")).not.toContainText(
      "later edit",
    );
    await checkAccessibility();
    execFileSync("git", ["add", "new.txt"], { cwd });
    await button("Capture as one turn").click();
    await expect(page.locator(".historyView .error")).toContainText(
      "no longer match",
    );
    await page.getByTitle("Refresh capture").click();
    await expect(page.locator(".historicalFile")).toContainText("later edit");
    await button("Capture as one turn").click();
    await expect(
      page.getByRole("heading", { name: /Captured staged changes/ }),
    ).toBeVisible();
    expect(readFileSync(file, "utf8")).toBe("later edit");
  } finally {
    child.kill();
    if (cwd && /pickit-[a-zA-Z0-9]+[/\\]atlas$/.test(cwd))
      rmSync(dirname(cwd), { recursive: true, force: true });
  }
});
