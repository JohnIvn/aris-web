import { useRef, useState } from "react";
import { Card, GhostButton } from "@/components/ui";
import { saveResource } from "@/services/dataSource";
import type { Row } from "./reportAnalytics";

const formats = {
  "faculty-load": {
    columns: ["Employee ID", "Weekly target"],
    note: "Enter the faculty-specific weekly contact-hour target for the academic term.",
  },
  "meeting-conflicts": {
    columns: ["Meeting ID", "Purpose", "Teaching allocation ID"],
    note: "Use Teaching, Committee, Advising, Administration, Other, or Unclassified. For Teaching, supply the allocation ID of the class delivered. Leave the allocation blank for other purposes.",
  },
  "activity-mix": {
    columns: ["Employee ID", "Date", "Activity", "Hours"],
    note: "Enter daily category totals for a faculty member with a filed AR for this cutoff. Use Research, Advising, Administration, Public service, or Other. Teaching comes from dated AR entries.",
  },
  "absence-coverage": {
    columns: [
      "Employee ID",
      "Date",
      "Scheduled hours",
      "Approved leave hours",
      "Other confirmed absence",
    ],
    note: "Include every scheduled faculty-day in the cutoff. Enter zero for attended hours lost. Approved leave and other confirmed absence are separate parts of scheduled duty.",
  },
  "section-demand": {
    columns: ["Allocation ID", "Enrollment", "Seats", "Waitlist"],
    note: "Enter confirmed section counts for this cutoff. Use zero for an empty enrollment or waitlist and a positive seat capacity.",
  },
};
export default function PlanningImport({
  view,
  period,
  rows,
  onSaved,
}: {
  view: string;
  period: string;
  rows: Row[];
  onSaved: () => void;
}) {
  const format = formats[view as keyof typeof formats];
  const input = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  if (!format) return null;
  async function template() {
    try {
      const { utils, writeFile } = await import("@e965/xlsx");
      const wb = utils.book_new();
      const sheet = utils.aoa_to_sheet([format.columns]);
      sheet["!cols"] = format.columns.map((c) => ({
        wch: Math.max(18, c.length + 2),
      }));
      utils.book_append_sheet(wb, sheet, "Data");
      utils.book_append_sheet(
        wb,
        utils.aoa_to_sheet([
          [format.note],
          ["Cutoff", period],
          ["Use YYYY-MM-DD dates. The import updates matching records."],
        ]),
        "Instructions",
      );
      if (rows.length)
        utils.book_append_sheet(wb, utils.json_to_sheet(rows), "Reference");
      writeFile(wb, `aris-${view}-input-${period}.xlsx`);
    } catch {
      setMessage("Unable to download the template.");
    }
  }
  async function upload(file: File) {
    setBusy(true);
    setMessage("");
    try {
      const { read, utils } = await import("@e965/xlsx");
      const wb = read(await file.arrayBuffer(), { cellDates: true });
      if (!wb.Sheets.Data) throw Error("Use the Data sheet from the template.");
      const data = utils.sheet_to_json<Record<string, unknown>>(
        wb.Sheets.Data,
        { defval: "" },
      );
      for (const row of data)
        if (row.Date instanceof Date) {
          const date = row.Date;
          row.Date = [
            date.getFullYear(),
            String(date.getMonth() + 1).padStart(2, "0"),
            String(date.getDate()).padStart(2, "0"),
          ].join("-");
        }
      const result = await saveResource<{ saved: number }>(
        `/analytics/${view}/${period}/data`,
        { rows: data },
        "PUT",
      );
      setMessage(`Saved ${result.saved} records.`);
      onSaved();
    } catch (e) {
      const apiError = e as { response?: { data?: { message?: string } } };
      setMessage(
        apiError.response?.data?.message ||
          (e instanceof Error ? e.message : "Import failed."),
      );
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }
  return (
    <Card>
      <details>
        <summary className="cursor-pointer text-sm font-semibold">
          Manage source data
        </summary>
        <p className="my-3 text-sm">{format.note}</p>
        <div className="flex flex-wrap gap-2">
          <GhostButton onClick={template}>Download template</GhostButton>
          <GhostButton disabled={busy} onClick={() => input.current?.click()}>
            {busy ? "Importing…" : "Import workbook"}
          </GhostButton>
          <input
            type="file"
            className="hidden"
            ref={input}
            accept=".xlsx"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void upload(f);
            }}
          />
        </div>
        {message && (
          <p role="status" className="mt-2 text-sm">
            {message}
          </p>
        )}
      </details>
    </Card>
  );
}
