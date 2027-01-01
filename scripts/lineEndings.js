const ENTRY = /^i\/(\S+)\s+w\/(\S*)\s+attr\/([^\t]*)\t([\s\S]+)$/;

function asksForLf(attr) {
  const tokens = attr.trim().split(/\s+/).filter(Boolean);
  if (tokens.includes("-text")) return false;
  return tokens.some(
    (token) =>
      token === "text" || token.startsWith("text=") || token.startsWith("eol="),
  );
}

export function eolRecords(output) {
  const records = [];
  for (const line of output.split(/\0|\n/)) {
    const match = ENTRY.exec(line);
    if (!match) continue;
    const [, index, worktree, attr, path] = match;
    records.push({ index, worktree, attr: attr.trim(), path });
  }
  return records;
}

export function phantomLineEndingFiles(output) {
  const records = eolRecords(output);
  const firstLine = output.split(/\0|\n/).find((line) => line.trim() !== "");
  if (firstLine !== undefined && records.length === 0) {
    throw new Error(
      `unrecognised \`git ls-files --eol\` output, first line: ${firstLine.slice(0, 80)}`,
    );
  }
  return records
    .filter(
      ({ index, attr }) =>
        (index === "crlf" || index === "mixed") && asksForLf(attr),
    )
    .map(({ path }) => path);
}
