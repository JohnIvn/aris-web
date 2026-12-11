import {
  useState,
  useEffect,
  useMemo,
  useRef,
  useCallback,
  type ReactNode,
  type MouseEvent as ReactMouseEvent,
} from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router";
import { Download, FileUp, X } from "lucide-react";
import ProfileDetailsModal, { ProfileModalData } from "@/components/ProfileDetailsModal";
import {
  Card,
  PageTitle,
  PrimaryButton,
  GhostButton,
  Badge,
  Avatar,
  Tabs,
  StatCard,
  StatGrid,
  SortableTh,
  TableFilterBar,
  initialsColor,
  Modal,
  usePagination,
  TablePagination,
} from "@/components/ui";
import { BRAND } from "@/config/navigation";
import { useResource } from "@/hooks/useResource";
import { apiClient } from "@/services/apiClient";
import { saveResource } from "@/services/dataSource";
import {
  downloadProfessorTemplate,
  parseProfessorFile,
  type ProfessorImportRow,
  type ProfessorImportValidation,
} from "./professorsWorkbook";

type Professor = {
  id?: string;
  name?: string;
  firstname?: string;
  middlename?: string | null;
  lastname?: string;
  email: string;
  dept?: string;
  department?: string | null;
  rank?: string;
  position?: string | null;
  courses?: number;
  provider?: "local" | "google";
  active?: boolean;
  is_banned?: boolean;
  phone?: string | null;
  address?: string | null;
};

const people: Professor[] = [
  { name: "Dr. Maria Santos", email: "m.santos@aris.edu.ph", dept: "Engineering", rank: "Professor", courses: 4, active: true },
  { name: "Prof. Lito Cruz", email: "l.cruz@aris.edu.ph", dept: "Computer Science", rank: "Associate Prof.", courses: 3, active: true },
  { name: "Dr. Elena Reyes", email: "e.reyes@aris.edu.ph", dept: "Business", rank: "Professor", courses: 5, active: true },
  { name: "Dr. Ramon Aquino", email: "r.aquino@aris.edu.ph", dept: "Sciences", rank: "Assistant Prof.", courses: 2, active: false },
  { name: "Prof. Grace Lim", email: "g.lim@aris.edu.ph", dept: "Arts & Humanities", rank: "Lecturer", courses: 3, active: true },
  { name: "Dr. Nestor Villar", email: "n.villar@aris.edu.ph", dept: "Engineering", rank: "Adjunct", courses: 1, active: false },
  { name: "Dr. Sofia Mendoza", email: "s.mendoza@aris.edu.ph", dept: "Computer Science", rank: "Professor", courses: 4, active: true },
  { name: "Prof. Daniel Ong", email: "d.ong@aris.edu.ph", dept: "Business", rank: "Associate Prof.", courses: 3, active: false },
];

function importValidationFrom(value: unknown): ProfessorImportValidation | null {
  if (!value || typeof value !== "object") return null;
  const validation = value as Partial<ProfessorImportValidation>;
  if (
    !Array.isArray(validation.rows) ||
    typeof validation.validCount !== "number" ||
    typeof validation.invalidCount !== "number"
  ) {
    return null;
  }
  return validation as ProfessorImportValidation;
}

function importErrorMessage(error: unknown): string {
  if (error && typeof error === "object" && "response" in error) {
    const response = error.response;
    if (response && typeof response === "object" && "data" in response) {
      const data = response.data;
      if (data && typeof data === "object" && "message" in data) {
        const message = data.message;
        if (typeof message === "string") return message;
        if (Array.isArray(message) && message.every((item) => typeof item === "string")) {
          return message.join("; ");
        }
      }
    }
  }
  return error instanceof Error ? error.message : "The professor import failed.";
}

function importValidationFromError(error: unknown): ProfessorImportValidation | null {
  if (!error || typeof error !== "object" || !("response" in error)) return null;
  const response = error.response;
  if (!response || typeof response !== "object" || !("data" in response)) return null;
  const data = response.data;
  if (!data || typeof data !== "object" || !("validation" in data)) return null;
  return importValidationFrom(data.validation);
}

/* ------------------------------------------------------------------ */
/* Row action menu (portal, so it never gets clipped by the table)     */
/* ------------------------------------------------------------------ */

type MenuItem = { label: string; onClick: () => void; danger?: boolean };

function RowMenu({ label, items }: { label: string; items: MenuItem[] }) {
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top?: number; bottom?: number; right: number } | null>(null);
  const close = useCallback(() => setPos(null), []);

  useEffect(() => {
    if (!pos) return;
    const onPointerDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (btnRef.current?.contains(t) || menuRef.current?.contains(t)) return;
      close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [pos, close]);

  const toggle = (e: ReactMouseEvent) => {
    e.stopPropagation();
    if (pos) {
      close();
      return;
    }
    const rect = btnRef.current?.getBoundingClientRect();
    if (!rect) return;
    const menuHeight = items.length * 36 + 8;
    const right = Math.max(8, window.innerWidth - rect.right);
    const openUp = rect.bottom + menuHeight + 8 > window.innerHeight && rect.top > menuHeight + 8;
    setPos(
      openUp
        ? { bottom: window.innerHeight - rect.top + 4, right }
        : { top: rect.bottom + 4, right },
    );
  };

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={Boolean(pos)}
        onClick={toggle}
        className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg text-[#5a6b5e] hover:bg-[#f0f2f0] active:bg-[#e8ece9]"
      >
        <svg viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4">
          <circle cx="5" cy="12" r="1.8" />
          <circle cx="12" cy="12" r="1.8" />
          <circle cx="19" cy="12" r="1.8" />
        </svg>
      </button>
      {pos &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            onClick={(e) => e.stopPropagation()}
            className="fixed z-[60] min-w-40 rounded-lg border bg-white p-1 shadow-lg"
            style={{ borderColor: "#e2e8e4", top: pos.top, bottom: pos.bottom, right: pos.right }}
          >
            {items.map((item) => (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                onClick={(e) => {
                  e.stopPropagation();
                  close();
                  item.onClick();
                }}
                className={`block h-9 w-full rounded-md px-3 text-left text-[12.5px] ${
                  item.danger ? "text-red-700 hover:bg-[#fbecec]" : "text-[#111c14] hover:bg-[#f4f6f5]"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Responsive data table (table on lg+, compact list on mobile)        */
/* ------------------------------------------------------------------ */

type TableColumn<T> = {
  header: string;
  cell: (row: T) => ReactNode;
  maxWidth?: number;
  minWidth?: number;
};

function DataTable<T>({
  rows,
  getKey,
  primaryHeader,
  renderPrimary,
  columns,
  getMenu,
  menuLabel,
  rowLabel,
  onRowClick,
  mobileMeta,
  emptyText,
  sortBy,
  sortDir,
  onSort,
}: {
  rows: T[];
  getKey: (row: T) => string;
  primaryHeader: string;
  renderPrimary: (row: T, index: number) => ReactNode;
  columns: (TableColumn<T> & { sortKey?: string })[];
  getMenu: (row: T) => MenuItem[];
  menuLabel: (row: T) => string;
  rowLabel: (row: T) => string;
  onRowClick: (row: T) => void;
  mobileMeta?: (row: T) => ReactNode;
  emptyText: string;
  sortBy?: string;
  sortDir?: "asc" | "desc";
  onSort?: (key: string) => void;
}) {
  const { page, setPage, pageSize, pageItems, pageStart, total } = usePagination(rows, 10);

  if (rows.length === 0) {
    return (
      <div className="w-full min-w-0 max-w-full px-4 py-12 text-center text-[13px]" style={{ color: "#8fa394" }}>
        {emptyText}
      </div>
    );
  }

  return (
    <>
      {/* Desktop table */}
      <div className="hidden overflow-x-auto xl:block">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr
              className="text-[11px] font-semibold uppercase tracking-wide"
              style={{ color: "#8fa394", background: "#fafbfa" }}
            >
              {onSort && sortDir ? (
                <SortableTh
                  label={primaryHeader}
                  active={sortBy === "name"}
                  dir={sortDir}
                  onClick={() => onSort("name")}
                  className="w-full whitespace-nowrap py-2.5 pl-5 pr-4 font-semibold"
                />
              ) : (
                <th className="w-full whitespace-nowrap py-2.5 pl-5 pr-4 font-semibold">{primaryHeader}</th>
              )}
              {columns.map((c) =>
                onSort && sortDir && c.sortKey ? (
                  <SortableTh
                    key={c.header}
                    label={c.header}
                    active={sortBy === c.sortKey}
                    dir={sortDir}
                    onClick={() => onSort(c.sortKey!)}
                    className="whitespace-nowrap px-4 py-2.5 font-semibold"
                  />
                ) : (
                  <th key={c.header} className="whitespace-nowrap px-4 py-2.5 font-semibold">
                    {c.header}
                  </th>
                ),
              )}
              <th className="whitespace-nowrap py-2.5 pl-4 pr-5 text-right font-semibold">Action</th>
            </tr>
          </thead>
          <tbody>
            {pageItems.map((row, i) => (
              <tr
                key={getKey(row)}
                onClick={() => onRowClick(row)}
                className="cursor-pointer border-t transition-colors hover:bg-[#fafbfa]"
                style={{ borderColor: "#f2f4f2" }}
              >
                <td className="min-w-[240px] py-3 pl-5 pr-4 align-middle">
                  <button
                    type="button"
                    aria-label={rowLabel(row)}
                    onClick={(e) => {
                      e.stopPropagation();
                      onRowClick(row);
                    }}
                    className="flex items-center gap-3 text-left"
                  >
                    {renderPrimary(row, pageStart + i)}
                  </button>
                </td>

                {columns.map((c) => (
                  <td key={c.header} className="px-4 py-3 align-middle text-[13px]" style={{ color: "#3d4a41" }}>
                    {c.maxWidth ? (
                      <div
                        className="whitespace-normal break-words"
                        style={{ maxWidth: c.maxWidth, minWidth: c.minWidth }}
                      >
                        {c.cell(row)}
                      </div>
                    ) : (
                      <div className="whitespace-nowrap">{c.cell(row)}</div>
                    )}
                  </td>
                ))}

                <td className="whitespace-nowrap py-3 pl-4 pr-5 text-right align-middle">
                  <RowMenu label={menuLabel(row)} items={getMenu(row)} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile compact list */}
      <div className="divide-y xl:hidden" style={{ borderColor: "#f2f4f2" }}>
        {pageItems.map((row, i) => (
          <div
            key={getKey(row)}
            onClick={() => onRowClick(row)}
            className="flex cursor-pointer items-center justify-between gap-3 p-3 transition-colors active:bg-[#fafbfa]"
          >
            <div className="flex min-w-0 flex-1 items-center gap-3">{renderPrimary(row, pageStart + i)}</div>
            <div className="flex flex-shrink-0 items-center gap-1">
              {mobileMeta && mobileMeta(row)}
              <RowMenu label={menuLabel(row)} items={getMenu(row)} />
            </div>
          </div>
        ))}
      </div>
      <TablePagination total={total} page={page} pageSize={pageSize} onPageChange={setPage} />
    </>
  );
}

function StatusDot({ active }: { active: boolean }) {
  return (
    <span
      className="inline-block h-2 w-2 rounded-full"
      style={{ background: active ? BRAND : "#b6c3ba" }}
      aria-label={active ? "Active" : "Deactivated"}
    />
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export default function Professors() {
  const navigate = useNavigate();
  const [tab, setTab] = useState("All");
  const [search, setSearch] = useState("");
  const [department, setDepartment] = useState("All departments");
  const [rankFilter, setRankFilter] = useState("All ranks");
  const [oauthFilter, setOauthFilter] = useState<"All" | "Google" | "None">("All");
  const [sortBy, setSortBy] = useState<"default" | "name" | "dept" | "rank" | "courses" | "status" | "oauth">("default");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [selected, setSelected] = useState<Professor | null>(null);
  const [modalMode, setModalMode] = useState<"view" | "edit">("view");
  const [pendingToggle, setPendingToggle] = useState<Professor | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Professor | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [importRows, setImportRows] = useState<ProfessorImportRow[]>([]);
  const [importValidation, setImportValidation] =
    useState<ProfessorImportValidation | null>(null);
  const [importOnlyValid, setImportOnlyValid] = useState(false);
  const [importBusy, setImportBusy] = useState(false);
  const [importError, setImportError] = useState("");
  const [importComplete, setImportComplete] = useState("");
  const importFileInput = useRef<HTMLInputElement>(null);

  const {
    data: resourceItems,
    setData: setResourceItems,
    reload: reloadProfessors,
  } = useResource<Professor[]>("/professors", people);
  const { data: deptResources } = useResource<{ id: string; name: string }[]>("/curriculum/departments?active=true", []);
  const { data: rankResources } = useResource<{ id: string; name: string }[]>("/curriculum/ranks?active=true", []);

  const items = resourceItems.map((person) => ({
    ...person,
    name: person.name ?? ([person.firstname, person.middlename, person.lastname].filter(Boolean).join(" ") || "Unknown professor"),
    dept: person.dept ?? person.department ?? "Unassigned",
    rank: person.rank ?? person.position ?? "Professor",
    courses: Number(person.courses ?? 0),
    active: person.active ?? !person.is_banned,
    phone: person.phone ?? null,
    address: person.address ?? null,
  }));
  const setItems = (nextItems: Professor[]) => setResourceItems(nextItems);
  const tabs = ["All", "Active", "Deactivated"];

  const loadedDeptNames = Array.isArray(deptResources) && deptResources.length > 0
    ? deptResources.map((d) => d.name)
    : ["Engineering", "Computer Science", "Business", "Sciences", "Arts & Humanities"];
  const departments = [...new Set(loadedDeptNames)].filter(Boolean);
  const modalDepartments = selected?.dept && selected.dept !== "Unassigned" && !departments.includes(selected.dept)
    ? [selected.dept, ...departments]
    : departments;

  const loadedRankNames = Array.isArray(rankResources) && rankResources.length > 0
    ? rankResources.map((r) => r.name)
    : ["Professor", "Associate Prof.", "Assistant Prof.", "Lecturer", "Adjunct"];
  const ranksList = [...new Set(loadedRankNames)].filter(Boolean);
  const modalRanksList = selected?.rank && !ranksList.includes(selected.rank)
    ? [selected.rank, ...ranksList]
    : ranksList;

  const getProfessorModalData = (p: Professor | null): ProfileModalData | null => {
    if (!p) return null;
    let fn = p.firstname ?? "";
    let mn = p.middlename ?? "";
    let ln = p.lastname ?? "";
    if (!fn && !ln && p.name) {
      const parts = p.name.replace(/^(dr|prof)\.?\s+/i, "").trim().split(/\s+/);
      fn = parts[0] || "";
      ln = parts.length > 1 ? parts[parts.length - 1] : "";
      mn = parts.length > 2 ? parts.slice(1, -1).join(" ") : "";
    }
    return {
      id: p.id,
      firstname: fn,
      middlename: mn,
      lastname: ln,
      email: p.email,
      department: p.dept ?? p.department ?? "",
      roleOrRank: p.rank ?? p.position ?? "Professor",
      status: p.active ? "Active" : "Deactivated",
      phone: p.phone || "",
      address: p.address || "",
      oauthConnected: p.provider === "google",
    };
  };

  const handleSaveProfessor = async (updatedData: ProfileModalData) => {
    if (!selected?.id) throw new Error("This professor does not have a server ID.");
    const isActive = updatedData.status === "Active";
    const updated = await saveResource<Professor>(`/professors/${selected.id}`, {
      firstname: updatedData.firstname.trim(),
      middlename: updatedData.middlename?.trim() || null,
      lastname: updatedData.lastname.trim(),
      email: updatedData.email.trim().toLowerCase(),
      department: updatedData.department?.trim() || null,
      position: updatedData.roleOrRank?.trim() || null,
      phone: updatedData.phone?.trim() || null,
      address: updatedData.address?.trim() || null,
      active: isActive,
    }, "PATCH");

    const updatedFullName = [updatedData.firstname.trim(), updatedData.middlename?.trim(), updatedData.lastname.trim()]
      .filter(Boolean)
      .join(" ");

    const updatedProf: Professor = {
      ...selected,
      ...updated,
      firstname: updatedData.firstname.trim(),
      middlename: updatedData.middlename?.trim() || null,
      lastname: updatedData.lastname.trim(),
      name: updatedFullName || selected.name,
      email: updatedData.email.trim().toLowerCase(),
      dept: updatedData.department?.trim() || "Unassigned",
      department: updatedData.department?.trim() || null,
      rank: updatedData.roleOrRank?.trim() || "Professor",
      position: updatedData.roleOrRank?.trim() || null,
      phone: updatedData.phone?.trim() || null,
      address: updatedData.address?.trim() || null,
      active: isActive,
    };

    setItems(items.map((item) => (item.id === selected.id ? updatedProf : item)));
    setSelected(updatedProf);
  };

  const toggle = async (person: Professor) => {
    const updatedItems = items.map((item) => item.email === person.email ? { ...item, active: !item.active } : item);
    setItems(updatedItems);
    setPendingToggle(null);
    try {
      if (!person.id) throw new Error("This professor does not have a server ID.");
      await saveResource<void>(`/professors/${person.id}/status`, { active: !person.active }, "PATCH");
      setSaveError(null);
    } catch (reason) {
      setSaveError(reason instanceof Error ? reason.message : "Unable to update professor.");
    }
  };

  const deleteProfessor = async (person: Professor) => {
    setPendingDelete(null);
    try {
      if (!person.id) throw new Error("This professor does not have a server ID.");
      await saveResource<void>(`/professors/${person.id}`, undefined, "DELETE");
      setItems(items.filter((item) => item.id !== person.id));
      setSaveError(null);
    } catch (reason) {
      setSaveError(reason instanceof Error ? reason.message : "Unable to delete professor.");
    }
  };

  const resetProfessorImport = () => {
    setImportRows([]);
    setImportValidation(null);
    setImportOnlyValid(false);
    setImportError("");
    setImportComplete("");
    if (importFileInput.current) importFileInput.current.value = "";
  };

  const selectProfessorImportFile = async (file?: File) => {
    if (!file) return;
    setImportError("");
    setImportComplete("");
    setImportBusy(true);
    try {
      const parsed = await parseProfessorFile(file);
      setImportRows(parsed);
      const response = await apiClient.post<ProfessorImportValidation>(
        "/professors/validate-import",
        { rows: parsed },
      );
      const validation = importValidationFrom(response.data);
      if (!validation) {
        throw new Error(
          "Unexpected professor validation response; expected a rows array.",
        );
      }
      setImportValidation(validation);
    } catch (error) {
      setImportError(importErrorMessage(error));
      setImportRows([]);
      setImportValidation(null);
    } finally {
      setImportBusy(false);
    }
  };

  const confirmProfessorImport = async () => {
    if (
      !importValidation ||
      importValidation.validCount === 0 ||
      (importValidation.invalidCount > 0 && !importOnlyValid)
    ) {
      return;
    }
    const warningCount = importValidation.rows.reduce(
      (count, row) => count + row.warnings.length,
      0,
    );
    if (
      warningCount > 0 &&
      !window.confirm(
        `${warningCount} low-severity warning(s) were found. Continue importing ${importOnlyValid ? "only valid" : "all valid"} professor rows?`,
      )
    ) {
      return;
    }

    setImportBusy(true);
    setImportError("");
    try {
      const response = await apiClient.post<{
        inserted: number;
        skipped: number;
      }>(
        "/professors/import",
        { rows: importRows, import_only_valid: importOnlyValid },
        { timeout: 60_000 },
      );
      const message = `Added ${response.data.inserted} professor account(s); skipped ${response.data.skipped} row(s) with high-severity errors.`;
      setImportRows([]);
      setImportValidation(null);
      setImportOnlyValid(false);
      setImportComplete(message);
      reloadProfessors();
    } catch (error) {
      const validation = importValidationFromError(error);
      if (validation) setImportValidation(validation);
      setImportError(importErrorMessage(error));
    } finally {
      setImportBusy(false);
    }
  };

  const downloadTemplate = async () => {
    try {
      await downloadProfessorTemplate();
    } catch (error) {
      setImportError(importErrorMessage(error));
    }
  };

  const rankOptions = useMemo(() => {
    const set = new Set<string>();
    for (const p of items) {
      if (p.rank?.trim()) set.add(p.rank.trim());
    }
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [items]);

  const handleSort = (key: string) => {
    const field = key as Exclude<typeof sortBy, "default">;
    if (sortBy === field) {
      if (sortDir === "asc") setSortDir("desc");
      else {
        setSortBy("default");
        setSortDir("asc");
      }
    } else {
      setSortBy(field);
      setSortDir(field === "courses" ? "desc" : "asc");
    }
  };

  const hasActiveFilters =
    tab !== "All" ||
    department !== "All departments" ||
    rankFilter !== "All ranks" ||
    oauthFilter !== "All" ||
    sortBy !== "default" ||
    search.trim().length > 0;

  const resetFilters = () => {
    setTab("All");
    setDepartment("All departments");
    setRankFilter("All ranks");
    setOauthFilter("All");
    setSortBy("default");
    setSortDir("asc");
    setSearch("");
  };

  const rows = useMemo(() => {
    const filtered = items.filter((person) => {
      const matchesTab = tab === "All" || (tab === "Active" ? person.active : !person.active);
      const matchesDepartment = department === "All departments" || person.dept === department;
      const matchesRank = rankFilter === "All ranks" || person.rank === rankFilter;
      const matchesOauth =
        oauthFilter === "All" ||
        (oauthFilter === "Google" ? person.provider === "google" : person.provider !== "google");
      const matchesSearch = `${person.name} ${person.email} ${person.dept} ${person.rank}`
        .toLowerCase()
        .includes(search.toLowerCase());
      return matchesTab && matchesDepartment && matchesRank && matchesOauth && matchesSearch;
    });

    if (sortBy === "default") return filtered;
    const dir = sortDir === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      switch (sortBy) {
        case "name":
          return dir * a.name.localeCompare(b.name);
        case "dept":
          return dir * a.dept.localeCompare(b.dept);
        case "rank":
          return dir * a.rank.localeCompare(b.rank);
        case "courses":
          return dir * ((a.courses ?? 0) - (b.courses ?? 0));
        case "status":
          return dir * (Number(b.active) - Number(a.active));
        case "oauth":
          return dir * ((a.provider === "google" ? 0 : 1) - (b.provider === "google" ? 0 : 1));
        default:
          return 0;
      }
    });
  }, [items, tab, department, rankFilter, oauthFilter, search, sortBy, sortDir]);

  const activeCount = items.filter((p) => p.active).length;
  const stats = [
    ["Total Faculty", String(items.length)],
    ["Active", String(activeCount)],
    ["Deactivated", String(items.length - activeCount)],
    ["Colleges", String(departments.length || 6)],
  ];

  type Row = (typeof items)[number];

  const columns: (TableColumn<Row> & { sortKey?: string })[] = [
    { header: "Department", sortKey: "dept", maxWidth: 220, minWidth: 140, cell: (p) => p.dept },
    { header: "Rank", sortKey: "rank", cell: (p) => p.rank },
    { header: "Courses", sortKey: "courses", cell: (p) => <span className="font-medium" style={{ color: "#111c14" }}>{p.courses}</span> },
    {
      header: "Status",
      sortKey: "status",
      cell: (p) => (
        <Badge tone={p.active ? "green" : "gray"} dot>
          {p.active ? "Active" : "Deactivated"}
        </Badge>
      ),
    },
    {
      header: "OAuth",
      sortKey: "oauth",
      cell: (p) => (
        <span aria-label={p.provider === "google" ? "Connected via Google" : "OAuth not connected"}>
          <Badge tone={p.provider === "google" ? "green" : "gray"}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-3.5 w-3.5" aria-hidden="true">
              <path d="M8.5 12h7" />
              <path d="M10.5 8.5 8.7 6.7a3.2 3.2 0 0 0-4.5 4.5l2.6 2.6a3.2 3.2 0 0 0 4.5 0l1.2-1.2" />
              <path d="m13.5 15.5 1.8 1.8a3.2 3.2 0 0 0 4.5-4.5l-2.6-2.6a3.2 3.2 0 0 0-4.5 0l-1.2 1.2" />
            </svg>
            {p.provider === "google" ? "Google" : "None"}
          </Badge>
        </span>
      ),
    },
  ];
  const importWarningCount = importValidation?.rows.reduce(
    (count, row) => count + row.warnings.length,
    0,
  ) ?? 0;
  const importValidationByRow = new Map(
    (importValidation?.rows ?? []).map((row) => [row.index, row]),
  );

  return (
    <div className="pb-2">
      <PageTitle
        title="Professor Management"
        subtitle={`${items.length} faculty across ${departments.length || 6} colleges.`}
        action={
          <div className="grid w-full grid-cols-2 gap-2 xl:flex xl:w-auto">
            <GhostButton onClick={() => void downloadTemplate()}>
              <Download size={15} />
              Template
            </GhostButton>
            <GhostButton onClick={() => importFileInput.current?.click()}>
              <FileUp size={15} />
              Import Excel
            </GhostButton>
            <PrimaryButton className="col-span-2" onClick={() => navigate("/professors/new")}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4"><path d="M12 5v14M5 12h14" /></svg>
              Add Professor
            </PrimaryButton>
          </div>
        }
      />
      <input
        ref={importFileInput}
        type="file"
        accept=".xlsx,.xls,.csv"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          void selectProfessorImportFile(file);
        }}
      />
      {importComplete && (
        <p role="status" className="mb-3 rounded-xl border border-green-200 bg-green-50 px-3 py-2 text-[12px] text-green-800">
          {importComplete}
        </p>
      )}
      {(importBusy || importRows.length > 0 || importError) && (
        <Card className="mb-4 space-y-4 overflow-hidden">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-[15px] font-semibold text-[#1d2c22]">
                Excel Import Preview
              </h2>
              <p className="mt-1 text-[12px] text-[#748178]">
                {importRows.length} professor row(s). Passwords are validated but never shown in this preview.
              </p>
            </div>
            <button
              type="button"
              onClick={resetProfessorImport}
              disabled={importBusy}
              aria-label="Close professor import preview"
              className="rounded-lg p-2 text-[#748178] hover:bg-[#f4f7f5] disabled:opacity-50"
            >
              <X size={16} />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <GhostButton onClick={() => void downloadTemplate()}>
              <Download size={14} />
              Download template
            </GhostButton>
            {importValidation && (
              <>
                <Badge tone="green">{importValidation.validCount} valid</Badge>
                <Badge tone={importValidation.invalidCount ? "red" : "gray"}>
                  {importValidation.invalidCount} high-severity error(s)
                </Badge>
                {importWarningCount > 0 && (
                  <Badge tone="amber">
                    {importWarningCount} low-severity warning(s)
                  </Badge>
                )}
              </>
            )}
          </div>

          {importError && (
            <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[12px] text-red-800">
              {importError}
            </p>
          )}

          {importRows.length > 0 && (
            <div className="overflow-auto rounded-xl border border-[#e3eae5]">
              <table className="w-full min-w-[1150px] text-left text-[11px]">
                <thead className="sticky top-0 bg-[#f4f8f5] text-[#5d6c62]">
                  <tr>
                    {[
                      "Result",
                      "Row",
                      "Employee ID",
                      "Professor",
                      "Email",
                      "Username",
                      "Department",
                      "Position",
                      "Validation details",
                    ].map((heading) => (
                      <th key={heading} className="px-3 py-2.5 font-semibold">
                        {heading}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {importRows.map((row, index) => {
                    const validation = importValidationByRow.get(index + 1);
                    const errors = Object.entries(validation?.errors ?? {});
                    const warnings = validation?.warnings ?? [];
                    const name = [row.firstname, row.middlename, row.lastname]
                      .filter(Boolean)
                      .join(" ");
                    return (
                      <tr
                        key={row.rowNumber}
                        className={`border-t border-[#edf1ee] align-top ${
                          errors.length
                            ? "bg-red-50/60"
                            : warnings.length
                              ? "bg-amber-50/60"
                              : ""
                        }`}
                      >
                        <td className="whitespace-nowrap px-3 py-2.5">
                          {validation ? (
                            <Badge tone={errors.length ? "red" : "green"}>
                              {errors.length ? "Error" : "Ready"}
                            </Badge>
                          ) : (
                            <Badge>Checking…</Badge>
                          )}
                        </td>
                        <td className="px-3 py-2.5">{row.rowNumber}</td>
                        <td className="px-3 py-2.5">{row.employee_id || "—"}</td>
                        <td className="px-3 py-2.5">{name || "—"}</td>
                        <td className="px-3 py-2.5">{row.email || "—"}</td>
                        <td className="px-3 py-2.5">{row.username || "—"}</td>
                        <td className="px-3 py-2.5">{row.department || "—"}</td>
                        <td className="px-3 py-2.5">{row.position || "—"}</td>
                        <td className="max-w-80 px-3 py-2.5">
                          {errors.map(([field, messages]) =>
                            messages.map((message, messageIndex) => (
                              <p
                                key={`${field}-${messageIndex}`}
                                className="text-red-800"
                              >
                                High · {field}: {message}
                              </p>
                            )),
                          )}
                          {warnings.map((warning) => (
                            <p key={warning} className="text-amber-800">
                              Low · {warning}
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
          )}

          {importBusy && (
            <p role="status" className="text-[12px] text-[#748178]">
              Validating or importing professor rows…
            </p>
          )}

          {importValidation && importValidation.invalidCount > 0 && (
            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[#e3eae5] bg-[#fafbfa] p-3 text-[12px] text-[#35443a]">
              <input
                type="checkbox"
                checked={importOnlyValid}
                onChange={(event) => setImportOnlyValid(event.target.checked)}
                className="mt-0.5 accent-[#3a7d4e]"
              />
              <span>
                <strong>Import only valid rows</strong> — add{" "}
                {importValidation.validCount} valid row(s) and skip{" "}
                {importValidation.invalidCount} row(s) with high-severity errors.
              </span>
            </label>
          )}

          {importValidation && (
            <div className="flex flex-wrap justify-end gap-2 border-t border-[#edf1ee] pt-3">
              <GhostButton onClick={resetProfessorImport} disabled={importBusy}>
                Cancel
              </GhostButton>
              <PrimaryButton
                onClick={() => void confirmProfessorImport()}
                disabled={
                  importBusy ||
                  importValidation.validCount === 0 ||
                  (importValidation.invalidCount > 0 && !importOnlyValid)
                }
              >
                {importBusy ? "Importing…" : "Confirm Import"}
              </PrimaryButton>
            </div>
          )}
        </Card>
      )}
      {saveError && <p role="alert" className="mb-3 text-[12px] text-red-700">{saveError}</p>}

      <StatGrid className="mb-4">
        {stats.map(([l, v]) => (
          <StatCard key={l} label={l} value={v} />
        ))}
      </StatGrid>

      <Card className="min-w-0 overflow-hidden p-0">
        <TableFilterBar
          primaryLeft={
            <div className="w-full sm:w-auto [&>div]:grid [&>div]:w-full [&>div]:grid-cols-3 [&>div>button]:justify-center [&>div>button]:text-center sm:[&>div]:flex sm:[&>div]:w-fit sm:[&>div]:grid-cols-none">
              <Tabs tabs={tabs} value={tab} onChange={setTab} />
            </div>
          }
          search={{
            value: search,
            onChange: setSearch,
            placeholder: "Search faculty, email, rank...",
          }}
          filters={[
            {
              label: "Department",
              value: department,
              onChange: setDepartment,
              options: [
                { label: "All departments", value: "All departments" },
                ...departments.map((name) => ({ label: name, value: name })),
              ],
            },
            ...(rankOptions.length > 0
              ? [
                  {
                    label: "Rank",
                    value: rankFilter,
                    onChange: setRankFilter,
                    options: [
                      { label: "All ranks", value: "All ranks" },
                      ...rankOptions.map((r) => ({ label: r, value: r })),
                    ],
                  },
                ]
              : []),
            {
              label: "OAuth",
              value: oauthFilter,
              onChange: (v) => setOauthFilter(v as "All" | "Google" | "None"),
              options: [
                { label: "All", value: "All" },
                { label: "Google", value: "Google" },
                { label: "None", value: "None" },
              ],
            },
          ]}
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
            },
            options: [
              { label: "Default Order", value: "default" },
              { label: "Name (A–Z)", value: "name:asc" },
              { label: "Name (Z–A)", value: "name:desc" },
              { label: "Department (A–Z)", value: "dept:asc" },
              { label: "Rank (A–Z)", value: "rank:asc" },
              { label: "Courses (Most)", value: "courses:desc" },
              { label: "Courses (Fewest)", value: "courses:asc" },
              { label: "Status (Active First)", value: "status:asc" },
            ],
          }}
          countText={`${rows.length} of ${items.length}`}
          hasActiveFilters={hasActiveFilters}
          onReset={resetFilters}
        />

        <DataTable<Row>
          rows={rows}
          getKey={(p) => p.id ?? p.email}
          primaryHeader="Name"
          columns={columns}
          sortBy={sortBy}
          sortDir={sortDir}
          onSort={handleSort}
          emptyText="No faculty found matching your criteria."
          onRowClick={(p) => { setSelected(p); setModalMode("view"); }}
          rowLabel={(p) => `View details for ${p.name}`}
          menuLabel={(p) => `Actions for ${p.name}`}
          mobileMeta={(p) => <StatusDot active={p.active} />}
          renderPrimary={(p, i) => (
            <>
              <Avatar initials={p.name.split(" ").slice(-1)[0].slice(0, 2).toUpperCase()} color={initialsColor(i)} />
              {/* Desktop shows the email; mobile shows rank • department so the row stays brief */}
              <div className="min-w-0">
                <p className="truncate text-[13.5px] font-medium" style={{ color: "#111c14" }}>{p.name}</p>
                <p className="hidden truncate text-[11.5px] lg:block" style={{ color: "#8fa394" }}>{p.email}</p>
                <p className="truncate text-[11.5px] lg:hidden" style={{ color: "#8fa394" }}>{p.rank} • {p.dept}</p>
              </div>
            </>
          )}
          getMenu={(p) => [
            { label: "View details", onClick: () => { setSelected(p); setModalMode("view"); } },
            { label: "Edit professor", onClick: () => { setSelected(p); setModalMode("edit"); } },
            { label: p.active ? "Deactivate" : "Reactivate", onClick: () => setPendingToggle(p) },
            { label: "Delete", danger: true, onClick: () => setPendingDelete(p) },
          ]}
        />
      </Card>

      {/* Unified Profile Details & Edit Modal */}
      <ProfileDetailsModal
        isOpen={Boolean(selected)}
        onClose={() => setSelected(null)}
        heading="Professor ID"
        initialMode={modalMode}
        data={getProfessorModalData(selected)}
        departmentOptions={modalDepartments}
        roleOrRankOptions={modalRanksList}
        roleOrRankLabel="Rank"
        statusOptions={[
          { label: "Active", value: "Active" },
          { label: "Deactivated", value: "Deactivated" },
        ]}
        onSave={handleSaveProfessor}
      />

      <Modal isOpen={Boolean(pendingToggle)} onClose={() => setPendingToggle(null)} title={pendingToggle?.active ? "Deactivate professor?" : "Reactivate professor?"} actions={<><GhostButton onClick={() => setPendingToggle(null)}>Cancel</GhostButton><PrimaryButton onClick={() => pendingToggle && void toggle(pendingToggle)}>{pendingToggle?.active ? "Deactivate" : "Reactivate"}</PrimaryButton></>}>
        {pendingToggle && <>Are you sure you want to {pendingToggle.active ? "deactivate" : "reactivate"} {pendingToggle.name}?</>}
      </Modal>
      <Modal isOpen={Boolean(pendingDelete)} onClose={() => setPendingDelete(null)} title="Delete professor?" actions={<><GhostButton onClick={() => setPendingDelete(null)}>Cancel</GhostButton><PrimaryButton onClick={() => pendingDelete && void deleteProfessor(pendingDelete)}>Delete</PrimaryButton></>}>
        {pendingDelete && <>Are you sure you want to permanently delete {pendingDelete.name}? This action cannot be undone.</>}
      </Modal>
    </div>
  );
}