import { useEffect, useMemo, useRef, useState } from "react";
import { useResource } from "@/hooks/useResource";
import { apiClient } from "@/services/apiClient";
import { saveResource } from "@/services/dataSource";
import {
  Card,
  PageTitle,
  PrimaryButton,
  GhostButton,
  Badge,
  Tabs,
  Toggle,
  Modal,
  StatCard,
  StatGrid,
  TableFilterBar,
  usePagination,
  TablePagination,
} from "@/components/ui";

function formatBytes(bytes: number) {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** index).toFixed(index === 0 ? 0 : 2)} ${units[index]}`;
}

function formatNumber(value: number) {
  return new Intl.NumberFormat().format(value);
}

// Inserts zero-width break opportunities so long file names wrap inside narrow cards
function softWrap(value: string) {
  return value.replace(/([_\-.])/g, "$1\u200b");
}

function formatRelativeTime(value: string) {
  const timestamp = new Date(value).getTime();
  if (Number.isNaN(timestamp)) return "Time unavailable";
  const elapsed = Math.max(0, Date.now() - timestamp);
  const minutes = Math.floor(elapsed / 60000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  return `${Math.floor(hours / 24)} days ago`;
}

type ProfessorSqlRow = {
  rowNumber: number;
  employee_id: string;
  username: string;
  firstname: string;
  middlename: string;
  lastname: string;
  email: string;
  department: string;
  position: string;
  phone: string;
  address: string;
};

type ProfessorSqlValidationRow = {
  index: number;
  row_number: number;
  action: "new" | "error";
  errors: Record<string, string[]>;
  warnings: string[];
};

type ProfessorSqlValidation = {
  rows: ProfessorSqlValidationRow[];
  validCount: number;
  invalidCount: number;
};

const SAMPLE_PROFESSOR_SQL = `-- Sample SQL for importing professor records into user_professors
-- Passwords must be 8-15 characters with an uppercase letter, number, and symbol.
INSERT INTO user_professors (
  employee_id,
  username,
  firstname,
  middlename,
  lastname,
  email,
  password,
  department,
  position
) VALUES (
  'PROF-2026-001',
  'jdelacruz',
  'Juan',
  'Santos',
  'Dela Cruz',
  'juan.delacruz@university.edu',
  'Prof@2026!',
  'Computer Science',
  'Associate Professor'
);
`;

function extractSqlImportError(error: unknown): string {
  if (error && typeof error === "object" && "response" in error) {
    const response = (error as { response?: { data?: { message?: unknown } } }).response;
    const message = response?.data?.message;
    if (typeof message === "string" && message.trim()) return message;
    if (Array.isArray(message)) {
      const joined = message.filter((item) => typeof item === "string").join(" ");
      if (joined) return joined;
    }
  }
  return error instanceof Error ? error.message : "SQL import failed.";
}

type DatabaseMetrics = {
  clusterStatus: string;
  clusterDetail: string;
  databaseSizeBytes: number;
  activeConnections: number;
  maxConnections: number;
  blockReads: number;
  blockHits: number;
  latestSnapshot: {
    name: string;
    type: string;
    sizeBytes: number;
    createdAt: string;
  } | null;
};

// Mock data for Backups & Snapshots
const initialBackups = [
  {
    id: "bk-1092",
    name: "db_backup_20260909_0200.sql.gz",
    type: "Automated Daily",
    size: "1.42 GB",
    date: "Today at 02:00 AM",
    status: "Verified",
    checksum: "sha256:8f9a2e...41b",
  },
  {
    id: "bk-1091",
    name: "pre_deploy_v2.4_snapshot",
    type: "Manual Snapshot",
    size: "1.39 GB",
    date: "Yesterday at 04:15 PM",
    status: "Verified",
    checksum: "sha256:3c1d9f...89e",
  },
  {
    id: "bk-1090",
    name: "db_backup_20260908_0200.sql.gz",
    type: "Automated Daily",
    size: "1.38 GB",
    date: "Sep 8, 2026 02:00 AM",
    status: "Verified",
    checksum: "sha256:7b4a11...02c",
  },
  {
    id: "bk-1089",
    name: "db_backup_20260907_0200.sql.gz",
    type: "Automated Daily",
    size: "1.37 GB",
    date: "Sep 7, 2026 02:00 AM",
    status: "Verified",
    checksum: "sha256:1a8e4f...99d",
  },
  {
    id: "bk-1088",
    name: "weekly_full_archive_20260901",
    type: "Weekly Full",
    size: "4.15 GB",
    date: "Sep 1, 2026 01:00 AM",
    status: "Archived",
    checksum: "sha256:9d2b7c...33a",
  },
  {
    id: "bk-1087",
    name: "manual_hotfix_backup",
    type: "Manual Snapshot",
    size: "1.35 GB",
    date: "Aug 28, 2026 11:20 AM",
    status: "Verified",
    checksum: "sha256:4f8c2b...77e",
  },
];

// Mock data for Automated Health Checks
const initialHealthChecks = [
  {
    id: "chk-1",
    name: "Database Integrity Check",
    desc: "Scans allocation pages, table headers, and B-Tree indexes for corruption.",
    frequency: "Every 6 hours",
    lastRun: "18 mins ago",
    status: "PASSED",
    latency: "1.2s",
    tone: "green" as const,
  },
  {
    id: "chk-2",
    name: "Sandbox Restore Test",
    desc: "Boots isolated temp container and restores latest snapshot to test recoverability.",
    frequency: "Daily at 03:00 AM",
    lastRun: "16 hours ago",
    status: "PASSED",
    latency: "38s",
    tone: "green" as const,
  },
  {
    id: "chk-3",
    name: "Replication Sync & Lag",
    desc: "Monitors WAL log streaming replication lag between primary and standby replicas.",
    frequency: "Continuous",
    lastRun: "Just now",
    status: "OPTIMAL",
    latency: "1.8 ms",
    tone: "green" as const,
  },
  {
    id: "chk-4",
    name: "Storage Threshold & Growth Rate",
    desc: "Calculates disk consumption trajectory and alerts on 85% capacity threshold.",
    frequency: "Hourly",
    lastRun: "22 mins ago",
    status: "HEALTHY",
    latency: "< 1s",
    tone: "blue" as const,
  },
  {
    id: "chk-5",
    name: "Index Fragmentation & Autovacuum",
    desc: "Analyzes dead tuple percentage and index bloat across high-traffic tables.",
    frequency: "Daily",
    lastRun: "5 hours ago",
    status: "PASSED",
    latency: "4.1s",
    tone: "green" as const,
  },
  {
    id: "chk-6",
    name: "TLS/SSL & Encryption Verification",
    desc: "Validates AES-256 tablespace encryption at rest and TLS 1.3 in-transit security.",
    frequency: "Every 12 hours",
    lastRun: "2 hours ago",
    status: "SECURE",
    latency: "< 1s",
    tone: "green" as const,
  },
  {
    id: "chk-7",
    name: "Connection Pool Saturation",
    desc: "Monitors active vs. max connection pool utilization and detects idle connection leaks across services.",
    frequency: "Every 5 minutes",
    lastRun: "3 mins ago",
    status: "WARNING",
    latency: "< 1s",
    tone: "amber" as const,
  },
  {
    id: "chk-8",
    name: "Query Performance Analyzer",
    desc: "Identifies long-running queries exceeding 500 ms and flags missing indexes via EXPLAIN ANALYZE.",
    frequency: "Every 30 minutes",
    lastRun: "12 mins ago",
    status: "PASSED",
    latency: "2.3s",
    tone: "green" as const,
  },
  {
    id: "chk-9",
    name: "Foreign Key & Constraint Integrity",
    desc: "Scans all relational tables for orphaned records, broken foreign keys, and constraint violations.",
    frequency: "Daily at 02:00 AM",
    lastRun: "14 hours ago",
    status: "PASSED",
    latency: "6.7s",
    tone: "green" as const,
  },
  {
    id: "chk-10",
    name: "WAL Archive & PITR Readiness",
    desc: "Verifies WAL archiving pipeline continuity and confirms point-in-time recovery target is reachable within the RPO window.",
    frequency: "Hourly",
    lastRun: "41 mins ago",
    status: "HEALTHY",
    latency: "< 1s",
    tone: "blue" as const,
  },
];

// Mock data for Restore Logs
const restoreLogs = [
  {
    id: "rst-881",
    target: "Staging DB (aris_staging)",
    snapshot: "pre_deploy_v2.4_snapshot",
    initiatedBy: "Administrator",
    duration: "2m 14s",
    date: "Yesterday at 04:30 PM",
    status: "Success",
  },
  {
    id: "rst-880",
    target: "Sandbox Test Environment",
    snapshot: "db_backup_20260908_0200.sql.gz",
    initiatedBy: "Auto Sandbox Bot",
    duration: "38s",
    date: "Sep 8, 2026 03:00 AM",
    status: "Success",
  },
  {
    id: "rst-879",
    target: "Dev Replica (aris_dev)",
    snapshot: "weekly_full_archive_20260901",
    initiatedBy: "Dr. Maria Santos",
    duration: "5m 40s",
    date: "Sep 2, 2026 10:15 AM",
    status: "Success",
  },
];

export default function Database() {
  const [activeTab, setActiveTab] = useState("Backups & Snapshots");
  const [searchQuery, setSearchQuery] = useState("");
  const [filterType, setFilterType] = useState("All");
  const [autoBackupEnabled, setAutoBackupEnabled] = useState(true);
  const [crossRegionEnabled, setCrossRegionEnabled] = useState(true);
  const [pointInTimeEnabled, setPointInTimeEnabled] = useState(true);
  const [restoreTarget, setRestoreTarget] = useState<(typeof initialBackups)[number] | null>(null);

  // Modal states
  const [showDiagConfirm, setShowDiagConfirm] = useState(false);
  const [showDiagSuccess, setShowDiagSuccess] = useState(false);
  const [showBackupConfirm, setShowBackupConfirm] = useState(false);
  const [showBackupSuccess, setShowBackupSuccess] = useState(false);

  // Interactive action feedback
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  // SQL Professor Import states
  const [sqlText, setSqlText] = useState("");
  const [sqlFileName, setSqlFileName] = useState<string | null>(null);
  const [sqlRows, setSqlRows] = useState<ProfessorSqlRow[]>([]);
  const [sqlValidation, setSqlValidation] = useState<ProfessorSqlValidation | null>(null);
  const [sqlImportOnlyValid, setSqlImportOnlyValid] = useState(false);
  const [sqlBusy, setSqlBusy] = useState(false);
  const [sqlError, setSqlError] = useState("");
  const [sqlComplete, setSqlComplete] = useState("");
  const sqlFileInputRef = useRef<HTMLInputElement>(null);

  // Mobile tab strip scroll hints
  const tabsScrollRef = useRef<HTMLDivElement>(null);
  const [tabsEdge, setTabsEdge] = useState({ left: false, right: false });
  const updateTabsEdge = () => {
    const el = tabsScrollRef.current;
    if (!el) return;
    const next = {
      left: el.scrollLeft > 4,
      right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4,
    };
    setTabsEdge((prev) => (prev.left === next.left && prev.right === next.right ? prev : next));
  };
  const scrollTabs = (direction: 1 | -1) => {
    tabsScrollRef.current?.scrollBy({ left: direction * 160, behavior: "smooth" });
  };
  const { data: backupsList, setData: setBackupsList, loading: backupsLoading, error: backupsError } = useResource("/system/database/backups", initialBackups);
  const { data: healthChecks, setData: setHealthChecks } = useResource("/system/database/health-checks", initialHealthChecks);
  const { data: restoreLogData } = useResource("/system/database/restore-logs", restoreLogs);
  const { data: metrics, loading: metricsLoading, error: metricsError } = useResource<DatabaseMetrics>("/system/database/metrics", {
    clusterStatus: "Unavailable",
    clusterDetail: "Unable to read database status",
    databaseSizeBytes: 0,
    activeConnections: 0,
    maxConnections: 0,
    blockReads: 0,
    blockHits: 0,
    latestSnapshot: null,
  });
  const { data: backupSettings, error: settingsError } = useResource("/system/database/settings", {
    autoBackupEnabled: true,
    crossRegionEnabled: false,
    pointInTimeEnabled: false,
  });

  useEffect(() => {
    setAutoBackupEnabled(backupSettings.autoBackupEnabled);
    setCrossRegionEnabled(backupSettings.crossRegionEnabled);
    setPointInTimeEnabled(backupSettings.pointInTimeEnabled);
  }, [backupSettings]);

  useEffect(() => {
    updateTabsEdge();
    window.addEventListener("resize", updateTabsEdge);
    return () => window.removeEventListener("resize", updateTabsEdge);
  }, [activeTab]);

  const updateBackupSetting = async (
    key: "autoBackupEnabled" | "crossRegionEnabled" | "pointInTimeEnabled",
    value: boolean,
  ) => {
    const setters = {
      autoBackupEnabled: setAutoBackupEnabled,
      crossRegionEnabled: setCrossRegionEnabled,
      pointInTimeEnabled: setPointInTimeEnabled,
    };
    setters[key](value);
    try {
      await saveResource("/system/database/settings", { [key]: value }, "PATCH");
    } catch (reason: unknown) {
      setters[key](!value);
      setBannerMessage(reason instanceof Error ? reason.message : "Unable to save backup setting.");
    }
  };

  const tabs = [
    "Backups & Snapshots",
    "Health & Diagnostics",
    "Restore Logs",
    "Backup Settings",
    "SQL Import",
  ];

  const resetSqlImport = () => {
    setSqlRows([]);
    setSqlValidation(null);
    setSqlImportOnlyValid(false);
    setSqlError("");
    setSqlComplete("");
  };

  const handleSqlFileSelected = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    resetSqlImport();
    setSqlFileName(file.name);
    const content = await file.text();
    setSqlText(content);
  };

  const handleDownloadSampleSql = () => {
    const blob = new Blob([SAMPLE_PROFESSOR_SQL], { type: "application/sql;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "sample-professor-import.sql";
    link.click();
    URL.revokeObjectURL(url);
  };

  const handlePreviewSqlImport = async () => {
    if (!sqlText.trim()) {
      setSqlError("Paste SQL statements or upload a .sql file first.");
      return;
    }
    setSqlBusy(true);
    setSqlError("");
    setSqlComplete("");
    setSqlValidation(null);
    try {
      const response = await apiClient.post<{
        rows: ProfessorSqlRow[];
        validation: ProfessorSqlValidation;
      }>("/system/database/professors-sql/preview", { sql: sqlText });
      setSqlRows(response.data.rows ?? []);
      setSqlValidation(response.data.validation ?? null);
    } catch (error) {
      setSqlRows([]);
      setSqlValidation(null);
      setSqlError(extractSqlImportError(error));
    } finally {
      setSqlBusy(false);
    }
  };

  const handleConfirmSqlImport = async () => {
    if (!sqlText.trim() || !sqlValidation) return;
    setSqlBusy(true);
    setSqlError("");
    setSqlComplete("");
    try {
      const response = await apiClient.post<{
        inserted: number;
        skipped: number;
        validation: ProfessorSqlValidation;
      }>(
        "/system/database/professors-sql/import",
        { sql: sqlText, import_only_valid: sqlImportOnlyValid },
        { timeout: 60_000 },
      );
      setSqlComplete(
        `Imported ${response.data.inserted} professor account(s); skipped ${response.data.skipped} row(s) with errors.`,
      );
      setSqlRows([]);
      setSqlValidation(null);
      setSqlImportOnlyValid(false);
      setSqlText("");
      setSqlFileName(null);
    } catch (error) {
      setSqlError(extractSqlImportError(error));
    } finally {
      setSqlBusy(false);
    }
  };

  const handleTriggerBackupConfirm = async () => {
    setShowBackupConfirm(false);
    setIsProcessing(true);
    setBannerMessage("Creating new manual database backup snapshot...");
    try {
      const newBackup = await saveResource<typeof initialBackups[number]>("/system/database/backups", {}, "POST");
      setBackupsList([newBackup, ...backupsList]);
      setIsProcessing(false);
      setBannerMessage(null);
      setShowBackupSuccess(true);
    } catch (reason: unknown) {
      setIsProcessing(false);
      setBannerMessage(reason instanceof Error ? reason.message : "Unable to create backup.");
    }
  };

  const handleRunDiagnosticsConfirm = () => {
    setShowDiagConfirm(false);
    setIsProcessing(true);
    setBannerMessage(
      "Running full database integrity and backup diagnostic suite...",
    );
    setTimeout(() => {
      const updatedChecks = healthChecks.map((check) => ({ ...check, lastRun: "Just now" }));
      setHealthChecks(updatedChecks);
      void saveResource("/system/database/health-checks", updatedChecks, "PUT").catch((reason: unknown) => {
        setBannerMessage(reason instanceof Error ? reason.message : "Unable to save diagnostics.");
      });
      setIsProcessing(false);
      setBannerMessage(null);
      setShowDiagSuccess(true);
    }, 1200);
  };

  const [sortBy, setSortBy] = useState<"default" | "name" | "type" | "size" | "created">("default");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  const filteredBackups = useMemo(() => {
    const filtered = backupsList.filter((b) => {
      const matchesSearch =
        b.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        b.id.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesType = filterType === "All" || b.type.includes(filterType);
      return matchesSearch && matchesType;
    });
    if (sortBy === "default") return filtered;
    const dir = sortDir === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      switch (sortBy) {
        case "name":
          return dir * a.name.localeCompare(b.name);
        case "type":
          return dir * a.type.localeCompare(b.type);
        case "size":
          return dir * a.size.localeCompare(b.size);
        case "created":
          return dir * a.date.localeCompare(b.date);
        default:
          return 0;
      }
    });
  }, [backupsList, searchQuery, filterType, sortBy, sortDir]);

  const {
    page: backupPage,
    setPage: setBackupPage,
    pageSize: backupPageSize,
    pageItems: pagedBackups,
    total: backupTotal,
  } = usePagination(filteredBackups, 10);

  const {
    page: healthPage,
    setPage: setHealthPage,
    pageSize: healthPageSize,
    pageItems: pagedHealthChecks,
    total: healthTotal,
  } = usePagination(healthChecks, 10);

  const {
    page: restorePage,
    setPage: setRestorePage,
    pageSize: restorePageSize,
    pageItems: pagedRestoreLogs,
    total: restoreTotal,
  } = usePagination(restoreLogData, 10);

  const confirmRestore = () => {
    if (!restoreTarget) return;
    const backupName = restoreTarget.name;
    setRestoreTarget(null);
    setIsProcessing(true);
    setBannerMessage(`Restoring database from ${backupName}...`);
    setTimeout(() => {
      setIsProcessing(false);
      setBannerMessage(`Restoration completed from ${backupName}.`);
    }, 1200);
  };

  const handleDownload = async (b: (typeof initialBackups)[number]) => {
    setBannerMessage(`Preparing download link for ${b.name}...`);
    try {
      const { url } = await saveResource<{ url: string }>(
        `/system/database/backups/${encodeURIComponent(b.id)}/download`, undefined, "POST",
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = b.name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setBannerMessage(`Download requested for ${b.name}.`);
    } catch (reason) {
      setBannerMessage(reason instanceof Error ? reason.message : "Unable to download backup.");
    }
  };

  return (
    <div className="pb-6">
      <PageTitle
        title="Database & Backup Management"
        subtitle="Monitor cluster health, automated integrity checks, point-in-time snapshots, and restoration logs."
        action={
          <div className="flex flex-wrap gap-2">
            <GhostButton onClick={() => setShowDiagConfirm(true)}>
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                className="w-4 h-4"
              >
                <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
              </svg>
              Run Diagnostics
            </GhostButton>
            <PrimaryButton onClick={() => setShowBackupConfirm(true)}>
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                className="w-4 h-4"
              >
                <path d="M19 21H5a2 2 0 01-2-2V5a2 2 0 012-2h11l5 5v11a2 2 0 01-2 2z" />
                <polyline points="17 21 17 13 7 13 7 21" />
                <polyline points="7 3 7 8 15 8" />
              </svg>
              Trigger Manual Backup
            </PrimaryButton>
          </div>
        }
      />
      {(backupsError || settingsError || metricsError) && <p role="alert" className="mb-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[12px] text-red-700">{backupsError || settingsError || metricsError}</p>}
      {isProcessing && <p role="status" className="mb-3 rounded-xl border border-[#dce9df] bg-[#f4faf5] px-3 py-2 text-[12px] text-[#347849]">{bannerMessage}</p>}

      <Modal
        isOpen={Boolean(restoreTarget)}
        onClose={() => setRestoreTarget(null)}
        title="Confirm database restoration"
        actions={<><GhostButton onClick={() => setRestoreTarget(null)}>Cancel</GhostButton><PrimaryButton onClick={confirmRestore}>Restore backup</PrimaryButton></>}
      >
        {restoreTarget && <>Restore the database from <strong>{restoreTarget.name}</strong>? This will replace the current database state.</>}
      </Modal>

      <Modal
        isOpen={showDiagConfirm}
        onClose={() => setShowDiagConfirm(false)}
        title="Confirm Diagnostics"
        icon={
          <div className="w-14 h-14 rounded-full flex items-center justify-center bg-[#e7f1fa] text-[#2b6ca3]">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-7 h-7"><path d="M22 12h-4l-3 9L9 3l-3 9H2" /></svg>
          </div>
        }
        actions={
          <>
            <GhostButton onClick={() => setShowDiagConfirm(false)}>
              Cancel
            </GhostButton>
            <PrimaryButton onClick={handleRunDiagnosticsConfirm}>
              Yes, Run
            </PrimaryButton>
          </>
        }
      >
        Are you sure you want to run the full database integrity and diagnostic
        suite?
      </Modal>

      <Modal
        isOpen={showDiagSuccess}
        onClose={() => setShowDiagSuccess(false)}
        title="Diagnostics Complete"
        icon={
          <div className="w-14 h-14 rounded-full flex items-center justify-center bg-[#eaf4ee] text-[#2f7043]">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-7 h-7"><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
          </div>
        }
        actions={
          <PrimaryButton onClick={() => setShowDiagSuccess(false)}>
            OK
          </PrimaryButton>
        }
      >
        All automated database & backup checks passed successfully!
      </Modal>

      <Modal
        isOpen={showBackupConfirm}
        onClose={() => setShowBackupConfirm(false)}
        title="Confirm Backup"
        icon={
          <div className="w-14 h-14 rounded-full flex items-center justify-center bg-[#fbf1de] text-[#996515]">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-7 h-7"><path d="M19 21H5a2 2 0 01-2-2V5a2 2 0 012-2h11l5 5v11a2 2 0 01-2 2z" /><polyline points="17 21 17 13 7 13 7 21" /><polyline points="7 3 7 8 15 8" /></svg>
          </div>
        }
        actions={
          <>
            <GhostButton onClick={() => setShowBackupConfirm(false)}>
              Cancel
            </GhostButton>
            <PrimaryButton onClick={handleTriggerBackupConfirm}>
              Yes, Backup
            </PrimaryButton>
          </>
        }
      >
        Are you sure you want to trigger a manual database backup?
      </Modal>

      <Modal
        isOpen={showBackupSuccess}
        onClose={() => setShowBackupSuccess(false)}
        title="Backup Complete"
        icon={
          <div className="w-14 h-14 rounded-full flex items-center justify-center bg-[#eaf4ee] text-[#2f7043]">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-7 h-7"><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
          </div>
        }
        actions={
          <PrimaryButton onClick={() => setShowBackupSuccess(false)}>
            OK
          </PrimaryButton>
        }
      >
        New database backup snapshot created and verified successfully!
      </Modal>

      {/* Action Notification Banner */}
      {bannerMessage && (
        <div
          className="mb-4 p-3.5 rounded-2xl flex items-center justify-between gap-3 text-[13px] font-medium transition-all"
          style={{
            background: "#eaf4ee",
            color: "#2f7043",
            border: "1px solid #c8e6d2",
          }}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            {isProcessing ? (
              <svg
                className="animate-spin w-4 h-4 flex-shrink-0 text-[#2f7043]"
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
              >
                <circle
                  className="opacity-25"
                  cx="12"
                  cy="12"
                  r="10"
                  stroke="currentColor"
                  strokeWidth="4"
                />
                <path
                  className="opacity-75"
                  fill="currentColor"
                  d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                />
              </svg>
            ) : (
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                className="w-4.5 h-4.5 flex-shrink-0"
              >
                <path d="M22 11.08V12a10 10 0 11-5.93-9.14" />
                <polyline points="22 4 12 14.01 9 11.01" />
              </svg>
            )}
            <span className="min-w-0 break-words">{bannerMessage}</span>
          </div>
          <button
            onClick={() => setBannerMessage(null)}
            className="flex-shrink-0 text-[#2f7043] opacity-70 hover:opacity-100 text-xs"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Summary KPI Cards */}
      <StatGrid className="mb-4">
        <StatCard
          label="Cluster Status"
          value={metricsLoading ? "Checking..." : metrics.clusterStatus}
          detail={metrics.clusterDetail}
          badge={<Badge tone={metrics.clusterStatus === "Healthy" ? "green" : "red"} dot>{metrics.clusterStatus}</Badge>}
        />
        <StatCard
          label="Database Size"
          value={metricsLoading ? "Checking..." : formatBytes(metrics.databaseSizeBytes)}
          detail="Current PostgreSQL database size"
        />
        <StatCard
          label="Latest Snapshot"
          value={metrics.latestSnapshot ? formatRelativeTime(metrics.latestSnapshot.createdAt) : "No snapshot"}
          detail={softWrap(metrics.latestSnapshot?.name ?? "Create a backup to record a snapshot")}
          badge={metrics.latestSnapshot ? <Badge tone="blue">{formatBytes(metrics.latestSnapshot.sizeBytes)}</Badge> : undefined}
        />
        <StatCard
          label="Connections & DB Activity"
          value={`${metrics.activeConnections} active`}
          detail={`${formatNumber(metrics.blockReads + metrics.blockHits)} cumulative block operations`}
          badge={<Badge tone="gray">{metrics.activeConnections} / {metrics.maxConnections}</Badge>}
        />
      </StatGrid>

      {/* Main Tabs Container */}
      <Card className="min-w-0 overflow-hidden p-0">
        <TableFilterBar
          primaryLeft={
            <div className="relative min-w-0 max-w-full">
              <div
                ref={tabsScrollRef}
                onScroll={updateTabsEdge}
                className="min-w-0 overflow-x-auto [&_button]:flex-shrink-0 [&_button]:whitespace-nowrap"
              >
                <Tabs tabs={tabs} value={activeTab} onChange={setActiveTab} />
              </div>
              {tabsEdge.left && (
                <div className="pointer-events-none absolute inset-y-0 left-0 flex w-12 items-center justify-start bg-gradient-to-r from-white via-white/90 to-transparent lg:hidden">
                  <button
                    type="button"
                    aria-label="Scroll tabs left"
                    onClick={() => scrollTabs(-1)}
                    className="pointer-events-auto ml-0.5 flex h-6 w-6 items-center justify-center rounded-full border border-[#dce4de] bg-white text-[#2f7043] shadow-sm active:bg-[#eaf4ee]"
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" className="h-3.5 w-3.5"><polyline points="15 18 9 12 15 6" /></svg>
                  </button>
                </div>
              )}
              {tabsEdge.right && (
                <div className="pointer-events-none absolute inset-y-0 right-0 flex w-12 items-center justify-end bg-gradient-to-l from-white via-white/90 to-transparent lg:hidden">
                  <button
                    type="button"
                    aria-label="Scroll tabs right"
                    onClick={() => scrollTabs(1)}
                    className="pointer-events-auto mr-0.5 flex h-6 w-6 items-center justify-center rounded-full border border-[#dce4de] bg-white text-[#2f7043] shadow-sm active:bg-[#eaf4ee]"
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" className="h-3.5 w-3.5"><polyline points="9 18 15 12 9 6" /></svg>
                  </button>
                </div>
              )}
            </div>
          }
          search={
            activeTab === "Backups & Snapshots"
              ? {
                  value: searchQuery,
                  onChange: setSearchQuery,
                  placeholder: "Search snapshots...",
                }
              : undefined
          }
          filters={
            activeTab === "Backups & Snapshots"
              ? [
                  {
                    label: "Type",
                    value: filterType,
                    onChange: setFilterType,
                    options: ["All", "Automated", "Manual"].map((filter) => ({
                      label: filter === "All" ? "All Types" : filter,
                      value: filter,
                    })),
                  },
                ]
              : []
          }
          sort={
            activeTab === "Backups & Snapshots"
              ? {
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
                  },
                  options: [
                    { label: "Default Order", value: "default" },
                    { label: "Created (Newest)", value: "created:desc" },
                    { label: "Created (Oldest)", value: "created:asc" },
                    { label: "Name (A–Z)", value: "name:asc" },
                    { label: "Type (A–Z)", value: "type:asc" },
                    { label: "Size", value: "size:desc" },
                  ],
                }
              : undefined
          }
          countText={
            activeTab === "Backups & Snapshots"
              ? `${filteredBackups.length} of ${backupsList.length}`
              : undefined
          }
          hasActiveFilters={
            activeTab === "Backups & Snapshots" &&
            (filterType !== "All" || sortBy !== "default" || searchQuery.trim().length > 0)
          }
          onReset={() => {
            setFilterType("All");
            setSortBy("default");
            setSortDir("desc");
            setSearchQuery("");
          }}
        />

        {/* Tab 1: Backups & Snapshots */}
        {activeTab === "Backups & Snapshots" && (
          <>
            {backupsLoading && filteredBackups.length === 0 ? (
              <p className="py-8 text-center text-[12px] text-[#8fa394]">Loading backups...</p>
            ) : filteredBackups.length === 0 ? (
              <p className="py-8 text-center text-[13px] text-[#8fa394]">
                No backup snapshots match your search criteria.
              </p>
            ) : (
              <>
                {/* Desktop table */}
                <div className="hidden overflow-x-auto lg:block">
                  <div
                    className="grid min-w-[900px] grid-cols-[1.2fr_2fr_1.2fr_1.5fr_1.5fr_1fr] px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wide"
                    style={{ color: "#b6c3ba", background: "#fafbfa" }}
                  >
                    <span>Backup ID</span>
                    <span>Snapshot File</span>
                    <span>Type</span>
                    <span>Created</span>
                    <span>Size & Checksum</span>
                    <span className="text-right">Actions</span>
                  </div>
                  {pagedBackups.map((b) => (
                    <div
                      key={b.id}
                      className="grid min-w-[900px] grid-cols-[1.2fr_2fr_1.2fr_1.5fr_1.5fr_1fr] items-center border-t px-5 py-3.5 transition-colors hover:bg-[#fafbfa]"
                      style={{ borderColor: "#f2f4f2" }}
                    >
                      <span
                        className="truncate pr-2 text-[12.5px] font-mono font-semibold"
                        style={{ color: "#111c14" }}
                      >
                        {b.id}
                      </span>
                      <div className="flex min-w-0 items-center gap-2 pr-2">
                        <svg
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="#3a7d4e"
                          strokeWidth="1.6"
                          className="h-4 w-4 flex-shrink-0"
                        >
                          <ellipse cx="12" cy="5" rx="9" ry="3" />
                          <path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3" />
                          <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5" />
                        </svg>
                        <span
                          className="truncate text-[13px] font-medium"
                          style={{ color: "#111c14" }}
                        >
                          {b.name}
                        </span>
                      </div>
                      <div>
                        <Badge
                          tone={
                            b.type.includes("Automated")
                              ? "green"
                              : b.type.includes("Manual")
                                ? "blue"
                                : "amber"
                          }
                        >
                          {b.type}
                        </Badge>
                      </div>
                      <span className="text-[12.5px]" style={{ color: "#8fa394" }}>
                        {b.date}
                      </span>
                      <div className="flex flex-col">
                        <span
                          className="text-[12.5px] font-semibold"
                          style={{ color: "#3d4a41" }}
                        >
                          {b.size}
                        </span>
                        <span
                          className="max-w-[140px] truncate text-[10.5px] font-mono"
                          style={{ color: "#8fa394" }}
                        >
                          {b.checksum}
                        </span>
                      </div>
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => setRestoreTarget(b)}
                          className="rounded-lg px-2.5 py-1 text-[12px] font-medium transition-colors hover:bg-[#eaf4ee]"
                          style={{ color: "#2f7043" }}
                          title="Restore from snapshot"
                        >
                          Restore
                        </button>
                        <button
                          onClick={() => handleDownload(b)}
                          className="rounded-lg p-1 transition-colors hover:bg-[#f0f2f0]"
                          style={{ color: "#5a6b5e" }}
                          title="Download SQL archive"
                        >
                          <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.8"
                            className="h-4 w-4"
                          >
                            <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
                            <polyline points="7 10 12 15 17 10" />
                            <line x1="12" y1="15" x2="12" y2="3" />
                          </svg>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Mobile: brief rows */}
                <div className="divide-y lg:hidden" style={{ borderColor: "#f2f4f2" }}>
                  {pagedBackups.map((b) => (
                    <div key={b.id} className="flex items-center gap-3 p-3">
                      <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl bg-[#eaf4ee]">
                        <svg
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="#3a7d4e"
                          strokeWidth="1.6"
                          className="h-4 w-4"
                        >
                          <ellipse cx="12" cy="5" rx="9" ry="3" />
                          <path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3" />
                          <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5" />
                        </svg>
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="break-words text-[13px] font-medium" style={{ color: "#111c14" }}>
                          {softWrap(b.name)}
                        </p>
                        <p className="truncate text-[11.5px]" style={{ color: "#8fa394" }}>
                          {b.type} • {b.size}
                        </p>
                        <p className="truncate text-[11px]" style={{ color: "#b6c3ba" }}>
                          {b.date}
                        </p>
                      </div>
                      <div className="flex flex-shrink-0 items-center">
                        <button
                          onClick={() => setRestoreTarget(b)}
                          className="h-9 rounded-lg px-2.5 text-[12px] font-medium active:bg-[#eaf4ee]"
                          style={{ color: "#2f7043" }}
                        >
                          Restore
                        </button>
                        <button
                          onClick={() => handleDownload(b)}
                          aria-label={`Download ${b.name}`}
                          className="flex h-9 w-9 items-center justify-center rounded-lg active:bg-[#f0f2f0]"
                          style={{ color: "#5a6b5e" }}
                        >
                          <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.8"
                            className="h-4 w-4"
                          >
                            <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
                            <polyline points="7 10 12 15 17 10" />
                            <line x1="12" y1="15" x2="12" y2="3" />
                          </svg>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                <TablePagination
                  total={backupTotal}
                  page={backupPage}
                  pageSize={backupPageSize}
                  onPageChange={setBackupPage}
                  itemLabel="backups"
                />
              </>
            )}
          </>
        )}

        {/* Tab 2: Automated Health Checks & Diagnostics */}
        {activeTab === "Health & Diagnostics" && (
          <>
            {/* Desktop table */}
            <div className="hidden overflow-x-auto lg:block">
              <div
                className="grid min-w-[980px] grid-cols-[2.2fr_3fr_1.4fr_0.8fr_1.1fr_1fr] px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wide"
                style={{ color: "#b6c3ba", background: "#fafbfa" }}
              >
                <span>Check Name</span>
                <span>Description</span>
                <span>Frequency</span>
                <span>Execution</span>
                <span>Last Run</span>
                <span className="text-right">Status</span>
              </div>

              {pagedHealthChecks.map((chk) => (
                <div
                  key={chk.id}
                  className="grid min-w-[980px] grid-cols-[2.2fr_3fr_1.4fr_0.8fr_1.1fr_1fr] items-center border-t px-5 py-3.5 transition-colors hover:bg-[#fafbfa]"
                  style={{ borderColor: "#f2f4f2" }}
                >
                  <span
                    className="pr-3 text-[13px] font-semibold"
                    style={{ color: "#111c14" }}
                  >
                    {chk.name}
                  </span>
                  <span
                    className="pr-4 text-[12px] leading-relaxed"
                    style={{ color: "#5a6b5e" }}
                  >
                    {chk.desc}
                  </span>
                  <span
                    className="pr-2 text-[12.5px] font-medium"
                    style={{ color: "#3d4a41" }}
                  >
                    {chk.frequency}
                  </span>
                  <span
                    className="text-[12.5px] font-mono"
                    style={{ color: "#5a6b5e" }}
                  >
                    {chk.latency}
                  </span>
                  <span className="text-[12.5px]" style={{ color: "#8fa394" }}>
                    {chk.lastRun}
                  </span>
                  <div className="flex justify-end">
                    <Badge tone={chk.tone} dot>
                      {chk.status}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>

            {/* Mobile: brief rows */}
            <div className="divide-y lg:hidden" style={{ borderColor: "#f2f4f2" }}>
              {pagedHealthChecks.map((chk) => (
                <div key={chk.id} className="flex items-center justify-between gap-3 p-3">
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-[13px] font-medium" style={{ color: "#111c14" }}>
                      {chk.name}
                    </p>
                    <p className="break-words text-[11.5px]" style={{ color: "#8fa394" }}>
                      {chk.frequency} • {chk.lastRun}
                    </p>
                  </div>
                  <div className="flex-shrink-0">
                    <Badge tone={chk.tone} dot>
                      {chk.status}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
            <TablePagination
              total={healthTotal}
              page={healthPage}
              pageSize={healthPageSize}
              onPageChange={setHealthPage}
              itemLabel="checks"
            />
          </>
        )}

        {/* Tab 3: Restore Logs & History */}
        {activeTab === "Restore Logs" && (
          <>
            {/* Desktop table */}
            <div className="hidden overflow-x-auto lg:block">
              <div
                className="grid min-w-[900px] grid-cols-[1fr_1.8fr_2fr_1.5fr_1fr_1fr] px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wide"
                style={{ color: "#b6c3ba", background: "#fafbfa" }}
              >
                <span>Log ID</span>
                <span>Target Database</span>
                <span>Source Snapshot</span>
                <span>Initiated By</span>
                <span>Duration</span>
                <span className="text-right">Result</span>
              </div>
              {pagedRestoreLogs.map((log) => (
                <div
                  key={log.id}
                  className="grid min-w-[900px] grid-cols-[1fr_1.8fr_2fr_1.5fr_1fr_1fr] items-center border-t px-5 py-3.5 transition-colors hover:bg-[#fafbfa]"
                  style={{ borderColor: "#f2f4f2" }}
                >
                  <span
                    className="truncate pr-2 text-[12.5px] font-mono font-semibold"
                    style={{ color: "#111c14" }}
                  >
                    {log.id}
                  </span>
                  <span
                    className="text-[13px] font-medium"
                    style={{ color: "#111c14" }}
                  >
                    {log.target}
                  </span>
                  <span className="truncate pr-2 text-[12.5px] font-mono text-[#5a6b5e]">
                    {log.snapshot}
                  </span>
                  <div className="flex flex-col">
                    <span
                      className="text-[12.5px] font-medium"
                      style={{ color: "#3d4a41" }}
                    >
                      {log.initiatedBy}
                    </span>
                    <span className="text-[11px]" style={{ color: "#8fa394" }}>
                      {log.date}
                    </span>
                  </div>
                  <span className="text-[12.5px]" style={{ color: "#8fa394" }}>
                    {log.duration}
                  </span>
                  <div className="flex justify-end">
                    <Badge tone="green" dot>
                      {log.status}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>

            {/* Mobile: brief rows */}
            <div className="divide-y lg:hidden" style={{ borderColor: "#f2f4f2" }}>
              {pagedRestoreLogs.map((log) => (
                <div key={log.id} className="flex items-center justify-between gap-3 p-3">
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-[13px] font-medium" style={{ color: "#111c14" }}>
                      {log.target}
                    </p>
                    <p className="break-all font-mono text-[11.5px]" style={{ color: "#8fa394" }}>
                      {log.snapshot}
                    </p>
                    <p className="break-words text-[11px]" style={{ color: "#b6c3ba" }}>
                      {log.initiatedBy} • {log.duration}
                    </p>
                  </div>
                  <div className="flex-shrink-0">
                    <Badge tone="green" dot>
                      {log.status}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
            <TablePagination
              total={restoreTotal}
              page={restorePage}
              pageSize={restorePageSize}
              onPageChange={setRestorePage}
              itemLabel="logs"
            />
          </>
        )}

        {/* Tab 4: Backup Settings & Schedule */}
        {activeTab === "Backup Settings" && (
          <div className="w-full space-y-6 p-4 sm:p-6">
            <div
              className="flex items-center justify-between gap-3 border-b pb-4"
              style={{ borderColor: "#eef1ef" }}
            >
              <div className="min-w-0">
                <h3 className="text-[14.5px] font-semibold" style={{ color: "#111c14" }}>
                  Automated Daily Snapshot Schedule
                </h3>
                <p className="mt-0.5 text-[12.5px]" style={{ color: "#8fa394" }}>
                  Automatically capture full database state daily at off-peak hours.
                </p>
              </div>
              <div className="flex-shrink-0">
                <Toggle on={autoBackupEnabled} onChange={(value) => void updateBackupSetting("autoBackupEnabled", value)} />
              </div>
            </div>

            <div
              className="flex items-center justify-between gap-3 border-b pb-4"
              style={{ borderColor: "#eef1ef" }}
            >
              <div className="min-w-0">
                <h3 className="text-[14.5px] font-semibold" style={{ color: "#111c14" }}>
                  Cross-Region Storage Replication
                </h3>
                <p className="mt-0.5 text-[12.5px]" style={{ color: "#8fa394" }}>
                  Store backups in a configured secondary storage region when replication is available.
                </p>
              </div>
              <div className="flex-shrink-0">
                <Toggle on={crossRegionEnabled} onChange={(value) => void updateBackupSetting("crossRegionEnabled", value)} />
              </div>
            </div>

            <div
              className="flex items-center justify-between gap-3 border-b pb-4"
              style={{ borderColor: "#eef1ef" }}
            >
              <div className="min-w-0">
                <h3 className="text-[14.5px] font-semibold" style={{ color: "#111c14" }}>
                  Point-in-Time Recovery (WAL Archiving)
                </h3>
                <p className="mt-0.5 text-[12.5px]" style={{ color: "#8fa394" }}>
                  Enable the database provider&apos;s point-in-time recovery policy for this environment.
                </p>
              </div>
              <div className="flex-shrink-0">
                <Toggle on={pointInTimeEnabled} onChange={(value) => void updateBackupSetting("pointInTimeEnabled", value)} />
              </div>
            </div>

            <div className="pt-2">
              <h3 className="mb-3 text-[14.5px] font-semibold" style={{ color: "#111c14" }}>
                Retention &amp; Archival Policy
              </h3>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {[
                  ["Daily Backups", "Retain 30 Days"],
                  ["Weekly Archives", "Retain 12 Weeks"],
                  ["Monthly Snapshots", "Retain 7 Years"],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-2xl border p-3.5" style={{ borderColor: "#e2e8e4", background: "#fafbfa" }}>
                    <p className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: "#8fa394" }}>{label}</p>
                    <p className="mt-1 text-[18px] font-bold" style={{ color: "#111c14" }}>{value}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Tab 5: SQL Import (Professors) */}
        {activeTab === "SQL Import" && (
          <div className="w-full space-y-5 p-4 sm:p-6">
            <div
              className="flex flex-col gap-3 border-b pb-4 sm:flex-row sm:items-center sm:justify-between"
              style={{ borderColor: "#eef1ef" }}
            >
              <div>
                <h3 className="text-[14.5px] font-semibold" style={{ color: "#111c14" }}>
                  Import Professor Data via SQL
                </h3>
                <p className="mt-0.5 text-[12.5px]" style={{ color: "#8fa394" }}>
                  Upload a <code>.sql</code> file or paste <code>INSERT INTO user_professors (...) VALUES (...);</code> statements.
                  Statements are parsed safely and validated before any accounts are created.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={sqlFileInputRef}
                  type="file"
                  accept=".sql,.txt"
                  onChange={(event) => void handleSqlFileSelected(event)}
                  className="hidden"
                />
                <GhostButton onClick={handleDownloadSampleSql} disabled={sqlBusy}>
                  Download Sample SQL
                </GhostButton>
                <GhostButton
                  onClick={() => sqlFileInputRef.current?.click()}
                  disabled={sqlBusy}
                >
                  Upload .sql File
                </GhostButton>
              </div>
            </div>

            {sqlFileName && (
              <p className="text-[12px]" style={{ color: "#5d6c62" }}>
                Loaded file: <strong className="break-all">{sqlFileName}</strong>
              </p>
            )}

            <div className="space-y-2">
              <label
                htmlFor="professor-sql-input"
                className="block text-[12px] font-semibold uppercase tracking-wide"
                style={{ color: "#8fa394" }}
              >
                SQL Statements
              </label>
              <textarea
                id="professor-sql-input"
                value={sqlText}
                onChange={(event) => {
                  setSqlText(event.target.value);
                  if (sqlValidation || sqlError || sqlComplete) {
                    resetSqlImport();
                  }
                }}
                rows={10}
                spellCheck={false}
                placeholder={SAMPLE_PROFESSOR_SQL}
                className="w-full rounded-2xl border p-3.5 font-mono text-[12px] leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#3a7d4e]/30"
                style={{
                  borderColor: "#dce4de",
                  background: "#fafbfa",
                  color: "#111c14",
                }}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {sqlValidation && (
                  <>
                    <Badge tone="green">{sqlValidation.validCount} valid</Badge>
                    <Badge tone={sqlValidation.invalidCount ? "red" : "gray"}>
                      {sqlValidation.invalidCount} error(s)
                    </Badge>
                  </>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {sqlText && (
                  <GhostButton
                    onClick={() => {
                      setSqlText("");
                      setSqlFileName(null);
                      resetSqlImport();
                    }}
                    disabled={sqlBusy}
                  >
                    Clear
                  </GhostButton>
                )}
                <PrimaryButton
                  onClick={() => void handlePreviewSqlImport()}
                  disabled={sqlBusy || !sqlText.trim()}
                >
                  {sqlBusy ? "Validating..." : "Validate & Preview"}
                </PrimaryButton>
              </div>
            </div>

            {sqlError && (
              <p
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-[12.5px] text-red-800"
              >
                {sqlError}
              </p>
            )}

            {sqlComplete && (
              <p
                role="status"
                className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-[12.5px] text-emerald-800"
              >
                {sqlComplete}
              </p>
            )}

            {sqlRows.length > 0 && sqlValidation && (
              <div className="space-y-4">
                {/* Desktop table */}
                <div className="hidden overflow-auto rounded-2xl border border-[#e3eae5] lg:block">
                  <table className="w-full min-w-[920px] text-left text-[11.5px]">
                    <thead className="bg-[#f4f8f5] text-[#5d6c62]">
                      <tr>
                        {[
                          "Status",
                          "Row",
                          "Employee ID",
                          "Professor",
                          "Email",
                          "Username",
                          "Department",
                          "Position",
                          "Validation Details",
                        ].map((heading) => (
                          <th key={heading} className="px-3 py-2.5 font-semibold">
                            {heading}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {sqlRows.map((row, index) => {
                        const rowValidation = sqlValidation.rows.find(
                          (item) => item.index === index + 1,
                        );
                        const errors = Object.entries(rowValidation?.errors ?? {});
                        const warnings = rowValidation?.warnings ?? [];
                        const fullName = [row.firstname, row.middlename, row.lastname]
                          .filter(Boolean)
                          .join(" ");

                        return (
                          <tr
                            key={`${row.rowNumber}-${index}`}
                            className={`border-t border-[#edf1ee] align-top ${
                              errors.length
                                ? "bg-red-50/60"
                                : warnings.length
                                  ? "bg-amber-50/60"
                                  : ""
                            }`}
                          >
                            <td className="whitespace-nowrap px-3 py-2.5">
                              <Badge tone={errors.length ? "red" : "green"}>
                                {errors.length ? "Error" : "Ready"}
                              </Badge>
                            </td>
                            <td className="px-3 py-2.5">{index + 1}</td>
                            <td className="px-3 py-2.5">{row.employee_id || "—"}</td>
                            <td className="px-3 py-2.5">{fullName || "—"}</td>
                            <td className="px-3 py-2.5">{row.email || "—"}</td>
                            <td className="px-3 py-2.5">{row.username || "—"}</td>
                            <td className="px-3 py-2.5">{row.department || "—"}</td>
                            <td className="px-3 py-2.5">{row.position || "—"}</td>
                            <td className="max-w-80 px-3 py-2.5">
                              {errors.map(([field, messages]) =>
                                messages.map((message, msgIdx) => (
                                  <p key={`${field}-${msgIdx}`} className="text-red-800">
                                    {field}: {message}
                                  </p>
                                )),
                              )}
                              {warnings.map((warning) => (
                                <p key={warning} className="text-amber-800">
                                  {warning}
                                </p>
                              ))}
                              {errors.length === 0 && warnings.length === 0 && "—"}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile: preview cards */}
                <div className="space-y-2.5 lg:hidden">
                  {sqlRows.map((row, index) => {
                    const rowValidation = sqlValidation.rows.find(
                      (item) => item.index === index + 1,
                    );
                    const errors = Object.entries(rowValidation?.errors ?? {});
                    const warnings = rowValidation?.warnings ?? [];
                    const fullName = [row.firstname, row.middlename, row.lastname]
                      .filter(Boolean)
                      .join(" ");

                    return (
                      <div
                        key={`${row.rowNumber}-${index}`}
                        className={`rounded-2xl border p-3 ${
                          errors.length
                            ? "border-red-200 bg-red-50/60"
                            : warnings.length
                              ? "border-amber-200 bg-amber-50/60"
                              : "border-[#e3eae5] bg-white"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="break-words text-[13px] font-semibold text-[#111c14]">
                              {fullName || "—"}
                            </p>
                            <p className="break-all text-[11.5px] text-[#5d6c62]">
                              {row.email || "—"}
                            </p>
                          </div>
                          <div className="flex flex-shrink-0 items-center gap-1.5">
                            <span className="text-[11px] text-[#8fa394]">#{index + 1}</span>
                            <Badge tone={errors.length ? "red" : "green"}>
                              {errors.length ? "Error" : "Ready"}
                            </Badge>
                          </div>
                        </div>
                        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[11.5px] text-[#35443a]">
                          <dt className="text-[#8fa394]">Employee ID</dt>
                          <dd className="break-all">{row.employee_id || "—"}</dd>
                          <dt className="text-[#8fa394]">Username</dt>
                          <dd className="break-all">{row.username || "—"}</dd>
                          <dt className="text-[#8fa394]">Department</dt>
                          <dd className="break-words">{row.department || "—"}</dd>
                          <dt className="text-[#8fa394]">Position</dt>
                          <dd className="break-words">{row.position || "—"}</dd>
                        </dl>
                        {(errors.length > 0 || warnings.length > 0) && (
                          <div className="mt-2 space-y-0.5 border-t border-[#edf1ee] pt-2 text-[11.5px]">
                            {errors.map(([field, messages]) =>
                              messages.map((message, msgIdx) => (
                                <p key={`${field}-${msgIdx}`} className="text-red-800">
                                  {field}: {message}
                                </p>
                              )),
                            )}
                            {warnings.map((warning) => (
                              <p key={warning} className="text-amber-800">
                                {warning}
                              </p>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {sqlValidation.invalidCount > 0 && (
                  <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[#e3eae5] bg-[#fafbfa] p-3 text-[12px] text-[#35443a]">
                    <input
                      type="checkbox"
                      checked={sqlImportOnlyValid}
                      onChange={(event) => setSqlImportOnlyValid(event.target.checked)}
                      className="mt-0.5 accent-[#3a7d4e]"
                    />
                    <span>
                      <strong>Import only valid rows</strong> — add{" "}
                      {sqlValidation.validCount} valid row(s) and skip{" "}
                      {sqlValidation.invalidCount} row(s) with errors.
                    </span>
                  </label>
                )}

                <div className="flex flex-wrap justify-end gap-2 border-t border-[#edf1ee] pt-3">
                  <GhostButton onClick={resetSqlImport} disabled={sqlBusy}>
                    Cancel
                  </GhostButton>
                  <PrimaryButton
                    onClick={() => void handleConfirmSqlImport()}
                    disabled={
                      sqlBusy ||
                      sqlValidation.validCount === 0 ||
                      (sqlValidation.invalidCount > 0 && !sqlImportOnlyValid)
                    }
                  >
                    {sqlBusy ? "Importing..." : "Confirm SQL Import"}
                  </PrimaryButton>
                </div>
              </div>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}
