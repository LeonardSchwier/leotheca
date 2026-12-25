const URI_SCHEME = /^[a-z][a-z\d+.-]*:/i;

export interface MarkdownTarget {
  linkedPath: string;
  suffix: string;
  rootRelative: boolean;
}

export interface MarkdownLinkMatch {
  index: number;
  text: string;
  linkPart: string;
  target: string;
}

function decodeLinkPath(path: string): string {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

export function encodeLinkPath(path: string): string {
  return path.replace(/[\s()<>#?%]/g, (character) => {
    if (character === "(") return "%28";
    if (character === ")") return "%29";
    return encodeURIComponent(character);
  });
}

export function joinLinkPath(base: string, relative: string): string {
  const segments = base.split("/");
  for (const segment of relative.split("/")) {
    if (segment === "" || segment === ".") continue;
    if (segment === "..") segments.pop();
    else segments.push(segment);
  }
  return segments.join("/");
}

export function parseMarkdownTarget(target: string): MarkdownTarget | null {
  if (URI_SCHEME.test(target) || target.startsWith("//")) return null;
  const suffixAt = target.search(/[#?]/);
  const pathEnd = suffixAt === -1 ? target.length : suffixAt;
  const linkedPath = decodeLinkPath(target.slice(0, pathEnd));
  if (linkedPath === "") return null;
  return {
    linkedPath,
    suffix: target.slice(pathEnd),
    rootRelative: linkedPath.startsWith("/"),
  };
}

const MARKDOWN_LINK_HEAD = /(!\[[^\]]*\]|\[[^\]]*\])\(([^)\s]+)/g;
const WHITESPACE = /\s/;

function markdownLinkEnd(content: string, from: number): number {
  if (content[from] === ")") return from + 1;
  let quote = from;
  while (quote < content.length && WHITESPACE.test(content[quote])) quote += 1;
  if (quote === from || content[quote] !== '"') return -1;
  const close = content.indexOf('"', quote + 1);
  return close !== -1 && content[close + 1] === ")" ? close + 2 : -1;
}

export function findMarkdownLinks(content: string): MarkdownLinkMatch[] {
  const links: MarkdownLinkMatch[] = [];
  MARKDOWN_LINK_HEAD.lastIndex = 0;
  let head: RegExpExecArray | null;
  while ((head = MARKDOWN_LINK_HEAD.exec(content)) !== null) {
    const end = markdownLinkEnd(content, head.index + head[0].length);
    if (end === -1) {
      MARKDOWN_LINK_HEAD.lastIndex = head.index + 1;
      continue;
    }
    links.push({
      index: head.index,
      text: content.slice(head.index, end),
      linkPart: head[1],
      target: head[2],
    });
    MARKDOWN_LINK_HEAD.lastIndex = end;
  }
  return links;
}

export function localMarkdownTargets(content: string): string[] {
  return findMarkdownLinks(content)
    .map((link) => link.target)
    .filter((target) => parseMarkdownTarget(target) !== null);
}
