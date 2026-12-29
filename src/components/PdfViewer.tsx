import { useEffect, useRef, useState } from "react";
import type {
  PDFDocumentLoadingTask,
  PDFDocumentProxy,
  RenderTask,
} from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import "./PdfViewer.css";

type PdfJsModule = typeof import("pdfjs-dist");
type PdfTextLayer = InstanceType<PdfJsModule["TextLayer"]>;

type Props = {
  bytes: Uint8Array | null;
  heightClassName?: string;
};

export default function PdfViewer({
  bytes,
  heightClassName = "h-[72vh] min-h-[360px] max-h-[900px]",
}: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const pageRefs = useRef<Array<HTMLDivElement | null>>([]);
  const [pdfjs, setPdfjs] = useState<PdfJsModule | null>(null);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [width, setWidth] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [currentPage, setCurrentPage] = useState(1);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const updateWidth = () => setWidth(Math.max(0, container.clientWidth - 32));
    updateWidth();
    const observer = new ResizeObserver(updateWidth);
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!bytes) {
      setPdfjs(null);
      setPdf(null);
      setError(null);
      return;
    }

    let cancelled = false;
    let loadingTask: PDFDocumentLoadingTask | null = null;
    setPdfjs(null);
    setPdf(null);
    setError(null);
    setZoom(1);
    setCurrentPage(1);
    pageRefs.current = [];

    void import("pdfjs-dist")
      .then((pdfjsModule) => {
        if (cancelled) return null;
        pdfjsModule.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
        loadingTask = pdfjsModule.getDocument({ data: bytes.slice() });
        return loadingTask.promise.then((document) => ({
          document,
          pdfjsModule,
        }));
      })
      .then((loaded) => {
        if (loaded && !cancelled) {
          setPdfjs(loaded.pdfjsModule);
          setPdf(loaded.document);
        }
      })
      .catch((reason: unknown) => {
        if (!cancelled) {
          setError(
            reason instanceof Error
              ? reason.message
              : "Unable to load the PDF preview.",
          );
        }
      });

    return () => {
      cancelled = true;
      if (loadingTask) void loadingTask.destroy();
    };
  }, [bytes]);

  useEffect(() => {
    const container = containerRef.current;
    if (!pdf || !container) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const mostVisible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        const pageNumber = Number(
          (mostVisible?.target as HTMLElement | undefined)?.dataset.pageNumber,
        );
        if (pageNumber) setCurrentPage(pageNumber);
      },
      { root: container, threshold: [0.25, 0.5, 0.75, 1] },
    );

    pageRefs.current.forEach((page) => {
      if (page) observer.observe(page);
    });
    return () => observer.disconnect();
  }, [pdf, width, zoom]);

  const goToPage = (pageNumber: number) => {
    if (!pdf) return;
    const target = Math.max(1, Math.min(pdf.numPages, pageNumber));
    const page = pageRefs.current[target - 1];
    const container = containerRef.current;
    if (!page || !container) return;

    setCurrentPage(target);
    container.scrollTo({
      top: page.offsetTop - container.offsetTop,
      behavior: "smooth",
    });
  };

  const openPdf = () => {
    if (!bytes) return;
    const url = URL.createObjectURL(
      new Blob([bytes as BlobPart], { type: "application/pdf" }),
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.target = "_blank";
    anchor.rel = "noopener";
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 5 * 60 * 1000);
  };

  const downloadPdf = () => {
    if (!bytes) return;
    const url = URL.createObjectURL(
      new Blob([bytes as BlobPart], { type: "application/pdf" }),
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "document-preview.pdf";
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div
      className={`${heightClassName} flex w-full min-w-0 flex-col overflow-hidden rounded-xl border border-[#e2e8e4] bg-[#e5e9e6]`}
    >
      <div
        role="toolbar"
        aria-label="PDF preview controls"
        className="flex h-8 shrink-0 flex-nowrap items-center gap-0 overflow-hidden border-b border-[#454545] bg-[#343434] px-1 text-[9px] text-white"
      >
        <button
          type="button"
          aria-label="Previous page"
          title="Previous page"
          disabled={!pdf || currentPage <= 1}
          onClick={() => goToPage(currentPage - 1)}
          className="h-5 w-5 shrink-0 rounded hover:bg-white/15 disabled:opacity-40"
        >
          ‹
        </button>
        <span className="min-w-[26px] shrink-0 text-center">
          {pdf ? `${currentPage}/${pdf.numPages}` : "—/—"}
        </span>
        <button
          type="button"
          aria-label="Next page"
          title="Next page"
          disabled={!pdf || currentPage >= pdf.numPages}
          onClick={() => goToPage(currentPage + 1)}
          className="h-5 w-5 shrink-0 rounded hover:bg-white/15 disabled:opacity-40"
        >
          ›
        </button>
        <span className="mx-0.5 h-4 shrink-0 border-l border-white/20" />
        <button
          type="button"
          aria-label="Zoom out"
          title="Zoom out"
          disabled={!pdf || zoom <= 0.5}
          onClick={() => setZoom((value) => Math.max(0.5, value - 0.1))}
          className="h-5 w-5 shrink-0 rounded hover:bg-white/15 disabled:opacity-40"
        >
          −
        </button>
        <span className="min-w-[26px] shrink-0 text-center">
          {Math.round(zoom * 100)}%
        </span>
        <button
          type="button"
          aria-label="Zoom in"
          title="Zoom in"
          disabled={!pdf || zoom >= 3}
          onClick={() => setZoom((value) => Math.min(3, value + 0.1))}
          className="h-5 w-5 shrink-0 rounded hover:bg-white/15 disabled:opacity-40"
        >
          +
        </button>
        <button
          type="button"
          aria-label="Fit width"
          title="Fit width"
          disabled={!pdf || zoom === 1}
          onClick={() => setZoom(1)}
          className="h-5 shrink-0 rounded px-1 hover:bg-white/15 disabled:opacity-40"
        >
          Fit
        </button>
        <span className="min-w-0 flex-1" />
        <button
          type="button"
          aria-label="Open PDF"
          title="Open PDF"
          disabled={!bytes}
          onClick={openPdf}
          className="h-5 w-5 shrink-0 rounded hover:bg-white/15 disabled:opacity-40"
        >
          ↗
        </button>
        <button
          type="button"
          aria-label="Download PDF"
          title="Download PDF"
          disabled={!bytes}
          onClick={downloadPdf}
          className="h-5 w-5 shrink-0 rounded hover:bg-white/15 disabled:opacity-40"
        >
          ↓
        </button>
      </div>

      <div
        ref={containerRef}
        className="relative min-h-0 w-full min-w-0 flex-1 overflow-auto"
      >
        {error ? (
          <p className="p-4 text-sm text-red-700" role="alert">
            {error}
          </p>
        ) : !pdf || !pdfjs || width === 0 ? (
          <p className="p-4 text-center text-sm text-[#5a6b5e]">
            {bytes ? "Loading PDF preview..." : ""}
          </p>
        ) : (
          <div
            className={`flex min-w-full flex-col gap-4 p-4 ${
              zoom > 1 ? "items-start" : "items-center"
            }`}
          >
            {Array.from({ length: pdf.numPages }, (_, index) => (
              <PdfPage
                key={`${index + 1}-${width}-${zoom}`}
                document={pdf}
                pdfjs={pdfjs}
                pageNumber={index + 1}
                width={width * zoom}
                pageRef={(element) => {
                  pageRefs.current[index] = element;
                }}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function PdfPage({
  document,
  pdfjs,
  pageNumber,
  width,
  pageRef,
}: {
  document: PDFDocumentProxy;
  pdfjs: PdfJsModule;
  pageNumber: number;
  width: number;
  pageRef: (element: HTMLDivElement | null) => void;
}) {
  const pageRefLocal = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const textLayerRef = useRef<HTMLDivElement | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const pageContainer = pageRefLocal.current;
    const canvas = canvasRef.current;
    const textLayerContainer = textLayerRef.current;
    if (!pageContainer || !canvas || !textLayerContainer) return;

    let cancelled = false;
    let renderTask: RenderTask | null = null;
    let textLayer: PdfTextLayer | null = null;
    setError(null);

    void document
      .getPage(pageNumber)
      .then(async (page) => {
        if (cancelled) return;

        const baseViewport = page.getViewport({ scale: 1 });
        const scale = width / baseViewport.width;
        const viewport = page.getViewport({ scale });
        const outputScale = Math.min(window.devicePixelRatio || 1, 2);

        pageContainer.style.width = `${viewport.width}px`;
        pageContainer.style.height = `${viewport.height}px`;
        canvas.width = Math.floor(viewport.width * outputScale);
        canvas.height = Math.floor(viewport.height * outputScale);
        canvas.style.width = `${viewport.width}px`;
        canvas.style.height = `${viewport.height}px`;
        textLayerContainer.style.width = `${viewport.width}px`;
        textLayerContainer.style.height = `${viewport.height}px`;
        textLayerContainer.replaceChildren();

        const context = canvas.getContext("2d", { alpha: false });
        if (!context) {
          setError("Unable to render a PDF page.");
          return;
        }

        renderTask = page.render({
          canvas,
          viewport,
          transform: [outputScale, 0, 0, outputScale, 0, 0],
        });
        textLayer = new pdfjs.TextLayer({
          textContentSource: page.streamTextContent(),
          container: textLayerContainer,
          viewport,
        });
        await Promise.all([renderTask.promise, textLayer.render()]);
      })
      .catch((reason: unknown) => {
        if (
          !cancelled &&
          !(reason instanceof Error &&
            reason.name === "RenderingCancelledException")
        ) {
          setError(
            reason instanceof Error
              ? reason.message
              : "Unable to render a PDF page.",
          );
        }
      });

    return () => {
      cancelled = true;
      renderTask?.cancel();
      textLayer?.cancel();
    };
  }, [document, pageNumber, pdfjs, width]);

  return (
    <div
      ref={(element) => {
        pageRefLocal.current = element;
        pageRef(element);
      }}
      data-page-number={pageNumber}
      className="pdf-preview-page"
    >
      {error ? (
        <p className="text-sm text-red-700" role="alert">
          {error}
        </p>
      ) : (
        <>
          <canvas
            ref={canvasRef}
            className="pdf-preview-canvas"
            aria-label={`PDF page ${pageNumber}`}
          />
          <div
            ref={textLayerRef}
            className="pdf-preview-text-layer"
            aria-label={`Selectable text for PDF page ${pageNumber}`}
          />
        </>
      )}
    </div>
  );
}
