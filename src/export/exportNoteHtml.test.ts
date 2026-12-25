import { describe, expect, it, vi } from "vitest";
import { buildExportDocument, inlineLocalImages } from "./exportNoteHtml";

const readBinaryFile = vi.hoisted(() => vi.fn());
vi.mock("../workspace/tauriBridgeImpl", () => ({ readBinaryFile }));

function fakeImageResponse(bytes: number[], type = "image/png"): Response {
  return {
    ok: true,
    blob: async () => new Blob([new Uint8Array(bytes)], { type }),
  } as unknown as Response;
}

describe("inlineLocalImages", () => {
  it("replaces a non-data src with a data: URI fetched from that src", async () => {
    const fetchImpl = vi.fn(async (url: RequestInfo | URL) => {
      expect(String(url)).toBe(
        "asset://localhost/workspace/attachments/pic.png",
      );
      return fakeImageResponse([1, 2, 3]);
    });

    const out = await inlineLocalImages(
      '<p><img src="asset://localhost/workspace/attachments/pic.png" alt="pic"></p>',
      { fetchImpl },
    );

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(out).toContain('alt="pic"');
    expect(out).toMatch(/<img[^>]+src="data:image\/png;base64,/);
    expect(out).not.toContain("asset://");
  });

  it("leaves an already-data: image untouched and never fetches it", async () => {
    const fetchImpl = vi.fn();
    const html = '<img src="data:image/png;base64,AAAA">';

    const out = await inlineLocalImages(html, { fetchImpl });

    expect(fetchImpl).not.toHaveBeenCalled();
    expect(out).toContain('src="data:image/png;base64,AAAA"');
  });

  it("leaves the original src in place when the fetch fails, rather than dropping the image or throwing", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error("network-ish failure");
    });

    const out = await inlineLocalImages(
      '<img src="asset://localhost/missing.png">',
      { fetchImpl },
    );

    expect(out).toContain('src="asset://localhost/missing.png"');
  });

  it("leaves the original src in place when the fetch resolves but is not ok", async () => {
    const fetchImpl = vi.fn(
      async () => ({ ok: false, blob: vi.fn() }) as unknown as Response,
    );

    const out = await inlineLocalImages(
      '<img src="asset://localhost/missing.png">',
      { fetchImpl },
    );

    expect(out).toContain('src="asset://localhost/missing.png"');
  });

  it("resolves every image independently, so one failure doesn't block the others", async () => {
    const fetchImpl = vi.fn(async (url: RequestInfo | URL) => {
      if (String(url).includes("bad")) throw new Error("fail");
      return fakeImageResponse([9]);
    });

    const out = await inlineLocalImages(
      '<img src="asset://good1.png"><img src="asset://bad.png"><img src="asset://good2.png">',
      { fetchImpl },
    );

    expect(out).toContain('src="asset://bad.png"');
    expect((out.match(/data:image\/png;base64,/g) ?? []).length).toBe(2);
  });

  it("does not fetch a file:// URL (CSP img-src is not the only defense)", async () => {
    const fetchImpl = vi.fn(async () => fakeImageResponse([1]));
    const out = await inlineLocalImages('<img src="file:///etc/passwd">', {
      fetchImpl,
    });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(out).toContain('src="file:///etc/passwd"');
  });

  it("does not fetch an http:// or https:// URL", async () => {
    const fetchImpl = vi.fn(async () => fakeImageResponse([1]));
    const out = await inlineLocalImages(
      '<img src="https://example.com/evil.png"><img src="http://example.com/evil2.png">',
      { fetchImpl },
    );
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(out).toContain('src="https://example.com/evil.png"');
    expect(out).toContain('src="http://example.com/evil2.png"');
  });

  it("does not fetch a javascript: or vbscript: URL", async () => {
    const fetchImpl = vi.fn(async () => fakeImageResponse([1]));
    const out = await inlineLocalImages(
      '<img src="javascript:alert(1)"><img src="vbscript:msgbox(1)">',
      { fetchImpl },
    );
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(out).toContain('src="javascript:alert(1)"');
    expect(out).toContain('src="vbscript:msgbox(1)"');
  });

  it("still fetches a relative path (no scheme) and an asset:// URL", async () => {
    const fetchImpl = vi.fn(async (url: RequestInfo | URL) => {
      const s = String(url);
      if (s.startsWith("asset://")) return fakeImageResponse([1, 2]);
      if (s === "attachments/pic.png") return fakeImageResponse([3, 4]);
      throw new Error("unexpected url: " + s);
    });
    const out = await inlineLocalImages(
      '<img src="attachments/pic.png"><img src="asset://localhost/x.png">',
      { fetchImpl },
    );
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect((out.match(/data:image\/png;base64,/g) ?? []).length).toBe(2);
  });

  it("returns unchanged HTML when there are no images", async () => {
    const fetchImpl = vi.fn();
    const out = await inlineLocalImages("<p>Just text, no images.</p>", {
      fetchImpl,
    });
    expect(out).toBe("<p>Just text, no images.</p>");
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe("inlineLocalImages — faithful fragment pass-through (regression)", () => {
  function realDeps() {
    const calls: string[] = [];
    const fetchImpl = vi.fn(async (url: RequestInfo | URL) => {
      calls.push(String(url));
      return fakeImageResponse([1, 2, 3]);
    });
    return { deps: { fetchImpl, parser: new DOMParser() }, calls };
  }

  it("does not restructure a table (no image present)", async () => {
    const { deps } = realDeps();
    const html = "<table><tr><td>a</td><td>b</td></tr></table>";
    const out = await inlineLocalImages(html, deps);
    expect(out).toBe(html);
  });

  it("does not restructure a div nested in a paragraph (no image present)", async () => {
    const { deps } = realDeps();
    const html = "<p>hello<div>world</div></p>";
    const out = await inlineLocalImages(html, deps);
    expect(out).toBe(html);
  });

  it("does not repair unclosed tags (no image present)", async () => {
    const { deps } = realDeps();
    const html = "<p><strong>bold</p>";
    const out = await inlineLocalImages(html, deps);
    expect(out).toBe(html);
  });

  it("still inlines images while leaving the surrounding fragment byte-for-byte", async () => {
    const { deps } = realDeps();
    const html =
      '<table><tr><td><img src="asset://image/1"></td></tr></table><p>after</p>';
    const out = await inlineLocalImages(html, deps);
    expect(out).toBe(
      '<table><tr><td><img src="data:image/png;base64,AQID"></td></tr></table><p>after</p>',
    );
  });

  it("inlines a single image and leaves all other attributes and tags untouched", async () => {
    const { deps } = realDeps();
    const html = '<img src="asset://image/2" alt="x" class="y">';
    const out = await inlineLocalImages(html, deps);
    expect(out).toBe(
      '<img src="data:image/png;base64,AQID" alt="x" class="y">',
    );
  });

  it("keeps data: src untouched and does not mutate surrounding markup", async () => {
    const { deps, calls } = realDeps();
    const html = '<p>text <img src="data:image/png;base64,AQID"></p>';
    const out = await inlineLocalImages(html, deps);
    expect(out).toBe(html);
    expect(calls).toHaveLength(0);
  });

  it("does not corrupt another attribute whose value contains the substring 'src='", async () => {
    const { deps } = realDeps();
    const html = '<img alt="use src= for details" src="asset://image/9">';
    const out = await inlineLocalImages(html, deps);
    expect(out).toBe(
      '<img alt="use src= for details" src="data:image/png;base64,AQID">',
    );
  });

  it("inlines an image even when a preceding attribute value contains a literal '>'", async () => {
    const { deps } = realDeps();
    const html = '<img alt="a > b" src="asset://image/20">';
    const out = await inlineLocalImages(html, deps);
    expect(out).toBe('<img alt="a > b" src="data:image/png;base64,AQID">');
  });

  it("preserves single-quoted src values when inlining", async () => {
    const { deps } = realDeps();
    const html = "<img src='asset://image/10' alt='x'>";
    const out = await inlineLocalImages(html, deps);
    expect(out).toBe("<img src='data:image/png;base64,AQID' alt='x'>");
  });

  it("replaces only the src attribute, not an earlier attribute that shares the same value as src", async () => {
    const { deps } = realDeps();
    const html = '<img alt="asset://image/same" src="asset://image/same">';
    const out = await inlineLocalImages(html, deps);
    expect(out).toContain('alt="asset://image/same"');
    expect(out).toMatch(/src="data:image\/png;base64,/);
    expect(out).not.toContain('alt="data:image');
  });

  it("inlines even when an earlier attribute's value contains 'src' followed by a quote", async () => {
    const { deps } = realDeps();
    const html = '<img alt=\'see src="example" docs\' src="asset://image/11">';
    const out = await inlineLocalImages(html, deps);
    expect(out).toBe(
      '<img alt=\'see src="example" docs\' src="data:image/png;base64,AQID">',
    );
  });

  it("does not replace a src whose value is a data: URI that was never fetched", async () => {
    const { deps, calls } = realDeps();
    const html =
      '<img src="data:image/png;base64,AAAA"><img src="asset://image/12">';
    const out = await inlineLocalImages(html, deps);
    expect(out).toBe(
      '<img src="data:image/png;base64,AAAA"><img src="data:image/png;base64,AQID">',
    );
    expect(calls).toEqual(["asset://image/12"]);
  });
});

describe("inlineLocalImages: workspace files", () => {
  it.each([
    ["asset://localhost/", "/home/me/My notes", "/home/me/My notes/ü.png"],
    ["http://asset.localhost/", "C:\\notes", "C:\\notes/ü.png"],
  ])(
    "reads an image behind %s without a page request",
    async (base, workspaceRoot, path) => {
      const pageFetch = vi.spyOn(globalThis, "fetch");
      readBinaryFile.mockReset().mockResolvedValue(new Uint8Array([1, 2, 3]));

      const out = await inlineLocalImages(
        `<img src="${base}${encodeURIComponent(path)}">`,
        { workspaceRoot },
      );

      expect(readBinaryFile).toHaveBeenCalledWith(path);
      expect(out).toBe('<img src="data:image/png;base64,AQID">');
      expect(pageFetch).not.toHaveBeenCalled();
      pageFetch.mockRestore();
    },
  );

  it("keeps the address of an image that cannot be read", async () => {
    readBinaryFile.mockReset().mockRejectedValue(new Error("gone"));
    const html = '<img src="asset://localhost/%2Fv%2Fa.svg">';
    expect(await inlineLocalImages(html, { workspaceRoot: "/v" })).toBe(html);
    expect(readBinaryFile).toHaveBeenCalled();
  });

  it.each([
    "/v/.env",
    "/v/.git/a.png",
    "/v/key.txt",
    "/v2/a.png",
    "/v/../a.png",
  ])("never embeds %s", async (path) => {
    readBinaryFile.mockReset();
    const html = `<img src="asset://localhost/${encodeURIComponent(path)}">`;
    expect(await inlineLocalImages(html, { workspaceRoot: "/v" })).toBe(html);
    expect(readBinaryFile).not.toHaveBeenCalled();
  });
});

describe("buildExportDocument", () => {
  it("produces the same standalone document shape printNote's builder does", () => {
    const doc = buildExportDocument("My Note", "<p>hello</p>");
    expect(doc).toContain("<!DOCTYPE html>");
    expect(doc).toContain("<title>My Note</title>");
    expect(doc).toContain("<p>hello</p>");
  });
});

describe("inlineLocalImages: tag scanning", () => {
  const png = () => fakeImageResponse([1]);

  it("finds an img tag with an angle bracket inside a quoted attribute", async () => {
    const fetchImpl = vi.fn(async () => png());
    const out = await inlineLocalImages(
      '<img alt="a > b" src="asset://x/pic.png">',
      { fetchImpl },
    );
    expect(out).toMatch(/src="data:image\/png;base64,/);
    expect(out).toContain('alt="a > b"');
  });

  it("matches the tag name in any case and not a longer tag name", async () => {
    const fetchImpl = vi.fn(async () => png());
    const out = await inlineLocalImages(
      '<IMG SRC="asset://x/a.png"><imgx src="asset://x/b.png">',
      { fetchImpl },
    );
    expect(out).toMatch(/<IMG SRC="data:image\/png/);
    expect(out).toContain('<imgx src="asset://x/b.png">');
  });

  it("rewrites every tag and leaves text between them alone", async () => {
    const fetchImpl = vi.fn(async () => png());
    const out = await inlineLocalImages(
      "<p>one</p><img src='asset://x/a.png'>two<img src=\"asset://x/a.png\">",
      { fetchImpl },
    );
    expect(out.match(/data:image\/png/g)).toHaveLength(2);
    expect(out).toContain("<p>one</p>");
    expect(out).toContain("two");
  });

  it("leaves a document with an unterminated tag unchanged after that point and does not hang", async () => {
    const fetchImpl = vi.fn(async () => png());
    const started = performance.now();
    const head = '<img src="asset://x/a.png">';
    const broken = `${"<img ".repeat(20000)}"`;
    const out = await inlineLocalImages(head + broken, { fetchImpl });
    expect(out.startsWith('<img src="data:image/png')).toBe(true);
    expect(out.endsWith(broken)).toBe(true);
    expect(performance.now() - started).toBeLessThan(5000);
  });
});
