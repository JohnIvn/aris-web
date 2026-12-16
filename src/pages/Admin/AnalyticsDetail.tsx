import PlanningImport from "./PlanningImport";
import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Card,
  CardHeader,
  GhostButton,
  PrimaryButton,
  SearchInput,
  StatCard,
  TablePagination,
  usePagination,
} from "@/components/ui";
import { useResource } from "@/hooks/useResource";
import { saveResource } from "@/services/dataSource";
import { coverageMatrix } from "./coverageMatrix";
import CutoffSettings from "./CutoffSettings";
import {
  detailSummary,
  reportNotes,
  type DetailView,
} from "./analyticsDetails";
import type { Report } from "./reportAnalytics";

const sources: Partial<Record<DetailView, string>> = {
  "meeting-documentation": "meeting-coverage",
  "review-performance": "approval-turnaround",
  "action-progress": "meeting-actions",
};
const control = "h-9 rounded-xl border border-[#dce5df] bg-white px-3 text-sm";
export default function AnalyticsDetail({
  view,
  period,
  title,
}: {
  view: DetailView;
  period: string;
  title: string;
}) {
  const resource = useResource<Report>(
    `/analytics/${sources[view] ?? view}?period=${period}`,
    { columns: [], rows: [] },
  );
  const [dept, setDept] = useState(""),
    [group, setGroup] = useState(""),
    [search, setSearch] = useState("");
  const [busy, setBusy] = useState(""),
    [error, setError] = useState("");
  const today = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Manila",
  }).format(new Date());
  const departments = [
    ...new Set(
      resource.data.rows.map((r) =>
        String(r.Department || "Unassigned department"),
      ),
    ),
  ].sort();
  const data = detailSummary(
    view,
    resource.data.rows.filter(
      (r) => !dept || String(r.Department || "Unassigned department") === dept,
    ),
    period,
    today,
  );
  const details = data.rows.filter(
    (r) =>
      (!group ||
        (String(r[data.field] ?? "Unspecified") === group &&
          (view !== "review-performance" || r["Days pending"] != null))) &&
      Object.values(r).some((v) =>
        String(v ?? "")
          .toLowerCase()
          .includes(search.toLowerCase()),
      ),
  );
  const matrix = coverageMatrix(view, data.rows, period);
  const cols = Object.keys(data.rows[0] ?? {});
  const paging = usePagination(details);
  const pick = (label: string) => {
    setGroup(label);
    paging.setPage(1);
  };
  const throughput =
    view === "weekly-throughput"
      ? data.points.map((point) => {
          const rows = data.rows.filter(
            (r) => r["Week starting"] === point.label,
          );
          return {
            week: point.label,
            Entered: rows.reduce((n, r) => n + Number(r.Entered), 0),
            Exited: rows.reduce((n, r) => n + Number(r.Exited), 0),
            Backlog: point.value,
          };
        })
      : [];
  const due = String(data.rows[0]?.Deadline ?? "");
  const dates = [
    ...new Set(
      [
        period,
        due,
        ...(period <= today && due > today ? [today] : []),
        ...data.rows.map((r) => String(r["First filed"] ?? "")),
      ].filter(Boolean),
    ),
  ].sort();
  const curve = dates.map((date) => {
    const fraction = (kind: string) => {
      if (date > today) return null;
      const expected = data.rows.filter((r) => r.Document === kind);
      return expected.length
        ? Math.round(
            (1000 *
              expected.filter(
                (r) => r["First filed"] && String(r["First filed"]) <= date,
              ).length) /
              expected.length,
          ) / 10
        : null;
    };
    return {
      date,
      at: Date.parse(date),
      AR: fraction("AR"),
      DTR: fraction("DTR"),
    };
  });
  async function acknowledge(id: string) {
    setBusy(id);
    setError("");
    try {
      await saveResource(`/analytics/payroll-handoff/${id}/receipt`, {}, "PUT");
      resource.reload();
    } catch {
      setError("Unable to record payroll receipt.");
    } finally {
      setBusy("");
    }
  }
  async function download() {
    try {
      const { utils, writeFile } = await import("@e965/xlsx");
      const wb = utils.book_new();
      utils.book_append_sheet(
        wb,
        utils.aoa_to_sheet([
          [title],
          ["Cutoff", period],
          ["Department", dept || "All"],
          ["Group", group || "All"],
          ["Search", search],
          [reportNotes[view]],
          ...data.metrics,
          [],
          [data.field, data.axis],
          ...data.points.map((p) => [p.label, p.value]),
        ]),
        "Summary",
      );
      utils.book_append_sheet(
        wb,
        utils.aoa_to_sheet([
          cols,
          ...details.map((r) => cols.map((c) => r[c])),
        ]),
        "Records",
      );
      if (matrix)
        utils.book_append_sheet(
          wb,
          utils.aoa_to_sheet([
            [matrix.title, ...matrix.headers],
            ...matrix.items.map((item) => [
              item.label,
              ...matrix.headers.map((h) => {
                const cell = item.cells.get(h);
                return cell ? `${cell.found}/${cell.total}` : null;
              }),
            ]),
          ]),
          "Coverage matrix",
        );
      if (view === "submission-timeliness")
        utils.book_append_sheet(
          wb,
          utils.aoa_to_sheet([
            ["Date", "AR filed (%)", "DTR filed (%)"],
            ...curve.map((r) => [r.date, r.AR, r.DTR]),
          ]),
          "Filing curve",
        );
      writeFile(wb, `aris-${view}-${period}.xlsx`);
    } catch {
      setError("Unable to export this workbook.");
    }
  }
  return (
    <div className="space-y-3">
      {view === "submission-timeliness" && (
        <CutoffSettings period={period} onSave={resource.reload} />
      )}
      <PlanningImport
        view={view}
        period={period}
        rows={data.rows}
        onSaved={resource.reload}
      />
      {resource.loading ? (
        <Card>Loading analytics…</Card>
      ) : resource.error ? (
        <Card>
          Unable to load the report.{" "}
          <GhostButton onClick={resource.reload}>Retry</GhostButton>
        </Card>
      ) : view === "submission-timeliness" &&
        !resource.data.rows.length ? null : (
        <>
          <div className="flex flex-wrap justify-between gap-2">
            <select
              className={control}
              aria-label="Department"
              value={dept}
              onChange={(e) => {
                setDept(e.target.value);
                pick("");
              }}
            >
              <option value="">All departments</option>
              {departments.map((d) => (
                <option key={d}>{d}</option>
              ))}
            </select>
            <PrimaryButton onClick={download}>Export workbook</PrimaryButton>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {data.metrics.map(([name, value]) => (
              <StatCard key={name} label={name} value={value} />
            ))}
          </div>
          <Card>
            <CardHeader
              title={
                view === "submission-timeliness"
                  ? "Cumulative faculty filings"
                  : title
              }
              titleColor="#314c3a"
              description={reportNotes[view]}
            />
            {data.points.length > 0 ? (
              <div className="mt-4 h-64 text-xs">
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  {view === "submission-timeliness" ? (
                    <LineChart data={curve}>
                      <CartesianGrid stroke="#e5ece7" />
                      <XAxis
                        dataKey="at"
                        type="number"
                        domain={["dataMin", "dataMax"]}
                        tickFormatter={(n) =>
                          new Date(n).toISOString().slice(5, 10)
                        }
                      />
                      <YAxis domain={[0, 100]} unit="%" />
                      <Tooltip
                        labelFormatter={(n) =>
                          new Date(Number(n)).toISOString().slice(0, 10)
                        }
                      />
                      <Legend />
                      <ReferenceLine
                        x={Date.parse(due)}
                        stroke="#ad772e"
                        strokeDasharray="4 3"
                        label="Deadline"
                      />
                      <Line dataKey="AR" type="stepAfter" stroke="#37764f" />
                      <Line dataKey="DTR" type="stepAfter" stroke="#4684aa" />
                    </LineChart>
                  ) : view === "weekly-throughput" ? (
                    <BarChart data={throughput}>
                      <CartesianGrid vertical={false} />
                      <XAxis dataKey="week" />
                      <YAxis allowDecimals={false} />
                      <Tooltip />
                      <Legend />
                      {["Entered", "Exited", "Backlog"].map((key, i) => (
                        <Bar
                          key={key}
                          dataKey={key}
                          fill={["#4684aa", "#37764f", "#b87524"][i]}
                          onClick={(_, index) => pick(throughput[index].week)}
                        />
                      ))}
                    </BarChart>
                  ) : (
                    <BarChart data={data.points} margin={{ bottom: 15 }}>
                      <CartesianGrid vertical={false} stroke="#e5ece7" />
                      <XAxis
                        dataKey="label"
                        tick={{ fontSize: 10 }}
                        tickFormatter={(s) =>
                          s.length > 18 ? s.slice(0, 17) + "…" : s
                        }
                      />
                      <YAxis width={38} />
                      <Tooltip />
                      <Bar
                        name={data.axis}
                        dataKey="value"
                        fill="#37764f"
                        maxBarSize={55}
                        cursor="pointer"
                        onClick={(_, i) => pick(data.points[i].label)}
                      />
                    </BarChart>
                  )}
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="py-5 text-sm text-[#68776d]">
                No qualifying data for this chart.
              </p>
            )}
          </Card>
          {matrix && matrix.items.length > 0 && (
            <Card>
              <CardHeader title={matrix.title} titleColor="#314c3a" />
              <div className="mt-3 max-h-80 overflow-auto">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-white">
                    <tr>
                      <th>
                        {view === "scheduled-classes"
                          ? "Course and section"
                          : "Faculty"}
                      </th>
                      {matrix.headers.map((h) => (
                        <th className="p-2" key={h}>
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {matrix.items.map((item) => (
                      <tr key={item.label}>
                        <th className="p-2 font-medium">{item.label}</th>
                        {matrix.headers.map((h) => {
                          const cell = item.cells.get(h);
                          return (
                            <td
                              key={h}
                              className="p-2 text-center tabular-nums"
                              style={{
                                backgroundColor: cell
                                  ? (view === "scheduled-classes"
                                      ? "rgba(58,125,78,"
                                      : "rgba(195,130,50,") +
                                    (0.06 + (0.32 * cell.found) / cell.total) +
                                    ")"
                                  : undefined,
                              }}
                            >
                              {cell ? `${cell.found}/${cell.total}` : "?"}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
          <Card>
            <CardHeader title="Supporting records" titleColor="#314c3a" />
            <div className="my-3 flex flex-wrap gap-2">
              <select
                className={control}
                aria-label={data.field}
                value={group}
                onChange={(e) => pick(e.target.value)}
              >
                <option value="">All {data.field.toLowerCase()} groups</option>
                {data.points.map((p) => (
                  <option key={p.label}>{p.label}</option>
                ))}
              </select>
              <SearchInput
                value={search}
                onChange={(v) => {
                  setSearch(v);
                  paging.setPage(1);
                }}
                placeholder="Search records"
              />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#f2f6f3]">
                  <tr>
                    {cols.map((c) => (
                      <th className="whitespace-nowrap p-3" key={c}>
                        {c}
                      </th>
                    ))}
                    {view === "payroll-handoff" && <th>Receipt</th>}
                  </tr>
                </thead>
                <tbody>
                  {paging.pageItems.map((r, i) => (
                    <tr className="border-b border-[#edf1ee]" key={i}>
                      {cols.map((c) => (
                        <td className="p-3" key={c}>
                          {r[c] ?? "—"}
                        </td>
                      ))}
                      {view === "payroll-handoff" && (
                        <td>
                          {r.Handoff === "Awaiting receipt" && (
                            <GhostButton
                              disabled={!!busy}
                              onClick={() =>
                                acknowledge(String(r["Report ID"]))
                              }
                            >
                              Acknowledge receipt
                            </GhostButton>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!details.length && (
              <p className="py-3 text-sm">No matching records.</p>
            )}
            <TablePagination
              total={paging.total}
              page={paging.page}
              pageSize={paging.pageSize}
              onPageChange={paging.setPage}
            />
          </Card>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
