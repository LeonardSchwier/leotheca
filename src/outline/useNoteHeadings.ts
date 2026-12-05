import { useEffect, useRef, useState } from "preact/hooks";
import { scanHeadings, type HeadingRecord } from "../markdown/headings";

const SCAN_DEBOUNCE_MS = 75;

export function useNoteHeadings(content: string): HeadingRecord[] {
  const [headings, setHeadings] = useState<HeadingRecord[]>(() =>
    scanHeadings(content),
  );
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const isFirstContentRef = useRef(true);

  useEffect(() => {
    if (isFirstContentRef.current) {
      isFirstContentRef.current = false;
      return;
    }
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(
      () => setHeadings(scanHeadings(content)),
      SCAN_DEBOUNCE_MS,
    );
    return () => clearTimeout(timerRef.current);
  }, [content]);

  return headings;
}
