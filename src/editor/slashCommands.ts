import type {
  CompletionContext,
  CompletionResult,
} from "@codemirror/autocomplete";

export interface SlashCommand {
  label: string;
  snippet: string;
  description: string;
}

export const SLASH_COMMANDS: readonly SlashCommand[] = [
  {
    label: "table",
    snippet:
      "| Column 1 | Column 2 | Column 3 |\n| -------- | -------- | -------- |\n|          |          |          |\n|          |          |          |\n|          |          |          |\n",
    description: "Insert a 3-column, 3-row table",
  },
  {
    label: "task",
    snippet: "- [ ] Task\n",
    description: "Insert a task-list item",
  },
  {
    label: "heading",
    snippet: "## Heading\n\n",
    description: "Insert a level-2 heading",
  },
  {
    label: "h1",
    snippet: "# Heading\n\n",
    description: "Insert a level-1 heading",
  },
  {
    label: "h2",
    snippet: "## Heading\n\n",
    description: "Insert a level-2 heading",
  },
  {
    label: "h3",
    snippet: "### Heading\n\n",
    description: "Insert a level-3 heading",
  },
  {
    label: "quote",
    snippet: "> Quoted text\n",
    description: "Insert a blockquote",
  },
  {
    label: "code",
    snippet: "```\n\n```\n",
    description: "Insert a fenced code block",
  },
  {
    label: "link",
    snippet: "[text](url)\n",
    description: "Insert a Markdown link",
  },
  {
    label: "image",
    snippet: "![alt text](image-url)\n",
    description: "Insert an image reference",
  },
  {
    label: "hr",
    snippet: "---\n",
    description: "Insert a horizontal rule",
  },
  {
    label: "wiki",
    snippet: "[[Note]]\n",
    description: "Insert a wikilink",
  },
  {
    label: "callout",
    snippet: "> [!note]\n> Content\n",
    description: "Insert a callout",
  },
  {
    label: "bold",
    snippet: "**bold text**\n",
    description: "Insert a bold text snippet",
  },
  {
    label: "italic",
    snippet: "*italic text*\n",
    description: "Insert an italic text snippet",
  },
];

export function filterCommands(query: string): SlashCommand[] {
  if (!query) return [...SLASH_COMMANDS];
  const q = query.toLowerCase();
  return SLASH_COMMANDS.filter(
    (cmd) =>
      cmd.label.toLowerCase().startsWith(q) ||
      cmd.label.toLowerCase().includes(q) ||
      cmd.description.toLowerCase().includes(q),
  );
}

export const SLASH_TRIGGER = /^\/([a-zA-Z][a-zA-Z0-9-]*)$/;

export function slashCommandCompletions(
  context: CompletionContext,
): CompletionResult | null {
  const pos = Math.min(context.pos, context.state.doc.length);
  const line = context.state.doc.lineAt(pos);
  const textBeforeCursor = line.text.slice(0, context.pos - line.from);

  const match = textBeforeCursor.match(SLASH_TRIGGER);
  if (!match) return null;

  const query = match[1];
  const from = line.from;

  const filtered = filterCommands(query);
  if (filtered.length === 0) return null;

  const options = filtered.map((cmd) => ({
    label: cmd.label,
    apply: cmd.snippet,
    type: "text" as const,
    detail: cmd.description,
    boost: -filtered.indexOf(cmd),
  }));

  return { from, options, filter: false };
}
