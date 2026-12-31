import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { preview } from "vite";
test.use({ launchOptions: { executablePath: process.env.CHROMIUM_PATH } });
test("landing page supports keyboard selection, dependencies and mobile installation", async ({
  page,
  context,
}) => {
  const server = await preview({
    root: "site",
    base: "/pickit/",
    build: { outDir: "../site-dist" },
    preview: { port: 0, host: "127.0.0.1" },
  });
  try {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto(server.resolvedUrls.local[0]);
    await expect(page.locator("#preview")).toContainText("1,3,4");
    await page.getByLabel("Make search case insensitive").press("Space");
    await expect(page.locator("#summary")).toContainText("Include turn 1");
    await expect(page.getByText("Copy preview")).toBeDisabled();
    await page.getByLabel("Support missing queries").uncheck();
    await page.getByText("Copy preview").click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      "pickit extract 3 --branch feature/search",
    );
    await page.locator("summary").click();
    for (const width of [1280, 320, 390]) {
      await page.setViewportSize({ width, height: 840 });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(width);
      const { violations } = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze();
      expect(
        violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
      ).toEqual([]);
    }
  } finally {
    await server.close();
  }
});
