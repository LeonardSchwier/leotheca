import { test, expect } from "../support/fixtures.js";
for (const width of [320, 360]) {
  test(`phone tools, search, reading and details fit at ${width} px without toolbar scrolling`, async ({
    page,
    app,
  }) => {
    await page.setViewportSize({ width, height: 680 });
    await page.goto("/");
    const tools = page.getByRole("button", { name: "More actions" });
    await expect(tools).toBeVisible();
    await tools.click();
    await expect(
      page.getByRole("dialog", { name: "More actions" }),
    ).toBeVisible();
    await page.keyboard.press("Control+k");
    await expect(page.locator(".command-palette")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(tools).toBeFocused();
    await page
      .getByRole("button", { name: "Search notes", exact: true })
      .click();
    await expect(page.getByPlaceholder("Search notes...")).toBeFocused();
    await page.locator('[data-tree-path$="/welcome.md"]').click();
    const header = page.locator(".toolbar");
    await expect(header.getByRole("button", { name: "Preview" })).toBeVisible();
    expect(
      await header.evaluate((el) => el.scrollWidth <= el.clientWidth),
    ).toBe(true);
    await header.getByRole("button", { name: "Preview" }).click();
    await expect(page.locator(".markdown-preview")).toBeVisible();
    await tools.click();
    await page.getByRole("button", { name: "Note details" }).click();
    await expect(page.getByText("Copy link", { exact: true })).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await tools.click();
    await page.getByRole("button", { name: "Show note outline" }).click();
    await expect(page.locator(".outline-panel")).toBeVisible();
    expect((await app.bridge()).unhandled).toEqual([]);
  });
}
