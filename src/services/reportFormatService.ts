import axios, { type AxiosRequestConfig } from "axios";
import { apiClient } from "./apiClient";

export type ReportFormatKind = "ar" | "dtr";

export type ReportFormatFile = {
  id: string;
  name: string;
  is_main: boolean;
  size: number | null;
  mimetype: string | null;
  created_at: string;
  updated_at: string;
};

type DownloadResponse = {
  name?: string;
  content?: string;
};

const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

async function request<T>(
  url: string,
  config?: AxiosRequestConfig,
): Promise<T> {
  try {
    const res = await apiClient.request<T>({ url, ...config });
    return res.data;
  } catch (err) {
    if (axios.isAxiosError(err)) {
      const msg = (err.response?.data as { message?: string } | undefined)
        ?.message;
      throw new Error(
        msg ?? `Request failed (${err.response?.status ?? err.message})`,
        { cause: err },
      );
    }
    throw err;
  }
}

/** Strips the `<timestamp>-` prefix added on upload. */
export function displayFormatName(name: string): string {
  return name.replace(/^\d{10,}-/, "");
}

export function formatFileSize(bytes: number | null): string {
  if (bytes == null || Number.isNaN(bytes)) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function triggerDocxDownload(filename: string, base64Content: string) {
  const bytes = base64ToBytes(base64Content);
  const blob = new Blob([bytes as BlobPart], { type: DOCX_MIME });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = displayFormatName(filename);
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function listReportFormats(
  format: ReportFormatKind,
): Promise<ReportFormatFile[]> {
  const data = await request<ReportFormatFile[]>(`/reports/formats/${format}`);
  if (!Array.isArray(data)) {
    throw new Error(`Unable to list ${format.toUpperCase()} format files`);
  }
  return data;
}

export async function fetchMainReportFormat(
  format: ReportFormatKind,
): Promise<{ name: string; bytes: Uint8Array }> {
  const data = await request<DownloadResponse>(`/reports/formats/${format}/main`);
  if (!data?.content) {
    throw new Error(`No main ${format.toUpperCase()} template is configured`);
  }
  return { name: data.name ?? `${format}-template.docx`, bytes: base64ToBytes(data.content) };
}

export async function downloadReportFormat(
  format: ReportFormatKind,
  name: string,
): Promise<{ name: string; content: string }> {
  const data = await request<DownloadResponse>(
    `/reports/formats/${format}/download`,
    { params: { name } },
  );
  if (!data?.content) {
    throw new Error("Format file is empty or unavailable");
  }
  return { name: data.name ?? name, content: data.content };
}

export async function uploadReportFormat(
  format: ReportFormatKind,
  file: File,
  setMain = true,
) {
  if (!file.name.toLowerCase().endsWith(".docx")) {
    throw new Error("Only Word (.docx) files are supported");
  }
  const form = new FormData();
  form.append("file", file);
  return request(`/reports/formats/${format}/files`, {
    method: "POST",
    params: { main: setMain },
    data: form,
  });
}

export async function setMainReportFormat(
  format: ReportFormatKind,
  name: string,
) {
  return request(`/reports/formats/${format}/main`, {
    method: "POST",
    data: { name },
  });
}

export async function deleteReportFormat(
  format: ReportFormatKind,
  name: string,
) {
  return request(`/reports/formats/${format}/files`, {
    method: "DELETE",
    params: { name },
  });
}
