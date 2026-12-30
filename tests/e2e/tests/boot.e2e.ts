import { expect, test } from "../support/fixtures.js";
import { abs, treeItem } from "../support/helpers.js";

test("boots into the saved workspace and lists its notes", async ({ app }) => {
  const { page } = app;
  await page.goto("/");

  await expect(page.locator(".workspace-switcher-name")).toHaveText(
    "E2E Notes",
  );
  for (const note of [
    "welcome.md",
    "projects/plan.md",
    "projects/retro.md",
    "research/walrus.md",
    "inbox/draft.md",
  ]) {
    await expect(treeItem(page, note), note).toBeVisible();
  }
  await expect(
    page.locator(`[data-tree-path="${abs("empty-folder")}"]`),
  ).toBeVisible();
  await expect(page.locator(".workspace-home")).toBeVisible();
  await expect(page.locator(".cm-content")).toHaveCount(0);

  const listings = await app.calls("list_dir");
  expect(listings.length).toBeGreaterThan(0);
  expect(listings.every((c) => c.args.workspaceRoot === "/e2e/notes")).toBe(
    true,
  );
});

test("primary navigation switches between sidebar views", async ({ app }) => {
  const { page } = app;
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Primary navigation" });

  await expect(nav.getByRole("button", { name: "Files" })).toHaveAttribute(
    "aria-current",
    "true",
  );
  await nav.getByRole("button", { name: "Tags" }).click();
  await expect(nav.getByRole("button", { name: "Tags" })).toHaveAttribute(
    "aria-current",
    "true",
  );
  await expect(page.getByRole("tree", { name: "File tree" })).toHaveCount(0);
  await nav.getByRole("button", { name: "Files" }).click();
  await expect(page.getByRole("tree", { name: "File tree" })).toBeVisible();
});
