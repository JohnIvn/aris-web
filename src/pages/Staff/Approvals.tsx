import { useState, useMemo } from "react";
import { ArrowLeft } from "lucide-react";
import { useAuth } from "@/app/authContext";
import { BRAND } from "@/config/navigation";
import { useResource } from "@/hooks/useResource";
import { saveResource } from "@/services/dataSource";
import {
  DocumentPreviewSection,
  Card,
  CardHeader,
  PageTitle,
  GhostButton,
  PrimaryButton,
  SearchInput,
  SortableHeaderButton,
  Badge,
  Avatar,
  Tabs,
  Modal,
  Toggle,
  initialsColor,
  SubmissionDetail,
  TableFilterBar,
  usePagination,
  TablePagination,
  type RecordKind,
  type RecordPayload,
  type StatusKind,
} from "@/components/ui";

// Where each support stage acts on the AR / DTR submissions routed to it:
// Dynamically configurable with backward-compatible legacy pipeline fallback.

const STAGES = ["Checker", "Secretary", "HR", "Accounting"] as const;
type StageRole = string;

export type ApprovalStageItem = {
  id?: string;
  stage_key: string;
  label: string;
  role_name?: string;
  stage_order: number;
  document_type?: "AR" | "DTR" | "ALL";
  color?: string;
  description?: string;
  is_final?: boolean;
  is_active?: boolean;
};

/** Staff account signed in at each stage (fallback names). */
const STAGE_OWNER: Record<string, string> = {
  Checker: "Prof. R. Alonzo",
  Secretary: "L. Bautista",
  HR: "Ana Bautista",
  Accounting: "Payroll Office",
};

const STAGE_COLOR: Record<string, string> = {
  Head: "#326779",
  Checker: "#3a7d4e",
  Secretary: "#3f8ecc",
  HR: "#8a63c4",
  Accounting: "#d99a2b",
};

export const getStageColor = (stageName: string, item?: ApprovalItem | null): string => {
  if (item?.stageColor && item.stage === stageName) return item.stageColor;
  if (item?.stages) {
    const found = item.stages.find((s) => s.label === stageName || s.role_name === stageName);
    if (found?.color) return found.color;
  }
  return STAGE_COLOR[stageName] || "#3a7d4e";
};

const statusTone: Record<string, "green" | "amber" | "red" | "gray" | "blue"> = {
  Approved: "green",
  Pending: "amber",
  Disapproved: "red",
  Flagged: "red",
};

export function matchesUserPosition(
  userPos?: string | null,
  stageRole?: string | null,
  stageLabel?: string | null,
): boolean {
  if (!userPos) return false;
  const pos = userPos.trim().toLowerCase();
  const r = (stageRole || "").trim().toLowerCase();
  const l = (stageLabel || "").trim().toLowerCase();

  if (pos.includes("check") && (r.includes("check") || l.includes("check"))) return true;
  if (pos.includes("sec") && (r.includes("sec") || l.includes("sec"))) return true;
  if ((pos.includes("hr") || pos.includes("human")) && (r.includes("hr") || l.includes("hr") || r.includes("human") || l.includes("human"))) return true;
  if ((pos.includes("account") || pos.includes("payroll")) && (r.includes("account") || l.includes("account") || r.includes("payroll") || l.includes("payroll"))) return true;

  if (r && (pos.includes(r) || r.includes(pos))) return true;
  if (l && (pos.includes(l) || l.includes(pos))) return true;
  return false;
}

export const getNextStage = (item: ApprovalItem): ApprovalStageItem | undefined => {
  if (!item) return undefined;
  const stages: ApprovalStageItem[] =
    item.stages && item.stages.length > 0
      ? item.stages
      : STAGES.map((name, i) => ({
          stage_key: `STG-${i + 1}`,
          label: name,
          role_name: name,
          stage_order: i + 1,
          color: STAGE_COLOR[name] || "#3a7d4e",
          is_final: i === STAGES.length - 1,
        }));
  const at = item.currentStageIndex ?? stages.findIndex((s) => s.label === item.stage);
  if (at === -1 || at >= stages.length - 1) return undefined;
  return stages[at + 1];
};

export function normalizeStaffRole(position?: string | null): string {
  if (!position) return "Checker";
  const p = position.trim().toLowerCase();
  if (p === "head") return "Head";
  if (p.includes("check")) return "Checker";
  if (p.includes("sec")) return "Secretary";
  if (p.includes("hr") || p.includes("human")) return "HR";
  if (p.includes("account") || p.includes("payroll")) return "Accounting";
  return position.trim();
}

type ApprovalItem = {
  id: string;
  faculty: string;
  facultyNumber: string;
  type: RecordKind;
  period: string;
  reference: string;
  submitted: string;
  /** Stage the submission currently sits at. */
  stage: string;
  stageRole?: string;
  stageColor?: string;
  stageOrder?: number;
  currentStageIndex?: number;
  isPastFlow?: boolean;
  stages?: ApprovalStageItem[];
  status: StatusKind;
  event: string;
  record: RecordPayload;
};

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
] as const;

function formatApprovalMonth(period: string, submittedAt: string) {
  const monthMatch = period.trim().match(/^([A-Za-z]+)(?:\s+(\d{4}))?(?:\s+(I|II|Full))?/i);
  if (monthMatch) {
    const monthIndex = MONTH_NAMES.findIndex(
      (name) =>
        name.toLowerCase() === monthMatch[1].toLowerCase() ||
        name.slice(0, 3).toLowerCase() === monthMatch[1].toLowerCase(),
    );
    if (monthIndex >= 0) {
      const submittedYear = submittedAt.match(/(?:^|[,\s])(\d{4})(?:-|[,\s]|$)/)?.[1];
      const year = monthMatch[2] ? Number(monthMatch[2]) : Number(submittedYear);
      if (year) return `${MONTH_NAMES[monthIndex]} ${year}`;
    }
  }

  const isoMatch = period.trim().match(/^(\d{4})-(\d{1,2})(?:-|$)/);
  if (isoMatch) {
    const monthIndex = Number(isoMatch[2]) - 1;
    if (monthIndex >= 0 && monthIndex < 12) return `${MONTH_NAMES[monthIndex]} ${isoMatch[1]}`;
  }

  const submittedIso = submittedAt.match(/^(\d{4})-(\d{1,2})-/);
  if (submittedIso) {
    const monthIndex = Number(submittedIso[2]) - 1;
    if (monthIndex >= 0 && monthIndex < 12) return `${MONTH_NAMES[monthIndex]} ${submittedIso[1]}`;
  }

  return period;
}


const initialsOf = (name: string) =>
  name
    .replace(/^(Dr\.|Prof\.)\s*/, "")
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2);

const approvalQueue: ApprovalItem[] = [];

/** Where an item sits relative to the role looking at it. */
function stageStatus(
  it: ApprovalItem,
  role: string,
): { label: string; tone: "green" | "amber" | "red" | "gray"; note: string } {
  const stages: ApprovalStageItem[] =
    it.stages && it.stages.length > 0
      ? it.stages
      : STAGES.map((s, idx) => ({
          stage_key: `STG-${idx + 1}`,
          label: s,
          role_name: s,
          stage_order: idx + 1,
          color: STAGE_COLOR[s] || "#3a7d4e",
          is_final: idx === 3,
        }));

  let at = it.currentStageIndex ?? stages.findIndex((s) => s.label === it.stage);
  if (at === -1) at = 0;

  const mine = stages.findIndex((s) => matchesUserPosition(role, s.role_name, s.label));

  const isResub =
    it.status === "Pending" &&
    (it.event?.toLowerCase().includes("resubmit") ||
      it.record?.notes?.toLowerCase().includes("resubmit"));

  if (it.status === "Disapproved") {
    return { label: "Disapproved", tone: "red", note: `at ${it.stage}` };
  }
  if (it.status === "Approved") {
    return { label: "Done", tone: "green", note: "cleared for payroll" };
  }
  if (role?.trim().toLowerCase() === "head" && it.status === "Pending") {
    return { label: "Pending", tone: "amber", note: `at ${it.stage}` };
  }
  if (mine === -1) {
    return { label: it.status, tone: "amber", note: `at ${it.stage}` };
  }
  if (isResub && at === mine) {
    return { label: "Pending", tone: "amber", note: "resubmitted · awaiting you" };
  }
  if (at > mine) {
    return { label: "Done", tone: "green", note: `to ${it.stage}` };
  }
  if (at === mine) {
    return { label: "Pending", tone: "amber", note: "awaiting you" };
  }
  return { label: "Waiting", tone: "gray", note: `at ${it.stage}` };
}

/* ─── Stage progress rail ──────────────────────────────────────────────────── */

function StageProgress({ item }: { item: ApprovalItem }) {
  const stages: ApprovalStageItem[] =
    item.stages && item.stages.length > 0
      ? item.stages
      : STAGES.map((name, i) => ({
          stage_key: `STG-${i + 1}`,
          label: name,
          role_name: name,
          stage_order: i + 1,
          color: STAGE_COLOR[name] || "#3a7d4e",
          is_final: i === STAGES.length - 1,
        }));

  let at = item.currentStageIndex ?? stages.findIndex((s) => s.label === item.stage);
  if (at === -1) at = 0;
  const finished = item.status === "Approved";
  const rejected = item.status === "Disapproved";

  return (
    <div>
      <div className="flex items-center gap-1.5 mt-4 flex-wrap">
        {stages.map((stg, i) => {
          const isRejected = rejected && i === at;
          const isDone = !isRejected && ((finished && i === at) || i < at);
          const isCurrent = !isRejected && !isDone && i === at;
          const bg = isRejected
            ? "#fbecec"
            : isDone
              ? "#eaf4ee"
              : isCurrent
                ? "#fbf1de"
                : "#f4f6f5";
          const fg = isRejected
            ? "#c0392b"
            : isDone
              ? "#2f7043"
              : isCurrent
                ? "#996515"
                : "#b6c3ba";
          return (
            <span key={stg.stage_key || `${stg.label}-${i}`} className="flex items-center gap-1.5">
              {i > 0 && (
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="#d6ded8"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  className="w-3 h-3 flex-shrink-0"
                >
                  <path d="M9 6l6 6-6 6" />
                </svg>
              )}
              <span
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11.5px] font-semibold"
                style={{
                  background: bg,
                  color: fg,
                  boxShadow: isCurrent ? "0 0 0 1px #e6cf9b inset" : "none",
                }}
              >
                {isDone && (
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="w-3 h-3"
                  >
                    <path d="M5 13l4 4L19 7" />
                  </svg>
                )}
                {isRejected && (
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="3"
                    strokeLinecap="round"
                    className="w-3 h-3"
                  >
                    <path d="M6 6l12 12M18 6L6 18" />
                  </svg>
                )}
                {stg.label}{finished && i > at ? " (skipped)" : ""}
              </span>
            </span>
          );
        })}
      </div>
      {item.isPastFlow && (
        <div className="mt-2.5 flex items-center gap-1.5 text-[11px] text-[#718576]">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-3.5 h-3.5 flex-shrink-0 text-[#8fa394]">
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="16" x2="12" y2="12" />
            <line x1="12" y1="8" x2="12.01" y2="8" />
          </svg>
          <span>Retaining original approval paper flow (legacy 4-stage process).</span>
        </div>
      )}
    </div>
  );
}

function QueueCard({
  item,
  role,
  onOpen,
}: {
  item: ApprovalItem;
  role: StageRole;
  onOpen: () => void;
}) {
  const st = stageStatus(item, role);
  const decided = item.status !== "Pending";
  const accent =
    item.status === "Approved"
      ? "#2f7043"
      : item.status === "Disapproved"
        ? "#c0392b"
        : STAGE_COLOR[item.stage];

  return (
    <button
      type="button"
      onClick={onOpen}
      className="w-full text-left bg-white rounded-2xl p-3 border transition-all hover:shadow-md cursor-pointer"
      style={{
        borderColor: decided
          ? item.status === "Approved"
            ? "#cfe6d8"
            : "#f0cfcb"
          : "#e8eeea",
      }}
    >
      <div className="flex items-start gap-2.5">
        <Avatar initials={initialsOf(item.faculty)} color={accent} size={28} />
        <div className="flex-1 min-w-0">
          <p
            className="text-[12.5px] font-semibold truncate"
            style={{ color: "#111c14" }}
          >
            {item.faculty}
          </p>
          <p className="text-[10.5px] truncate" style={{ color: "#8fa394" }}>
            {item.reference}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-1.5 mt-2.5">
        <span
          className="text-[10px] font-bold px-1.5 py-0.5 rounded-md"
          style={{
            background: item.type === "AR" ? "#e7f1fa" : "#eaf4ee",
            color: item.type === "AR" ? "#2b6ca3" : "#2f7043",
          }}
        >
          {item.type}
        </span>
        <span className="text-[10.5px] truncate" style={{ color: "#8fa394" }}>
          {item.period}
        </span>
      </div>

      <div
        className="flex items-center justify-between gap-2 mt-2.5 pt-2.5 border-t"
        style={{ borderColor: "#f4f6f5" }}
      >
        <span
          className="text-[10.5px] tabular-nums"
          style={{ color: "#b6c3ba" }}
        >
          {item.submitted.replace(", 2026", "")}
        </span>
        {decided ? (
          <Badge tone={st.tone} dot>
            {item.status === "Approved" ? "Approved" : "Disapproved"}
          </Badge>
        ) : (
          <span
            className="text-[10.5px] font-semibold"
            style={{ color: st.label === "Pending" ? "#996515" : "#8fa394" }}
          >
            {st.label === "Pending" ? "Awaiting you" : st.label}
          </span>
        )}
      </div>
    </button>
  );
}

export default function Approvals() {
  const { user } = useAuth();
  const { data: profile } = useResource<{
    position?: string | null;
    department?: string | null;
    firstname?: string;
    lastname?: string;
  }>("/users/me/profile", {});

  const staffPosition = profile?.position || user?.position || "";
  const detectedRole: StageRole = normalizeStaffRole(staffPosition);
  const role: StageRole = detectedRole;
  const isHead = user?.role === "staff" && role === "Head";
  const staffName =
    [profile?.firstname, profile?.lastname].filter(Boolean).join(" ") ||
    user?.name ||
    STAGE_OWNER[role];

  const [query, setQuery] = useState("");
  const [tab, setTab] = useState("All");
  const [viewMode, setViewMode] = useState<"table" | "board" | "unified">("table");
  const [showDecided, setShowDecided] = useState(true);
  const { data: rawQueue, setData: setQueue, loading, error, reload } = useResource<ApprovalItem[]>("/approvals", []);
  const queue = Array.isArray(rawQueue) ? rawQueue : [];
  const [openId, setOpenId] = useState<string | null>(null);
  const [remark, setRemark] = useState("");
  const [flash, setFlash] = useState<string | null>(null);
  const [showExportConfirm, setShowExportConfirm] = useState(false);
  const [showExportSuccess, setShowExportSuccess] = useState(false);
  const [pendingDecision, setPendingDecision] = useState<{
    item: ApprovalItem;
    action: "Approve" | "Disapprove";
  } | null>(null);

  const tabs = ["All", "Pending", "Approved", "Disapproved"];

  // Filter items strictly scoped to the staff member's position/stage
  const scopedQueue = useMemo(() => {
    if (isHead || user?.role === "admin" || user?.role === "administrator") return queue;
    return queue.filter((it) =>
      matchesUserPosition(staffPosition || role, it.stageRole, it.stage),
    );
  }, [queue, user, staffPosition, role, isHead]);

  const open = scopedQueue.find((it) => it.id === openId) ?? queue.find((it) => it.id === openId) ?? null;
  const isResubmission = Boolean(
    open &&
      open.status === "Pending" &&
      (open.event?.toLowerCase().includes("resubmit") ||
        open.record?.notes?.toLowerCase().includes("resubmit"))
  );
  const openStatus = open ? stageStatus(open, role) : null;
  const next = useMemo(() => (open && !isHead ? getNextStage(open) : undefined), [open, isHead]);
  const isTerminal = useMemo(() => {
    if (!open) return false;
    if (open.stages && open.stages.length > 0) {
      const idx = open.currentStageIndex ?? open.stages.findIndex((s) => s.label === open.stage);
      return Boolean(open.stages[idx]?.is_final || idx === open.stages.length - 1);
    }
    return open.stage === "Accounting" || role === "Accounting";
  }, [open, role]);

  const canAct =
    !!open &&
    (open.status === "Pending" || (!isHead && isTerminal && open.status !== "Approved")) &&
    (isHead || user?.role === "admin" ||
      user?.role === "administrator" ||
      matchesUserPosition(staffPosition || role, open.stageRole, open.stage));

  // Calculation of estimated duty hours and amount for Accounting review
  const accountingComputation = useMemo(() => {
    if (!open || (!isTerminal && role !== "Accounting" && open.stage !== "Accounting")) return null;
    let totalHours = 0;
    if (open.type === "DTR") {
      const rows = open.record?.tables?.[0]?.rows || [];
      for (const row of rows) {
        const h = Number(row[3]);
        totalHours += !isNaN(h) && h > 0 ? h : 8;
      }
      if (totalHours <= 0) totalHours = 80;
      const rate = 250;
      const amount = Math.round(totalHours * rate);
      return { hours: totalHours, rate, amount, type: "DTR" as const };
    } else {
      const tables = open.record?.tables || [];
      for (const t of tables) {
        for (const row of t.rows || []) {
          const shiftStr = String(row[4] || "");
          if (shiftStr.includes("–") || shiftStr.includes("-")) {
            const [s, e] = shiftStr.split(/[–-]/);
            const [sh, sm] = (s || "").trim().split(":").map(Number);
            const [eh, em] = (e || "").trim().split(":").map(Number);
            if (!isNaN(sh) && !isNaN(eh)) {
              const diff = (eh * 60 + (em || 0)) - (sh * 60 + (sm || 0));
              totalHours += diff > 0 ? diff / 60 : 3;
            } else {
              totalHours += 3;
            }
          } else {
            const units = Number(row[2]);
            totalHours += !isNaN(units) && units > 0 ? units : 3;
          }
        }
      }
      if (totalHours <= 0) totalHours = 30;
      const rate = 500;
      const amount = Math.round(totalHours * rate);
      return { hours: totalHours, rate, amount, type: "AR" as const };
    }
  }, [open, role]);

  const awaiting = scopedQueue.filter((it) => it.status === "Pending").length;
  const inPipeline = awaiting;

  const [typeFilter, setTypeFilter] = useState<"All" | "AR" | "DTR">("All");
  const [sortBy, setSortBy] = useState<"default" | "faculty" | "type" | "reference" | "stage" | "submitted" | "status">("default");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  const handleSort = (field: Exclude<typeof sortBy, "default">) => {
    if (sortBy === field) {
      if (sortDir === "asc") setSortDir("desc");
      else {
        setSortBy("default");
        setSortDir("desc");
      }
    } else {
      setSortBy(field);
      setSortDir(field === "submitted" ? "desc" : "asc");
    }
    setQueuePage(1);
  };

  const hasTableFilters =
    tab !== "All" || typeFilter !== "All" || sortBy !== "default" || query.trim().length > 0;

  const resetTableFilters = () => {
    setTab("All");
    setTypeFilter("All");
    setSortBy("default");
    setSortDir("desc");
    setQuery("");
    setQueuePage(1);
  };

  // Filtered rows for the Table (strictly scoped to this role)
  const filteredQueue = useMemo(() => {
    const filtered = scopedQueue.filter((it) => {
      if (tab === "Pending" && it.status !== "Pending") return false;
      if (tab === "Approved" && it.status !== "Approved") return false;
      if (tab === "Disapproved" && it.status !== "Disapproved" && it.status !== "Flagged") return false;
      if (typeFilter !== "All" && it.type !== typeFilter) return false;

      if (query.trim()) {
        const q = query.trim().toLowerCase();
        const matchesFaculty = it.faculty.toLowerCase().includes(q);
        const matchesNumber = it.facultyNumber.toLowerCase().includes(q);
        const matchesRef = it.reference.toLowerCase().includes(q);
        const matchesType = it.type.toLowerCase().includes(q);
        const matchesPeriod = it.period.toLowerCase().includes(q);
        const matchesStage = it.stage.toLowerCase().includes(q);
        const matchesEvent = it.event.toLowerCase().includes(q);
        const matchesCollege = (it.record?.college || "").toLowerCase().includes(q);

        if (
          !matchesFaculty &&
          !matchesNumber &&
          !matchesRef &&
          !matchesType &&
          !matchesPeriod &&
          !matchesStage &&
          !matchesEvent &&
          !matchesCollege
        ) {
          return false;
        }
      }
      return true;
    });

    if (sortBy === "default") return filtered;
    const dir = sortDir === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      switch (sortBy) {
        case "faculty":
          return dir * a.faculty.localeCompare(b.faculty);
        case "type":
          return dir * a.type.localeCompare(b.type);
        case "reference":
          return dir * a.reference.localeCompare(b.reference);
        case "stage":
          return dir * a.stage.localeCompare(b.stage);
        case "status":
          return dir * a.status.localeCompare(b.status);
        case "submitted": {
          const ta = Date.parse(a.submitted.split(" · ")[0] || "") || 0;
          const tb = Date.parse(b.submitted.split(" · ")[0] || "") || 0;
          if (ta !== tb) return dir * (ta - tb);
          return dir * a.submitted.localeCompare(b.submitted);
        }
        default:
          return 0;
      }
    });
  }, [scopedQueue, tab, typeFilter, query, sortBy, sortDir]);

  const {
    page: queuePage,
    setPage: setQueuePage,
    pageSize: queuePageSize,
    pageItems: pagedQueue,
    pageStart: queuePageStart,
    total: queueTotal,
  } = usePagination(filteredQueue, 10);

  // Board visibility filtering strictly for this role
  const visibleForBoard = useMemo(() => {
    const q = query.trim().toLowerCase();
    return scopedQueue.filter((it) => {
      if (!showDecided && it.status !== "Pending") return false;
      if (!q) return true;
      return (
        it.faculty.toLowerCase().includes(q) ||
        it.reference.toLowerCase().includes(q) ||
        it.period.toLowerCase().includes(q)
      );
    });
  }, [scopedQueue, showDecided, query]);

  // Unified cycle view: group items by period + faculty
  type CycleGroup = {
    period: string;
    faculty: string;
    facultyNumber: string;
    ar: ApprovalItem | null;
    dtr: ApprovalItem | null;
    readiness: "ready" | "pending" | "blocked";
  };

  const unifiedGroups: CycleGroup[] = useMemo(() => {
    const q = query.trim().toLowerCase();
    const source = scopedQueue.filter((it) => {
      if (!q) return true;
      const month = formatApprovalMonth(it.period, it.submitted).toLowerCase();
      return (
        it.faculty.toLowerCase().includes(q) ||
        it.reference.toLowerCase().includes(q) ||
        it.period.toLowerCase().includes(q) ||
        month.includes(q) ||
        it.type.toLowerCase().includes(q)
      );
    });

    const map = new Map<string, { ar: ApprovalItem | null; dtr: ApprovalItem | null }>();
    for (const it of source) {
      const month = formatApprovalMonth(it.period, it.submitted);
      const key = `${month}|||${it.faculty}`;
      const existing = map.get(key) ?? { ar: null, dtr: null };
      if (it.type === "AR") existing.ar = it;
      else existing.dtr = it;
      map.set(key, existing);
    }

    return Array.from(map.entries()).sort(([keyA], [keyB]) => {
      const [monthA] = keyA.split("|||");
      const [monthB] = keyB.split("|||");
      return monthB.localeCompare(monthA, undefined, { numeric: true });
    }).map(([key, { ar, dtr }]) => {
      const [period, faculty] = key.split("|||");
      const item = ar ?? dtr;
      const arStatus = ar?.status ?? "missing";
      const dtrStatus = dtr?.status ?? "missing";
      const isBlocked =
        arStatus === "Disapproved" || arStatus === "Flagged" ||
        dtrStatus === "Disapproved" || dtrStatus === "Flagged";
      const isReady = arStatus === "Approved" && dtrStatus === "Approved";

      return {
        period,
        faculty,
        facultyNumber: item?.facultyNumber ?? "",
        ar,
        dtr,
        readiness: isBlocked ? "blocked" as const : isReady ? "ready" as const : "pending" as const,
      };
    });
  }, [scopedQueue, query]);

  const unifiedStats = useMemo(() => ({
    total: unifiedGroups.length,
    ready: unifiedGroups.filter((g) => g.readiness === "ready").length,
    pending: unifiedGroups.filter((g) => g.readiness === "pending").length,
    blocked: unifiedGroups.filter((g) => g.readiness === "blocked").length,
  }), [unifiedGroups]);

  const decide = async (item: ApprovalItem, action: "Approve" | "Disapprove") => {
    const reviewer = `${staffName} (${role})`;
    const target = isHead ? undefined : getNextStage(item);
    const nowStr = new Date().toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    });

    const defaultRemark =
      action === "Disapprove"
        ? `Disapproved at the ${item.stage} stage. Returned to the faculty for correction.`
        : target
          ? `Approved at the ${item.stage} stage. Forwarded to ${target.label}.`
          : (isHead ? "Approved by Head and cleared for payroll." : "Approved at the final stage and cleared for payroll.");

    const decisionRemark = remark.trim() || defaultRemark;

    setFlash(
      action === "Disapprove"
        ? `Disapproved · ${item.faculty}'s ${item.type} returned for correction`
        : target
          ? `Approved · ${item.type} forwarded to ${target.label}`
          : `Approved · ${item.type} cleared for payroll`,
    );

    const previousQueue = queue;
    const updatedQueue = queue.map((it) => {
      if (it.id !== item.id) return it;
      if (action === "Disapprove") {
        return {
          ...it,
          status: "Disapproved" as StatusKind,
          event: `${it.type} returned for correction`,
          record: {
            ...it.record,
            reviewer,
            reviewedAt: nowStr,
            remark: decisionRemark,
          },
        };
      }
      return {
        ...it,
        stage: target?.label ?? it.stage,
        currentStageIndex: target ? (it.currentStageIndex ?? 0) + 1 : it.currentStageIndex,
        status: target ? ("Pending" as StatusKind) : ("Approved" as StatusKind),
        record: {
          ...it.record,
          reviewer,
          reviewedAt: nowStr,
          remark: decisionRemark,
        },
      };
    });

    setQueue(updatedQueue);

    try {
      const isTargetAccounting = !target || target.is_final || item.stage === "Accounting" || role === "Accounting";
      const res = await saveResource<{
        id: string;
        action: string;
        remark: string;
        payroll?: {
          id: string;
          amount: number;
          hours: number;
          rate: number;
          period: string;
          units: string;
          status: string;
        };
      }>(`/approvals/${item.id}`, {
        action,
        remark: decisionRemark,
        stage: item.stage,
        role: role,
      }, "PATCH");

      if (action === "Approve" && isTargetAccounting) {
        const amt =
          res?.payroll?.amount != null
            ? `₱${Number(res.payroll.amount).toLocaleString()}`
            : accountingComputation
              ? `₱${accountingComputation.amount.toLocaleString()}`
              : "";
        const hrs =
          res?.payroll?.hours != null
            ? `${res.payroll.hours} hrs`
            : accountingComputation
              ? `${accountingComputation.hours.toFixed(1)} hrs`
              : "";
        const detail = [amt, hrs].filter(Boolean).join(" · ");
        setFlash(`Approved · Cleared and recorded on payroll${detail ? ` (${detail})` : ""}`);
      }
      await reload();
      setOpenId(null);
      setRemark("");
    } catch (err) {
      console.error("Failed to save approval decision:", err);
      setQueue(previousQueue);
      setFlash(err instanceof Error ? err.message : "Unable to save decision to database.");
    }
  };

  const close = () => {
    setOpenId(null);
    setRemark("");
  };

  const confirmDecision = async () => {
    if (!pendingDecision) return;
    const { item, action } = pendingDecision;
    setPendingDecision(null);
    await decide(item, action);
  };

  const handleExportCsv = () => {
    if (filteredQueue.length === 0) return;

    const headers = [
      "Reference ID",
      "Type",
      "Faculty Name",
      "Faculty Number",
      "College / Dept",
      "Coverage Period",
      "Current Stage",
      "Stage Reviewer",
      "Status",
      "Submitted At",
      "Reviewer Remark",
    ];

    const escapeCsv = (val: string | null | undefined) => {
      if (val === null || val === undefined) return '""';
      const s = String(val).replace(/"/g, '""');
      return `"${s}"`;
    };

    const csvContent = [
      headers.join(","),
      ...filteredQueue.map((r) =>
        [
          escapeCsv(r.reference),
          escapeCsv(r.type),
          escapeCsv(r.faculty),
          escapeCsv(r.facultyNumber),
          escapeCsv(r.record?.college),
          escapeCsv(r.period),
          escapeCsv(r.stage),
          escapeCsv(STAGE_OWNER[r.stage]),
          escapeCsv(r.status),
          escapeCsv(r.submitted),
          escapeCsv(r.record?.remark),
        ].join(",")
      ),
    ].join("\r\n");

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute(
      "download",
      `aris-approvals-report-${new Date().toISOString().slice(0, 10)}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    setShowExportConfirm(false);
    setShowExportSuccess(true);
  };

  if (open && openStatus) {
    const reviewPanel = (
      <div className="space-y-4">
        <div
          className="flex items-center justify-between gap-3 rounded-2xl px-4 py-3 flex-wrap"
          style={{ background: "#fafbfa", border: "1px solid #eef1ef" }}
        >
          <div className="flex items-center gap-2.5">
            <Badge tone={openStatus.tone} dot>
              {openStatus.label}
            </Badge>
            <span className="text-[12.5px]" style={{ color: "#5a6b5e" }}>
              {openStatus.note}
            </span>
          </div>
          <span className="text-[11.5px]" style={{ color: "#8fa394" }}>
            Ref {open.reference} · filed {open.submitted}
          </span>
        </div>

        {isResubmission && (
          <div
            className="flex items-center gap-2.5 px-4 py-3 rounded-2xl text-[12.5px] border"
            style={{ background: "#edf7f1", borderColor: "#c2e7d3", color: "#1e623a" }}
          >
            <span className="w-2 h-2 rounded-full flex-shrink-0 animate-pulse" style={{ background: "#2f7043" }} />
            <span className="font-semibold">Resubmitted Record:</span>
            <span>The faculty member has resubmitted this report with corrections. You may review and proceed with it.</span>
          </div>
        )}

        <StageProgress item={open} />

        {accountingComputation && (
          <div
            className="p-3.5 rounded-2xl border flex items-center justify-between gap-3 flex-wrap"
            style={{ background: "#fcf8f0", borderColor: "#f1e2c6" }}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full" style={{ background: "#d99a2b" }} />
                <p className="text-[11px] uppercase tracking-wider font-semibold text-[#8a5b14]">
                  Automatic Payroll Computation (Accounting Stage)
                </p>
              </div>
              <p className="text-[12.5px] text-[#6e4e1a] mt-1 font-medium">
                Rendered Duty Time: <strong>{accountingComputation.hours.toFixed(1)} hrs</strong> · Assumed Rate: <strong>₱{accountingComputation.rate}/hr</strong>
              </p>
              <p className="text-[11.5px] text-[#996515] mt-0.5">
                Approving automatically computes and records this under Payroll Records.
              </p>
            </div>
            <div className="text-right shrink-0">
              <p className="text-[11px] uppercase tracking-wide text-[#8a5b14] font-medium">Calculated Amount</p>
              <p className="text-[22px] font-bold text-[#8a5b14] leading-tight mt-0.5">
                ₱{accountingComputation.amount.toLocaleString()}
              </p>
            </div>
          </div>
        )}

        {!canAct && (
          <div
            className="flex items-center gap-2.5 px-4 py-3 rounded-2xl text-[12.5px]"
            style={{
              background: openStatus.tone === "red" ? "#fbecec" : "#eaf4ee",
              color: openStatus.tone === "red" ? "#c0392b" : "#2f7043",
            }}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="w-4 h-4 flex-shrink-0"
            >
              {openStatus.tone === "red" ? (
                <path d="M6 6l12 12M18 6L6 18" />
              ) : (
                <path d="M5 13l4 4L19 7" />
              )}
            </svg>
            <span>
              {open.status === "Approved"
                ? "Fully approved — no further action needed."
                : open.status === "Disapproved"
                  ? `Disapproved at the ${open.stage} stage and returned to the faculty.`
                  : openStatus.label === "Done"
                    ? `Already approved by you — it is now with ${open.stage}.`
                    : `Not yet at your stage — currently with ${open.stage}.`}
            </span>
          </div>
        )}

        <SubmissionDetail
          record={open.record}
          type={open.type}
          status={open.status}
          initials={initialsOf(open.faculty)}
          colorIndex={open.currentStageIndex ?? (STAGES as readonly string[]).indexOf(open.stage)}
          loggedAt={open.submitted}
          event={open.event}
          showDocumentPreview={false}
        />

        {canAct && (
          <div
            className="rounded-2xl border p-4 space-y-3"
            style={{ borderColor: "#eef1ef", background: "#fafbfa" }}
          >
            <p className="text-[12px] font-bold" style={{ color: "#111c14" }}>
              Review Decision
            </p>
            <textarea
              value={remark}
              onChange={(e) => setRemark(e.target.value)}
              rows={2}
              placeholder="Add a remark — required context when disapproving…"
              className="w-full px-3 py-2 rounded-xl border text-[13px] outline-none resize-none bg-white"
              style={{
                borderColor: "#e8eeea",
                color: "#111c14",
              }}
            />
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <p className="text-[11.5px]" style={{ color: "#8fa394" }}>
                {next
                  ? `Approving forwards this to ${next.label}.`
                  : isHead ? "Approving skips all remaining stages and calculates payroll." : "Final stage — approving clears it for payroll."}
              </p>
              <div className="flex items-center gap-2 flex-wrap">
                {!isHead && (
                  <button
                    type="button"
                    onClick={() => setPendingDecision({ item: open, action: "Disapprove" })}
                    className="h-9 px-4 rounded-xl text-[13px] font-semibold border transition-colors hover:bg-[#fdf3f2] cursor-pointer"
                    style={{
                      borderColor: "#edc9c5",
                      color: "#c0392b",
                      background: "#fff",
                    }}
                  >
                    Disapprove &amp; return
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPendingDecision({ item: open, action: "Approve" })}
                  className="h-9 px-4 rounded-xl text-[13px] font-semibold text-white transition-transform active:scale-[0.99] cursor-pointer"
                  style={{ background: BRAND }}
                >
                  {isTerminal || isHead
                    ? "Approve & Clear for Payroll"
                    : next
                      ? `Approve & forward to ${next.label}`
                      : "Approve & clear"}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );

    return (
      <div className="space-y-4 pb-6">
        <PageTitle
          title={`${open.type} Submission Detail · ${open.reference}`}
          subtitle={`${open.faculty} · ${open.record.period}`}
          action={
            <div className="flex flex-wrap items-center gap-2.5">
              <Badge tone={openStatus.tone} dot>
                {openStatus.label}
              </Badge>
              <GhostButton onClick={close}>
                <ArrowLeft size={15} /> Back to Approvals
              </GhostButton>
            </div>
          }
        />

        {open.type === "AR" ? (
          <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-12">
            <Card className="min-w-0 p-4 sm:p-5 xl:col-span-5">
              {reviewPanel}
            </Card>
            <Card className="min-w-0 p-4 sm:p-5 xl:sticky xl:top-4 xl:col-span-7">
              <CardHeader
                title="Document Preview"
                titleColor="#111c14"
                description="Rendered Word (.docx) Accomplishment Report."
              />
              <div className="mt-3">
                <DocumentPreviewSection type={open.type} record={open.record} embedded />
              </div>
            </Card>
          </div>
        ) : (
          <Card className="min-w-0 p-4 sm:p-5">
            {reviewPanel}
          </Card>
        )}

        {/* Confirmation Modal for approval decisions */}
        <Modal
          isOpen={!!pendingDecision}
          onClose={() => setPendingDecision(null)}
          title={pendingDecision?.action === "Approve" ? "Confirm Approval" : "Confirm Disapproval"}
          icon={
            <div
              className={`w-14 h-14 rounded-full flex items-center justify-center ${
                pendingDecision?.action === "Approve"
                  ? "bg-[#eaf4ee] text-[#2f7043]"
                  : "bg-[#fbecec] text-[#c0392b]"
              }`}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="w-7 h-7"
              >
                {pendingDecision?.action === "Approve" ? (
                  <path d="M5 13l4 4L19 7" />
                ) : (
                  <path d="M6 6l12 12M18 6L6 18" />
                )}
              </svg>
            </div>
          }
          actions={
            <>
              <GhostButton onClick={() => setPendingDecision(null)}>Cancel</GhostButton>
              <PrimaryButton onClick={confirmDecision}>
                {pendingDecision?.action === "Approve" ? "Yes, approve" : "Yes, disapprove"}
              </PrimaryButton>
            </>
          }
        >
          {pendingDecision?.action === "Approve"
            ? `Approve ${pendingDecision.item.type} ${pendingDecision.item.reference} for ${pendingDecision.item.faculty}?`
            : `Disapprove ${pendingDecision?.item.type} ${pendingDecision?.item.reference} and return it to ${pendingDecision?.item.faculty} for correction?`}
        </Modal>
      </div>
    );
  }

  return (
    <div className="pb-4">
      {/* Page Title with Search and Export */}
      <PageTitle
        title="Approvals"
        subtitle={`${awaiting} submission${
          awaiting === 1 ? "" : "s"
        } awaiting your action · ${inPipeline} in the pipeline`}
        action={
          <div className="flex items-center gap-2">
            <div
              className="flex items-center gap-1 p-0.5 rounded-xl border"
              style={{ borderColor: "#e2e8e4", background: "#f7f9f8" }}
            >
              <button
                type="button"
                onClick={() => setViewMode("table")}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-semibold transition-colors cursor-pointer"
                style={{
                  background: viewMode === "table" ? "#fff" : "transparent",
                  color: viewMode === "table" ? "#111c14" : "#5a6b5e",
                  boxShadow:
                    viewMode === "table" ? "0 1px 2px rgba(0,0,0,0.06)" : "none",
                }}
              >
                <svg
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  className="w-3.5 h-3.5"
                >
                  <rect x="2" y="2" width="12" height="12" rx="1.5" />
                  <path d="M2 6h12M6 2v12" />
                </svg>
                Table View
              </button>
              <button
                type="button"
                onClick={() => setViewMode("board")}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-semibold transition-colors cursor-pointer"
                style={{
                  background: viewMode === "board" ? "#fff" : "transparent",
                  color: viewMode === "board" ? "#111c14" : "#5a6b5e",
                  boxShadow:
                    viewMode === "board" ? "0 1px 2px rgba(0,0,0,0.06)" : "none",
                }}
              >
                <svg
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  className="w-3.5 h-3.5"
                >
                  <rect x="2" y="2" width="3.5" height="12" rx="1" />
                  <rect x="6.25" y="2" width="3.5" height="12" rx="1" />
                  <rect x="10.5" y="2" width="3.5" height="12" rx="1" />
                </svg>
                Pipeline Board
              </button>
              <button
                type="button"
                onClick={() => setViewMode("unified")}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-semibold transition-colors cursor-pointer"
                style={{
                  background: viewMode === "unified" ? "#fff" : "transparent",
                  color: viewMode === "unified" ? "#111c14" : "#5a6b5e",
                  boxShadow:
                    viewMode === "unified" ? "0 1px 2px rgba(0,0,0,0.06)" : "none",
                }}
              >
                <svg
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  className="w-3.5 h-3.5"
                >
                  <rect x="2" y="2" width="5" height="12" rx="1" />
                  <rect x="9" y="2" width="5" height="12" rx="1" />
                </svg>
                Unified Month
              </button>
            </div>
            <GhostButton onClick={() => setShowExportConfirm(true)}>
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                className="w-4 h-4"
              >
                <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3" />
              </svg>
              Export
            </GhostButton>
          </div>
        }
      />

      {/* Staff Scope Banner */}
      <Card className="p-4 mb-4">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-3 min-w-0">
            <span
              className="w-10 h-10 rounded-xl flex items-center justify-center text-white text-[11px] font-bold flex-shrink-0"
              style={{ background: STAGE_COLOR[role] }}
            >
              {role.slice(0, 3).toUpperCase()}
            </span>
            <div className="min-w-0">
              <p
                className="text-[13px] font-semibold"
                style={{ color: "#111c14" }}
              >
                {isHead ? "All approval stages" : `${role} Approval Stage`}
              </p>
              <p className="text-[11.5px]" style={{ color: "#8fa394" }}>
                {staffName} · {awaiting} submission(s) awaiting your action
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            {viewMode === "board" && (
              <label
                className="flex items-center gap-2 text-[12px] font-medium select-none cursor-pointer"
                style={{ color: "#5a6b5e" }}
              >
                <Toggle on={showDecided} onChange={setShowDecided} />
                Show decided
              </label>
            )}
            <Badge tone={awaiting > 0 ? "amber" : "green"} dot>
              {awaiting > 0 ? `${awaiting} Awaiting Review` : "All Caught Up"}
            </Badge>
          </div>
        </div>
      </Card>

      {flash && (
        <div
          className="mb-4 flex items-center justify-between gap-3 px-4 py-2.5 rounded-2xl text-[12.5px] font-medium"
          style={{ background: "#eaf4ee", color: "#2f7043" }}
        >
          <span className="flex items-center gap-2">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="w-4 h-4"
            >
              <path d="M5 13l4 4L19 7" />
            </svg>
            {flash}
          </span>
          <button
            type="button"
            onClick={() => setFlash(null)}
            aria-label="Dismiss"
            className="transition-opacity hover:opacity-60 cursor-pointer"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              className="w-3.5 h-3.5"
            >
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
      )}

      {/* ─── TABLE VIEW: EXACT SYSTEM LOGS FORMAT ────────────────────────────── */}
      {viewMode === "table" && (
        <Card className="p-0 overflow-hidden">
          <TableFilterBar
            primaryLeft={
              <Tabs tabs={tabs} value={tab} onChange={(v) => { setTab(v); setQueuePage(1); }} />
            }
            search={{
              value: query,
              onChange: (v) => { setQuery(v); setQueuePage(1); },
              placeholder: "Search by faculty, type, reference...",
            }}
            filters={[
              {
                label: "Type",
                value: typeFilter,
                onChange: (v) => { setTypeFilter(v as "All" | "AR" | "DTR"); setQueuePage(1); },
                options: [
                  { label: "All Types", value: "All" },
                  { label: "AR", value: "AR" },
                  { label: "DTR", value: "DTR" },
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
                  const [f, d] = val.split(":") as [Exclude<typeof sortBy, "default">, "asc" | "desc"];
                  setSortBy(f);
                  setSortDir(d);
                }
                setQueuePage(1);
              },
              options: [
                { label: "Default Order", value: "default" },
                { label: "Submitted (Newest)", value: "submitted:desc" },
                { label: "Submitted (Oldest)", value: "submitted:asc" },
                { label: "Faculty (A–Z)", value: "faculty:asc" },
                { label: "Faculty (Z–A)", value: "faculty:desc" },
                { label: "Type (AR → DTR)", value: "type:asc" },
                { label: "Stage (A–Z)", value: "stage:asc" },
                { label: "Status (A–Z)", value: "status:asc" },
              ],
            }}
            countText={`${filteredQueue.length} of ${scopedQueue.length}`}
            hasActiveFilters={hasTableFilters}
            onReset={resetTableFilters}
          />

          <div className="overflow-x-auto">
          {/* Column Header matching SystemLogs */}
          <div
            className="grid min-w-[960px] grid-cols-[1.8fr_0.8fr_1.4fr_1.4fr_1.4fr_0.9fr] px-5 py-2.5 text-[11px] uppercase tracking-wide font-semibold"
            style={{ color: "#8fa394", background: "#fafbfa" }}
          >
            <SortableHeaderButton label="Faculty / Submitter" active={sortBy === "faculty"} dir={sortDir} onClick={() => handleSort("faculty")} />
            <SortableHeaderButton label="Type" active={sortBy === "type"} dir={sortDir} onClick={() => handleSort("type")} />
            <SortableHeaderButton label="Reference ID" active={sortBy === "reference"} dir={sortDir} onClick={() => handleSort("reference")} />
            <SortableHeaderButton label="Review Stage" active={sortBy === "stage"} dir={sortDir} onClick={() => handleSort("stage")} />
            <SortableHeaderButton label="Submitted Date & Time" active={sortBy === "submitted"} dir={sortDir} onClick={() => handleSort("submitted")} />
            <SortableHeaderButton label="Status" active={sortBy === "status"} dir={sortDir} onClick={() => handleSort("status")} align="right" />
          </div>

          {/* Loading / Error / Empty State */}
          {loading && queue.length === 0 ? (
            <div className="py-12 text-center text-[12.5px] text-[#8fa394]">
              <div
                className="inline-block w-5 h-5 border-2 border-t-transparent rounded-full animate-spin mb-2"
                style={{ borderColor: "#3a7d4e", borderTopColor: "transparent" }}
              />
              <p>Loading approval submissions from database...</p>
            </div>
          ) : error && queue.length === 0 ? (
            <div className="py-8 text-center text-[12.5px] text-[#c0392b]">
              <p className="font-semibold mb-1">Failed to load submissions from database</p>
              <p className="text-[#8fa394] mb-3">{error}</p>
              <GhostButton onClick={() => reload()}>Retry</GhostButton>
            </div>
          ) : filteredQueue.length === 0 ? (
            <p className="py-8 text-center text-[12.5px] text-[#8fa394]">
              {query || tab !== "All"
                ? "No matching submissions found."
                : "No submissions recorded in this queue."}
            </p>
          ) : null}

          {/* Table Rows matching SystemLogs */}
          {pagedQueue.map((item, idx) => (
            <div
              key={item.id || queuePageStart + idx}
              onClick={() => {
                setOpenId(item.id);
                setRemark("");
                setFlash(null);
              }}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setOpenId(item.id);
                  setRemark("");
                  setFlash(null);
                }
              }}
              className="grid min-w-[960px] grid-cols-[1.8fr_0.8fr_1.4fr_1.4fr_1.4fr_0.9fr] items-center px-5 py-3 border-t transition-colors hover:bg-[#f6f9f7] active:bg-[#edf3ef] cursor-pointer"
              style={{ borderColor: "#f2f4f2" }}
              title="Click to review submission"
            >
              {/* 1. Faculty / Submitter */}
              <div className="flex items-center gap-2.5 min-w-0 pr-2">
                <Avatar
                  initials={initialsOf(item.faculty)}
                  color={initialsColor(queuePageStart + idx)}
                  size={32}
                />
                <div className="flex flex-col min-w-0">
                  <span
                    className="text-[13px] font-semibold truncate text-[#111c14]"
                    title={item.faculty}
                  >
                    {item.faculty}
                  </span>
                  <span className="text-[11px] text-[#8fa394] truncate">
                    #{item.facultyNumber} · {item.record.college || "Faculty Member"}
                  </span>
                </div>
              </div>

              {/* 2. Type */}
              <div>
                <Badge tone={item.type === "AR" ? "blue" : "green"}>
                  {item.type}
                </Badge>
              </div>

              {/* 3. Reference ID */}
              <div className="flex flex-col min-w-0">
                <span className="text-[12.5px] font-mono font-medium text-[#111c14] truncate">
                  {item.reference}
                </span>
                <span className="text-[11px] text-[#8fa394]">
                  {item.period}
                </span>
              </div>

              {/* 4. Review Stage */}
              <div className="flex items-center gap-1.5 min-w-0">
                <span
                  className="w-2 h-2 rounded-full flex-shrink-0"
                  style={{ background: STAGE_COLOR[item.stage] }}
                />
                <span className="text-[12.5px] font-medium text-[#2d3830] truncate">
                  {item.stage}
                </span>
              </div>

              {/* 5. Submitted Date & Time */}
              <div className="flex flex-col text-[12px] leading-tight min-w-0">
                <span className="font-medium text-[#2d3830] truncate">
                  {item.submitted.split(" · ")[0]}
                </span>
                <span className="text-[11px] text-[#8fa394] font-mono">
                  {item.submitted.split(" · ")[1] || "—"}
                </span>
              </div>

              {/* 6. Status + Arrow */}
              <span className="flex justify-end items-center gap-2">
                <Badge tone={statusTone[item.status] || "gray"} dot>
                  {item.status}
                </Badge>
                <svg
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="#b6c3ba"
                  strokeWidth="1.6"
                  className="w-3.5 h-3.5 opacity-60"
                >
                  <path d="M6 12l4-4-4-4" />
                </svg>
              </span>
            </div>
          ))}
          </div>
          <TablePagination
            total={queueTotal}
            page={queuePage}
            pageSize={queuePageSize}
            onPageChange={setQueuePage}
            itemLabel="submissions"
          />
        </Card>
      )}

      {/* ─── BOARD VIEW: STATUS COLUMNS FOR THIS ROLE ─────────────────────────── */}
      {viewMode === "board" && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-start">
          {[
            { key: "Pending" as StatusKind, label: "Awaiting Action", color: "#996515" },
            { key: "Approved" as StatusKind, label: "Approved / Endorsed", color: "#2f7043" },
            { key: "Disapproved" as StatusKind, label: "Disapproved / Flagged", color: "#c0392b" },
          ].map((col) => {
            const cards = visibleForBoard.filter((it) =>
              col.key === "Disapproved"
                ? it.status === "Disapproved" || it.status === "Flagged"
                : it.status === col.key
            );
            return (
              <div
                key={col.key}
                className="rounded-3xl p-3 min-h-[440px] flex flex-col"
                style={{ background: "#f4f6f5" }}
              >
                <div className="flex items-center justify-between gap-2 px-1.5 pt-1 pb-2.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                      style={{ background: col.color }}
                    />
                    <p
                      className="text-[13px] font-bold truncate"
                      style={{ color: "#111c14" }}
                    >
                      {col.label}
                    </p>
                  </div>
                  <span
                    className="text-[11px] font-semibold tabular-nums px-2 py-0.5 rounded-md bg-white flex-shrink-0 shadow-xs"
                    style={{ color: "#5a6b5e" }}
                  >
                    {cards.length}
                  </span>
                </div>

                <div className="space-y-2 overflow-y-auto max-h-[520px] pr-0.5">
                  {cards.map((it) => (
                    <QueueCard
                      key={it.id}
                      item={it}
                      role={role}
                      onOpen={() => {
                        setOpenId(it.id);
                        setRemark("");
                        setFlash(null);
                      }}
                    />
                  ))}
                  {cards.length === 0 && (
                    <div
                      className="text-center text-[11.5px] py-12 rounded-2xl border border-dashed"
                      style={{ color: "#b6c3ba", borderColor: "#e2e8e4" }}
                    >
                      No {col.label.toLowerCase()} submissions
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ─── UNIFIED MONTH VIEW: AR + DTR SIDE BY SIDE PER MONTH ────────────── */}
      {viewMode === "unified" && (
        <div className="space-y-4">
          {/* Summary Stats */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {[
              { label: "Total Months", value: unifiedStats.total, color: "#111c14" },
              { label: "Payroll Ready", value: unifiedStats.ready, color: "#2f7043" },
              { label: "Pending Review", value: unifiedStats.pending, color: "#996515" },
              { label: "Blocked", value: unifiedStats.blocked, color: "#c0392b" },
            ].map((s) => (
              <Card key={s.label} className="p-3.5 text-center">
                <p className="text-[22px] font-bold tabular-nums" style={{ color: s.color }}>
                  {s.value}
                </p>
                <p className="text-[11.5px] font-medium mt-0.5" style={{ color: "#8fa394" }}>
                  {s.label}
                </p>
              </Card>
            ))}
          </div>

          <div className="flex items-center gap-2 mb-1">
            <SearchInput
              placeholder="Search by faculty, period, reference..."
              value={query}
              onChange={setQuery}
              className="w-72"
            />
          </div>

          {unifiedGroups.length === 0 ? (
            <Card className="py-12 text-center">
              <p className="text-[13px]" style={{ color: "#8fa394" }}>
                {query ? "No matching months found." : "No submissions recorded in this queue."}
              </p>
            </Card>
          ) : (
            unifiedGroups.map((group, gi) => {
              const readinessColor =
                group.readiness === "ready" ? "#2f7043"
                  : group.readiness === "blocked" ? "#c0392b"
                    : "#996515";
              const readinessBg =
                group.readiness === "ready" ? "#eaf4ee"
                  : group.readiness === "blocked" ? "#fbecec"
                    : "#fbf1de";
              const readinessLabel =
                group.readiness === "ready" ? "Payroll Ready"
                  : group.readiness === "blocked" ? "Blocked"
                    : "Pending Review";
              const readinessIcon =
                group.readiness === "ready" ? "M5 13l4 4L19 7"
                  : group.readiness === "blocked" ? "M6 6l12 12M18 6L6 18"
                    : "M12 7v5l3 2";

              const renderSide = (item: ApprovalItem | null, kind: "AR" | "DTR") => {
                if (!item) {
                  return (
                    <div
                      className="flex-1 rounded-xl border-2 border-dashed p-4 flex flex-col items-center justify-center gap-1.5 min-h-[100px]"
                      style={{ borderColor: "#e2e8e4" }}
                    >
                      <svg viewBox="0 0 24 24" fill="none" stroke="#b6c3ba" strokeWidth="1.6" className="w-5 h-5">
                        <circle cx="12" cy="12" r="9" />
                        <path d="M9 12h6M12 9v6" strokeLinecap="round" />
                      </svg>
                      <p className="text-[11.5px] font-medium" style={{ color: "#b6c3ba" }}>
                        No {kind} submitted
                      </p>
                    </div>
                  );
                }

                const st = stageStatus(item, role);
                return (
                  <button
                    type="button"
                    onClick={() => {
                      setOpenId(item.id);
                      setRemark("");
                      setFlash(null);
                    }}
                    className="flex-1 rounded-xl border p-3.5 text-left transition-all hover:shadow-md cursor-pointer min-h-[100px]"
                    style={{
                      borderColor:
                        item.status === "Approved" ? "#cfe6d8"
                          : item.status === "Disapproved" ? "#f0cfcb"
                            : "#e8eeea",
                    }}
                  >
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <Badge tone={kind === "AR" ? "blue" : "green"}>{kind}</Badge>
                      <Badge tone={statusTone[item.status] || "gray"} dot>
                        {item.status}
                      </Badge>
                    </div>
                    <div className="flex items-center gap-2 mb-1.5">
                      <Avatar
                        initials={initialsOf(item.faculty)}
                        color={item.status === "Approved" ? "#2f7043" : item.status === "Disapproved" ? "#c0392b" : STAGE_COLOR[item.stage]}
                        size={24}
                      />
                      <p className="text-[12px] font-semibold truncate" style={{ color: "#111c14" }}>
                        {item.faculty}
                      </p>
                    </div>
                    <p className="text-[10.5px] truncate" style={{ color: "#8fa394" }}>
                      Ref {item.reference}
                    </p>
                    <div className="flex items-center gap-1.5 mt-2">
                      <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background: STAGE_COLOR[item.stage] }} />
                      <span className="text-[11px] font-medium" style={{ color: "#5a6b5e" }}>
                        {item.stage}
                      </span>
                      <span className="text-[10.5px]" style={{ color: "#b6c3ba" }}>
                        · {st.note}
                      </span>
                    </div>
                  </button>
                );
              };

              return (
                <Card key={`${group.period}-${group.faculty}-${gi}`} className="p-4">
                  <div className="flex items-center justify-between gap-3 mb-3 flex-wrap">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="min-w-0">
                        <p className="text-[13.5px] font-bold" style={{ color: "#111c14" }}>
                          {group.period}
                        </p>
                        <p className="text-[11.5px]" style={{ color: "#8fa394" }}>
                          {group.faculty} · #{group.facultyNumber}
                        </p>
                      </div>
                    </div>
                    <span
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold flex-shrink-0"
                      style={{ background: readinessBg, color: readinessColor }}
                    >
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="w-3 h-3">
                        {group.readiness === "ready" ? (
                          <path d={readinessIcon} />
                        ) : group.readiness === "blocked" ? (
                          <path d={readinessIcon} />
                        ) : (
                          <><circle cx="12" cy="12" r="9" /><path d={readinessIcon} /></>
                        )}
                      </svg>
                      {readinessLabel}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {renderSide(group.ar, "AR")}
                    {renderSide(group.dtr, "DTR")}
                  </div>
                </Card>
              );
            })
          )}
        </div>
      )}

      {/* Confirmation Modal for Export */}
      <Modal
        isOpen={showExportConfirm}
        onClose={() => setShowExportConfirm(false)}
        title="Confirm Export"
        icon={
          <div className="w-14 h-14 rounded-full flex items-center justify-center bg-[#e7f1fa] text-[#2b6ca3]">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              className="w-7 h-7"
            >
              <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3" />
            </svg>
          </div>
        }
        actions={
          <>
            <GhostButton onClick={() => setShowExportConfirm(false)}>
              Cancel
            </GhostButton>
            <PrimaryButton onClick={handleExportCsv}>
              Yes, Export
            </PrimaryButton>
          </>
        }
      >
        Export {filteredQueue.length}{" "}
        {filteredQueue.length === 1 ? "submission" : "submissions"} matching current
        filters to a CSV file?
      </Modal>

      {/* Success Modal for Export */}
      <Modal
        isOpen={showExportSuccess}
        onClose={() => setShowExportSuccess(false)}
        title="Export Successful"
        icon={
          <div className="w-14 h-14 rounded-full flex items-center justify-center bg-[#eaf4ee] text-[#2f7043]">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              className="w-7 h-7"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M5 13l4 4L19 7"
              />
            </svg>
          </div>
        }
        actions={
          <PrimaryButton onClick={() => setShowExportSuccess(false)}>
            OK
          </PrimaryButton>
        }
      >
        The approvals report has been successfully exported and downloaded to your computer.
      </Modal>
    </div>
  );
}

export { STAGES, STAGE_COLOR, STAGE_OWNER, approvalQueue };
export type { StageRole, ApprovalItem };
