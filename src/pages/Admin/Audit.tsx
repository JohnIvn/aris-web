import { useState, useMemo } from "react";
import { useNavigate } from "react-router";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import { BRAND } from "@/config/navigation";
import { useResource } from "@/hooks/useResource";
import {
  Card,
  PageTitle,
  GhostButton,
  PrimaryButton,
  SearchInput,
  Badge,
  Avatar,
  Tabs,
  initialsColor,
  Modal,
  arTable,
  dtrTable,
  statusTone,
  StatCard,
  StatGrid,
  TablePagination,
  type RecordKind,
  type RecordPayload,
  type StatusKind,
} from "@/components/ui";

import {
  buildStageChartData,
  resolveCurrentApprovalFlow,
  type PipelineStage,
} from "./auditPipeline";

export type ApprovalStage = PipelineStage;

// Audit trail scoped to AR (Accomplishment Report) / DTR (Daily Time Record) submissions.
export type AuditLog = {
  id?: string;
  actor: string;
  init: string;
  type: RecordKind;
  action: string;
  target: string;
  time: string;
  result: StatusKind;
  stage?: string;
  stage_role?: string;
  stage_key?: string;
  stage_order?: number;
  payroll_availability?: boolean;
  payroll_received?: boolean;
  record: RecordPayload;
};

export type AuditApiResponse = {
  logs: AuditLog[];
  stats?: {
    total: number;
    submitted: number;
    approved: number;
    rejected: number;
    flagged: number;
    missing: number;
  };
  stages?: ApprovalStage[];
};

const csvCell = (value: unknown) => {
  const text = value == null ? "" : String(value);
  return `"${text.replace(/"/g, '""')}"`;
};

const formatExportTime = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toISOString();
};

type CustomTooltipProps = {
  active?: boolean;
  payload?: Array<{ payload: Record<string, unknown> }>;
  label?: string | number;
};

function CustomBarTooltip({
  active,
  payload,
  typeFilter = "All",
}: CustomTooltipProps & { typeFilter?: "All" | "AR" | "DTR" }) {
  if (active && payload && payload.length) {
    const data = payload[0].payload as { name?: string; code?: string; ar?: number; dtr?: number };
    return (
      <div className="bg-white rounded-xl shadow-lg border border-[#e2e8e4] p-3 text-[12px] space-y-1">
        <p className="font-bold text-[#111c14] border-b border-[#eef1ef] pb-1">
          {data.name} {data.code ? `(${data.code})` : ""}
        </p>
        {typeFilter !== "DTR" && (
          <p className="text-[#2f7043] flex items-center justify-between gap-4">
            <span>Accomplishment Reports:</span>
            <span className="font-semibold">{data.ar ?? 0}</span>
          </p>
        )}
        {typeFilter !== "AR" && (
          <p className="text-[#2b6ca3] flex items-center justify-between gap-4">
            <span>DTR Records:</span>
            <span className="font-semibold">{data.dtr ?? 0}</span>
          </p>
        )}
      </div>
    );
  }
  return null;
}

function CustomPieTooltip({ active, payload }: CustomTooltipProps) {
  if (active && payload && payload.length) {
    const data = payload[0].payload as { name?: string; value?: number };
    return (
      <div className="bg-white rounded-xl shadow-lg border border-[#e2e8e4] p-2.5 text-[12px]">
        <p className="font-bold text-[#111c14]">{data.name}</p>
        <p className="text-[#5a6b5e] mt-0.5">
          <span className="font-semibold text-[#111c14]">{data.value} records</span>
        </p>
      </div>
    );
  }
  return null;
}

const demoAuditLogs: AuditLog[] = [
  {
    actor: "Dr. Maria Santos",
    init: "MS",
    type: "AR",
    action: "AR submitted",
    target: "Sep Cycle 1 · 18 outputs",
    time: "12:41 PM",
    result: "Submitted",
    stage: "Pending",
    stage_order: 1,
    record: {
      period: "September Cycle 1",
      reference: "AR-2026-0917-0142",
      facultyName: "Dr. Maria Santos",
      facultyNumber: "214",
      college: "College of Engineering",
      tables: [
        arTable("CS 102 — WEB DEVELOPMENT", "September 1–12, 2026", [
          ["CS 102", "BSIT 3A", 3, "Monday", "7:00AM–10:00AM", "CONGRESS"],
          ["CS 102", "BSIT 3B", 3, "Tuesday", "1:00PM–4:00PM", "CONGRESS"],
          ["CS 301", "BSCS 3A", 3, "Thursday", "8:00AM–11:00AM", "CONGRESS"],
        ]),
      ],
      topics: "a) HTML document structure\nb) Semantic tags and accessibility",
      tasks:
        "a) Discussed semantic elements and their use.\nb) Hands-on activity: build a personal profile page.\nc) Uploaded reference materials to G-Class.",
      notes: "Class suspended on September 8 due to typhoon; make-up session held on September 12.",
      attachment: "AR_Santos_SepCycle1.pdf · 1.2 MB",
      reviewer: "Department Chairperson",
      reviewedAt: "September 17, 2026 · 12:41 PM",
      remark: "Received and queued for Department validation.",
    },
  },
  {
    actor: "Ana Bautista (HR)",
    init: "AB",
    type: "AR",
    action: "AR rejected by HR",
    target: "Missing output attachments",
    time: "12:19 PM",
    result: "Rejected",
    stage: "HR",
    stage_order: 3,
    record: {
      period: "September Cycle 1",
      reference: "AR-2026-0917-0138",
      facultyName: "Marco Dela Cruz",
      facultyNumber: "342",
      college: "Arts & Sciences",
      tables: [
        arTable("GE 101 — UNDERSTANDING THE SELF", "September 2–11, 2026", [
          ["GE 101", "BSIT 1A", 3, "Wednesday", "9:00AM–12:00PM", "CONGRESS"],
        ]),
      ],
      topics: "a) The self from a philosophical perspective",
      tasks: "a) Lecture and small-group discussion.\nb) Reflection paper assigned and collected.",
      reviewer: "HR Office — Ana Bautista",
      reviewedAt: "September 17, 2026 · 12:19 PM",
      remark: "Returned to faculty. No output attachments were included for the September 11 session.",
    },
  },
  {
    actor: "James Reyes",
    init: "JR",
    type: "DTR",
    action: "DTR flagged · wrong name",
    target: "Name mismatch vs. roster",
    time: "11:58 AM",
    result: "Flagged",
    record: {
      period: "September Cycle 1",
      reference: "DTR-2026-0917-0121",
      facultyName: "James Reyes",
      facultyNumber: "301",
      college: "College of Engineering",
      tables: [
        dtrTable("DTR — September 1–15, 2026", "22 days logged", [
          ["Sep 01", "7:52 AM", "5:04 PM", 8.2],
          ["Sep 02", "8:31 AM", "5:10 PM", 7.7],
          ["Sep 03", "7:45 AM", "5:00 PM", 8.3],
        ]),
      ],
      attachment: "DTR_Reyes_SepCycle1.xlsx · 84 KB",
      reviewer: "HR Office — Ana Bautista",
      reviewedAt: "September 17, 2026 · 11:58 AM",
      remark: "Biometric entry “J. Reyes” does not match the roster entry “James R. Reyes”. Awaiting HR confirmation.",
    },
  },
];

const AUDIT_PAGE_SIZE = 10;

type SortField = "default" | "actor" | "type" | "stage" | "reference" | "time" | "result";
type SortDir = "asc" | "desc";

function parseLogTimestamp(log: AuditLog): number {
  const candidates = [log.record?.reviewedAt?.split("·")[0]?.trim(), log.time];
  for (const c of candidates) {
    if (!c) continue;
    const ms = Date.parse(c);
    if (!Number.isNaN(ms)) return ms;
  }
  return 0;
}

export default function Audit() {
  const navigate = useNavigate();
  const { data: rawData, loading, error, reload } = useResource<AuditApiResponse | AuditLog[]>(
    "/audit",
    demoAuditLogs,
  );
  const { data: rawFlowStages, reload: reloadStages } = useResource<ApprovalStage[]>(
    "/approvals/stages",
    [],
  );

  const [tab, setTab] = useState("All");
  const [typeFilter, setTypeFilter] = useState<"All" | "AR" | "DTR">("All");
  const [pipelineTypeFilter, setPipelineTypeFilter] = useState<"All" | "AR" | "DTR">("All");
  const [stageFilter, setStageFilter] = useState("All");
  const [collegeFilter, setCollegeFilter] = useState("All");
  const [periodFilter, setPeriodFilter] = useState("All");
  const [sortBy, setSortBy] = useState<SortField>("default");
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [showExportConfirm, setShowExportConfirm] = useState(false);
  const [showExportSuccess, setShowExportSuccess] = useState(false);

  const openDetail = (log: AuditLog, idx: number) => {
    const key = log.id || log.record.reference;
    navigate(`/audit/${encodeURIComponent(key)}`, { state: { log, idx } });
  };

  // Normalize data from either array or enveloped response
  const logs: AuditLog[] = useMemo(() => {
    if (Array.isArray(rawData)) return rawData;
    if (rawData && Array.isArray((rawData as AuditApiResponse).logs)) {
      return (rawData as AuditApiResponse).logs;
    }
    return demoAuditLogs;
  }, [rawData]);

  const stages: ApprovalStage[] = useMemo(() => {
    const auditStages =
      rawData && !Array.isArray(rawData) ? (rawData as AuditApiResponse).stages : undefined;
    return resolveCurrentApprovalFlow(rawFlowStages, auditStages);
  }, [rawFlowStages, rawData]);

  const tabs = [
    "All",
    "Approved",
    "Pending",
    "Rejected",
  ];

  const typeTabs = ["All", "AR", "DTR"];

  const collegeOptions = useMemo(() => {
    const set = new Set<string>();
    for (const l of logs) {
      const c = l.record?.college?.trim();
      if (c && c !== "—") set.add(c);
    }
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [logs]);

  const periodOptions = useMemo(() => {
    const set = new Set<string>();
    for (const l of logs) {
      const p = l.record?.period?.trim();
      if (p) set.add(p);
    }
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [logs]);

  const normalizedSearch = search.trim().toLowerCase();

  const handleSort = (field: Exclude<SortField, "default">) => {
    if (sortBy === field) {
      if (sortDir === "asc") {
        setSortDir("desc");
      } else {
        setSortBy("default");
        setSortDir("desc");
      }
    } else {
      setSortBy(field);
      setSortDir(field === "time" ? "desc" : "asc");
    }
    setPage(1);
  };

  const hasActiveFilters =
    tab !== "All" ||
    typeFilter !== "All" ||
    stageFilter !== "All" ||
    collegeFilter !== "All" ||
    periodFilter !== "All" ||
    sortBy !== "default" ||
    normalizedSearch.length > 0;

  const resetFilters = () => {
    setTab("All");
    setTypeFilter("All");
    setStageFilter("All");
    setCollegeFilter("All");
    setPeriodFilter("All");
    setSortBy("default");
    setSortDir("desc");
    setSearch("");
    setPage(1);
  };

  const rows = useMemo(() => {
    const filtered = logs.filter((l) => {
      const matchesTab = tab === "All" || l.result === tab;
      const matchesType = typeFilter === "All" || l.type === typeFilter;
      const matchesStage =
        stageFilter === "All" || (l.stage && l.stage.toLowerCase() === stageFilter.toLowerCase());
      const matchesCollege =
        collegeFilter === "All" || (l.record?.college?.trim() ?? "") === collegeFilter;
      const matchesPeriod =
        periodFilter === "All" || (l.record?.period?.trim() ?? "") === periodFilter;

      const matchesSearch =
        !normalizedSearch ||
        [l.actor, l.action, l.target, l.record.reference, l.record.college, l.record.period, l.stage || ""]
          .some((val) => val?.toLowerCase().includes(normalizedSearch));

      return matchesTab && matchesType && matchesStage && matchesCollege && matchesPeriod && matchesSearch;
    });

    if (sortBy === "default") return filtered;

    const dir = sortDir === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      switch (sortBy) {
        case "actor":
          return dir * a.actor.localeCompare(b.actor);
        case "type":
          return dir * a.type.localeCompare(b.type);
        case "stage": {
          const orderDiff = (a.stage_order ?? 999) - (b.stage_order ?? 999);
          if (orderDiff !== 0) return dir * orderDiff;
          return dir * (a.stage || "").localeCompare(b.stage || "");
        }
        case "reference":
          return dir * (a.record?.reference || "").localeCompare(b.record?.reference || "");
        case "result":
          return dir * a.result.localeCompare(b.result);
        case "time": {
          const diff = parseLogTimestamp(a) - parseLogTimestamp(b);
          if (diff !== 0) return dir * diff;
          return dir * a.time.localeCompare(b.time);
        }
        default:
          return 0;
      }
    });
  }, [logs, tab, typeFilter, stageFilter, collegeFilter, periodFilter, normalizedSearch, sortBy, sortDir]);

  const pageCount = Math.max(1, Math.ceil(rows.length / AUDIT_PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pageStart = (currentPage - 1) * AUDIT_PAGE_SIZE;
  const pageRows = rows.slice(pageStart, pageStart + AUDIT_PAGE_SIZE);
  const visibleRows = pageRows.map((log, index) => ({ log, index: pageStart + index }));

  const count = (r: string) => logs.filter((l) => l.result === r).length;

  const stats = [
    ["Total Submissions", String(logs.length)],
    ["Approved / Released", String(count("Approved"))],
    ["Pending", String(count("Pending"))],
    ["Rejected", String(count("Rejected"))],
  ];

  // --- CHART 1: Pipeline across Stages ---
  const stageChartData = useMemo(() => {
    return buildStageChartData(stages, logs, pipelineTypeFilter);
  }, [stages, logs, pipelineTypeFilter]);

  const stageFilterOptions = useMemo(() => {
    return buildStageChartData(stages, logs, typeFilter);
  }, [stages, logs, typeFilter]);

  // --- CHART 2: Outcomes Distribution ---
  const outcomePalette: Record<string, string> = {
    Approved: BRAND,
    Pending: "#d99a2b",
    Rejected: "#c0392b",
  };

  const outcomeChartData = useMemo(() => {
    const categories: StatusKind[] = ["Approved", "Pending", "Rejected"];
    return categories
      .map((cat) => ({
        name: cat,
        value: logs.filter((l) => l.result === cat).length,
        color: outcomePalette[cat] || "#8fa394",
      }))
      .filter((entry) => entry.value > 0);
  }, [logs]);

  const totalOutcomeCount = useMemo(() => {
    return outcomeChartData.reduce((acc, curr) => acc + curr.value, 0);
  }, [outcomeChartData]);

  const exportRows = () => {
    const header = ["Actor", "Type", "Approval Stage", "Event", "Details", "Time", "Result", "Reference"];
    const body = rows.map((log) => [
      log.actor,
      log.type,
      log.stage || "—",
      log.action,
      log.target,
      formatExportTime(log.time),
      log.result,
      log.record.reference,
    ]);
    const csv = [header, ...body].map((row) => row.map(csvCell).join(",")).join("\r\n");
    const blob = new Blob([`\uFEFF${csv}\r\n`], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `aris-audit-logs-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setShowExportConfirm(false);
    setShowExportSuccess(true);
  };

  return (
    <div className="pb-2">
      <PageTitle
        title="Audit Logs"
        subtitle="Immutable trail of every AR (Accomplishment Report) & DTR submission, verified across approval stages."
        action={
          <div className="grid w-full grid-cols-2 gap-2 xl:flex xl:w-auto xl:flex-wrap">
            <PrimaryButton
              className="col-span-2 w-full justify-center whitespace-nowrap sm:col-span-1 xl:w-auto"
              onClick={() => navigate("/approvals/workflow")}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4">
                <circle cx="6" cy="6" r="3" />
                <circle cx="18" cy="18" r="3" />
                <path d="M6 9v9a2 2 0 002 2h7" />
                <path d="M15 6h1a2 2 0 012 2v7" />
              </svg>
              Approval Flow
            </PrimaryButton>
            <GhostButton className="w-full justify-center whitespace-nowrap xl:w-auto" onClick={() => { reload(); reloadStages(); }}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4">
                <path d="M23 4v6h-6M1 20v-6h6" />
                <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
              </svg>
              Refresh
            </GhostButton>
            <GhostButton className="w-full justify-center whitespace-nowrap xl:w-auto" onClick={() => setShowExportConfirm(true)}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" className="w-4 h-4">
                <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3" />
              </svg>
              Export CSV
            </GhostButton>
          </div>
        }
      />

      {/* Confirm Export Modal */}
      <Modal
        isOpen={showExportConfirm}
        onClose={() => setShowExportConfirm(false)}
        title="Confirm Export"
        icon={
          <div className="w-14 h-14 rounded-full flex items-center justify-center bg-[#e7f1fa] text-[#2b6ca3]">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-7 h-7">
              <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3" />
            </svg>
          </div>
        }
        actions={
          <>
            <GhostButton onClick={() => setShowExportConfirm(false)}>Cancel</GhostButton>
            <PrimaryButton onClick={exportRows}>Yes, Export ({rows.length} rows)</PrimaryButton>
          </>
        }
      >
        Are you sure you want to export the filtered audit log records to a CSV spreadsheet?
      </Modal>

      {/* Export Success Modal */}
      <Modal
        isOpen={showExportSuccess}
        onClose={() => setShowExportSuccess(false)}
        title="Export Successful"
        icon={
          <div className="w-14 h-14 rounded-full flex items-center justify-center bg-[#eaf4ee] text-[#2f7043]">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-7 h-7">
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
          </div>
        }
        actions={<PrimaryButton onClick={() => setShowExportSuccess(false)}>OK</PrimaryButton>}
      >
        The audit log records have been exported and downloaded.
      </Modal>

      <StatGrid className="mb-4">
        {stats.map(([l, v]) => (
          <StatCard key={l} label={l} value={v} />
        ))}
      </StatGrid>

      {/* --- VISUAL ANALYTICS & GRAPHS --- */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-4">
        {/* Graph 1: Approval Pipeline & Submission Volume (Bar Chart) */}
        <Card className="flex flex-col min-h-[300px]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
            <div>
              <h2 className="text-[14px] font-semibold text-[#111c14]">Approval Pipeline &amp; Submissions</h2>
              <p className="text-[12px] text-[#8fa394]">Volume verified across official approval stages</p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <select
                aria-label="Approval pipeline route"
                value={pipelineTypeFilter}
                onChange={(e) => setPipelineTypeFilter(e.target.value as "All" | "AR" | "DTR")}
                className="h-7 text-[11px] font-medium px-2 rounded-lg border bg-white focus:outline-none"
                style={{ borderColor: "#e2e8e4", color: "#3d4a41" }}
              >
                <option value="All">All routes</option>
                <option value="AR">AR route</option>
                <option value="DTR">DTR route</option>
              </select>
              <div className="flex items-center gap-3 text-[11px] font-medium">
                {pipelineTypeFilter !== "DTR" && (
                  <span className="flex items-center gap-1.5 text-[#3d4a41]">
                    <span className="w-2.5 h-2.5 rounded-sm" style={{ background: BRAND }} /> AR Reports
                  </span>
                )}
                {pipelineTypeFilter !== "AR" && (
                  <span className="flex items-center gap-1.5 text-[#3d4a41]">
                    <span className="w-2.5 h-2.5 rounded-sm" style={{ background: "#3f8ecc" }} /> DTR Attendance
                  </span>
                )}
              </div>
            </div>
          </div>
          <div className="flex-1 w-full min-h-[200px] mt-2">
            <ResponsiveContainer width="100%" height={210}>
              <BarChart data={stageChartData} margin={{ top: 10, right: 10, left: -24, bottom: 0 }}>
                <XAxis
                  dataKey="name"
                  tick={{ fill: "#8fa394", fontSize: 11 }}
                  tickFormatter={(value: string) => (value.length > 14 ? `${value.slice(0, 13)}…` : value)}
                  axisLine={{ stroke: "#eef1ef" }}
                  tickLine={false}
                />
                <YAxis allowDecimals={false} tick={{ fill: "#8fa394", fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip content={<CustomBarTooltip typeFilter={pipelineTypeFilter} />} />
                {pipelineTypeFilter !== "DTR" && <Bar dataKey="ar" fill={BRAND} radius={[5, 5, 0, 0]} maxBarSize={24} />}
                {pipelineTypeFilter !== "AR" && <Bar dataKey="dtr" fill="#3f8ecc" radius={[5, 5, 0, 0]} maxBarSize={24} />}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        {/* Graph 2: Audit Outcomes & Compliance Distribution (Donut Chart) */}
        <Card className="flex flex-col min-h-[300px]">
          <div className="flex items-center justify-between mb-2">
            <div>
              <h2 className="text-[14px] font-semibold text-[#111c14]">Audit Outcomes &amp; Compliance</h2>
              <p className="text-[12px] text-[#8fa394]">Status proportion across current cycle submissions</p>
            </div>
          </div>
          <div className="flex-1 flex flex-col sm:flex-row items-center justify-between gap-4 mt-2">
            <div className="relative w-full sm:w-1/2 h-[190px] flex items-center justify-center">
              <ResponsiveContainer width="100%" height={190}>
                <PieChart>
                  <Tooltip content={<CustomPieTooltip />} />
                  <Pie
                    data={outcomeChartData}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={52}
                    outerRadius={78}
                    paddingAngle={3}
                  >
                    {outcomeChartData.map((entry, index) => (
                      <Cell key={`outcome-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <span className="text-[20px] font-bold text-[#111c14] leading-none">
                  {totalOutcomeCount}
                </span>
                <span className="text-[10px] uppercase tracking-wide text-[#8fa394] mt-0.5 font-semibold">
                  Records
                </span>
              </div>
            </div>
            <div className="w-full sm:w-1/2 space-y-2 pr-1">
              {outcomeChartData.map((r) => (
                <div key={r.name} className="flex items-center justify-between text-[12px]">
                  <span className="flex items-center gap-2 truncate" style={{ color: "#3d4a41" }}>
                    <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: r.color }} />
                    <span className="truncate">{r.name}</span>
                  </span>
                  <span className="font-semibold text-[#111c14] ml-2 font-mono">
                    {r.value}{" "}
                    <span className="text-[#8fa394] text-[11px] font-normal">
                      ({totalOutcomeCount ? Math.round((r.value / totalOutcomeCount) * 100) : 0}%)
                    </span>
                  </span>
                </div>
              ))}
            </div>
          </div>
        </Card>
      </div>

      {/* --- TABLE CARD --- */}
      <Card className="min-w-0 overflow-hidden p-0">
        <div className="border-b" style={{ borderColor: "#eef1ef" }}>
          {/* Row 1: Primary status/type tabs + search */}
          <div className="flex min-w-0 flex-col gap-3 p-3 sm:p-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex min-w-0 flex-wrap items-center gap-2.5">
              <Tabs tabs={tabs} value={tab} onChange={(value) => { setTab(value); setPage(1); }} />
              <div className="w-full sm:w-auto [&>div]:grid [&>div]:w-full [&>div]:grid-cols-3 [&>div>button]:justify-center [&>div>button]:text-center sm:[&>div]:flex sm:[&>div]:w-fit sm:[&>div]:grid-cols-none">
                <Tabs tabs={typeTabs} value={typeFilter} onChange={(value) => { setTypeFilter(value as "All" | "AR" | "DTR"); setPage(1); }} />
              </div>
            </div>

            <div className="w-full min-w-0 lg:w-72">
              <SearchInput
                placeholder="Search faculty, reference, stage..."
                value={search}
                onChange={(value) => { setSearch(value); setPage(1); }}
                className="w-full"
              />
            </div>
          </div>

          {/* Row 2: Secondary filters + sort + summary */}
          <div
            className="flex flex-col gap-2.5 border-t px-3 py-2.5 sm:px-4 lg:flex-row lg:items-center lg:justify-between"
            style={{ borderColor: "#f2f4f2", background: "#fafbfa" }}
          >
            <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center sm:gap-3">
              {/* Approval Stage Selector */}
              <label className="flex items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#8fa394] whitespace-nowrap">
                  Stage
                </span>
                <select
                  value={stageFilter}
                  onChange={(e) => { setStageFilter(e.target.value); setPage(1); }}
                  className="h-8 flex-1 sm:flex-initial text-[12.5px] font-medium px-2.5 rounded-lg border bg-white focus:outline-none"
                  style={{ borderColor: "#e2e8e4", color: "#3d4a41" }}
                >
                  <option value="All">All Stages</option>
                  {stageFilterOptions.map((stg) => (
                    <option key={stg.name} value={stg.name}>
                      {stg.code}: {stg.name} ({stg.ar + stg.dtr})
                    </option>
                  ))}
                </select>
              </label>

              {/* College Filter */}
              {collegeOptions.length > 0 && (
                <label className="flex items-center gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#8fa394] whitespace-nowrap">
                    College
                  </span>
                  <select
                    value={collegeFilter}
                    onChange={(e) => { setCollegeFilter(e.target.value); setPage(1); }}
                    className="h-8 flex-1 sm:flex-initial sm:max-w-[200px] text-[12.5px] font-medium px-2.5 rounded-lg border bg-white focus:outline-none"
                    style={{ borderColor: "#e2e8e4", color: "#3d4a41" }}
                  >
                    <option value="All">All Colleges</option>
                    {collegeOptions.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </label>
              )}

              {/* Period Filter */}
              {periodOptions.length > 0 && (
                <label className="flex items-center gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#8fa394] whitespace-nowrap">
                    Period
                  </span>
                  <select
                    value={periodFilter}
                    onChange={(e) => { setPeriodFilter(e.target.value); setPage(1); }}
                    className="h-8 flex-1 sm:flex-initial sm:max-w-[200px] text-[12.5px] font-medium px-2.5 rounded-lg border bg-white focus:outline-none"
                    style={{ borderColor: "#e2e8e4", color: "#3d4a41" }}
                  >
                    <option value="All">All Periods</option>
                    {periodOptions.map((p) => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </select>
                </label>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2.5 lg:justify-end">
              <label className="flex items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#8fa394] whitespace-nowrap">
                  Sort
                </span>
                <select
                  value={sortBy === "default" ? "default" : `${sortBy}:${sortDir}`}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === "default") {
                      setSortBy("default");
                      setSortDir("desc");
                    } else {
                      const [f, d] = val.split(":") as [Exclude<SortField, "default">, SortDir];
                      setSortBy(f);
                      setSortDir(d);
                    }
                    setPage(1);
                  }}
                  className="h-8 text-[12.5px] font-medium px-2.5 rounded-lg border bg-white focus:outline-none"
                  style={{ borderColor: "#e2e8e4", color: "#3d4a41" }}
                >
                  <option value="default">Default Order</option>
                  <option value="time:desc">Time Logged (Newest)</option>
                  <option value="time:asc">Time Logged (Oldest)</option>
                  <option value="actor:asc">Faculty (A–Z)</option>
                  <option value="actor:desc">Faculty (Z–A)</option>
                  <option value="type:asc">Record Type (AR → DTR)</option>
                  <option value="type:desc">Record Type (DTR → AR)</option>
                  <option value="stage:asc">Stage (Lowest → Highest)</option>
                  <option value="stage:desc">Stage (Highest → Lowest)</option>
                  <option value="result:asc">Result (A–Z)</option>
                  <option value="result:desc">Result (Z–A)</option>
                </select>
              </label>

              <span className="text-[11.5px] font-medium text-[#8fa394] tabular-nums">
                {rows.length} of {logs.length}
              </span>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="h-8 text-[12px] font-semibold px-3 rounded-lg border border-[#e2e8e4] bg-white text-[#5a6b5e] hover:bg-[#f4f6f5] transition-colors cursor-pointer"
                >
                  Reset
                </button>
              )}
            </div>
          </div>
        </div>

        {loading && (
          <p className="p-5 text-[13px]" style={{ color: "#8fa394" }}>
            Loading audit logs from accomplishment reports and approval stages...
          </p>
        )}
        {error && (
          <p role="alert" className="p-5 text-[13px] text-red-700">
            {error}
          </p>
        )}
        {!loading && !error && rows.length === 0 && (
          <p className="p-5 text-[13px]" style={{ color: "#8fa394" }}>
            No audit logs found matching your criteria.
          </p>
        )}

        {!loading && !error && rows.length > 0 && (
          <>
            <div className="divide-y divide-[#f2f4f2] lg:hidden">
              {visibleRows.map(({ log, index }) => (
                <article key={log.id ?? `${log.actor}-${log.time}-${index}`} className="min-w-0 space-y-3 p-3 sm:p-4">
                  <div className="flex min-w-0 items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Avatar
                        initials={log.init}
                        color={log.result === "Rejected" ? "#c0392b" : initialsColor(index)}
                        size={34}
                      />
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-medium text-[#111c14]">{log.actor}</p>
                        <p className="truncate text-[11.5px] text-[#8fa394]">{log.record.college || "Faculty"}</p>
                      </div>
                    </div>
                    <Badge tone={statusTone[log.result] || "gray"} dot>{log.result}</Badge>
                  </div>
                  <div className="min-w-0">
                    <p className="text-[12px] font-medium text-[#2b6ca3]">
                      {log.type} · {log.stage || "Submission"}{log.payroll_availability ? " · Payroll Ready" : ""}
                    </p>
                    <p className="mt-0.5 break-words text-[12px] text-[#111c14]">{log.target}</p>
                    <p className="mt-0.5 break-all font-mono text-[11px] text-[#8fa394]">{log.record.reference}</p>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#f2f4f2] pt-2">
                    <span className="text-[11.5px] text-[#8fa394]">{log.time}</span>
                    <GhostButton onClick={() => openDetail(log, index)}>
                      View full details
                    </GhostButton>
                  </div>
                </article>
              ))}
            </div>

            <div className="hidden min-w-0 overflow-x-auto lg:block">
              <div className="min-w-[980px]">
                <div
                  className="grid grid-cols-[1.8fr_0.9fr_1.8fr_1.8fr_0.9fr_1fr] px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-[#8fa394] bg-[#fafbfa]"
                >
                  {(
                    [
                      { field: "actor", label: "Actor / Faculty", align: "left" },
                      { field: "type", label: "Record Type", align: "left" },
                      { field: "stage", label: "Event & Approval Stage", align: "left" },
                      { field: "reference", label: "Details & Reference", align: "left" },
                      { field: "time", label: "Time Logged", align: "left" },
                      { field: "result", label: "Result", align: "right" },
                    ] as const
                  ).map((col) => {
                    const active = sortBy === col.field;
                    return (
                      <button
                        key={col.field}
                        type="button"
                        onClick={() => handleSort(col.field)}
                        className={`inline-flex items-center gap-1 uppercase tracking-wide transition-colors hover:text-[#111c14] cursor-pointer ${
                          col.align === "right" ? "justify-end" : "justify-start"
                        } ${active ? "text-[#111c14]" : ""}`}
                      >
                        <span>{col.label}</span>
                        {active ? (
                          sortDir === "asc" ? (
                            <ArrowUp className="w-3 h-3 shrink-0" />
                          ) : (
                            <ArrowDown className="w-3 h-3 shrink-0" />
                          )
                        ) : (
                          <ArrowUpDown className="w-3 h-3 shrink-0 opacity-50" />
                        )}
                      </button>
                    );
                  })}
                </div>
                {visibleRows.map(({ log, index }) => (
                  <button
                    key={log.id ?? `${log.actor}-${log.time}-${index}`}
                    type="button"
                    onClick={() => openDetail(log, index)}
                    title="Click to view full course outputs and submission breakdown"
                    className="grid min-w-[980px] w-full grid-cols-[1.8fr_0.9fr_1.8fr_1.8fr_0.9fr_1fr] items-center border-t px-5 py-3 text-left transition-colors hover:bg-[#fafbfa]"
                    style={{ borderColor: "#f2f4f2" }}
                  >
                    <span className="flex min-w-0 items-center gap-2.5 pr-2">
                      <Avatar
                        initials={log.init}
                        color={log.result === "Rejected" ? "#c0392b" : initialsColor(index)}
                        size={32}
                      />
                      <div className="min-w-0">
                        <span className="block truncate text-[13px] font-medium text-[#111c14]">{log.actor}</span>
                        <span className="block truncate text-[11.5px] text-[#8fa394]">{log.record.college || "Faculty"}</span>
                      </div>
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="rounded px-2 py-0.5 text-[11.5px] font-bold" style={{ background: log.type === "DTR" ? "#eaf4ee" : "#e7f1fa", color: log.type === "DTR" ? BRAND : "#2b6ca3" }}>{log.type}</span>
                      <span className="truncate text-[11px] text-[#8fa394]">{log.type === "AR" ? `${log.record.tables.length} course(s)` : "Attendance"}</span>
                    </span>
                    <span className="min-w-0 pr-2">
                      <span className="block truncate text-[13px] font-medium text-[#2b6ca3]">{log.stage ? `${log.stage}${log.payroll_availability ? " · Payroll Ready" : ""}` : "—"}</span>
                      <span className="block truncate text-[11.5px] text-[#8fa394]">{log.action}</span>
                    </span>
                    <span className="min-w-0 pr-2">
                      <span className="block truncate text-[13px] text-[#111c14]">{log.target}</span>
                      <span className="mt-0.5 block truncate font-mono text-[11.5px] text-[#8fa394]">{log.record.reference}</span>
                    </span>
                    <span className="text-[12.5px] text-[#8fa394]">{log.time}</span>
                    <span className="flex justify-end"><Badge tone={statusTone[log.result] || "gray"} dot>{log.result}</Badge></span>
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {!loading && !error && rows.length > 0 && (
          <TablePagination
            total={rows.length}
            page={currentPage}
            pageSize={AUDIT_PAGE_SIZE}
            onPageChange={setPage}
          />
        )}
      </Card>
    </div>
  );
}
