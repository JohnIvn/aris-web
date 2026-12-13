
import { useState, useMemo } from "react"
import { useResource } from "@/hooks/useResource"
import {
  Card,
  PageTitle,
  GhostButton,
  PrimaryButton,
  SortableHeaderButton,
  Badge,
  Avatar,
  Tabs,
  initialsColor,
  Modal,
  StatCard,
  StatGrid,
  TableFilterBar,
  usePagination,
  TablePagination,
} from "@/components/ui"

type LogKind = "Auth" | "Security" | "Alert"

interface RawLogItem {
  id?: string
  name?: string
  actor_name?: string
  actor?: string
  actor_label?: string
  email?: string | null
  actor_email?: string | null
  actorUserId?: string | null
  actor_user_id?: string | null
  init?: string
  event?: string
  details?: string
  detail?: string
  ip?: string
  ip_address?: string
  userAgent?: string | null
  user_agent?: string | null
  sessionId?: string | null
  session_id?: string | null
  time?: string
  occurred_at?: string
  created_at?: string
  kind?: string
}

interface NormalizedLogItem {
  id: string
  name: string
  email?: string | null
  actor: string
  actorUserId?: string | null
  init: string
  event: string
  detail: string
  ip: string
  userAgent?: string | null
  sessionId?: string | null
  formattedDate: string
  formattedTime: string
  fullTime: string
  rawTime: string
  kind: LogKind
}

function getInitials(actor: string): string {
  if (!actor || actor.trim().length === 0) return "SY"
  const clean = actor.trim()
  if (clean.includes("@")) {
    const local = clean.split("@")[0]
    return local.slice(0, 2).toUpperCase()
  }
  const parts = clean.split(/\s+/)
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
  }
  return clean.slice(0, 2).toUpperCase()
}

function formatLogDateTime(rawTime?: string): {
  date: string
  time: string
  full: string
} {
  if (!rawTime) return { date: "—", time: "—", full: "—" }
  const d = new Date(rawTime)
  if (isNaN(d.getTime())) return { date: rawTime, time: "—", full: rawTime }

  const date = d.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  })
  const time = d.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  })
  return {
    date,
    time,
    full: `${date} at ${time}`,
  }
}

function isTodayDate(rawTime?: string): boolean {
  if (!rawTime) return false
  const date = new Date(rawTime)
  if (isNaN(date.getTime())) return false
  const now = new Date()
  return (
    date.getDate() === now.getDate() &&
    date.getMonth() === now.getMonth() &&
    date.getFullYear() === now.getFullYear()
  )
}

const kindTone: Record<LogKind, "blue" | "green" | "red"> = {
  Auth: "blue",
  Security: "green",
  Alert: "red",
}

export default function SystemLogs() {
  const { data: rawLogs, loading, error, reload } = useResource<RawLogItem[]>(
    "/system/logs",
    []
  )
  const [tab, setTab] = useState("All")
  const [searchQuery, setSearchQuery] = useState("")
  const [todayOnly, setTodayOnly] = useState(false)
  const [showExportConfirm, setShowExportConfirm] = useState(false)
  const [showExportSuccess, setShowExportSuccess] = useState(false)
  const [selectedLog, setSelectedLog] = useState<NormalizedLogItem | null>(null)
  const [copied, setCopied] = useState(false)

  const tabs = ["All", "Auth", "Security", "Alert"]
  const [isRefreshingAll, setIsRefreshingAll] = useState(false)

  const refreshAll = async () => {
    if (isRefreshingAll) return

    setIsRefreshingAll(true)

    try {
      await Promise.all([
        reload(),
        new Promise<void>((resolve) => setTimeout(resolve, 3000)),
      ])
    } finally {
      setIsRefreshingAll(false)
    }
  }
  // Normalize live backend rows
  const normalizedLogs: NormalizedLogItem[] = useMemo(() => {
    if (!Array.isArray(rawLogs)) return []

    return rawLogs.map((item, idx) => {
      const rawKind = (item.kind || "").toLowerCase()
      const kind: LogKind =
        rawKind === "security"
          ? "Security"
          : rawKind === "alert"
            ? "Alert"
            : "Auth"

      const rawTime = item.occurred_at || item.created_at || item.time || ""
      const dt = formatLogDateTime(rawTime)

      const rawName = (item.name || item.actor_name || "").trim()
      const rawActor = (item.actor || item.actor_label || "").trim()
      const email =
        item.email ||
        item.actor_email ||
        (rawActor.includes("@") ? rawActor : rawName.includes("@") ? rawName : null)

      const name =
        rawName && !rawName.includes("@")
          ? rawName
          : rawActor && !rawActor.includes("@")
            ? rawActor
            : email || "System"

      const init = item.init || getInitials(name)
      const event = item.event || "System Event"
      const detail = item.detail || item.details || "—"
      const ip = item.ip || item.ip_address || "—"
      const userAgent = item.userAgent || item.user_agent || null
      const sessionId = item.sessionId || item.session_id || null
      const actorUserId = item.actorUserId || item.actor_user_id || null

      return {
        id: item.id || `log-${idx}`,
        name,
        email,
        actor: name,
        actorUserId,
        init,
        event,
        detail,
        ip,
        userAgent,
        sessionId,
        formattedDate: dt.date,
        formattedTime: dt.time,
        fullTime: dt.full,
        rawTime,
        kind,
      }
    })
  }, [rawLogs])

  // Real dynamic counts
  const totalEvents = normalizedLogs.length
  const authCount = normalizedLogs.filter((l) => l.kind === "Auth").length
  const securityCount = normalizedLogs.filter((l) => l.kind === "Security").length
  const alertCount = normalizedLogs.filter((l) => l.kind === "Alert").length

  const stats = [
    ["Total Events", String(totalEvents)],
    ["Auth Events", String(authCount)],
    ["Security Events", String(securityCount)],
    ["System Alerts", String(alertCount)],
  ]

  // Filtering by tab, search query, and optional today filter
  const [sortBy, setSortBy] = useState<"default" | "name" | "event" | "detail" | "ip" | "time" | "kind">("default")
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc")

  const handleSort = (field: Exclude<typeof sortBy, "default">) => {
    if (sortBy === field) {
      if (sortDir === "asc") setSortDir("desc")
      else {
        setSortBy("default")
        setSortDir("desc")
      }
    } else {
      setSortBy(field)
      setSortDir(field === "time" ? "desc" : "asc")
    }
    setPage(1)
  }

  const hasActiveFilters =
    tab !== "All" || todayOnly || sortBy !== "default" || searchQuery.trim().length > 0

  const resetFilters = () => {
    setTab("All")
    setTodayOnly(false)
    setSortBy("default")
    setSortDir("desc")
    setSearchQuery("")
    setPage(1)
  }

  const rows = useMemo(() => {
    const filtered = normalizedLogs.filter((item) => {
      if (tab !== "All" && item.kind !== tab) return false
      if (todayOnly && !isTodayDate(item.rawTime)) return false

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim()
        const matchesName = item.name.toLowerCase().includes(q)
        const matchesEmail = (item.email || "").toLowerCase().includes(q)
        const matchesActor = item.actor.toLowerCase().includes(q)
        const matchesEvent = item.event.toLowerCase().includes(q)
        const matchesDetail = item.detail.toLowerCase().includes(q)
        const matchesIp = item.ip.toLowerCase().includes(q)
        const matchesDate = item.formattedDate.toLowerCase().includes(q)
        if (
          !matchesName &&
          !matchesEmail &&
          !matchesActor &&
          !matchesEvent &&
          !matchesDetail &&
          !matchesIp &&
          !matchesDate
        ) {
          return false
        }
      }
      return true
    })

    if (sortBy === "default") return filtered
    const dir = sortDir === "asc" ? 1 : -1
    return [...filtered].sort((a, b) => {
      switch (sortBy) {
        case "name":
          return dir * a.name.localeCompare(b.name)
        case "event":
          return dir * a.event.localeCompare(b.event)
        case "detail":
          return dir * a.detail.localeCompare(b.detail)
        case "ip":
          return dir * a.ip.localeCompare(b.ip)
        case "kind":
          return dir * a.kind.localeCompare(b.kind)
        case "time": {
          const ta = Date.parse(a.rawTime || "") || 0
          const tb = Date.parse(b.rawTime || "") || 0
          if (ta !== tb) return dir * (ta - tb)
          return dir * a.formattedDate.localeCompare(b.formattedDate)
        }
        default:
          return 0
      }
    })
  }, [normalizedLogs, tab, searchQuery, todayOnly, sortBy, sortDir])

  const {
    page,
    setPage,
    pageSize,
    pageItems: pagedRows,
    pageStart,
    total,
  } = usePagination(rows, 10)

  const handleExportCsv = () => {
    if (rows.length === 0) return

    const headers = [
      "ID",
      "Category",
      "Event",
      "Name",
      "Email",
      "Details",
      "IP Address",
      "Timestamp",
    ]
    const csvLines = rows.map((r) => [
      r.id,
      r.kind,
      `"${r.event.replace(/"/g, '""')}"`,
      `"${r.name.replace(/"/g, '""')}"`,
      `"${(r.email || "").replace(/"/g, '""')}"`,
      `"${r.detail.replace(/"/g, '""')}"`,
      r.ip,
      `"${r.rawTime}"`,
    ])

    const csvContent = [headers.join(","), ...csvLines.map((line) => line.join(","))].join("\r\n")
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement("a")
    anchor.href = url
    anchor.download = `system_logs_${new Date().toISOString().slice(0, 10)}.csv`
    document.body.appendChild(anchor)
    anchor.click()
    document.body.removeChild(anchor)
    URL.revokeObjectURL(url)

    setShowExportConfirm(false)
    setShowExportSuccess(true)
  }

  const handleCopyLogDetails = () => {
    if (!selectedLog) return
    const logSummary = JSON.stringify(
      {
        id: selectedLog.id,
        kind: selectedLog.kind,
        event: selectedLog.event,
        name: selectedLog.name,
        email: selectedLog.email,
        actor: selectedLog.actor,
        actorUserId: selectedLog.actorUserId,
        detail: selectedLog.detail,
        ip: selectedLog.ip,
        userAgent: selectedLog.userAgent,
        sessionId: selectedLog.sessionId,
        timestamp: selectedLog.rawTime,
        formattedDateTime: selectedLog.fullTime,
      },
      null,
      2
    )
    navigator.clipboard.writeText(logSummary)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div className="pb-2 min-w-0">
      <PageTitle
        title="System Logs"
        subtitle="Live audit trail of authentication, security modifications, and system alerts."
        action={
          <div className="grid grid-cols-2 gap-2 w-full xl:w-auto xl:flex">
            <GhostButton
              onClick={() => void refreshAll()}
              disabled={loading || isRefreshingAll}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                className={`w-4 h-4 transition-transform duration-300 ${isRefreshingAll ? "animate-spin text-[#3a7d4e]" : "group-hover:rotate-180"
                  }`}
              >
                <path d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
              </svg>
              {isRefreshingAll ? "Refreshing..." : "Refresh"}
            </GhostButton>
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

      {error && (
        <p role="alert" className="mb-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[12px] text-red-700">
          {error}
        </p>
      )}

      {isRefreshingAll ? (
        <div
          className="flex min-h-[420px] flex-col items-center justify-center rounded-2xl border border-[#e7ece8] bg-white px-6 py-12 text-center"
          role="status"
          aria-live="polite"
        >
          <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-[#eaf4ee]">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              className="h-[30px] w-[30px] animate-spin text-[#3a7d4e]"
            >
              <path d="M23 4v6h-6M1 20v-6h6" />
              <path d="M3.51 9a9 9 0 0114.13-3.36L23 10M1 14l5.36 4.36A9 9 0 0020.49 15" />
            </svg>
          </div>

          <h2 className="text-[16px] font-semibold text-[#18251c]">
            Refreshing System Logs
          </h2>

          <p className="mt-2 max-w-[320px] text-[12px] leading-relaxed text-[#8fa394]">
            Fetching the latest system logs. Please wait while we update the information.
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

          {/* Confirmation Modal */}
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
            Export {rows.length} {rows.length === 1 ? "record" : "records"} matching your current filters to a CSV file?
          </Modal>

          {/* Success Modal */}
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
            The system logs have been successfully exported and downloaded to your computer.
          </Modal>

          {/* Details Modal */}
          <Modal
            isOpen={selectedLog !== null}
            onClose={() => setSelectedLog(null)}
            title="System Log Details"
            size="lg"
            align="left"
            icon={
              <div
                className="w-12 h-12 rounded-2xl flex items-center justify-center"
                style={{
                  background:
                    selectedLog?.kind === "Alert"
                      ? "#fbecec"
                      : selectedLog?.kind === "Security"
                        ? "#eaf4ee"
                        : "#e7f1fa",
                  color:
                    selectedLog?.kind === "Alert"
                      ? "#c0392b"
                      : selectedLog?.kind === "Security"
                        ? "#2f7043"
                        : "#2b6ca3",
                }}
              >
                {selectedLog?.kind === "Alert" ? (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-6 h-6">
                    <path d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
                  </svg>
                ) : selectedLog?.kind === "Security" ? (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-6 h-6">
                    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-6 h-6">
                    <path d="M15 3h4a2 2 0 012 2v14a2 2 0 01-2 2h-4M10 17l5-5-5-5M15 12H3" />
                  </svg>
                )}
              </div>
            }
            actions={
              <div className="flex w-full items-center justify-between gap-3">
                <GhostButton onClick={handleCopyLogDetails}>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" className="w-4 h-4">
                    <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                    <path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" />
                  </svg>
                  {copied ? "Copied JSON!" : "Copy Details"}
                </GhostButton>
                <PrimaryButton onClick={() => setSelectedLog(null)}>
                  Close
                </PrimaryButton>
              </div>
            }
          >
            {selectedLog && (
              <div className="flex flex-col gap-4 text-left">
                {/* Header info badge */}
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#eef1ef]">
                  <div>
                    <span className="text-[12px] uppercase font-semibold tracking-wider text-[#8fa394]">
                      Event
                    </span>
                    <p className="text-[16px] font-bold text-[#111c14] mt-0.5">
                      {selectedLog.event}
                    </p>
                  </div>
                  <Badge tone={kindTone[selectedLog.kind]} dot>
                    {selectedLog.kind}
                  </Badge>
                </div>

                {/* Grid of properties */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  <div className="p-3 rounded-2xl bg-[#fafbfa] border border-[#f0f2f0]">
                    <span className="text-[11px] uppercase font-semibold text-[#8fa394]">
                      Name / User
                    </span>
                    <div className="flex items-center gap-2.5 mt-1.5">
                      <Avatar
                        initials={selectedLog.init}
                        color={selectedLog.kind === "Alert" ? "#c0392b" : "#2f7043"}
                        size={32}
                      />
                      <div className="min-w-0">
                        <p className="text-[14px] font-semibold text-[#111c14] truncate">
                          {selectedLog.name}
                        </p>
                        {selectedLog.email && (
                          <p className="text-[11.5px] text-[#8fa394] truncate">
                            {selectedLog.email}
                          </p>
                        )}
                        {selectedLog.actorUserId && (
                          <p className="text-[10px] font-mono text-[#8fa394] truncate mt-0.5">
                            User ID: {selectedLog.actorUserId}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="p-3 rounded-2xl bg-[#fafbfa] border border-[#f0f2f0]">
                    <span className="text-[11px] uppercase font-semibold text-[#8fa394]">
                      Date & Time
                    </span>
                    <p className="text-[13px] font-medium text-[#111c14] mt-1.5">
                      {selectedLog.fullTime}
                    </p>
                    {selectedLog.rawTime && (
                      <p className="text-[10.5px] font-mono text-[#8fa394] mt-0.5 truncate">
                        ISO: {selectedLog.rawTime}
                      </p>
                    )}
                  </div>

                  <div className="p-3 rounded-2xl bg-[#fafbfa] border border-[#f0f2f0]">
                    <span className="text-[11px] uppercase font-semibold text-[#8fa394]">
                      IP Address
                    </span>
                    <p className="text-[13px] font-mono font-medium text-[#111c14] mt-1.5">
                      {selectedLog.ip}
                    </p>
                  </div>

                  <div className="p-3 rounded-2xl bg-[#fafbfa] border border-[#f0f2f0]">
                    <span className="text-[11px] uppercase font-semibold text-[#8fa394]">
                      Record ID
                    </span>
                    <p className="text-[12px] font-mono text-[#5a6b5e] mt-1.5 truncate">
                      {selectedLog.id}
                    </p>
                  </div>
                </div>

                {/* Optional session or user agent */}
                {(selectedLog.sessionId || selectedLog.userAgent) && (
                  <div className="grid grid-cols-1 gap-2 p-3 rounded-2xl bg-[#fafbfa] border border-[#f0f2f0] text-[12px]">
                    {selectedLog.sessionId && (
                      <div>
                        <span className="text-[11px] font-semibold text-[#8fa394] uppercase">
                          Session ID:{" "}
                        </span>
                        <span className="font-mono text-[#3d4a41]">
                          {selectedLog.sessionId}
                        </span>
                      </div>
                    )}
                    {selectedLog.userAgent && (
                      <div>
                        <span className="text-[11px] font-semibold text-[#8fa394] uppercase">
                          Client / User Agent:{" "}
                        </span>
                        <span className="font-mono text-[11.5px] text-[#3d4a41] break-all">
                          {selectedLog.userAgent}
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {/* Event Description / Payload */}
                <div className="p-3.5 rounded-2xl bg-[#f7f9f7] border border-[#e8ece8]">
                  <span className="text-[11px] uppercase font-semibold text-[#8fa394]">
                    Event Details & Payload
                  </span>
                  <p className="text-[13px] text-[#2d3830] mt-1.5 leading-relaxed whitespace-pre-wrap">
                    {selectedLog.detail}
                  </p>
                </div>
              </div>
            )}
          </Modal>

          {/* Stat Cards */}
          <StatGrid className="mb-4">
            {stats.map(([l, v]) => (
              <StatCard key={l} label={l} value={v} />
            ))}
          </StatGrid>

          {/* Table Card */}
          <Card className="p-0 overflow-hidden">
            <TableFilterBar
              primaryLeft={
                <Tabs className="grid grid-cols-4 max-[300px]:grid-cols-2 w-full sm:w-fit sm:flex" tabs={tabs} value={tab} onChange={(v) => { setTab(v); setPage(1); }} />
              }
              search={{
                value: searchQuery,
                onChange: (v) => { setSearchQuery(v); setPage(1); },
                placeholder: "Search by name, event, IP...",
              }}
              filters={[
                {
                  label: "Range",
                  value: todayOnly ? "today" : "all",
                  onChange: (v) => { setTodayOnly(v === "today"); setPage(1); },
                  options: [
                    { label: "All Dates", value: "all" },
                    { label: "Today Only", value: "today" },
                  ],
                },
              ]}
              sort={{
                value: sortBy === "default" ? "default" : `${sortBy}:${sortDir}`,
                onChange: (val) => {
                  if (val === "default") {
                    setSortBy("default")
                    setSortDir("desc")
                  } else {
                    const [f, d] = val.split(":") as [Exclude<typeof sortBy, "default">, "asc" | "desc"]
                    setSortBy(f)
                    setSortDir(d)
                  }
                  setPage(1)
                },
                options: [
                  { label: "Default Order", value: "default" },
                  { label: "Date & Time (Newest)", value: "time:desc" },
                  { label: "Date & Time (Oldest)", value: "time:asc" },
                  { label: "Name / User (A–Z)", value: "name:asc" },
                  { label: "Name / User (Z–A)", value: "name:desc" },
                  { label: "Event (A–Z)", value: "event:asc" },
                  { label: "Category (A–Z)", value: "kind:asc" },
                ],
              }}
              countText={`${rows.length} of ${normalizedLogs.length}`}
              hasActiveFilters={hasActiveFilters}
              onReset={resetFilters}
            />

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <div
                className="grid min-w-[960px] grid-cols-[1.6fr_1.5fr_1.7fr_1fr_1.4fr_0.8fr] px-5 py-2.5 text-[11px] uppercase tracking-wide font-semibold"
                style={{ color: "#8fa394", background: "#fafbfa" }}
              >
                <SortableHeaderButton label="Name / User" active={sortBy === "name"} dir={sortDir} onClick={() => handleSort("name")} />
                <SortableHeaderButton label="Event" active={sortBy === "event"} dir={sortDir} onClick={() => handleSort("event")} />
                <SortableHeaderButton label="Details" active={sortBy === "detail"} dir={sortDir} onClick={() => handleSort("detail")} />
                <SortableHeaderButton label="IP Address" active={sortBy === "ip"} dir={sortDir} onClick={() => handleSort("ip")} />
                <SortableHeaderButton label="Date & Time" active={sortBy === "time"} dir={sortDir} onClick={() => handleSort("time")} />
                <SortableHeaderButton label="Category" active={sortBy === "kind"} dir={sortDir} onClick={() => handleSort("kind")} align="right" />
              </div>

              {pagedRows.map((l, i) => (
                <div
                  key={l.id || pageStart + i}
                  onClick={() => setSelectedLog(l)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault()
                      setSelectedLog(l)
                    }
                  }}
                  className="grid min-w-[960px] grid-cols-[1.6fr_1.5fr_1.7fr_1fr_1.4fr_0.8fr] items-center px-5 py-3 border-t transition-colors hover:bg-[#f6f9f7] active:bg-[#edf3ef] cursor-pointer"
                  style={{ borderColor: "#f2f4f2" }}
                  title="Click to view full log details"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar
                      initials={l.init}
                      color={l.kind === "Alert" ? "#c0392b" : initialsColor(pageStart + i)}
                      size={30}
                    />
                    <div className="flex flex-col min-w-0">
                      <span
                        className="text-[13px] font-semibold truncate text-[#111c14]"
                        title={l.name}
                      >
                        {l.name}
                      </span>
                      {l.email && l.email !== l.name && (
                        <span
                          className="text-[11px] text-[#8fa394] truncate"
                          title={l.email}
                        >
                          {l.email}
                        </span>
                      )}
                    </div>
                  </div>
                  <span className="text-[13px] font-medium" style={{ color: "#3d4a41" }}>
                    {l.event}
                  </span>
                  <span
                    className="text-[13px] truncate"
                    style={{ color: "#8fa394" }}
                    title={l.detail}
                  >
                    {l.detail}
                  </span>
                  <span
                    className="text-[12.5px] font-mono"
                    style={{ color: "#8fa394" }}
                  >
                    {l.ip}
                  </span>
                  <div className="flex flex-col text-[12px] leading-tight min-w-0">
                    <span className="font-medium text-[#2d3830] truncate">{l.formattedDate}</span>
                    <span className="text-[11px] text-[#8fa394] font-mono">{l.formattedTime}</span>
                  </div>
                  <span className="flex justify-end items-center gap-2">
                    <Badge tone={kindTone[l.kind]} dot>
                      {l.kind}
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

            {/* Mobile Compact Logs */}
            <div className="md:hidden">
              {pagedRows.map((l, i) => (
                <button
                  key={l.id || pageStart + i}
                  type="button"
                  onClick={() => setSelectedLog(l)}
                  className="w-full flex items-center gap-3 px-3 py-3.5 text-left border-t border-[#f2f4f2] transition-colors hover:bg-[#f6f9f7] active:bg-[#edf3ef]"
                >
                  <Avatar
                    initials={l.init}
                    color={l.kind === "Alert" ? "#c0392b" : initialsColor(pageStart + i)}
                    size={34}
                  />

                  <div className="flex-1 min-w-0">
                    <p className="text-[13px] font-semibold text-[#111c14] truncate">
                      {l.name}
                    </p>
                    <p className="text-[11px] text-[#8fa394] mt-0.5">
                      {l.formattedDate}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <Badge tone={kindTone[l.kind]} dot>
                      {l.kind}
                    </Badge>
                    <svg
                      viewBox="0 0 16 16"
                      fill="none"
                      stroke="#b6c3ba"
                      strokeWidth="1.6"
                      className="w-4 h-4"
                    >
                      <path d="M6 12l4-4-4-4" />
                    </svg>
                  </div>
                </button>
              ))}
            </div>

            {/* Loading State */}
            {loading && rows.length === 0 && (
              <p className="py-6 text-center text-[12px] text-[#8fa394]">
                Loading system logs...
              </p>
            )}

            {/* Empty State */}
            {!loading && rows.length === 0 && (
              <p className="py-6 text-center text-[12px] text-[#8fa394]">
                {searchQuery || tab !== "All" || todayOnly
                  ? "No matching system logs found."
                  : "No system logs recorded yet."}
              </p>
            )}

            <TablePagination
              total={total}
              page={page}
              pageSize={pageSize}
              onPageChange={setPage}
              itemLabel="logs"
            />
          </Card>
        </>
      )}
    </div>
  )
}
