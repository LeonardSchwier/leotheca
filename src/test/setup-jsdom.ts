import { afterEach, beforeAll } from "vitest";

const zeroRect: {
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
  height: number;
  x: number;
  y: number;
  toJSON: () => Record<string, number>;
} = {
  left: 0,
  right: 0,
  top: 0,
  bottom: 0,
  width: 0,
  height: 0,
  x: 0,
  y: 0,
  toJSON: () => ({ left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 }),
};

const emptyClientRectList = (): {
  length: number;
  item: (i: number) => never;
  [Symbol.iterator]: () => Iterator<never>;
} => ({
  length: 0,
  item: () => {
    throw new Error("empty list");
  },
  [Symbol.iterator]: function* () {},
});

interface Stubbable {
  prototype?: {
    getClientRects?: () => {
      length: number;
      item: (i: number) => never;
      [Symbol.iterator]: () => Iterator<never>;
    };
    getBoundingClientRect?: () => {
      left: number;
      right: number;
      top: number;
      bottom: number;
      width: number;
      height: number;
      x: number;
      y: number;
      toJSON: () => Record<string, number>;
    };
  };
}

function globalCtor(name: string): Stubbable | undefined {
  const g = globalThis as unknown as Record<string, unknown>;
  const ctor = g[name];
  if (typeof ctor !== "function") return undefined;
  return ctor as unknown as Stubbable;
}

function installRectStubs(
  proto: NonNullable<Stubbable["prototype"]> | undefined,
): void {
  if (!proto) return;
  if (typeof proto.getClientRects !== "function") {
    proto.getClientRects = emptyClientRectList;
  }
  if (typeof proto.getBoundingClientRect !== "function") {
    proto.getBoundingClientRect = () => zeroRect;
  }
}

beforeAll(() => {
  installRectStubs(globalCtor("Range")?.prototype);

  for (const ctorName of ["Element", "HTMLElement", "Text"]) {
    installRectStubs(globalCtor(ctorName)?.prototype);
  }
});

afterEach(() => {
  const proto = globalCtor("Range")?.prototype;
  if (proto && typeof proto.getClientRects !== "function") {
    proto.getClientRects = emptyClientRectList;
  }
});
