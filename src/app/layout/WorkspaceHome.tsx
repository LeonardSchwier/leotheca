import { useMemo, useState } from "preact/hooks";
import { t } from "../../i18n";
import { linkIndex } from "../../linking/store";
import { relativePath } from "../../workspace/fileTreeStore";

export function newestPaths(root: string, times?: ReadonlyMap<string, number>) {
  const paths: string[] = [];
  if (!times) return paths;
  const prefix = root.endsWith("/") ? root : root + "/";
  for (const [path, time] of times) {
    if (!path.startsWith(prefix) || !Number.isFinite(time)) continue;
    let i = paths.length;
    while (i > 0 && (times.get(paths[i - 1]) ?? 0) < time) i--;
    if (i < 5) {
      paths.splice(i, 0, path);
      if (paths.length > 5) paths.pop();
    }
  }
  return paths;
}

export function WorkspaceHome({
  root,
  onOpen,
  onCreate,
}: {
  root: string;
  onOpen: (path: string, name: string) => void | Promise<void>;
  onCreate: () => Promise<boolean>;
}) {
  const index = linkIndex.value;
  const { paths, recent } = useMemo(() => {
    const paths = newestPaths(root, index.mtimeByPath);
    if (paths.length) return { paths, recent: true };
    const prefix = root.endsWith("/") ? root : root + "/";
    for (const path of index.backlinksByPath.keys()) {
      if (path.startsWith(prefix)) paths.push(path);
      if (paths.length === 5) break;
    }
    return { paths, recent: false };
  }, [index, root]);
  const [failedName, setFailedName] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  return (
    <section class="workspace-home">
      <div>
        <h1>{t("home.notes")}</h1>
        <button
          class="home-create"
          disabled={creating}
          onClick={async () => {
            setFailedName(null);
            setCreating(true);
            try {
              await onCreate();
            } finally {
              setCreating(false);
            }
          }}
        >
          <span aria-hidden="true">＋</span>
          {t("sidebar.newNote")}
        </button>
        {paths.length > 0 && (
          <>
            <h2>{t(recent ? "home.recent" : "home.workspace")}</h2>
            <div class="recent-notes">
              {paths.map((path) => {
                const relative = relativePath(root, path);
                const name = relative.slice(relative.lastIndexOf("/") + 1);
                const folder = relative.slice(0, relative.lastIndexOf("/"));
                return (
                  <button
                    key={path}
                    onClick={async () => {
                      setFailedName(null);
                      try {
                        await onOpen(path, name);
                      } catch {
                        setFailedName(name);
                      }
                    }}
                  >
                    <svg
                      width="22"
                      height="22"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="1.6"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M5 4a1 1 0 0 1 1-1h9l4 4v13a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1zM9 10h6M9 14h4" />
                    </svg>
                    <span>
                      <strong>{name.replace(/\.md$/i, "") || name}</strong>
                      {relative.includes("/") && <small>{folder}</small>}
                    </span>
                  </button>
                );
              })}
            </div>
          </>
        )}
        {failedName && (
          <p
            role="alert"
            class="file-tree-open-error"
            style={{ overflowWrap: "anywhere" }}
          >
            {t("sidebar.openFailed", { name: failedName })}
          </p>
        )}
      </div>
    </section>
  );
}
