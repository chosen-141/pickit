import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "@playwright/test";
import { spawn, execFileSync } from "node:child_process";
import { createInterface } from "node:readline";
import { readFileSync, writeFileSync, rmSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
test.use({ launchOptions: { executablePath: process.env.CHROMIUM_PATH } });
test("review, extract, export, recover, record and switch sessions", async ({
  page,
  request,
}) => {
  test.setTimeout(120000);
  const child = spawn(process.execPath, ["dist/cli.js", "demo"]);
  let cwd;
  const lines = createInterface({ input: child.stdout });
  try {
    let url;
    for await (const line of lines) {
      if (line.startsWith("Demo repository: ")) cwd = line.slice(17);
      if (line.startsWith("Open ")) {
        url = line.slice(5);
        break;
      }
    }
    const origin = new URL(url).origin;
    expect(
      (
        await request.post(origin + "/api", { data: { action: "history" } })
      ).status(),
    ).toBe(400);
    await page.goto(url);
    const button = (name) => page.getByRole("button", { name, exact: true });
    const check = (name) => page.getByRole("checkbox", { name, exact: true });
    const preview = () => button("Preview changes").click();
    page.setDefaultTimeout(15000);
    async function checkAccessibility() {
      const { violations } = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      expect
        .soft(
          violations.map((v) => [
            v.id,
            v.nodes.slice(0, 6).map((n) => [n.target, n.failureSummary]),
          ]),
        )
        .toEqual([]);
    }
    await button("Mark reviewed").click();
    await expect(check("Select turn 1")).not.toBeChecked();
    await checkAccessibility();
    await page.keyboard.press("g");
    await page.getByLabel("Search changed code").fill("TERM");
    await expect(page.locator(".hit")).toHaveCount(2);
    await button("Match case").click();
    await expect(page.getByText(/No changed lines/)).toBeVisible();
    await button("Match case").click();
    await button("Removed").click();
    await expect(page.locator(".hit")).toHaveCount(1);
    await check("Select match 4.1.1").check();
    await checkAccessibility();
    await page.locator(".hit button").click();
    await expect(
      page.getByRole("heading", { name: /Support missing queries/ }),
    ).toBeVisible();
    await expect(page.locator(".change").first()).toBeFocused();
    await button("Timeline").click();
    await expect(check("Select turn 4")).toBeChecked();
    await page.getByTitle("Clear selection").click();
    await button("Try two branches").click();
    await expect(check("Turn 3 on A")).toBeChecked();
    await checkAccessibility();
    await check("Turn 4 on B").check();
    await button("Preview branches").click();
    await expect(page.getByRole("alert")).toContainText("feature/shortcuts");
    await page.locator(".planner .repair summary").click();
    await expect(page.locator(".planner .repair pre")).toContainText(
      "toLowerCase",
    );
    await button("Include in B only").click();
    await expect(check("Turn 1 on B")).toBeChecked({ indeterminate: true });
    await page.getByLabel("Show turns").selectOption("shared");
    await expect(page.locator(".matrix tbody tr")).toHaveCount(2);
    await page.getByLabel("Show turns").selectOption("all");
    await page.locator(".turnToggle").first().click();
    await expect(check("src/search.test.js in turn 1 on B")).not.toBeChecked();
    await check("src/search.js in turn 1 on B").uncheck();
    await check("Turn 4 on B").uncheck();
    await button("Preview branches").click();
    await expect(button("Create 2 branches")).toBeVisible();
    await button("Edit plan").click();
    await page
      .locator(".destinations .destination")
      .first()
      .getByLabel("Squash")
      .check();
    await page.getByLabel("Commit subject A").fill("Improve search");
    await button("Preview branches").click();
    await expect(button("Create 2 branches")).toBeVisible();
    await page.getByText("Review final diff").first().click();
    await expect(page.locator(".preview").first()).toContainText("toLowerCase");
    await checkAccessibility();
    await button("Create 2 branches").click();
    await expect(page.getByRole("dialog").getByRole("status")).toContainText(
      "Created 2 local branches",
    );
    await button("Done").click();
    await page
      .locator("article")
      .getByText("Make search case insensitive")
      .click();
    await page.keyboard.press("f");
    await page.getByPlaceholder("File name or code").fill("TOLOWERCASE");
    await expect(page.locator(".found")).toHaveCount(1);
    await checkAccessibility();
    await page.locator(".found input").check();
    await expect(check("Include src/search.js")).toBeChecked();
    await page.locator(".found button").click();
    await expect(page.locator(".change").first()).toBeFocused();
    await page.getByTitle("Clear selection").click();
    await button("Next unreviewed").click();
    await page.locator(".outside summary").click();
    await button("Inspect excluded edits").click();
    await expect(page.locator(".preview")).toContainText(
      "My notes between turns",
    );
    await page.keyboard.press("Escape");
    await button("Pick turns 1 and 3").click();
    await page.reload();
    await expect(check("Select turn 3")).toBeChecked();
    await expect(page.getByText("1 of 4 reviewed")).toBeVisible();
    await page.getByTitle("Edit selection").click();
    await page.getByTitle("Remove src/empty.js from turn 3").click();
    await page.keyboard.press("Escape");
    await expect(check("Select turn 3")).not.toBeChecked();
    await page.keyboard.press("Control+z");
    await expect(check("Select turn 3")).toBeChecked();
    await page.keyboard.press("Control+Shift+z");
    await expect(check("Select turn 3")).not.toBeChecked();
    await page.getByTitle("Rename turn").click();
    await page.getByLabel("Turn label").fill("Normalize searches");
    await button("Save label").click();
    await expect(
      page.getByRole("heading", { name: /Normalize searches/ }),
    ).toBeVisible();
    await button("Try a missing dependency").click();
    await expect(check("Select turn 4")).toBeChecked();
    await button("Extract branch").click();
    await preview();
    await expect(page.getByRole("alert")).toContainText("overlapping turns #1");
    await page.locator(".repair summary").click();
    await expect(page.locator(".repair pre")).toContainText("toLowerCase");
    await button("Include suggested hunks").click();
    await preview();
    await button("Final diff").click();
    await expect(page.locator(".preview")).toContainText("query ??");
    await expect(page.locator(".preview")).not.toContainText("search.test.js");
    await page.keyboard.press("Escape");
    await button("Files").click();
    await expect(check("All changes to src/search.js")).toBeChecked();
    await page.getByTitle("Saved selections").click();
    await page.getByLabel("Selection name").fill("search");
    await button("Save selection").click();
    await page.getByTitle("Clear selection").click();
    await page.getByTitle("Saved selections").click();
    await page.getByText("@search", { exact: false }).first().click();
    await expect(page.getByRole("status")).toContainText("Loaded @search");
    await page.getByTitle("Check selection").click();
    await expect(button("Continue to extraction")).toBeVisible();
    await button("By commit").click();
    await expect(page.locator(".preview")).toContainText("Pickit turn 4");
    await button("Continue to extraction").click();
    await page.getByLabel("Start from").selectOption("main");
    await preview();
    await expect(button("Create branch")).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByTitle("Clear selection").click();
    await button("Timeline").click();
    await check("Select turn 1").check();
    await check("Select turn 3").check();
    await page.getByRole("searchbox").fill("empty");
    await expect(page.locator("article")).toHaveCount(1);
    await page.getByRole("searchbox").fill("");
    await button("Unified").click();
    await page.getByTitle("Download patch").click();
    const download = page.waitForEvent("download");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Download patch", exact: true })
      .click();
    const path = await (await download).path();
    expect(readFileSync(path, "utf8")).not.toMatch(/shortcut|My notes/);
    await button("Extract branch").click();
    await page.getByLabel("Commit 1", { exact: true }).fill("Normalize input");
    await preview();
    await expect(button("Create branch")).toBeVisible();
    await checkAccessibility();
    await button("Create branch").click();
    await expect(page.getByRole("status")).toContainText(
      "Created feature/picked",
    );
    await expect(button("Copy git diff")).toBeVisible();
    const git = (...args) =>
      execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
    expect(git("branch", "--show-current")).toBe("main");
    expect(git("diff", "--name-only", "main", "feature/shortcuts")).toBe(
      "src/shortcut.js",
    );
    expect(git("diff", "--name-only", "main", "feature/search")).toBe(
      "src/empty.js\nsrc/search.js\nsrc/search.test.js",
    );
    expect(git("show", "feature/search:src/search.js")).toContain("query ??");
    expect(git("log", "--format=%s", "main..feature/search")).toBe(
      "Improve search",
    );
    expect(git("log", "--format=%s", "main..feature/picked")).toBe(
      "Pickit turn 3\nNormalize input",
    );
    expect(git("diff", "--name-only", "main", "feature/picked")).toBe(
      "src/empty.js\nsrc/search.js\nsrc/search.test.js",
    );
    await check("Select turn 2").check();
    await button("Undo").click();
    await preview();
    await button("Undo changes").click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(existsSync(join(cwd, "src/shortcut.js"))).toBe(false);
    await button("Recovery").click();
    await page.getByText(/#1 · undo/).click();
    await preview();
    await button("Restore changes").click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(existsSync(join(cwd, "src/shortcut.js"))).toBe(true);
    await button("New turn").click();
    await page.getByLabel("Turn label").fill("Test recording");
    await button("Start recording").click();
    await button("Finish turn").waitFor();
    writeFileSync(join(cwd, "new.txt"), "more changes");
    await page.getByText("Recording · Test recording").click();
    await expect(page.locator(".preview")).toContainText("more changes");
    await page.keyboard.press("Escape");
    await button("Finish turn").click();
    await expect(
      page.getByRole("heading", { name: "Test recording" }),
    ).toBeVisible();
    await page.getByTitle("Manage sessions").click();
    await page.getByLabel("Session name").fill("other");
    await button("Create session").click();
    await expect(page.locator("article")).toHaveCount(0);
    await expect(
      page.getByRole("heading", { name: "Keep the edits you want" }),
    ).toBeVisible();
    await page.keyboard.press("?");
    await expect(page.getByRole("dialog")).toContainText("Keyboard shortcuts");
    await page.keyboard.press("Escape");
    await page.setViewportSize({ width: 375, height: 812 });
    await page.getByTitle("Toggle theme").click();
    await checkAccessibility();
    await page.getByTitle("Manage sessions").click();
    await page.getByRole("dialog").getByText("default").click();
    await expect(page.locator("article")).toHaveCount(5);
    await page.getByText(/Browse turns/).click();
    await page.locator("article").getByText("Support missing queries").click();
    await expect(
      page.getByRole("heading", { name: /Support missing queries/ }),
    ).toBeVisible();
    await checkAccessibility();
    await page.getByTitle("More actions").click();
    await button("Split branches").click();
    await expect(page.getByLabel("Branch A")).toBeVisible();
    await checkAccessibility();
    await page.keyboard.press("Escape");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(375);
  } finally {
    child.kill();
    if (cwd && /pickit-[a-zA-Z0-9]+[/\\]atlas$/.test(cwd))
      rmSync(dirname(cwd), { recursive: true, force: true });
  }
});
