export const en = {
  "welcome.title": "Welcome to Leotheca",
  "welcome.chooseFolderHint":
    "Choose a folder on disk to use as your root workspace. You can change it later from Settings.",
  "welcome.chooseFolder": "Choose Folder",
  "welcome.addWorkspace": "Add workspace",
  "welcome.openingPicker": "Opening folder picker…",
  "welcome.couldNotOpenFolder":
    "Could not open that folder. Try again or choose another folder.",
  "welcome.relinkFailed": "Could not relink workspace. Try again.",
  "welcome.relinkConflict":
    'This folder is already used by workspace "{name}".',
  "welcome.failedTitle": 'Couldn\'t open "{name}"',
  "welcome.failedBody":
    "This workspace's folder may have moved, or access may have been revoked.",
  "welcome.retry": "Retry",
  "welcome.retrying": "Retrying…",
  "welcome.relink": "Relink folder",
  "welcome.relinking": "Relinking…",
  "welcome.openWorkspace": "Open a workspace",
  "welcome.orOpenDifferent": "Or open a different workspace",
  "welcome.recentWorkspaces": "Recent workspaces",
  "settings.language.label": "Language",
  "settings.language.followSystem": "Follow System",
  "rename.linksNotRestored":
    "The rename failed ({error}) and the links in these notes could not be restored: {notes}",
  "rename.storedPathsNotMoved":
    "Renamed, but the stored paths in {files} could not be updated. The files were not changed.",
  "editor.imageNotInserted":
    "The image was saved, but it could not be inserted into {note}.",
  "sidebar.newNote": "New note",
  "sidebar.newFolder": "New folder",
  "sidebar.toggleSortOrder": "Toggle sort order",
  "sidebar.sortNameAsc": "Sort: name A→Z (click for Z→A)",
  "sidebar.sortNameDesc": "Sort: name Z→A (click for newest first)",
  "sidebar.sortNewest": "Sort: newest first (click for A→Z)",
  "sidebar.expandAll": "Expand all",
  "sidebar.expandingAll": "Expanding all directories...",
  "sidebar.searchPlaceholder": "Search notes...",
  "sidebar.searchHelp":
    "tag:name and path:name filter, a leading - negates any term",
  "sidebar.clearSearch": "Clear search",
  "sidebar.toggleSearchSort": "Toggle search sort mode",
  "sidebar.searchSortRelevance": "Sort: relevance (click for name)",
  "sidebar.searchSortName": "Sort: name A→Z (click for modified)",
  "sidebar.searchSortNewest": "Sort: newest first (click for relevance)",
  "sidebar.searching": "Searching notes…",
  "sidebar.noMatches": "No matches.",
  "sidebar.openFailed":
    'Couldn\'t open "{name}": it may have been moved, renamed, or deleted.',
  "sidebar.deletePermanentlyTitle": "Delete permanently",
  "sidebar.deletePermanentlyMessage":
    'Permanently delete "{name}"? This cannot be undone.',
  "sidebar.delete": "Delete",
  "sidebar.cancel": "Cancel",
  "sidebar.create": "Create",
  "sidebar.rename": "Rename",
  "sidebar.noteNamePlaceholder": "note-name",
  "sidebar.folderNamePlaceholder": "folder-name",
  "tabs.pinned": "Pinned",
  "tabs.pinnedLabel": "{name} is pinned",
  "tabs.close": "Close {name}",
  "tabs.rename": "Rename",
  "tabs.moveLeft": "Move left",
  "tabs.moveRight": "Move right",
  "tabs.pin": "Pin",
  "tabs.unpin": "Unpin",
  "tabs.unpinAndClose": "Unpin and close",
  "tabs.closeTab": "Close",
  "tabs.closeOthers": "Close Others",
  "tabs.closeAllUnpinned": "Close All Unpinned",
  "settings.title": "Settings",
  "settings.saving": "Saving…",
  "settings.close": "Close settings",
  "settings.search.label": "Search settings",
  "settings.search.placeholder": "Search settings…",
  "settings.search.noMatches": 'No settings match "{query}".',
  "settings.nav.label": "Settings categories",
  "settings.back": "← Back",
  "settings.category.general": "General",
  "settings.category.profiles": "Workspace Profiles",
  "settings.category.features": "Features",
  "settings.category.appearance": "Appearance",
  "settings.category.shortcuts": "Shortcuts",
  "settings.category.health": "Health",
  "settings.category.about": "About",
  "settings.section.features": "Feature selection",
  "settings.section.shortcuts": "Keyboard shortcuts",
  "settings.option.on": "On",
  "settings.option.off": "Off",
  "settings.export.failed": "Couldn't export settings: {error}",
  "settings.rootFolder.label": "Root folder",
  "settings.rootFolder.notSet": "Not set",
  "settings.rootFolder.opening": "Opening folder picker…",
  "settings.rootFolder.change": "Change Folder",
  "settings.externalFileOpen.label":
    "Open Markdown files from outside your workspace",
  "settings.externalFileOpen.hint":
    'Register Leotheca as an "Open with" option for .md files in your file manager',
  "settings.externalFileOpen.search":
    "Register Leotheca as an Open with option for .md files from your file manager",
  "settings.defaultHandler.label":
    "Make Leotheca the default app for .md files",
  "settings.defaultHandler.settable":
    "Leotheca is already registered as an Open-with editor for .md files on this OS. Set it as the default using the steps for your platform.",
  "settings.defaultHandler.notSettable":
    "This OS has no per-file-type default app: pick Leotheca each time you open a .md file.",
  "settings.saveError.retry": "Retry",
  "settings.corrupted.label": "Settings file had invalid data",
  "settings.corrupted.hint":
    "Some values in this workspace's settings.json could not be read as written, so defaults are being used for those instead. The original file is left untouched until you rewrite it here.",
  "settings.corrupted.rewrite": "Rewrite settings file",
  "settings.globalCorrupted.label": "App configuration had invalid data",
  "settings.globalCorrupted.hint":
    "Some saved app settings or workspace profiles could not be read as written. The original configuration is left untouched until you rewrite it here.",
  "settings.globalCorrupted.rewrite": "Rewrite app configuration",
  "settings.accentColor.label": "Accent color",
  "settings.accentColor.hint":
    "Changes highlights without replacing the light or dark palette",
  "settings.accentColor.warm": "Fog",
  "settings.accentColor.ocean": "Ocean",
  "settings.accentColor.forest": "Forest",
  "settings.accentColor.plum": "Plum",
  "settings.snippetDefinitions.label": "Snippet definitions",
  "settings.snippetDefinitions.hint":
    "One per line: trigger, a tab, then replacement text",
  "settings.deleteBehavior.label": "Delete behavior",
  "settings.deleteBehavior.hint": "Where deleted notes and folders go",
  "settings.deleteBehavior.projectTrash": "Project Trash",
  "settings.deleteBehavior.permanent": "Permanent",
  "settings.frontmatterAliases.label": "Frontmatter aliases",
  "settings.frontmatterAliases.hint":
    "Resolve [[wikilinks]], autocomplete, and backlinks by a note's aliases: frontmatter field too, not just its file name",
  "settings.headingLinks.label": "Heading links",
  "settings.headingLinks.hint":
    "Resolve [[Note#Heading]] and [[#Heading]] links to a specific heading, with Preview click navigation to it. Off, [[wikilinks]] parse exactly as before this feature existed",
  "settings.markdownImport.label": "Markdown vault import",
  "settings.markdownImport.hint":
    "Offer the Import Markdown vault command, which copies a chosen folder of notes into this workspace without changing the source. Desktop only",
  "settings.markdownImport.search":
    "Offer the Import Markdown vault command, which copies a chosen folder of notes into this workspace without changing the source",
  "settings.mathRendering.label": "Math rendering",
  "settings.mathRendering.hint":
    "Render $inline$ and $$block$$ LaTeX math in Preview, via KaTeX",
  "settings.mermaid.label": "Mermaid diagrams",
  "settings.mermaid.hint":
    "Render ```mermaid``` code blocks as diagrams in Preview",
  "settings.pasteImages.label": "Paste images as attachments",
  "settings.pasteImages.hint":
    "Pasting or dropping an image into a note saves it as a file and inserts a link to it",
  "settings.attachmentsFolder.label": "Attachments folder",
  "settings.attachmentsFolder.hint":
    "Where a pasted/dropped image is saved; empty means next to the note that embeds it",
  "settings.attachmentsFolder.placeholder": "next to the note",
  "settings.captureInboxFolder.label": "Capture inbox folder",
  "settings.captureInboxFolder.hint":
    "Where quick capture notes are saved, relative to the workspace root",
  "settings.captureInboxFolder.placeholder": "Inbox folder",
  "settings.captureInboxNote.label": "Capture inbox note",
  "settings.captureInboxNote.hint":
    "Path to the inbox note for append mode, relative to the workspace root",
  "settings.captureInboxNote.placeholder": "Inbox note path",
  "settings.captureDatePattern.label": "Capture date pattern",
  "settings.captureDatePattern.hint":
    "Date-pattern destination for new captures (e.g. Daily/YYYY-MM-DD.md)",
  "settings.captureDatePattern.search":
    'Date-pattern destination for new captures (e.g., "Daily/{{date:YYYY-MM-DD}}.md")',
  "settings.captureDatePattern.placeholder": "e.g. Daily/YYYY-MM-DD.md",
  "settings.customCss.label": "Custom CSS",
  "settings.customCss.hint":
    "Enable and point to a CSS file inside the workspace to override the app's styles (e.g. .leotheca/custom.css)",
  "settings.customCss.enabled": "Enabled",
  "settings.customCss.disabled": "Disabled",
  "settings.customCssPath.label": "Custom CSS file path",
  "settings.customCssPath.hint":
    "Path to the CSS file, relative to the workspace root",
  "settings.frontmatterProperties.label": "Frontmatter properties panel",
  "settings.frontmatterProperties.hint":
    "Show a note's frontmatter fields above the editor as editable rows",
  "settings.spellcheck.label": "Spellchecking",
  "settings.spellcheck.hint":
    "Flag misspelled words in the editor using a local Hunspell dictionary ({files}); off by default, no network access ever",
  "settings.spellcheck.search":
    "Flag misspelled words in the editor using a local dictionary; off by default",
  "settings.templatesFolder.label": "Templates folder",
  "settings.templatesFolder.hint":
    "Where template notes live, relative to the workspace root",
  "settings.templatesFolder.placeholder": "Templates",
  "settings.accentThemes.label": "Accent themes",
  "settings.accentThemes.hint": "Use this workspace's restrained accent color",
  "settings.snippets.label": "Editor snippets",
  "settings.snippets.hint":
    "Type ;trigger then Tab to expand a local writing shortcut",
  "settings.canvas.label": "Canvas",
  "settings.canvas.hint": "Allow creation and viewing of local canvas files",
  "settings.tags.label": "Tags",
  "settings.tags.hint":
    "Recognize #tag syntax and a note's tags: frontmatter field in the Tags panel",
  "settings.templates.label": "Templates",
  "settings.templates.hint":
    'Offer a "New note from template" command that starts a note from a file in the templates folder',
  "settings.collections.label": "Collections",
  "settings.collections.hint":
    "Group notes by a saved search or a manual list, in their own panel. Off by default",
  "settings.collections.search":
    "Group notes by a saved search or a manual list, off by default",
  "settings.profiles.search":
    "Rename, identify, add, and forget known workspaces without deleting their files",
  "settings.theme.label": "Theme",
  "settings.theme.followSystem": "Follow System",
  "settings.theme.light": "Light",
  "settings.theme.dark": "Dark",
  "settings.fontSize.label": "Font size",
  "settings.readingFont.label": "Reading font",
  "settings.readingFont.hint":
    "Applies to rendered Markdown preview text only; source editing and code always stay monospaced",
  "settings.readingFont.search": "Font used for rendered Markdown preview text",
  "settings.readingFont.sans": "Sans",
  "settings.readingFont.serif": "Serif",
  "settings.readingFont.mono": "Mono",
  "settings.zoom.label": "Zoom",
  "settings.zoom.hint":
    "Scales the whole app; use Ctrl+Plus, Ctrl+Minus, or Ctrl+0",
  "settings.viewMode.label": "Default view mode",
  "settings.viewMode.hint": "Applied when this workspace is opened",
  "settings.viewMode.source": "Source",
  "settings.viewMode.split": "Split",
  "settings.viewMode.preview": "Preview",
  "settings.rtl.label": "RTL workspace layout",
  "settings.rtl.hint":
    "Mirror sidebar position, toolbar and tab order for right-to-left workflows",
  "settings.rtl.search": "Mirror sidebar position, toolbar and tab order",
  "settings.health.searchDiagnostics": "Link Diagnostics",
  "settings.health.searchBrokenLinks": "broken or ambiguous links",
  "settings.version.label": "Version",
  "settings.license.label": "License",
  "settings.license.view": "View License",
  "settings.license.close": "Close license viewer",
  "settings.export.label": "Export settings",
  "settings.export.asJson": "Export as JSON",
  "profiles.title": "Workspace profiles",
  "profiles.hint":
    "Rename and identify known workspaces. Forgetting a profile never deletes its files.",
  "profiles.current": "{name} (current)",
  "profiles.rename": "Rename",
  "profiles.relink": "Relink",
  "profiles.iconFor": "Icon for {name}",
  "profiles.forget": "Forget",
  "profiles.add": "Add workspace",
  "profiles.namePrompt": "Workspace profile name",
  "profiles.invalidName":
    "Use a name from 1 to 80 characters with no line breaks.",
  "profiles.renameFailed": "Could not rename workspace profile. Try again.",
  "profiles.updateFailed": "Could not update workspace profile. Try again.",
  "profiles.relinkFailed": "Could not relink workspace. Try again.",
  "profiles.addFailed": "Could not add workspace. Try again.",
  "vault.title": "Workspace statistics",
  "vault.loading": "Loading workspace statistics...",
  "vault.loadFailed": "Could not load workspace statistics: {error}",
  "vault.folders": "Folders",
  "vault.notes": "Notes",
  "vault.images": "Images",
  "vault.averageLines": "Average lines per note",
  "vault.oldest": "Oldest note",
  "vault.newest": "Newest note",
  "vault.noNotes": "No notes yet",
  "vault.notAvailable": "Not available on this platform",
  "common.cancel": "Cancel",
  "automation.confirmTitle": "Allow this link?",
  "automation.allow": "Allow",
  "automation.newNote":
    "A link from outside the app wants to create a new note with this text: {text}",
  "automation.readNote":
    'A link from outside the app wants to copy the content of "{name}" to the clipboard.',
  "automation.insertHeading":
    'A link from outside the app wants to add text to "{path}" under the heading "{heading}": {text}',
  "automation.insertFailed":
    'Could not add the text under the heading "{heading}".',
  "capture.attachmentsFailed": "These attachments were not saved: {names}",
  "common.confirm": "Confirm",
  "unsaved.title": "Close without saving?",
  "unsaved.message":
    "Not saved yet: {names}. If you close now, these changes are lost.",
  "unsaved.close": "Close without saving",
  "unsaved.keepOpen": "Keep open",
  "preview.linkNotOpened": "The system could not open this link.",
  "shortcut.newNote": "New note",
  "shortcut.commandPalette": "Command palette",
  "shortcut.closeTab": "Close current tab",
  "shortcut.nextTab": "Next tab",
  "shortcut.previousTab": "Previous tab",
  "shortcut.save": "Save the current note now",
  "shortcut.quickCapture": "Quick Capture",
  "shortcut.zoom": "Zoom in or out",
  "shortcut.resetZoom": "Reset zoom",
  "shortcut.openSettings": "Open Settings",
  "diagnostics.heading": "Link Diagnostics",
  "diagnostics.listLabel": "Link diagnostics",
  "diagnostics.empty": "No broken or ambiguous links found in this workspace.",
  "diagnostics.status.broken": "Broken link",
  "diagnostics.status.missingHeading": "Missing heading",
  "diagnostics.status.ambiguousHeading": "Ambiguous heading",
  "diagnostics.candidates": "({count} candidates)",
  "diagnostics.rowLabel": "{status}: {link}, in {note}",
  "profiles.icon.folder": "folder",
  "profiles.icon.book": "book",
  "profiles.icon.journal": "journal",
  "profiles.icon.briefcase": "briefcase",
  "profiles.icon.school": "school",
  "profiles.icon.code": "code",
  "profiles.icon.home": "home",
  "profiles.icon.archive": "archive",
  "openWith.windows.0.target":
    "Settings > Apps > Choose default apps by file type",
  "openWith.windows.0.summary":
    "Find the `.md` row, click it, and select Leotheca as the handler.",
  "openWith.windows.1.target": "Any .md file in File Explorer",
  "openWith.windows.1.summary":
    'Right-click → Open with → Choose another app → Leotheca → check "Always use this app to open .md files".',
  "openWith.macos.0.target": "Any .md file in Finder",
  "openWith.macos.0.summary":
    'Right-click → Get Info → Open with → choose Leotheca → click "Change All…".',
  "openWith.macos.1.target": "Leotheca in Finder (Applications)",
  "openWith.macos.1.summary":
    "Confirm Leotheca is the selected handler and restart Leotheca if the change does not take effect immediately.",
  "openWith.linux.0.target": "File manager (GNOME Files / Nautilus)",
  "openWith.linux.0.summary":
    'Right-click a `.md` file → Open With → Leotheca → tick "Use as default for "markdown document" files".',
  "openWith.linux.1.target": "KDE Dolphin",
  "openWith.linux.1.summary":
    'Right-click a `.md` file → Properties → Open With → Leotheca → "Set as Default".',
  "openWith.linux.2.target": "xdg-mime (terminal)",
  "openWith.linux.2.summary":
    "Run `xdg-mime default <leotheca>.desktop text/markdown`.",
  "openWith.ios.0.target": "Files app",
  "openWith.ios.0.summary":
    "Tap a `.md` file → Share → Open in Leotheca. iOS has no per-file-type default handler; it always shows the share sheet.",
  "openWith.android.0.target": "File manager",
  "openWith.android.0.summary":
    'Tap a `.md` file → Open with → Leotheca → tap "Always".',
  "openWith.other.0.target": "OS file manager",
  "openWith.other.0.summary":
    'Find the `.md` file\'s context menu or the OS "Open with" / default-apps settings and select Leotheca.',
} as const satisfies Record<string, string>;

export type MessageKey = keyof typeof en;
