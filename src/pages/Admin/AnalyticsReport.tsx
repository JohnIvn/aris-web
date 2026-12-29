import AnalyticsDetail from "./AnalyticsDetail";
import { detailViews, type DetailView } from "./analyticsDetails";
import { useState } from "react";
import { Download } from "lucide-react";
import { Badge, Card, CardHeader, GhostButton, PageTitle, PrimaryButton, SearchInput, StatCard, TablePagination, usePagination } from "@/components/ui";
import ReportGraph from "./ReportGraph";
import AttendanceMonitoring from "./AttendanceMonitoring";
import { useResource } from "@/hooks/useResource";
import { analyze, previousCutoff, type Report, type ReportSlug } from "./reportAnalytics";

const control = "h-9 rounded-xl border border-[#e2e8e4] bg-white px-3 text-[13px] text-[#3d4a41]";
const format = new Intl.NumberFormat("en-PH", { maximumFractionDigits: 1 });
const empty: Report = { columns: [], rows: [] };

// Each report places its main comparison beside or above the measures it explains.
const metricRow = "grid grid-cols-1 gap-3 sm:grid-cols-3";
const metricRail = "grid gap-3 sm:grid-cols-3 xl:grid-cols-1";
const reportLayouts: Record<Exclude<ReportSlug,"submission-timeliness">, [string, string, string]> = {
  "cutoff-completion": ["grid gap-3 xl:grid-cols-[2fr_1fr]", metricRail + " xl:col-start-2 xl:row-start-1", "min-w-0 xl:col-start-1 xl:row-start-1 self-center"],
  "teaching-coverage": ["grid gap-3", metricRow, "min-w-0"],
  "attendance-exceptions": ["grid gap-3 xl:grid-cols-[1fr_2fr]", metricRail, "min-w-0 self-center"],
  "meeting-coverage": ["flex flex-col gap-3", metricRow, "min-w-0 order-first"],
  "approval-turnaround": ["grid gap-3 xl:grid-cols-[minmax(0,3fr)_minmax(14rem,1fr)]", metricRail + " xl:col-start-2 xl:row-start-1", "min-w-0 xl:col-start-1 xl:row-start-1"],
  "meeting-actions": ["grid gap-3", metricRow, "min-w-0"],
  "faculty-timeline": ["flex flex-col gap-3", metricRow, "min-w-0 order-first"],
};

export default function AnalyticsReport({ slug, title, description }: {
  slug: ReportSlug; title: string; description: string;
}) {
  const [view,setView] = useState<DetailView|"overview">(slug === "submission-timeliness" ? slug : "overview");
  const today = new Date();
  const [month, setMonth] = useState(() => today.getFullYear() + "-" + String(today.getMonth() + 1).padStart(2, "0"));
  const [half, setHalf] = useState(today.getDate() <= 15 ? "01" : "16");
  const period = month + "-" + half;
  return (
    <section className="pb-2">
      <PageTitle title={title} subtitle={description} action={<>
        <label className="flex items-center gap-2 text-xs text-[#5a6b5e]">Month
          <input type="month" className={control} value={month} onChange={e => {
            if (e.target.value && e.target.validity.valid) setMonth(e.target.value);
          }} />
        </label>
        <select aria-label="Reporting cutoff" className={control} value={half} onChange={e => setHalf(e.target.value)}>
          <option value="01">1st–15th</option><option value="16">16th–end of month</option>
        </select>
      </>} />
      {slug === "attendance-exceptions" && <AttendanceMonitoring />}
      {slug !== "submission-timeliness" && <div className="mb-4 flex flex-wrap gap-2" aria-label="Report views">
        {([["overview","Overview"], ...detailViews[slug]] as const).map(([key,label]) =>
          <button type="button" key={key} aria-pressed={view===key} onClick={()=>setView(key)}
            className={`rounded-xl border px-3 py-2 text-xs font-semibold ${view===key?"border-[#37764f] bg-[#37764f] text-white":"border-[#dce5df] bg-white text-[#526559]"}`}>{label}</button>)}
      </div>}
      {view==="overview" && slug!=="submission-timeliness" ? <ReportBody key={period} slug={slug} period={period} title={title} />
        : <AnalyticsDetail key={period+view} period={period} view={view==="overview"?"submission-timeliness":view}
            title={detailViews[slug].find(([key])=>key===view)?.[1]??title}/>}
    </section>
  );
}

function ReportBody({ slug, period, title }: { slug: Exclude<ReportSlug,"submission-timeliness">; period: string; title: string }) {
  const prior = previousCutoff(period);
  const current = useResource<Report>(`/analytics/${slug}?period=${period}`, empty);
  const previous = useResource<Report>(`/analytics/${slug}?period=${prior}`, empty);
  const [department, setDepartment] = useState("");
  const [category, setCategory] = useState("");
  const [day, setDay] = useState("");
  const [search, setSearch] = useState("");
  const [exportError, setExportError] = useState(false);
  const deptName = (value: unknown) => String(value || "Unassigned department");
  const departments = [...new Set([...current.data.rows, ...previous.data.rows].map(row => deptName(row.Department)))].sort();
  const forDepartment = (report: Report) => department ? report.rows.filter(row => deptName(row.Department) === department) : report.rows;
  const records = forDepartment(current.data);
  const summary = analyze(slug, records);
  const baseline = analyze(slug, forDepartment(previous.data));
  const comparisonReady = !previous.loading && !previous.error;
  const term = search.trim().toLowerCase();
  const selected = category ? summary.groups.find(group => group.label === category)?.rows ?? [] : records;
  const details = selected.filter(row => (!day || row.Date === day) &&
    (!term || Object.values(row).some(value => String(value ?? "").toLowerCase().includes(term))));
  const pagination = usePagination(details);


  async function exportWorkbook() {
    try {
      setExportError(false);
      const { utils, writeFile } = await import("@e965/xlsx");
      const workbook = utils.book_new();
      const overview = [
        [title], ["Cutoff starting", period], ["Department", department || "All departments"],
        [], ["Indicator", "Unit", period, prior, "Basis for selected cutoff"],
        ...summary.metrics.map((metric, index) => [metric.label, metric.unit?.trim() || "count", metric.value,
          comparisonReady ? baseline.metrics[index].value : null, metric.detail]),
        [], [summary.title, summary.unit], ...summary.groups.map(group => [group.label, group.value]),
      ];
      utils.book_append_sheet(workbook, utils.aoa_to_sheet(overview), "Summary");
      utils.book_append_sheet(workbook, utils.aoa_to_sheet([
        ["Group", category || "All records"], ["Date", day || "All dates"], ["Search", search], [],
        current.data.columns, ...details.map(row => current.data.columns.map(column => row[column])),
      ]), "Filtered records");
      writeFile(workbook, `aris-${slug}-${period}.xlsx`);
    } catch {
      setExportError(true);
    }
  }

  if (current.loading) return <Card><p role="status" className="text-sm text-[#5a6b5e]">Loading cutoff data…</p></Card>;
  if (current.error) return <Card><p role="alert" className="mb-3 text-sm">Unable to load this cutoff.</p><GhostButton onClick={current.reload}>Retry</GhostButton></Card>;
  const [panelLayout, metricLayout, graphLayout] = reportLayouts[slug];
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <select aria-label="Department" className={control} value={department} onChange={e => {
          setDepartment(e.target.value); setCategory(""); setDay(""); pagination.setPage(1);
        }}>
          <option value="">All departments</option>
          {departments.map(name => <option key={name}>{name}</option>)}
        </select>
        <PrimaryButton onClick={exportWorkbook}><Download size={15} />Export workbook</PrimaryButton>
      </div>
      {exportError && <p role="alert" className="text-sm">Could not download the workbook. Try exporting again.</p>}
      <div className={panelLayout}>
      <div className={metricLayout}>
        {summary.metrics.map((metric, i) => {
          const priorValue = baseline.metrics[i].value;
          const delta = metric.value != null && priorValue != null ? metric.value - priorValue : null;
          return <StatCard key={metric.label} label={metric.label} value={metric.value == null ? "—" : format.format(metric.value) + (metric.unit ?? "")}
            detail={metric.detail} footer={<p className="mt-3 border-t border-[#edf1ee] pt-2 text-[11.5px] text-[#5a6b5e]">
              {comparisonReady && delta != null
                ? `${delta > 0 ? "+" : ""}${format.format(delta)}${metric.unit === "%" ? " pp" : metric.unit || ""} vs. cutoff starting ${prior}`
                : previous.loading ? "Loading comparison…" : "Comparison unavailable"}
            </p>} />;
        })}
      </div>
        <div className={graphLayout}><ReportGraph slug={slug} period={period} rows={records} summary={summary}
          prior={comparisonReady ? baseline : null} group={category} day={day}
          pickGroup={value => { setCategory(value); pagination.setPage(1); }}
          pickDay={value => { setDay(value); pagination.setPage(1); }} /></div>
      </div>
      {previous.error && <button className="text-xs text-[#3a7d4e] underline" onClick={previous.reload}>Retry previous cutoff comparison</button>}
      <Card>
        <CardHeader title="Supporting records" titleColor="#3d4a41" description={[category, day].filter(Boolean).join(" / ") || undefined}
          action={(category || day) && <GhostButton onClick={() => { setCategory(""); setDay(""); pagination.setPage(1); }}>Clear filters</GhostButton>} />
        <div className="my-3"><SearchInput placeholder="Search records" value={search} onChange={value => { setSearch(value); pagination.setPage(1); }} /></div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[12.5px] text-[#3d4a41]">
            <thead className="border-y border-[#e2e8e4] bg-[#f7f9f8] text-[11px] text-[#6b7a6f]"><tr>{current.data.columns.map(col => <th key={col} scope="col" className="whitespace-nowrap px-3 py-2.5 font-semibold">{col}</th>)}</tr></thead>
            <tbody>{pagination.pageItems.map((row, i) => <tr key={i} className="border-b border-[#edf1ee] hover:bg-[#f8faf9]">
              {current.data.columns.map(col => <td key={col} className="px-3 py-3">{col.toLowerCase().endsWith("status") && row[col] ? <Badge>{row[col]}</Badge> : row[col] ?? "—"}</td>)}
            </tr>)}</tbody>
          </table>
          {!details.length && <p className="py-5 text-center text-sm text-[#68776d]">{records.length ? "No matching records." : "No records for this selection."}</p>}
        </div>
        <TablePagination total={pagination.total} page={pagination.page} pageSize={pagination.pageSize} onPageChange={pagination.setPage} />
      </Card>
    </div>
  );
}
