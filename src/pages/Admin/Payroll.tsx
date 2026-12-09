import { useState } from "react";
import { useNavigate } from "react-router";
import { BRAND, BRAND_DARK } from "@/config/navigation";
import { Card, PageTitle, GhostButton, Badge, SearchInput, usePagination, TablePagination } from "@/components/ui";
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
  const [recordFilter, setRecordFilter] = useState("All records");
  const [filterOpen, setFilterOpen] = useState(false);
  const { data, loading, error, reload } = useResource<{ records: PayrollRecord[]; classes: PayrollClass[] }>("/payroll", { records: [], classes: [] });
  const { records, classes } = data;
  const filteredRecords = records.filter((record) => {
    const className = record.status === "Approved" ? "Accepted" : record.status;
    return (recordFilter === "All records" || className === recordFilter) && `${record.name} ${record.type} ${record.period}`.toLowerCase().includes(search.toLowerCase());
  });
  const { page, setPage, pageSize, pageItems: pagedRecords, total } = usePagination(filteredRecords, 10);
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
      <Card className="p-0 overflow-x-auto">
        <div className="flex flex-col gap-3 border-b p-4 sm:flex-row sm:items-center sm:justify-between" style={{ borderColor: "#eef1ef" }}>
          <div>
            <p className="text-[15px] font-semibold" style={{ color: "#111c14" }}>Computed Records</p>
            <p className="text-[12px] mt-0.5" style={{ color: "#8fa394" }}>September Cycle 1 · amount = units × rate · only accepted records count toward payable</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SearchInput placeholder="Search records" value={search} onChange={setSearch} />
            <div className="relative">
              <GhostButton onClick={() => setFilterOpen((open) => !open)} aria-expanded={filterOpen}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" className="h-4 w-4"><path d="M22 3H2l8 9.5V19l4 2v-8.5L22 3z" /></svg>
                {recordFilter === "All records" ? "Filter records" : recordFilter}
              </GhostButton>
              {filterOpen && <div className="absolute right-0 top-11 z-10 min-w-36 rounded-lg border bg-white p-1 shadow-lg" style={{ borderColor: "#e2e8e4" }}>
                {["All records", "Accepted", "Pending", "Rejected"].map((filter) => <button key={filter} type="button" onClick={() => { setRecordFilter(filter); setFilterOpen(false); }} className="block w-full rounded-md px-3 py-2 text-left text-[12px] hover:bg-[#f4f6f5]">{filter}</button>)}
              </div>}
            </div>
            <span className="text-[11px] text-[#8fa394]">{filteredRecords.length} shown</span>
          </div>
        </div>
        {loading && <p className="p-5 text-[13px]" style={{ color: "#8fa394" }}>Loading payroll records...</p>}
        {error && <p role="alert" className="p-5 text-[13px] text-red-700">{error}</p>}
        {!loading && !error && filteredRecords.length === 0 && <p className="p-5 text-[13px]" style={{ color: "#8fa394" }}>No payroll records found.</p>}
        <div className="grid min-w-[960px] grid-cols-[2.2fr_0.7fr_1.1fr_1.2fr_1fr_1.2fr_1.2fr] gap-4 px-5 py-2.5 text-[11px] uppercase tracking-wide font-semibold" style={{ color: "#b6c3ba", background: "#fafbfa" }}>
          <span>Employee</span><span>Type</span><span>Period</span><span>Units</span><span className="text-right">Rate</span><span className="text-right">Amount</span><span className="text-right">Class</span>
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
        <TablePagination total={total} page={page} pageSize={pageSize} onPageChange={setPage} />
      </Card>
    </div>
  );
}
