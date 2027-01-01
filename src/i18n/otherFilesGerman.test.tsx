import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/preact";
import { signal } from "@preact/signals";
import { languagePreference } from "./index";
import { de } from "./de";
import { en } from "./en";
import { NamePrompt } from "../workspace/NamePrompt";
import { confirmAction, confirmRequest } from "../app/confirmDialog";
import { KEYBOARD_SHORTCUTS } from "../app/shortcuts";
import { MarkdownHelpDialog } from "../app/MarkdownHelpDialog";
import { DiagnosticsPanel } from "../diagnostics/DiagnosticsPanel";
import { linkIndex, type LinkIndex } from "../linking/store";
import { parseWikiLinks } from "../linking/wikiSyntax";
import { scanHeadings } from "../markdown/headings";
import { WORKSPACE_ICONS } from "../settings/globalConfig";
import {
  defaultHandlerForPlatform,
  type Platform,
} from "../settings/defaultHandler";

vi.mock("../settings/store", () => ({
  workspaceProfiles: signal([
    { id: "a", name: "Notes", icon: "book", path: "/n" },
    { id: "b", name: "Odd", icon: "no-such-icon", path: "/o" },
  ]),
  activeWorkspaceId: signal<string | null>("a"),
  addWorkspaceFromPicker: vi.fn(async () => {}),
  forgetWorkspaceProfile: vi.fn(async () => {}),
  relinkWorkspaceProfile: vi.fn(async () => true),
  renameWorkspaceProfile: vi.fn(async () => true),
  setWorkspaceProfileIcon: vi.fn(async () => true),
  WorkspaceForgetUnsavedWorkError: class extends Error {},
  WorkspaceRelinkConflictError: class extends Error {},
}));

import { WorkspaceProfilesSettings } from "../settings/WorkspaceProfilesSettings";

function setWorkspace(notes: Record<string, string>) {
  const wikiLinksByPath = new Map<string, ReturnType<typeof parseWikiLinks>>();
  const headingsByPath = new Map<string, ReturnType<typeof scanHeadings>>();
  const pathsByNoteName = new Map<string, string[]>();
  for (const [path, content] of Object.entries(notes)) {
    const links = parseWikiLinks(content);
    if (links.length > 0) wikiLinksByPath.set(path, links);
    const headings = scanHeadings(content);
    if (headings.length > 0) headingsByPath.set(path, headings);
    const name = (path.split("/").pop() ?? path)
      .replace(/\.md$/i, "")
      .toLocaleLowerCase();
    pathsByNoteName.set(name, [...(pathsByNoteName.get(name) ?? []), path]);
  }
  const index: LinkIndex = {
    backlinksByPath: new Map(),
    pathsByNoteName,
    pathsByAlias: new Map(),
    aliasesByPath: new Map(),
    pathsByTag: new Map(),
    tagsByPath: new Map(),
    tasksByPath: new Map(),
    wikiLinksByPath,
    headingsByPath,
  };
  linkIndex.value = index;
}

beforeEach(() => {
  languagePreference.value = "de";
});

afterEach(() => {
  cleanup();
  setWorkspace({});
  confirmRequest.value = null;
  languagePreference.value = "system";
});

describe("German: Cancel and Confirm of the shared prompts", () => {
  it("NamePrompt shows Abbrechen, and Cancel in English", () => {
    const view = render(
      <NamePrompt
        title="x"
        placeholder="p"
        error={null}
        onSubmit={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(view.getByText("Abbrechen")).toBeTruthy();
    expect(view.queryByText("Cancel")).toBeNull();
    cleanup();
    languagePreference.value = "en";
    const english = render(
      <NamePrompt
        title="x"
        placeholder="p"
        error={null}
        onSubmit={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(english.getByText("Cancel")).toBeTruthy();
  });

  it("confirmAction defaults follow the language and a caller label wins", () => {
    void confirmAction({ title: "t", message: "m" });
    expect(confirmRequest.value?.cancelLabel).toBe("Abbrechen");
    expect(confirmRequest.value?.confirmLabel).toBe("Bestätigen");
    void confirmAction({
      title: "t",
      message: "m",
      cancelLabel: "Nein",
      confirmLabel: "Ja",
    });
    expect(confirmRequest.value?.cancelLabel).toBe("Nein");
    expect(confirmRequest.value?.confirmLabel).toBe("Ja");
    languagePreference.value = "en";
    void confirmAction({ title: "t", message: "m" });
    expect(confirmRequest.value?.cancelLabel).toBe("Cancel");
    expect(confirmRequest.value?.confirmLabel).toBe("Confirm");
  });
});

describe("German: shortcut names", () => {
  it("the help dialog lists German descriptions and no English one", () => {
    const view = render(<MarkdownHelpDialog onClose={vi.fn()} />);
    for (const shortcut of KEYBOARD_SHORTCUTS) {
      expect(view.getByText(de[shortcut.descriptionKey])).toBeTruthy();
      expect(view.queryByText(en[shortcut.descriptionKey])).toBeNull();
    }
  });

  it("English descriptions are the ones from before", () => {
    expect(KEYBOARD_SHORTCUTS.map((s) => en[s.descriptionKey])).toEqual([
      "New note",
      "Command palette",
      "Close current tab",
      "Next tab",
      "Previous tab",
      "Save the current note now",
      "Quick Capture",
      "Zoom in or out",
      "Reset zoom",
      "Open Settings",
    ]);
  });
});

describe("German: Link Diagnostics", () => {
  it("translates heading, status, candidates, row label and empty hint", () => {
    setWorkspace({
      "/v/A.md": "[[Missing]]",
      "/v/B.md": "# Same\n# Same\n",
      "/v/C.md": "[[B#Same]] [[B#Nope]]",
    });
    const view = render(<DiagnosticsPanel onOpenFile={vi.fn()} />);
    expect(view.getByText("Link-Diagnose")).toBeTruthy();
    expect(
      view.getByLabelText("Defekter Link: [[Missing]], in A"),
    ).toBeTruthy();
    expect(
      view.getByLabelText("Fehlende Überschrift: [[B#Nope]], in C"),
    ).toBeTruthy();
    expect(
      view.getByText(/Mehrdeutige Überschrift \(2 Kandidaten\)/),
    ).toBeTruthy();
    expect(
      view.queryByText(/Broken link|Missing heading|candidates/),
    ).toBeNull();
  });

  it("translates the empty hint and the open error", async () => {
    setWorkspace({});
    const empty = render(<DiagnosticsPanel onOpenFile={vi.fn()} />);
    expect(
      empty.getByText(
        "In diesem Arbeitsbereich wurden keine defekten oder mehrdeutigen Links gefunden.",
      ),
    ).toBeTruthy();
    cleanup();
    setWorkspace({ "/v/A.md": "[[Missing]]" });
    const view = render(
      <DiagnosticsPanel
        onOpenFile={vi.fn().mockRejectedValue(new Error("x"))}
      />,
    );
    fireEvent.click(view.getByText("[[Missing]]"));
    const alert = await view.findByRole("alert");
    expect(alert.textContent).toBe(
      "„A“ konnte nicht geöffnet werden: Möglicherweise wurde die Notiz verschoben, umbenannt oder gelöscht.",
    );
    expect(alert.textContent).not.toContain("Couldn't");
  });
});

describe("German: workspace icon names", () => {
  it("shows German option text, keeps the ids as values, tolerates an unknown id", () => {
    const view = render(<WorkspaceProfilesSettings />);
    const selects = view.container.querySelectorAll("select");
    expect(selects.length).toBe(2);
    const options = [...selects[0].querySelectorAll("option")];
    expect(options.map((o) => o.value)).toEqual([...WORKSPACE_ICONS]);
    expect(options.map((o) => o.textContent)).toEqual([
      "Ordner",
      "Buch",
      "Journal",
      "Aktentasche",
      "Schule",
      "Code",
      "Zuhause",
      "Archiv",
    ]);
    cleanup();
    languagePreference.value = "en";
    const english = render(<WorkspaceProfilesSettings />);
    expect(
      [
        ...english.container
          .querySelectorAll("select")[0]
          .querySelectorAll("option"),
      ].map((o) => o.textContent),
    ).toEqual([...WORKSPACE_ICONS]);
  });
});

describe("Open with steps", () => {
  const platforms: Platform[] = [
    "windows",
    "macos",
    "linux",
    "ios",
    "android",
    "other",
  ];

  it("the English catalog text equals the contract text, character by character", () => {
    for (const platform of platforms) {
      const contract = defaultHandlerForPlatform(platform);
      for (const step of contract.steps) {
        expect(en[step.targetKey], step.targetKey).toBe(step.target);
        expect(en[step.summaryKey], step.summaryKey).toBe(step.summary);
        expect(de[step.summaryKey], step.summaryKey).not.toBe(step.summary);
      }
    }
  });
});
