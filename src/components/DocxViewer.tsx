import { useEffect, useRef } from "react";
import { renderAsync } from "docx-preview";

type Props = {
  bytes: Uint8Array | null;
  onError?: (error: Error) => void;
};

export default function DocxViewer({ bytes, onError }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !bytes) return;
    let cancelled = false;
    el.innerHTML = "";

    renderAsync(bytes, el, undefined, {
      className: "docx",
      inWrapper: true,
      breakPages: true,
      ignoreLastRenderedPageBreak: false,
    }).catch((err) => {
      if (!cancelled) {
        onError?.(err instanceof Error ? err : new Error("Preview failed"));
      }
    });

    return () => {
      cancelled = true;
    };
  }, [bytes, onError]);

  return (
    <div
      ref={containerRef}
      className="h-[72vh] overflow-auto rounded-xl border border-[#e2e8e4] bg-[#e5e9e6] p-3"
    />
  );
}
