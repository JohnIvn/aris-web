import { useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { BRAND, BRAND_DARK } from "@/config/navigation";
import {
  Card,
  PageTitle,
  GhostButton,
  Badge,
  SortableHeaderButton,
  TableFilterBar,
  Tabs,
  usePagination,
  TablePagination,
} from "@/components/ui";
import { useResource } from "@/hooks/useResource";
import { useAuth } from "@/app/authContext";

type PayrollRecord = {
  id?: string;
  name: string;
  type: "AR" | "DTR";
  period: string;
  units: string;
  rate: string;
  amount: string;
  status: "Approved" | "Pending" | "Rejected";
};

type PayrollClass = {
  label: string;
  note: string;
  value: string;
  pct: number;
  color: string;
};

const statusTone = { Approved: "green", Pending: "amber", Rejected: "red" } as const;

export default function Payroll() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isAdmin = user?.role === "administrator" || user?.role === "admin";
  const [search, setSearch] = useState("");
  const [recordFilter, setRecordFilter] = useState("All");
  const [typeFilter, setTypeFilter] = useState<"All" | "AR" | "DTR">("All");
  const [periodFilter, setPeriodFilter] = useState("All");
  const [sortBy, setSortBy] = useState<"default" | "name" | "type" | "period" | "units" | "rate" | "amount" | "status">("default");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const { data, loading, error, reload } = useResource<{ records: PayrollRecord[]; classes: PayrollClass[] }>("/payroll", { records: [], classes: [] });
  const { records, classes } = data;

  const periodOptions = useMemo(() => {
    const set = new Set<string>();
    for (const r of records) {
      if (r.period?.trim()) set.add(r.period.trim());
    }
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [records]);

  const parseNum = (v: string) => Number(String(v || 0).replace(/[^0-9.-]/g, "")) || 0;

  const filteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = records.filter((record) => {
      const className = record.status === "Approved" ? "Accepted" : record.status;
      const matchesStatus = recordFilter === "All" || className === recordFilter;
      const matchesType = typeFilter === "All" || record.type === typeFilter;
      const matchesPeriod = periodFilter === "All" || record.period?.trim() === periodFilter;
      const matchesSearch =
        !q || `${record.name} ${record.type} ${record.period}`.toLowerCase().includes(q);
      return matchesStatus && matchesType && matchesPeriod && matchesSearch;
    });

    if (sortBy === "default") return filtered;
    const dir = sortDir === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      switch (sortBy) {
        case "name":
          return dir * a.name.localeCompare(b.name);
        case "type":
          return dir * a.type.localeCompare(b.type);
        case "period":
          return dir * a.period.localeCompare(b.period);
        case "units":
          return dir * (parseNum(a.units) - parseNum(b.units));
        case "rate":
          return dir * (parseNum(a.rate) - parseNum(b.rate));
        case "amount":
          return dir * (parseNum(a.amount) - parseNum(b.amount));
        case "status":
          return dir * a.status.localeCompare(b.status);
        default:
          return 0;
      }
    });
  }, [records, recordFilter, typeFilter, periodFilter, search, sortBy, sortDir]);

  const { page, setPage, pageSize, pageItems: pagedRecords, total } = usePagination(filteredRecords, 10);

  const handleSort = (field: Exclude<typeof sortBy, "default">) => {
    if (sortBy === field) {
      if (sortDir === "asc") setSortDir("desc");
      else {
        setSortBy("default");
        setSortDir("asc");
      }
    } else {
      setSortBy(field);
      setSortDir(field === "amount" ? "desc" : "asc");
    }
    setPage(1);
  };

  const hasActiveFilters =
    recordFilter !== "All" ||
    typeFilter !== "All" ||
    periodFilter !== "All" ||
    sortBy !== "default" ||
    search.trim().length > 0;

  const resetFilters = () => {
    setRecordFilter("All");
    setTypeFilter("All");
    setPeriodFilter("All");
    setSortBy("default");
    setSortDir("asc");
    setSearch("");
    setPage(1);
  };
  const acceptedCount = records.filter((record) => record.status === "Approved").length;
  const rejectedCount = records.filter((record) => record.status === "Rejected").length;
  const payableAmount = records
    .filter((record) => record.status === "Approved")
    .reduce((sum, record) => sum + (Number(String(record.amount || 0).replace(/[^0-9.-]/g, "")) || 0), 0);
  const totalComputedAmount = records
    .reduce((sum, record) => sum + (Number(String(record.amount || 0).replace(/[^0-9.-]/g, "")) || 0), 0);
  return (
    <div className="pb-2">
      <PageTitle
        title="Payroll Computation"
        subtitle="Amounts calculated from submitted AR / DTR records, classified by approval outcome."
        pageTitle="Payroll"
        action={
          <div className="grid w-full grid-cols-2 gap-2 xl:flex xl:w-auto">
            {isAdmin && (
              <GhostButton className="w-full justify-center whitespace-nowrap xl:w-auto" onClick={() => navigate("/payroll/settings")}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" className="w-4 h-4">
                  <circle cx="12" cy="12" r="3" />
                  <path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-2 2 2 2 0 01-2-2v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 010-2.83 2 2 0 012.83 0l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 012-2 2 2 0 012 2v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 0 2 2 0 010 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9a1.65 1.65 0 001.51 1H21a2 2 0 012 2 2 2 0 01-2 2h-.09a1.65 1.65 0 00-1.51 1z" />
                </svg>
                Configure Rates
              </GhostButton>
            )}
            <GhostButton className="w-full justify-center whitespace-nowrap xl:w-auto" onClick={() => reload()}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" className="w-4 h-4">
                <path d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
              </svg>
              Refresh
            </GhostButton>
            <GhostButton className="col-span-2 w-full justify-center whitespace-nowrap xl:w-auto">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" className="w-4 h-4">
                <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3" />
              </svg>
              Export
            </GhostButton>
          </div>
        }
      />

      {/* Computation hero */}
      <Card className="mb-4" style={{ background: BRAND_DARK, boxShadow: "0 8px 24px rgba(13,26,16,0.18)" }}>
        <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <p className="text-[11px] uppercase tracking-widest font-semibold" style={{ color: "#5f8c6c" }}>Payable Now · Accepted</p>
            <p className="text-[40px] font-bold leading-none tracking-tight mt-2" style={{ color: "#fff" }}>₱{payableAmount.toLocaleString()}</p>
            <p className="text-[12.5px] mt-2" style={{ color: "#7aaa86" }}>{acceptedCount} approved records</p>
            <div className="flex items-center gap-4 mt-4 text-[12.5px]">
              <span style={{ color: "#7aaa86" }}>Total computed <span className="font-semibold" style={{ color: "#cfe3d6" }}>₱{totalComputedAmount.toLocaleString()}</span></span>
              <span className="w-1 h-1 rounded-full" style={{ background: "#2c4433" }} />
              <span style={{ color: "#7aaa86" }}>Rejected excluded <span className="font-semibold" style={{ color: "#d0674a" }}>{rejectedCount} records</span></span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 sm:flex sm:gap-8">
            {classes.map((c) => (
              <div key={c.label}>
                <div className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full" style={{ background: c.color }} />
                  <p className="text-[12px] font-medium" style={{ color: "#9cc0a7" }}>{c.label} Amount</p>
                </div>
                <p className="text-[22px] font-bold tracking-tight mt-1.5" style={{ color: "#fff" }}>{c.value}</p>
                <p className="text-[11.5px] mt-0.5" style={{ color: "#5f8c6c" }}>{c.note} · {c.pct}%</p>
              </div>
            ))}
          </div>
        </div>

        <div className="flex gap-1 h-2 rounded-full overflow-hidden mt-6">
          {classes.map((c) => <div key={c.label} style={{ width: `${c.pct}%`, background: c.color }} />)}
        </div>
      </Card>

      {/* Per-record computation, full width */}
      <Card className="p-0 overflow-hidden">
        <div className="px-4 pt-4 pb-2 sm:px-5">
          <p className="text-[15px] font-semibold" style={{ color: "#111c14" }}>Computed Records</p>
          <p className="text-[12px] mt-0.5" style={{ color: "#8fa394" }}>amount = units × rate · only accepted records count toward payable</p>
        </div>
        <TableFilterBar
          primaryLeft={
            <>
              <Tabs
                tabs={["All", "Accepted", "Pending", "Rejected"]}
                value={recordFilter}
                onChange={(v) => { setRecordFilter(v); setPage(1); }}
              />
              <Tabs
                tabs={["All", "AR", "DTR"]}
                value={typeFilter}
                onChange={(v) => { setTypeFilter(v as "All" | "AR" | "DTR"); setPage(1); }}
              />
            </>
          }
          search={{
            value: search,
            onChange: (v) => { setSearch(v); setPage(1); },
            placeholder: "Search employee, type, period...",
          }}
          filters={
            periodOptions.length > 0
              ? [
                  {
                    label: "Period",
                    value: periodFilter,
                    onChange: (v) => { setPeriodFilter(v); setPage(1); },
                    options: [
                      { label: "All Periods", value: "All" },
                      ...periodOptions.map((p) => ({ label: p, value: p })),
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
                setSortDir("asc");
              } else {
                const [f, d] = val.split(":") as [Exclude<typeof sortBy, "default">, "asc" | "desc"];
                setSortBy(f);
                setSortDir(d);
              }
              setPage(1);
            },
            options: [
              { label: "Default Order", value: "default" },
              { label: "Employee (A–Z)", value: "name:asc" },
              { label: "Employee (Z–A)", value: "name:desc" },
              { label: "Amount (Highest)", value: "amount:desc" },
              { label: "Amount (Lowest)", value: "amount:asc" },
              { label: "Units (Highest)", value: "units:desc" },
              { label: "Rate (Highest)", value: "rate:desc" },
              { label: "Class (A–Z)", value: "status:asc" },
            ],
          }}
          countText={`${filteredRecords.length} of ${records.length}`}
          hasActiveFilters={hasActiveFilters}
          onReset={resetFilters}
        />
        <div className="overflow-x-auto">
        {loading && <p className="p-5 text-[13px]" style={{ color: "#8fa394" }}>Loading payroll records...</p>}
        {error && <p role="alert" className="p-5 text-[13px] text-red-700">{error}</p>}
        {!loading && !error && filteredRecords.length === 0 && <p className="p-5 text-[13px]" style={{ color: "#8fa394" }}>No payroll records found.</p>}
        <div className="grid min-w-[960px] grid-cols-[2.2fr_0.7fr_1.1fr_1.2fr_1fr_1.2fr_1.2fr] gap-4 px-5 py-2.5 text-[11px] uppercase tracking-wide font-semibold" style={{ color: "#8fa394", background: "#fafbfa" }}>
          <SortableHeaderButton label="Employee" active={sortBy === "name"} dir={sortDir} onClick={() => handleSort("name")} />
          <SortableHeaderButton label="Type" active={sortBy === "type"} dir={sortDir} onClick={() => handleSort("type")} />
          <SortableHeaderButton label="Period" active={sortBy === "period"} dir={sortDir} onClick={() => handleSort("period")} />
          <SortableHeaderButton label="Units" active={sortBy === "units"} dir={sortDir} onClick={() => handleSort("units")} />
          <SortableHeaderButton label="Rate" active={sortBy === "rate"} dir={sortDir} onClick={() => handleSort("rate")} align="right" />
          <SortableHeaderButton label="Amount" active={sortBy === "amount"} dir={sortDir} onClick={() => handleSort("amount")} align="right" />
          <SortableHeaderButton label="Class" active={sortBy === "status"} dir={sortDir} onClick={() => handleSort("status")} align="right" />
        </div>
        {pagedRecords.map((r) => (
          <div key={r.id ?? `${r.name}-${r.period}`} className="grid min-w-[960px] grid-cols-[2.2fr_0.7fr_1.1fr_1.2fr_1fr_1.2fr_1.2fr] gap-4 items-center px-5 py-3 border-t transition-colors hover:bg-[#fafbfa]" style={{ borderColor: "#f2f4f2" }}>
            <span className="text-[13.5px] font-medium truncate" style={{ color: "#111c14" }}>{r.name}</span>
            <span className="text-[12px] font-semibold" style={{ color: r.type === "DTR" ? BRAND : "#3f8ecc" }}>{r.type}</span>
            <span className="text-[13px]" style={{ color: "#3d4a41" }}>{r.period}</span>
            <span className="text-[13px] tabular-nums" style={{ color: "#8fa394" }}>{r.units}</span>
            <span className="text-[13px] text-right tabular-nums" style={{ color: "#8fa394" }}>{r.rate}</span>
            <span className="text-[13px] font-semibold text-right tabular-nums" style={{ color: "#111c14" }}>{r.amount}</span>
            <span className="flex justify-end"><Badge tone={statusTone[r.status]} dot>{r.status === "Approved" ? "Accepted" : r.status === "Pending" ? "Pending" : "Rejected"}</Badge></span>
          </div>
        ))}
        </div>
        <TablePagination total={total} page={page} pageSize={pageSize} onPageChange={setPage} />
      </Card>
    </div>
  );
}
