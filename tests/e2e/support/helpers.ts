import type { Page } from "@playwright/test";
import { WORKSPACE_ROOT } from "./workspace.js";

export const abs = (relative: string) => `${WORKSPACE_ROOT}/${relative}`;

export const treeItem = (page: Page, relative: string) =>
  page.locator(`[data-tree-path="${abs(relative)}"]`);

export async function openNote(page: Page, relative: string) {
  await treeItem(page, relative).click();
}

export async function setViewMode(
  page: Page,
  mode: "Source" | "Split" | "Preview",
) {
  await page.getByRole("radio", { name: mode }).click();
}

export const searchBox = (page: Page) =>
  page.getByPlaceholder("Search notes...");

export const searchResultNames = (page: Page) =>
  page
    .locator(".search-results .file-tree-item")
    .evaluateAll((items) =>
      items.map((item) => (item.childNodes[0]?.textContent ?? "").trim()),
    );

export async function buildIndexViaTagsPanel(page: Page) {
  const nav = page.getByRole("navigation", { name: "Primary navigation" });
  await nav.getByRole("button", { name: "Tags" }).click();
  await page.getByText("pelican", { exact: true }).first().waitFor();
  await nav.getByRole("button", { name: "Files" }).click();
}
