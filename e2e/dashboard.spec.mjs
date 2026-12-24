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
  test.setTimeout(90000);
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
    await check("Select turn 4").check();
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
    await page.getByLabel("Replay onto").selectOption("main");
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
    await page.getByRole("dialog").getByText("Download patch").click();
    const path = await (await download).path();
    expect(readFileSync(path, "utf8")).not.toMatch(/shortcut|My notes/);
    await button("Extract branch").click();
    await page.getByLabel("Commit 1", { exact: true }).fill("Normalize input");
    await preview();
    await button("Create branch").click();
    await expect(page.getByRole("status")).toContainText(
      "Created feature/picked",
    );
    const git = (...args) =>
      execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
    expect(git("log", "--format=%s", "main..feature/picked")).toBe(
      "Pickit turn 3\nNormalize input",
    );
    expect(git("diff", "--name-only", "main", "feature/picked")).toBe(
      "src/empty.js\nsrc/search.js\nsrc/search.test.js",
    );
    await check("Select turn 2").check();
    await button("Undo").click();
    await preview();
    await button("Apply changes").click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(existsSync(join(cwd, "src/shortcut.js"))).toBe(false);
    await button("Recovery").click();
    await page.getByText(/#1 · undo/).click();
    await preview();
    await button("Apply changes").click();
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
    await button("default").click();
    await page.getByLabel("Session name").fill("other");
    await button("Create session").click();
    await expect(page.locator("article")).toHaveCount(0);
    await page.setViewportSize({ width: 375, height: 812 });
    await page.getByTitle("Toggle theme").click();
    await button("other").click();
    await page.getByRole("dialog").getByText("default").click();
    await expect(page.locator("article")).toHaveCount(5);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(375);
  } finally {
    child.kill();
    if (cwd && /pickit-[a-zA-Z0-9]+[/\\]atlas$/.test(cwd))
      rmSync(dirname(cwd), { recursive: true, force: true });
  }
});
