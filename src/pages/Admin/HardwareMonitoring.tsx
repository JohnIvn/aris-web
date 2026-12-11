import { useMemo, useState } from "react";
import { CloudUpload, Fingerprint } from "lucide-react";
import { Badge, Card, PageTitle, SortableTh, TableFilterBar, Tabs, usePagination, TablePagination } from "@/components/ui";
import { useResource } from "@/hooks/useResource";
import { useSerial } from "@/app/serialContext";

type HardwareEvent = {
  id: string;
  time: string;
  event: string;
  status: "Success" | "Failure";
  details: string;
};

const demoEvents: HardwareEvent[] = [
  { id: "hw-001", time: "Aug 31, 2026 10:23 AM", event: "Device Connected", status: "Success", details: "IP: 192.168.1.10" },
  { id: "hw-002", time: "Aug 31, 2026 10:23 AM", event: "DTR Recorded", status: "Success", details: "User ID: UCC-020-001" },
  { id: "hw-003", time: "Aug 31, 2026 10:23 AM", event: "Data Sent", status: "Success", details: "DTR Record: UCC-020-001 — Aug 31, 2026, 10:23 AM" },
  { id: "hw-004", time: "Aug 31, 2026 10:05 AM", event: "Device Connected", status: "Success", details: "IP: 192.168.1.10" },
  { id: "hw-005", time: "Aug 31, 2026 10:05 AM", event: "DTR Recorded", status: "Success", details: "User ID: UCC-021-011" },
  { id: "hw-006", time: "Aug 31, 2026 10:05 AM", event: "Data Sent", status: "Success", details: "DTR Record: UCC-021-011 — Aug 31, 2026, 10:05 AM" },
];

type EventFilter = "All" | HardwareEvent["status"];

export default function HardwareMonitoring() {
  const { usbState, connectedDevice } = useSerial();
  const { data: events, loading, error } = useResource<HardwareEvent[]>("/system/hardware/events", demoEvents);
  const [filter, setFilter] = useState<EventFilter>("All");
  const [eventTypeFilter, setEventTypeFilter] = useState("All");
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<"default" | "time" | "event" | "status" | "details">("default");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  const eventTypeOptions = useMemo(() => {
    const set = new Set<string>();
    for (const e of events) {
      if (e.event?.trim()) set.add(e.event.trim());
    }
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [events]);

  const handleSort = (field: Exclude<typeof sortBy, "default">) => {
    if (sortBy === field) {
      if (sortDir === "asc") setSortDir("desc");
      else {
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
    filter !== "All" ||
    eventTypeFilter !== "All" ||
    sortBy !== "default" ||
    search.trim().length > 0;

  const resetFilters = () => {
    setFilter("All");
    setEventTypeFilter("All");
    setSortBy("default");
    setSortDir("desc");
    setSearch("");
    setPage(1);
  };

  const filteredEvents = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = events.filter((event) => {
      const matchesStatus = filter === "All" || event.status === filter;
      const matchesType =
        eventTypeFilter === "All" || event.event?.trim() === eventTypeFilter;
      const matchesSearch =
        !q ||
        `${event.time} ${event.event} ${event.status} ${event.details}`
          .toLowerCase()
          .includes(q);
      return matchesStatus && matchesType && matchesSearch;
    });

    if (sortBy === "default") return filtered;
    const dir = sortDir === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      switch (sortBy) {
        case "time":
          return dir * (Date.parse(a.time || "") - Date.parse(b.time || ""));
        case "event":
          return dir * a.event.localeCompare(b.event);
        case "status":
          return dir * a.status.localeCompare(b.status);
        case "details":
          return dir * a.details.localeCompare(b.details);
        default:
          return 0;
      }
    });
  }, [events, filter, eventTypeFilter, search, sortBy, sortDir]);
  const { page, setPage, pageSize, pageItems: pagedEvents, total } = usePagination(filteredEvents, 10);

  const isUsbConnected = usbState === "connected";

  // Check if events indicate an active connection (latest event is successful within active session window)
  const isNetOnline = useMemo(() => {
    if (!events.length) return false;
    const latest = events[0];
    const ageMs = Date.now() - new Date(latest.time).getTime();
    return latest.status === "Success" && (isNaN(ageMs) || ageMs < 900_000);
  }, [events]);

  const isOnline = isUsbConnected || isNetOnline;

  // Last successful transmission event
  const lastTransmission = useMemo(() => {
    return events.find((e) => e.event === "Data Sent" && e.status === "Success") ?? null;
  }, [events]);

  return (
    <div className="pb-4">
      <PageTitle title="Hardware Monitoring" subtitle="Monitor biometric device status and data transmission." />
      {error && <p role="alert" className="mb-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[12px] text-red-700">{error}</p>}

      <Card className="mb-3 !p-4 sm:!p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-[14px] font-semibold text-[#18251c]">Biometric Status</h2>
            <p className="mt-0.5 text-[12px] text-[#8fa394]">Current status of the fingerprint device and data transmission</p>
          </div>
          <Badge tone={isOnline ? "green" : "gray"} dot>
            {loading && !isUsbConnected ? "Checking…" : isOnline ? "Active" : "Offline"}
          </Badge>
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <div className="flex min-h-[84px] items-center gap-3 rounded-2xl border border-[#e7ece8] p-3 sm:p-4">
            <span className={`flex h-14 w-14 aspect-square shrink-0 items-center justify-center rounded-full ${isOnline ? "bg-[#eaf4ee] text-[#3a7d4e]" : "bg-[#f1f4f1] text-[#9aaba0]"}`}>
              <Fingerprint size={30} strokeWidth={1.5} aria-hidden="true" />
            </span>
            <div>
              <p className="text-[11px] text-[#718076]">Hardware Status</p>
              <p className={`mt-0.5 text-[14px] font-semibold ${isOnline ? "text-[#347849]" : "text-[#8fa394]"}`}>
                {loading && !isUsbConnected ? "Checking…" : isOnline ? "Active" : "Offline"}
              </p>
              <p className="mt-0.5 text-[10px] text-[#8fa394]">
                {isUsbConnected
                  ? `Connected via USB (${connectedDevice?.deviceId || "ARIS Authenticator"})`
                  : isOnline
                    ? "The biometric device is active and operational"
                    : "No active device connection detected"}
              </p>
            </div>
          </div>

          <div className="flex min-h-[84px] items-center gap-3 rounded-2xl border border-[#e7ece8] p-3 sm:p-4">
            <span className={`flex h-14 w-14 aspect-square shrink-0 items-center justify-center rounded-full ${isOnline ? "bg-[#eaf4ee] text-[#3a7d4e]" : "bg-[#f1f4f1] text-[#9aaba0]"}`}>
              <CloudUpload size={30} strokeWidth={1.5} aria-hidden="true" />
            </span>
            <div>
              <p className="text-[11px] text-[#718076]">Data Transmission</p>
              <p className={`mt-0.5 text-[14px] font-semibold ${isOnline ? "text-[#347849]" : "text-[#8fa394]"}`}>
                {isOnline ? "Ready / Active" : "Idle"}
              </p>
              <p className="mt-0.5 text-[10px] text-[#8fa394]">
                {isUsbConnected
                  ? "USB serial communication established"
                  : lastTransmission
                    ? lastTransmission.details
                    : isOnline
                      ? "Device is ready to send data"
                      : "No data transmission recorded"}
              </p>
            </div>
          </div>
        </div>
      </Card>

      <Card className="min-w-0 overflow-hidden p-0">
        <TableFilterBar
          primaryLeft={
            <Tabs
              tabs={["All", "Success", "Failure"]}
              value={filter}
              onChange={(v) => { setFilter(v as EventFilter); setPage(1); }}
            />
          }
          search={{
            value: search,
            onChange: (v) => { setSearch(v); setPage(1); },
            placeholder: "Search events, details...",
          }}
          filters={
            eventTypeOptions.length > 0
              ? [
                  {
                    label: "Event",
                    value: eventTypeFilter,
                    onChange: (v) => { setEventTypeFilter(v); setPage(1); },
                    options: [
                      { label: "All Events", value: "All" },
                      ...eventTypeOptions.map((ev) => ({ label: ev, value: ev })),
                    ],
                  },
                ]
              : []
          }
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
              setPage(1);
            },
            options: [
              { label: "Default Order", value: "default" },
              { label: "Time (Newest)", value: "time:desc" },
              { label: "Time (Oldest)", value: "time:asc" },
              { label: "Event (A–Z)", value: "event:asc" },
              { label: "Status (A–Z)", value: "status:asc" },
            ],
          }}
          countText={`${filteredEvents.length} of ${events.length}`}
          hasActiveFilters={hasActiveFilters}
          onReset={resetFilters}
        />

        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] border-collapse text-left">
            <thead>
              <tr
                className="border-b text-[11px] font-semibold uppercase tracking-wide"
                style={{ borderColor: "#eef1ef", background: "#fafbfa", color: "#8fa394" }}
              >
                <SortableTh label="Time" active={sortBy === "time"} dir={sortDir} onClick={() => handleSort("time")} className="px-5 py-2.5 font-semibold whitespace-nowrap" />
                <SortableTh label="Event" active={sortBy === "event"} dir={sortDir} onClick={() => handleSort("event")} className="px-4 py-2.5 font-semibold whitespace-nowrap" />
                <SortableTh label="Details" active={sortBy === "details"} dir={sortDir} onClick={() => handleSort("details")} className="px-4 py-2.5 font-semibold whitespace-nowrap" />
                <SortableTh label="Status" active={sortBy === "status"} dir={sortDir} onClick={() => handleSort("status")} align="right" className="px-5 py-2.5 font-semibold whitespace-nowrap" />
              </tr>
            </thead>
            <tbody>
              {loading && events.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-5 py-8 text-center text-[13px] text-[#8fa394]">
                    Loading hardware events...
                  </td>
                </tr>
              )}
              {!loading && filteredEvents.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-5 py-8 text-center text-[13px] text-[#8fa394]">
                    No hardware events found matching your criteria.
                  </td>
                </tr>
              )}
              {pagedEvents.map((event) => (
                <tr
                  key={event.id}
                  className="border-b text-[13px] transition-colors hover:bg-[#fafbfa]"
                  style={{ borderColor: "#f2f4f2", color: "#3d4a41" }}
                >
                  <td className="whitespace-nowrap px-5 py-3 text-[12.5px] text-[#8fa394]">
                    {event.time}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 font-medium text-[#111c14]">
                    {event.event}
                  </td>
                  <td className="px-4 py-3 text-[12.5px] text-[#5a6b5e]">
                    {event.details}
                  </td>
                  <td className="whitespace-nowrap px-5 py-3 text-right">
                    <Badge tone={event.status === "Success" ? "green" : "red"} dot>
                      {event.status}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <TablePagination total={total} page={page} pageSize={pageSize} onPageChange={setPage} itemLabel="events" />
      </Card>
    </div>
  );
}
