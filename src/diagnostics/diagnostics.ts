import type { LinkIndex } from "../linking/store";
import { resolveWikiLinkTarget } from "../linking/wikiResolver";
import type { WikiLinkRecord } from "../linking/wikiSyntax";
import type { HeadingRecord } from "../markdown/headings";

export type LinkDiagnosisStatus =
  "resolved" | "broken" | "missing-heading" | "ambiguous-heading";

export interface LinkDiagnosis {
  status: LinkDiagnosisStatus;
  notePath?: string;
  candidateHeadings?: HeadingRecord[];
}

export function classifyWikiLink(
  record: WikiLinkRecord,
  sourcePath: string,
  index: LinkIndex,
): LinkDiagnosis {
  if (record.parseStatus === "malformed") return { status: "broken" };

  const preliminary = resolveWikiLinkTarget(record, {
    currentNotePath: sourcePath,
  });
  if (
    preliminary.status === "missing-note" ||
    preliminary.status === "malformed"
  ) {
    return { status: "broken" };
  }

  if (!record.fragment || record.fragment.kind === "block") {
    return { status: "resolved", notePath: preliminary.notePath };
  }

  const targetHeadings = preliminary.notePath
    ? (index.headingsByPath?.get(preliminary.notePath) ?? [])
    : [];
  const final = resolveWikiLinkTarget(record, {
    currentNotePath: sourcePath,
    targetHeadings,
  });

  if (final.status === "resolved")
    return { status: "resolved", notePath: final.notePath };
  if (final.status === "missing-fragment") {
    return { status: "missing-heading", notePath: final.notePath };
  }
  if (final.status === "ambiguous-fragment") {
    return {
      status: "ambiguous-heading",
      notePath: final.notePath,
      candidateHeadings: final.candidateHeadings,
    };
  }
  return { status: "broken" };
}

export interface WorkspaceLinkDiagnostic {
  id: string;
  sourcePath: string;
  status: Exclude<LinkDiagnosisStatus, "resolved">;
  linkText: string;
  sourceFrom: number;
  sourceTo: number;
  targetNotePath?: string;
  candidateHeadings?: HeadingRecord[];
}

export function computeWorkspaceLinkDiagnostics(
  index: LinkIndex,
): WorkspaceLinkDiagnostic[] {
  const diagnostics: WorkspaceLinkDiagnostic[] = [];
  const wikiLinksByPath =
    index.wikiLinksByPath ?? new Map<string, WikiLinkRecord[]>();
  for (const [sourcePath, records] of wikiLinksByPath) {
    for (const record of records) {
      const diagnosis = classifyWikiLink(record, sourcePath, index);
      if (diagnosis.status === "resolved") continue;
      diagnostics.push({
        id: `${sourcePath}#${record.sourceFrom}`,
        sourcePath,
        status: diagnosis.status,
        linkText: record.raw,
        sourceFrom: record.sourceFrom,
        sourceTo: record.sourceTo,
        targetNotePath: diagnosis.notePath,
        candidateHeadings: diagnosis.candidateHeadings,
      });
    }
  }
  return diagnostics.sort(
    (a, b) =>
      a.sourcePath.localeCompare(b.sourcePath) || a.sourceFrom - b.sourceFrom,
  );
}
