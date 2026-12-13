
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  Download,
  FileCode2,
  Plus,
  RefreshCw,
  Upload,
  X,
  XCircle,
} from "lucide-react";
import {
  Badge,
  Card,
  PageTitle,
  SortableTh,
  TableFilterBar,
  usePagination,
  TablePagination,
} from "@/components/ui";
import { apiClient } from "@/services/apiClient";

const OTA_BUCKET =
  (import.meta.env.VITE_SUPABASE_OTA_BUCKET as string | undefined) || "ota";

type OTAFile = {
  id: string | null;
  name: string;
  size: number | null;
  mimetype: string | null;
  created_at: string | null;
  updated_at: string | null;
  is_main: boolean;
};

function formatFileSize(size: number | null) {
  if (size === null) return "Unknown";
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(value: string | null) {
  if (!value) return "Unknown";
  return new Date(value).toLocaleString();
}

export default function OTA() {
  const inputRef = useRef<HTMLInputElement>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [selectedOtaFile, setSelectedOtaFile] = useState<OTAFile | null>(null);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [files, setFiles] = useState<OTAFile[]>([]);
  const [search, setSearch] = useState("");
  const [clientFilter, setClientFilter] = useState<"All" | "Main" | "Stored">("All");
  const [sortBy, setSortBy] = useState<"default" | "name" | "size" | "created" | "updated" | "main">("default");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  const [loadingFiles, setLoadingFiles] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [settingMainFile, setSettingMainFile] = useState<string | null>(null);
  const [downloadingFileName, setDownloadingFileName] = useState<string | null>(null);

  const filteredFiles = useMemo(() => {
    const q = search.trim().toLowerCase();

    const filtered = files.filter((f) => {
      const matchesClient =
        clientFilter === "All" ||
        (clientFilter === "Main" ? f.is_main : !f.is_main);

      const matchesSearch =
        !q || `${f.name} ${f.mimetype || ""}`.toLowerCase().includes(q);

      return matchesClient && matchesSearch;
    });

    if (sortBy === "default") return filtered;

    const dir = sortDir === "asc" ? 1 : -1;

    return [...filtered].sort((a, b) => {
      switch (sortBy) {
        case "name":
          return dir * a.name.localeCompare(b.name);
        case "size":
          return dir * ((a.size ?? 0) - (b.size ?? 0));
        case "created":
          return dir * (
            Date.parse(a.created_at || "") -
            Date.parse(b.created_at || "")
          );
        case "updated":
          return dir * (
            Date.parse(a.updated_at || "") -
            Date.parse(b.updated_at || "")
          );
        case "main":
          return dir * (Number(b.is_main) - Number(a.is_main));
        default:
          return 0;
      }
    });
  }, [files, search, clientFilter, sortBy, sortDir]);

  const {
    page,
    setPage,
    pageSize,
    pageItems: pagedFiles,
    total,
  } = usePagination(filteredFiles, 10);

  const handleSort = (field: Exclude<typeof sortBy, "default">) => {
    if (sortBy === field) {
      if (sortDir === "asc") {
        setSortDir("desc");
      } else {
        setSortBy("default");
        setSortDir("desc");
      }
    } else {
      setSortBy(field);
      setSortDir(
        field === "updated" || field === "created" ? "desc" : "asc"
      );
    }

    setPage(1);
  };

  const loadFiles = useCallback(async () => {
    setLoadingFiles(true);

    try {
      const response = await apiClient.get<OTAFile[]>("/system/ota/files");

      setFiles(response.data);

      setSelectedOtaFile((prev) => {
        if (!prev) return null;
        return response.data.find((f) => f.name === prev.name) ?? null;
      });
    } catch (listError) {
      setError(
        `Unable to load OTA files: ${
          listError instanceof Error ? listError.message : "Request failed"
        }`
      );
    } finally {
      setLoadingFiles(false);
    }
  }, []);

  useEffect(() => {
    void loadFiles();
  }, [loadFiles]);

  const refreshFiles = async () => {
    if (isRefreshing || loadingFiles) return;

    setMessage(null);
    setError(null);
    setIsRefreshing(true);

    try {
      await Promise.all([
        loadFiles(),
        new Promise<void>((resolve) => setTimeout(resolve, 3000)),
      ]);
    } finally {
      setIsRefreshing(false);
    }
  };

  const chooseFile = (file: File | undefined) => {
    setMessage(null);
    setError(null);

    if (!file) return;

    if (!file.name.toLowerCase().endsWith(".ps1")) {
      setSelectedFile(null);
      setError("Only PowerShell (.ps1) files can be uploaded.");
      return;
    }

    setSelectedFile(file);
  };

  const closeAddModal = () => {
    if (uploading) return;

    setIsAddModalOpen(false);
    setSelectedFile(null);
    setError(null);

    if (inputRef.current) inputRef.current.value = "";
  };

  const uploadFile = async () => {
    if (!selectedFile) {
      setError("Choose a .ps1 file before uploading.");
      return;
    }

    setUploading(true);
    setMessage(null);
    setError(null);

    try {
      const formData = new FormData();
      formData.append("file", selectedFile);

      await apiClient.post("/system/ota/files", formData);
    } catch (uploadError) {
      setUploading(false);
      setError(
        `Upload failed: ${
          uploadError instanceof Error ? uploadError.message : "Request failed"
        }`
      );
      return;
    }

    setUploading(false);
    setMessage(`${selectedFile.name} was uploaded successfully.`);
    setSelectedFile(null);

    if (inputRef.current) inputRef.current.value = "";

    await loadFiles();
    setIsAddModalOpen(false);
  };

  const setMainFile = async (name: string) => {
    setSettingMainFile(name);
    setMessage(null);
    setError(null);

    try {
      await apiClient.post("/system/ota/main", { name });

      setMessage(`${name} is now the main OTA file for client downloads.`);
      await loadFiles();
    } catch (requestError) {
      setError(
        `Unable to set main OTA file: ${
          requestError instanceof Error ? requestError.message : "Request failed"
        }`
      );
    } finally {
      setSettingMainFile(null);
    }
  };

  const downloadFile = async (name: string) => {
    setDownloadingFileName(name);
    setMessage(null);
    setError(null);

    try {
      const response = await apiClient.get<{
        name?: string;
        content?: string;
      }>(`/system/ota/files/${encodeURIComponent(name)}`);

      const payload =
        (response.data as {
          data?: { name?: string; content?: string };
        })?.data ?? response.data;

      if (!payload?.content) {
        throw new Error("File content is missing from the server response.");
      }

      const binaryString = atob(payload.content);
      const len = binaryString.length;
      const bytes = new Uint8Array(len);

      for (let i = 0; i < len; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }

      const blob = new Blob([bytes], {
        type: "application/octet-stream",
      });

      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");

      link.href = url;
      link.download = payload.name || name;

      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      URL.revokeObjectURL(url);

      setMessage(`${name} downloaded successfully.`);
    } catch (downloadError) {
      setError(
        `Unable to download ${name}: ${
          downloadError instanceof Error
            ? downloadError.message
            : "Request failed"
        }`
      );
    } finally {
      setDownloadingFileName(null);
    }
  };

  return (
    <div className="pb-4">
      <PageTitle
        title="OTA"
        subtitle="Upload a PowerShell update script for installation on the app."
        action={
          <button
            type="button"
            onClick={() => {
              setMessage(null);
              setError(null);
              setIsAddModalOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-[#3a7d4e] px-4 py-2.5 text-[13px] font-semibold text-white transition-colors hover:bg-[#2f7043]"
          >
            <Plus size={16} aria-hidden="true" />
            Add file
          </button>
        }
      />

      {message && (
        <p
          role="status"
          className="mb-4 flex items-center gap-2 rounded-xl border border-green-200 bg-green-50 px-3 py-2 text-[12px] text-green-700"
        >
          <CheckCircle2 size={15} aria-hidden="true" />
          {message}
        </p>
      )}

      {error && !isAddModalOpen && (
        <p
          role="alert"
          className="mb-4 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[12px] text-red-700"
        >
          <XCircle size={15} aria-hidden="true" />
          {error}
        </p>
      )}

      <Card className="mt-4 !p-0">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#edf0ed] px-5 py-4 sm:px-6">
          <div>
            <h2 className="text-[15px] font-semibold text-[#18251c]">
              Uploaded files
            </h2>
            <p className="mt-0.5 text-[12px] text-[#8fa394]">
              {selectedOtaFile
                ? `Selected: ${selectedOtaFile.name}`
                : "Files currently available in the OTA bucket."}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                selectedOtaFile && void downloadFile(selectedOtaFile.name)
              }
              disabled={!selectedOtaFile || downloadingFileName !== null}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#3a7d4e] px-3.5 py-2 text-[12px] font-semibold text-white transition-colors hover:bg-[#2f7043] disabled:cursor-not-allowed disabled:opacity-50"
              title={
                selectedOtaFile
                  ? `Download ${selectedOtaFile.name}`
                  : "Select a file below to download"
              }
            >
              <Download
                size={14}
                className={
                  downloadingFileName === selectedOtaFile?.name
                    ? "animate-bounce"
                    : ""
                }
                aria-hidden="true"
              />
              {downloadingFileName === selectedOtaFile?.name
                ? "Downloading..."
                : "Download selected"}
            </button>

            <button
              type="button"
              onClick={() => void refreshFiles()}
              disabled={loadingFiles || isRefreshing}
              className="group inline-flex items-center gap-1.5 rounded-xl border border-[#dce7df] px-3 py-2 text-[12px] font-medium text-[#3d4a41] transition-all duration-200 hover:border-[#cbdacf] hover:bg-[#f4f8f5] active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <RefreshCw
                size={14}
                aria-hidden="true"
                className={`transition-transform duration-300 ${
                  isRefreshing ? "animate-spin" : "group-hover:rotate-180"
                }`}
              />
              {isRefreshing ? "Refreshing..." : "Refresh"}
            </button>
          </div>
        </div>

        <TableFilterBar
          search={{
            value: search,
            onChange: (v) => {
              setSearch(v);
              setPage(1);
            },
            placeholder: "Search OTA files...",
          }}
          filters={[
            {
              label: "Client File",
              value: clientFilter,
              onChange: (v) => {
                setClientFilter(v as "All" | "Main" | "Stored");
                setPage(1);
              },
              options: [
                { label: "All Files", value: "All" },
                { label: "Main Client File", value: "Main" },
                { label: "Other", value: "Stored" },
              ],
            },
          ]}
          sort={{
            value:
              sortBy === "default" ? "default" : `${sortBy}:${sortDir}`,
            onChange: (val) => {
              if (val === "default") {
                setSortBy("default");
                setSortDir("desc");
              } else {
                const [f, d] = val.split(":") as [
                  Exclude<typeof sortBy, "default">,
                  "asc" | "desc"
                ];

                setSortBy(f);
                setSortDir(d);
              }

              setPage(1);
            },
            options: [
              { label: "Default Order", value: "default" },
              { label: "Updated (Newest)", value: "updated:desc" },
              { label: "Uploaded (Newest)", value: "created:desc" },
              { label: "File (A–Z)", value: "name:asc" },
              { label: "Size (Largest)", value: "size:desc" },
              { label: "Main First", value: "main:asc" },
            ],
          }}
          countText={`${filteredFiles.length} of ${files.length}`}
          hasActiveFilters={
            clientFilter !== "All" ||
            sortBy !== "default" ||
            search.trim().length > 0
          }
          onReset={() => {
            setClientFilter("All");
            setSortBy("default");
            setSortDir("desc");
            setSearch("");
            setPage(1);
          }}
        />

        {isRefreshing ? (
          <div
            className="flex min-h-[420px] flex-col items-center justify-center px-6 py-12 text-center"
            role="status"
            aria-live="polite"
          >
            <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-[#eaf4ee]">
              <RefreshCw
                size={30}
                strokeWidth={1.8}
                className="animate-spin text-[#3a7d4e]"
                aria-hidden="true"
              />
            </div>

            <h2 className="text-[16px] font-semibold text-[#18251c]">
              Refreshing OTA Files
            </h2>

            <p className="mt-2 max-w-[320px] text-[12px] leading-relaxed text-[#8fa394]">
              Fetching the latest uploaded PowerShell scripts and client file
              information. Please wait while we update the table.
            </p>

            <div className="mt-6 h-1 w-40 overflow-hidden rounded-full bg-[#eaf4ee]">
              <div className="h-full w-1/3 animate-pulse rounded-full bg-[#3a7d4e]" />
            </div>

            <span className="mt-3 text-[10px] font-medium text-[#8fa394]">
              PLEASE WAIT...
            </span>
          </div>
        ) : (
          <>
            {/* MOBILE CARD VIEW */}
            <div className="space-y-3 p-3 sm:hidden">
              {loadingFiles && files.length === 0 && (
                <p className="py-8 text-center text-[12px] text-[#8fa394]">
                  Loading uploaded files...
                </p>
              )}

              {!loadingFiles && files.length === 0 && (
                <p className="py-8 text-center text-[12px] text-[#8fa394]">
                  No OTA files have been uploaded yet.
                </p>
              )}

              {pagedFiles.map((file) => {
                const isSelected = selectedOtaFile?.name === file.name;
                const isDownloading = downloadingFileName === file.name;

                return (
                  <div
                    key={file.id || file.name}
                    onClick={() =>
                      setSelectedOtaFile((prev) =>
                        prev?.name === file.name ? null : file
                      )
                    }
                    className={`cursor-pointer rounded-2xl border p-4 transition-all ${
                      isSelected
                        ? "border-[#9cbea5] bg-[#f2f8f4] shadow-sm"
                        : "border-[#edf0ed] bg-white hover:border-[#dce7df]"
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#eaf4ee] text-[#3a7d4e]">
                        <FileCode2 size={19} aria-hidden="true" />
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <p className="break-all text-[13px] font-semibold text-[#3d4a41]">
                            {file.name}
                          </p>

                          <input
                            type="radio"
                            name="selected-ota-file-mobile"
                            checked={isSelected}
                            onChange={() => setSelectedOtaFile(file)}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (isSelected) setSelectedOtaFile(null);
                            }}
                            className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-[#3a7d4e]"
                            aria-label={`Select ${file.name}`}
                          />
                        </div>

                        <div className="mt-1.5 flex flex-wrap items-center gap-2">
                          {file.is_main ? (
                            <Badge tone="green" dot>
                              Main file
                            </Badge>
                          ) : (
                            <span className="rounded-full bg-[#f2f4f2] px-2 py-1 text-[10px] font-medium text-[#849188]">
                              Stored file
                            </span>
                          )}

                          <span className="text-[10px] text-[#8fa394]">
                            {file.mimetype || "PowerShell script"}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-[#f8faf8] p-3">
                      <div>
                        <p className="text-[10px] font-medium uppercase tracking-wide text-[#9aaba0]">
                          File size
                        </p>
                        <p className="mt-1 text-[12px] font-semibold text-[#536258]">
                          {formatFileSize(file.size)}
                        </p>
                      </div>

                      <div>
                        <p className="text-[10px] font-medium uppercase tracking-wide text-[#9aaba0]">
                          Uploaded
                        </p>
                        <p className="mt-1 text-[11px] text-[#536258]">
                          {formatDate(file.created_at)}
                        </p>
                      </div>

                      <div className="col-span-2 border-t border-[#e9efea] pt-2">
                        <p className="text-[10px] font-medium uppercase tracking-wide text-[#9aaba0]">
                          Last updated
                        </p>
                        <p className="mt-1 text-[11px] text-[#536258]">
                          {formatDate(file.updated_at)}
                        </p>
                      </div>
                    </div>

                    <div className="mt-3 flex items-center gap-2">
                      {!file.is_main && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void setMainFile(file.name);
                          }}
                          disabled={settingMainFile !== null}
                          className="flex-1 rounded-xl border border-[#dce7df] bg-white px-3 py-2.5 text-[11px] font-semibold text-[#3d4a41] transition-colors hover:bg-[#f4f8f5] disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {settingMainFile === file.name
                            ? "Saving..."
                            : "Set as main"}
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void downloadFile(file.name);
                        }}
                        disabled={downloadingFileName !== null}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#3a7d4e] px-3 py-2.5 text-[11px] font-semibold text-white transition-colors hover:bg-[#2f7043] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <Download
                          size={13}
                          className={isDownloading ? "animate-bounce" : ""}
                          aria-hidden="true"
                        />
                        {isDownloading ? "Downloading..." : "Download"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* DESKTOP TABLE VIEW */}
            <div className="hidden overflow-x-auto sm:block">
              <table className="w-full min-w-[720px] text-left">
                <thead>
                  <tr className="bg-[#f8faf8] text-[10px] uppercase tracking-wide text-[#9aaba0]">
                    <th className="w-12 px-3 py-3 text-center font-medium">
                      Select
                    </th>

                    <SortableTh
                      label="File"
                      active={sortBy === "name"}
                      dir={sortDir}
                      onClick={() => handleSort("name")}
                      className="px-5 py-3 font-medium sm:px-6"
                    />

                    <th className="px-3 py-3 font-medium">Type</th>

                    <SortableTh
                      label="Size"
                      active={sortBy === "size"}
                      dir={sortDir}
                      onClick={() => handleSort("size")}
                      className="px-3 py-3 font-medium"
                    />

                    <SortableTh
                      label="Uploaded"
                      active={sortBy === "created"}
                      dir={sortDir}
                      onClick={() => handleSort("created")}
                      className="px-3 py-3 font-medium"
                    />

                    <SortableTh
                      label="Updated"
                      active={sortBy === "updated"}
                      dir={sortDir}
                      onClick={() => handleSort("updated")}
                      className="px-3 py-3 font-medium"
                    />

                    <SortableTh
                      label="Client file"
                      active={sortBy === "main"}
                      dir={sortDir}
                      onClick={() => handleSort("main")}
                      className="px-3 py-3 font-medium"
                    />

                    <th className="px-5 py-3 text-right font-medium sm:pr-6">
                      Actions
                    </th>
                  </tr>
                </thead>

                <tbody>
                  {loadingFiles && files.length === 0 && (
                    <tr>
                      <td
                        colSpan={8}
                        className="px-5 py-8 text-center text-[12px] text-[#8fa394]"
                      >
                        Loading uploaded files...
                      </td>
                    </tr>
                  )}

                  {!loadingFiles && files.length === 0 && (
                    <tr>
                      <td
                        colSpan={8}
                        className="px-5 py-8 text-center text-[12px] text-[#8fa394]"
                      >
                        No OTA files have been uploaded yet.
                      </td>
                    </tr>
                  )}

                  {pagedFiles.map((file) => {
                    const isSelected = selectedOtaFile?.name === file.name;
                    const isDownloading = downloadingFileName === file.name;

                    return (
                      <tr
                        key={file.id || file.name}
                        onClick={() =>
                          setSelectedOtaFile((prev) =>
                            prev?.name === file.name ? null : file
                          )
                        }
                        className={`cursor-pointer border-t border-[#edf0ed] text-[12px] text-[#536258] transition-colors ${
                          isSelected
                            ? "bg-[#f2f8f4]"
                            : "hover:bg-[#fafcfa]"
                        }`}
                      >
                        <td
                          className="px-3 py-3 text-center"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="radio"
                            name="selected-ota-file"
                            checked={isSelected}
                            onChange={() => setSelectedOtaFile(file)}
                            onClick={() => {
                              if (isSelected) setSelectedOtaFile(null);
                            }}
                            className="h-4 w-4 cursor-pointer accent-[#3a7d4e]"
                            aria-label={`Select ${file.name}`}
                          />
                        </td>

                        <td className="px-5 py-3 font-medium text-[#3d4a41] sm:px-6">
                          <div className="flex items-center gap-2">
                            <FileCode2
                              size={16}
                              className={
                                isSelected
                                  ? "text-[#3a7d4e]"
                                  : "text-[#8fa394]"
                              }
                              aria-hidden="true"
                            />
                            <span className="max-w-xs truncate">
                              {file.name}
                            </span>
                          </div>
                        </td>

                        <td className="px-3 py-3">
                          {file.mimetype || "PowerShell script"}
                        </td>

                        <td className="whitespace-nowrap px-3 py-3">
                          {formatFileSize(file.size)}
                        </td>

                        <td className="whitespace-nowrap px-3 py-3">
                          {formatDate(file.created_at)}
                        </td>

                        <td className="whitespace-nowrap px-3 py-3">
                          {formatDate(file.updated_at)}
                        </td>

                        <td className="px-3 py-3">
                          {file.is_main ? (
                            <Badge tone="green" dot>
                              Main file
                            </Badge>
                          ) : (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void setMainFile(file.name);
                              }}
                              disabled={settingMainFile !== null}
                              className="whitespace-nowrap rounded-lg border border-[#dce7df] px-2.5 py-1.5 text-[11px] font-medium text-[#3d4a41] hover:bg-[#f4f8f5] disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              {settingMainFile === file.name
                                ? "Saving..."
                                : "Set as main"}
                            </button>
                          )}
                        </td>

                        <td
                          className="px-5 py-3 text-right sm:pr-6"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => void downloadFile(file.name)}
                            disabled={downloadingFileName !== null}
                            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#dce7df] bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#3d4a41] shadow-2xs hover:bg-[#f4f8f5] disabled:cursor-not-allowed disabled:opacity-50"
                            title={`Download ${file.name}`}
                          >
                            <Download
                              size={13}
                              className={
                                isDownloading ? "animate-bounce" : ""
                              }
                              aria-hidden="true"
                            />
                            {isDownloading ? "Downloading..." : "Download"}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* SHARED PAGINATION */}
            <TablePagination
              total={total}
              page={page}
              pageSize={pageSize}
              onPageChange={setPage}
              itemLabel="files"
            />
          </>
        )}
      </Card>

      {isAddModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#102014]/35 p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeAddModal();
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="ota-upload-title"
            className="w-full max-w-lg rounded-3xl bg-white p-5 shadow-xl sm:p-6"
          >
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#eaf4ee] text-[#3a7d4e]">
                  <FileCode2
                    size={23}
                    strokeWidth={1.7}
                    aria-hidden="true"
                  />
                </span>

                <div>
                  <h2
                    id="ota-upload-title"
                    className="text-[15px] font-semibold text-[#18251c]"
                  >
                    Add OTA file
                  </h2>

                  <p className="mt-1 text-[12px] text-[#8fa394]">
                    Upload a PowerShell script to the{" "}
                    <strong>{OTA_BUCKET}</strong> bucket.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={closeAddModal}
                disabled={uploading}
                aria-label="Close upload dialog"
                className="rounded-full p-1.5 text-[#8fa394] hover:bg-[#f4f6f5] hover:text-[#3d4a41] disabled:opacity-50"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            <label
              htmlFor="ota-file"
              className="mt-5 flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-[#b8cdbd] bg-[#f8fbf8] px-5 py-10 text-center transition-colors hover:border-[#3a7d4e] hover:bg-[#f1f8f3]"
            >
              <Upload
                size={24}
                className="mb-2 text-[#3a7d4e]"
                aria-hidden="true"
              />

              <span className="text-[13px] font-semibold text-[#3d4a41]">
                {selectedFile ? selectedFile.name : "Choose a .ps1 file"}
              </span>

              <span className="mt-1 text-[11px] text-[#8fa394]">
                PowerShell scripts only
              </span>

              <input
                ref={inputRef}
                id="ota-file"
                type="file"
                accept=".ps1,application/octet-stream"
                className="sr-only"
                onChange={(event) =>
                  chooseFile(event.target.files?.[0])
                }
              />
            </label>

            {error && (
              <p
                role="alert"
                className="mt-3 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[12px] text-red-700"
              >
                <XCircle size={15} aria-hidden="true" />
                {error}
              </p>
            )}

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={closeAddModal}
                disabled={uploading}
                className="rounded-xl border border-[#dce7df] px-4 py-2.5 text-[13px] font-medium text-[#3d4a41] hover:bg-[#f4f8f5] disabled:opacity-50"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={uploadFile}
                disabled={!selectedFile || uploading}
                className="inline-flex items-center gap-2 rounded-xl bg-[#3a7d4e] px-4 py-2.5 text-[13px] font-semibold text-white hover:bg-[#2f7043] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Upload size={16} aria-hidden="true" />
                {uploading ? "Uploading..." : "Upload script"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
