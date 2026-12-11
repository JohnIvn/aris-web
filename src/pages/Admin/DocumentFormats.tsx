import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BRAND } from "@/config/navigation";
import {
  Badge,
  Card,
  CardHeader,
  GhostButton,
  Modal,
  PageTitle,
  PrimaryButton,
  SearchInput,
  SortableTh,
  StatCard,
  StatGrid,
  TableFilterBar,
  TablePagination,
  Tabs,
  usePagination,
} from "@/components/ui";
import DocxViewer from "@/components/DocxViewer";
import {
  base64ToBytes,
  deleteReportFormat,
  displayFormatName,
  downloadReportFormat,
  formatFileSize,
  listReportFormats,
  setMainReportFormat,
  triggerDocxDownload,
  uploadReportFormat,
  type ReportFormatFile,
  type ReportFormatKind,
} from "@/services/reportFormatService";

const TAB_TO_FORMAT: Record<string, ReportFormatKind> = {
  "AR Documents": "ar",
  "DTR Documents": "dtr",
};

const FORMAT_META: Record<
  ReportFormatKind,
  { label: string; shortLabel: string; description: string }
> = {
  ar: {
    label: "Accomplishment Report (AR)",
    shortLabel: "AR",
    description:
      "Word (.docx) templates used by aris-app when previewing, exporting, and submitting ARs.",
  },
  dtr: {
    label: "Daily Time Record (DTR)",
    shortLabel: "DTR",
    description:
      "Word (.docx) templates stored in the DTR format bucket for client downloads.",
  },
};

function formatTimestamp(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("en-PH", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function DocumentFormats() {
  const [activeTab, setActiveTab] = useState<string>("AR Documents");
  const format = TAB_TO_FORMAT[activeTab] ?? "ar";

  const [filesByFormat, setFilesByFormat] = useState<{
    ar: ReportFormatFile[];
    dtr: ReportFormatFile[];
  }>({ ar: [], dtr: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"All" | "Main" | "Stored">("All");
  const [sortBy, setSortBy] = useState<"default" | "name" | "status" | "size" | "updated">("default");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // Upload / Replace modal state
  const [uploadOpen, setUploadOpen] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [setAsMain, setSetAsMain] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Delete confirmation modal state
  const [deleteTarget, setDeleteTarget] = useState<ReportFormatFile | null>(
    null,
  );
  const [deleting, setDeleting] = useState(false);

  // Preview modal state
  const [previewTarget, setPreviewTarget] = useState<ReportFormatFile | null>(
    null,
  );
  const [previewBytes, setPreviewBytes] = useState<Uint8Array | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const loadAllFormats = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [arFiles, dtrFiles] = await Promise.all([
        listReportFormats("ar"),
        listReportFormats("dtr"),
      ]);
      setFilesByFormat({ ar: arFiles, dtr: dtrFiles });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to load document formats.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAllFormats();
  }, [loadAllFormats]);

  const showNotice = (message: string) => {
    setNotice(message);
    setTimeout(() => {
      setNotice((current) => (current === message ? null : current));
    }, 4000);
  };

  const currentFiles = filesByFormat[format];
  const mainFile = useMemo(
    () => currentFiles.find((f) => f.is_main) ?? null,
    [currentFiles],
  );

  const handleSort = (field: "name" | "status" | "size" | "updated") => {
    if (sortBy === field) {
      if (sortDir === "asc") setSortDir("desc");
      else {
        setSortBy("default");
        setSortDir("desc");
      }
    } else {
      setSortBy(field);
      setSortDir(field === "updated" ? "desc" : "asc");
    }
    pagination.setPage(1);
  };

  const hasActiveFilters =
    statusFilter !== "All" || sortBy !== "default" || search.trim().length > 0;

  const resetFilters = () => {
    setStatusFilter("All");
    setSortBy("default");
    setSortDir("desc");
    setSearch("");
    pagination.setPage(1);
  };

  const filteredFiles = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = currentFiles.filter((f) => {
      const matchesStatus =
        statusFilter === "All" ||
        (statusFilter === "Main" ? f.is_main : !f.is_main);
      const matchesSearch =
        !q ||
        f.name.toLowerCase().includes(q) ||
        displayFormatName(f.name).toLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    });

    if (sortBy === "default") return filtered;
    const dir = sortDir === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      switch (sortBy) {
        case "name":
          return (
            dir *
            displayFormatName(a.name).localeCompare(displayFormatName(b.name))
          );
        case "status":
          return dir * (Number(b.is_main) - Number(a.is_main));
        case "size":
          return dir * ((a.size ?? 0) - (b.size ?? 0));
        case "updated":
          return (
            dir *
            (Date.parse(a.updated_at || a.created_at || "") -
              Date.parse(b.updated_at || b.created_at || ""))
          );
        default:
          return 0;
      }
    });
  }, [currentFiles, search, statusFilter, sortBy, sortDir]);

  const pagination = usePagination(filteredFiles, 10);

  const openUploadModal = (defaultMain: boolean) => {
    setSelectedFile(null);
    setSetAsMain(defaultMain);
    setUploadError(null);
    setUploadOpen(true);
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setUploadError("Please choose a .docx file to upload.");
      return;
    }
    setUploading(true);
    setUploadError(null);
    try {
      await uploadReportFormat(format, selectedFile, setAsMain);
      setUploadOpen(false);
      setSelectedFile(null);
      await loadAllFormats();
      showNotice(
        setAsMain
          ? `Uploaded "${selectedFile.name}" and set as the active ${FORMAT_META[format].shortLabel} template.`
          : `Uploaded "${selectedFile.name}" to ${FORMAT_META[format].shortLabel} documents.`,
      );
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : "Failed to upload document.",
      );
    } finally {
      setUploading(false);
    }
  };

  const handleSetMain = async (file: ReportFormatFile) => {
    setBusyKey(`main:${file.name}`);
    setError(null);
    try {
      await setMainReportFormat(format, file.name);
      await loadAllFormats();
      showNotice(
        `"${displayFormatName(file.name)}" is now the active ${FORMAT_META[format].shortLabel} template.`,
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to set main template.",
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleDownload = async (file: ReportFormatFile) => {
    setBusyKey(`dl:${file.name}`);
    setError(null);
    try {
      const downloaded = await downloadReportFormat(format, file.name);
      triggerDocxDownload(downloaded.name, downloaded.content);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to download document.",
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handlePreview = useCallback(
    async (file: ReportFormatFile) => {
      setPreviewTarget(file);
      setPreviewBytes(null);
      setPreviewError(null);
      setPreviewLoading(true);
      try {
        const downloaded = await downloadReportFormat(format, file.name);
        setPreviewBytes(base64ToBytes(downloaded.content));
      } catch (err) {
        setPreviewError(
          err instanceof Error ? err.message : "Failed to load document preview.",
        );
      } finally {
        setPreviewLoading(false);
      }
    },
    [format],
  );

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError(null);
    try {
      await deleteReportFormat(format, deleteTarget.name);
      const removedName = displayFormatName(deleteTarget.name);
      setDeleteTarget(null);
      await loadAllFormats();
      showNotice(`Deleted "${removedName}".`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to delete document.",
      );
    } finally {
      setDeleting(false);
    }
  };

  const arMain = filesByFormat.ar.find((f) => f.is_main);
  const dtrMain = filesByFormat.dtr.find((f) => f.is_main);

  return (
    <div className="space-y-6">
      <PageTitle
        title="AR & DTR Documents"
        subtitle="Upload, download, replace, and manage Word (.docx) format templates for Accomplishment Reports and Daily Time Records."
        action={
          <div className="flex items-center gap-2">
            <GhostButton onClick={() => void loadAllFormats()} disabled={loading}>
              Refresh
            </GhostButton>
            <PrimaryButton onClick={() => openUploadModal(true)}>
              + Upload {FORMAT_META[format].shortLabel} Template
            </PrimaryButton>
          </div>
        }
      />

      <StatGrid>
        <StatCard
          label="AR Templates"
          value={filesByFormat.ar.length}
          detail={
            arMain
              ? `Main: ${displayFormatName(arMain.name)}`
              : "No main AR template set"
          }
          valueColor={BRAND}
        />
        <StatCard
          label="DTR Templates"
          value={filesByFormat.dtr.length}
          detail={
            dtrMain
              ? `Main: ${displayFormatName(dtrMain.name)}`
              : "No main DTR template set"
          }
          valueColor="#2b6ca3"
        />
        <StatCard
          label={`Active ${FORMAT_META[format].shortLabel} Main`}
          value={mainFile ? "Configured" : "None"}
          detail={
            mainFile
              ? displayFormatName(mainFile.name)
              : `Upload or designate a main ${FORMAT_META[format].shortLabel} .docx`
          }
          valueColor={mainFile ? BRAND : "#d99a2b"}
        />
        <StatCard
          label="Total Files"
          value={filesByFormat.ar.length + filesByFormat.dtr.length}
          detail="Across ar_format & dtr_format buckets"
          valueColor="#5a6b5e"
        />
      </StatGrid>

      {error && (
        <div
          className="rounded-xl border px-4 py-3 text-[13px] flex items-center justify-between gap-3"
          style={{
            background: "#fef2f2",
            borderColor: "#fecaca",
            color: "#991b1b",
          }}
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-[12px] font-semibold underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {notice && (
        <div
          className="rounded-xl border px-4 py-3 text-[13px] flex items-center justify-between gap-3"
          style={{
            background: "#f0fdf4",
            borderColor: "#bbf7d0",
            color: "#166534",
          }}
        >
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-[12px] font-semibold underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      <Card className="p-0 overflow-hidden">
        <TableFilterBar
          primaryLeft={
            <Tabs
              tabs={["AR Documents", "DTR Documents"]}
              value={activeTab}
              onChange={(next) => {
                setActiveTab(next);
                setSearch("");
                setStatusFilter("All");
                pagination.setPage(1);
              }}
            />
          }
          search={{
            value: search,
            onChange: (v) => {
              setSearch(v);
              pagination.setPage(1);
            },
            placeholder: `Search ${FORMAT_META[format].shortLabel} templates...`,
          }}
          filters={[
            {
              label: "Status",
              value: statusFilter,
              onChange: (v) => {
                setStatusFilter(v as "All" | "Main" | "Stored");
                pagination.setPage(1);
              },
              options: [
                { label: "All Statuses", value: "All" },
                { label: "Main Template", value: "Main" },
                { label: "Stored", value: "Stored" },
              ],
            },
          ]}
          sort={{
            value: sortBy === "default" ? "default" : `${sortBy}:${sortDir}`,
            onChange: (val) => {
              if (val === "default") {
                setSortBy("default");
                setSortDir("desc");
              } else {
                const [f, d] = val.split(":") as [
                  "name" | "status" | "size" | "updated",
                  "asc" | "desc",
                ];
                setSortBy(f);
                setSortDir(d);
              }
              pagination.setPage(1);
            },
            options: [
              { label: "Default Order", value: "default" },
              { label: "Last Updated (Newest)", value: "updated:desc" },
              { label: "Last Updated (Oldest)", value: "updated:asc" },
              { label: "Name (A–Z)", value: "name:asc" },
              { label: "Name (Z–A)", value: "name:desc" },
              { label: "Status (Main First)", value: "status:asc" },
              { label: "Size (Largest)", value: "size:desc" },
              { label: "Size (Smallest)", value: "size:asc" },
            ],
          }}
          countText={`${filteredFiles.length} of ${currentFiles.length}`}
          hasActiveFilters={hasActiveFilters}
          onReset={resetFilters}
        />

        <div className="px-5 pt-4">
          <CardHeader
            title={FORMAT_META[format].label}
            titleColor="#111c14"
            description={FORMAT_META[format].description}
          />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr
                className="border-y text-[11px] font-bold uppercase tracking-wider"
                style={{
                  borderColor: "#eef1ef",
                  background: "#fafbfa",
                  color: "#8fa394",
                }}
              >
                <SortableTh
                  label="Document Name"
                  active={sortBy === "name"}
                  dir={sortDir}
                  onClick={() => handleSort("name")}
                  className="px-5 py-3"
                />
                <SortableTh
                  label="Status"
                  active={sortBy === "status"}
                  dir={sortDir}
                  onClick={() => handleSort("status")}
                  className="px-4 py-3"
                />
                <SortableTh
                  label="Size"
                  active={sortBy === "size"}
                  dir={sortDir}
                  onClick={() => handleSort("size")}
                  className="px-4 py-3"
                />
                <SortableTh
                  label="Last Updated"
                  active={sortBy === "updated"}
                  dir={sortDir}
                  onClick={() => handleSort("updated")}
                  className="px-4 py-3"
                />
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-5 py-10 text-center text-[13px]"
                    style={{ color: "#8fa394" }}
                  >
                    Loading {FORMAT_META[format].shortLabel} documents...
                  </td>
                </tr>
              ) : pagination.pageItems.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-5 py-10 text-center text-[13px]"
                    style={{ color: "#8fa394" }}
                  >
                    {search.trim()
                      ? "No matching template files found."
                      : `No ${FORMAT_META[format].shortLabel} template files uploaded yet.`}
                  </td>
                </tr>
              ) : (
                pagination.pageItems.map((file) => {
                  const isBusyMain = busyKey === `main:${file.name}`;
                  const isBusyDl = busyKey === `dl:${file.name}`;
                  return (
                    <tr
                      key={file.name}
                      onClick={() => void handlePreview(file)}
                      className="border-b transition-colors hover:bg-[#fafbfa] cursor-pointer"
                      style={{ borderColor: "#f2f4f2" }}
                    >
                      <td className="px-5 py-3.5">
                        <p
                          className="text-[13.5px] font-semibold"
                          style={{ color: "#111c14" }}
                        >
                          {displayFormatName(file.name)}
                        </p>
                        <p
                          className="text-[11px] font-mono mt-0.5"
                          style={{ color: "#8fa394" }}
                        >
                          {file.name}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        {file.is_main ? (
                          <Badge tone="green" dot>
                            Main Template
                          </Badge>
                        ) : (
                          <Badge tone="gray">Stored</Badge>
                        )}
                      </td>
                      <td
                        className="px-4 py-3.5 text-[12.5px] whitespace-nowrap"
                        style={{ color: "#5a6b5e" }}
                      >
                        {formatFileSize(file.size)}
                      </td>
                      <td
                        className="px-4 py-3.5 text-[12.5px] whitespace-nowrap"
                        style={{ color: "#5a6b5e" }}
                      >
                        {formatTimestamp(file.updated_at || file.created_at)}
                      </td>
                      <td
                        className="px-5 py-3.5 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-2">
                          {!file.is_main && (
                            <GhostButton
                              onClick={() => void handleSetMain(file)}
                              disabled={isBusyMain}
                            >
                              {isBusyMain ? "Setting..." : "Set as Main"}
                            </GhostButton>
                          )}
                          <GhostButton
                            onClick={() => void handleDownload(file)}
                            disabled={isBusyDl}
                          >
                            {isBusyDl ? "Downloading..." : "Download"}
                          </GhostButton>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(file)}
                            className="px-3 py-1.5 rounded-xl text-[12.5px] font-semibold border transition-colors cursor-pointer hover:bg-red-50"
                            style={{
                              borderColor: "#fecaca",
                              color: "#c0392b",
                            }}
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <TablePagination
          page={pagination.page}
          total={pagination.total}
          pageSize={pagination.pageSize}
          onPageChange={pagination.setPage}
          itemLabel="templates"
        />
      </Card>

      {/* Upload / Replace Modal */}
      <Modal
        isOpen={uploadOpen}
        onClose={() => !uploading && setUploadOpen(false)}
        title={`Upload ${FORMAT_META[format].shortLabel} Template`}
      >
        <form onSubmit={handleUploadSubmit} className="space-y-4">
          <p className="text-[12.5px]" style={{ color: "#5a6b5e" }}>
            Upload a Word (.docx) file to the {format}_format storage bucket.
            Existing templates are kept in storage and are not deleted.
          </p>
          <div>
            <label
              className="block text-[12px] font-semibold mb-1.5"
              style={{ color: "#111c14" }}
            >
              Word Document (.docx)
            </label>
            <input
              ref={fileInputRef}
              type="file"
              accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              onChange={(e) => {
                setSelectedFile(e.target.files?.[0] ?? null);
                setUploadError(null);
              }}
              className="hidden"
            />
            <div
              onClick={() => fileInputRef.current?.click()}
              className="rounded-xl border-2 border-dashed p-5 text-center cursor-pointer transition-colors hover:bg-[#fafbfa]"
              style={{ borderColor: "#d7e0d9" }}
            >
              {selectedFile ? (
                <div>
                  <p
                    className="text-[13px] font-semibold"
                    style={{ color: "#111c14" }}
                  >
                    {selectedFile.name}
                  </p>
                  <p className="text-[11.5px] mt-1" style={{ color: "#8fa394" }}>
                    {formatFileSize(selectedFile.size)} · Click to change file
                  </p>
                </div>
              ) : (
                <div>
                  <p
                    className="text-[13px] font-medium"
                    style={{ color: "#3d4a41" }}
                  >
                    Click to select a .docx template file
                  </p>
                  <p className="text-[11.5px] mt-1" style={{ color: "#8fa394" }}>
                    Supports {"{placeholder}"} tags scanned by ARIS
                  </p>
                </div>
              )}
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-[13px] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={setAsMain}
              onChange={(e) => setSetAsMain(e.target.checked)}
              className="w-4 h-4 accent-[#3a7d4e]"
            />
            <span style={{ color: "#111c14" }}>
              Set as the active <strong>Main {FORMAT_META[format].shortLabel} Template</strong> immediately
            </span>
          </label>

          {uploadError && (
            <p className="text-[12.5px] font-medium" style={{ color: "#c0392b" }}>
              {uploadError}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <GhostButton
              type="button"
              onClick={() => setUploadOpen(false)}
              disabled={uploading}
            >
              Cancel
            </GhostButton>
            <PrimaryButton type="submit" disabled={uploading}>
              {uploading ? "Uploading..." : "Upload Document"}
            </PrimaryButton>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={Boolean(deleteTarget)}
        onClose={() => !deleting && setDeleteTarget(null)}
        title="Delete Template Document"
      >
        {deleteTarget && (
          <div className="space-y-4">
            <p className="text-[12.5px]" style={{ color: "#8fa394" }}>
              This action permanently removes the file from storage.
            </p>
            <p className="text-[13px]" style={{ color: "#3d4a41" }}>
              Are you sure you want to delete{" "}
              <strong>{displayFormatName(deleteTarget.name)}</strong>?
            </p>
            {deleteTarget.is_main && (
              <div
                className="rounded-xl border px-3.5 py-2.5 text-[12.5px]"
                style={{
                  background: "#fffbeb",
                  borderColor: "#fde68a",
                  color: "#92400e",
                }}
              >
                This file is currently the active{" "}
                <strong>Main {FORMAT_META[format].shortLabel} Template</strong>.
                Deleting it will clear the main template until another file is
                designated.
              </div>
            )}
            <div className="flex items-center justify-end gap-2 pt-2">
              <GhostButton
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={deleting}
              >
                Cancel
              </GhostButton>
              <button
                type="button"
                onClick={() => void handleDeleteConfirm()}
                disabled={deleting}
                className="px-4 py-2 rounded-xl text-[13px] font-semibold text-white cursor-pointer disabled:opacity-60"
                style={{ background: "#c0392b" }}
              >
                {deleting ? "Deleting..." : "Delete File"}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Document Preview Modal */}
      <Modal
        isOpen={Boolean(previewTarget)}
        onClose={() => {
          setPreviewTarget(null);
          setPreviewBytes(null);
          setPreviewError(null);
        }}
        title={
          previewTarget
            ? displayFormatName(previewTarget.name)
            : "Document Preview"
        }
        size="full"
        align="left"
        fullScreenMobile
      >
        {previewTarget && (
          <div className="space-y-4 w-full">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
              <div className="flex items-center gap-2">
                {previewTarget.is_main ? (
                  <Badge tone="green" dot>
                    Main {FORMAT_META[format].shortLabel} Template
                  </Badge>
                ) : (
                  <Badge tone="gray">Stored</Badge>
                )}
                <span style={{ color: "#8fa394" }}>
                  {formatFileSize(previewTarget.size)}
                </span>
              </div>
              <span className="font-mono text-[11px]" style={{ color: "#8fa394" }}>
                {previewTarget.name}
              </span>
            </div>

            {previewLoading ? (
              <div
                className="rounded-xl border border-[#e2e8e4] bg-[#fafbfa] py-16 text-center text-[13px]"
                style={{ color: "#5a6b5e" }}
              >
                Loading document preview...
              </div>
            ) : previewError ? (
              <div
                className="rounded-xl border px-4 py-3 text-[13px]"
                style={{
                  background: "#fef2f2",
                  borderColor: "#fecaca",
                  color: "#991b1b",
                }}
              >
                {previewError}
              </div>
            ) : (
              <DocxViewer
                bytes={previewBytes}
                onError={(err) => setPreviewError(err.message)}
              />
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              {!previewTarget.is_main && (
                <GhostButton
                  type="button"
                  onClick={() => {
                    const target = previewTarget;
                    setPreviewTarget(null);
                    void handleSetMain(target);
                  }}
                >
                  Set as Main
                </GhostButton>
              )}
              <GhostButton
                type="button"
                onClick={() => void handleDownload(previewTarget)}
                disabled={busyKey === `dl:${previewTarget.name}`}
              >
                {busyKey === `dl:${previewTarget.name}`
                  ? "Downloading..."
                  : "Download .docx"}
              </GhostButton>
              <PrimaryButton
                type="button"
                onClick={() => {
                  setPreviewTarget(null);
                  setPreviewBytes(null);
                  setPreviewError(null);
                }}
              >
                Close
              </PrimaryButton>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
