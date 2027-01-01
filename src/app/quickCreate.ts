export type QuickCreateKind = "note" | "canvas" | "drawing";

export interface QuickCreated {
  path: string;
  name: string;
}

function reason(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export async function createAndOpen(
  kind: QuickCreateKind,
  create: () => Promise<QuickCreated>,
  open: (path: string, name: string) => unknown,
  report: (message: string) => void,
): Promise<boolean> {
  const tell = (message: string): void => {
    try {
      report(message);
    } catch {}
  };

  let created: QuickCreated;
  try {
    created = await create();
  } catch (error) {
    tell(`Couldn't create the new ${kind}: ${reason(error)}`);
    return false;
  }

  try {
    await open(created.path, created.name);
  } catch (error) {
    tell(`Created "${created.name}" but couldn't open it: ${reason(error)}`);
    return false;
  }
  return true;
}
