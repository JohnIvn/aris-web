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
import ProfileDetailsModal, {
  ProfileModalData,
} from "@/components/ProfileDetailsModal";
import { useResource } from "@/hooks/useResource";
import { apiClient } from "@/services/apiClient";
import { saveResource } from "@/services/dataSource";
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
  Modal,
  usePagination,
  TablePagination,
} from "@/components/ui";
import {
  downloadStaffTemplate,
  parseStaffFile,
  type StaffImportRow,
  type StaffImportValidation,
} from "./staffWorkbook";

// Staff IDs are prefixed by role: CHK (Checker), SEC (Secretary), HR (HR), ACC (Accounting)
type StaffMember = {
  id?: string;
  employee_id?: string;
  name?: string;
  firstname?: string;
  middlename?: string | null;
  lastname?: string;
  email: string;
  role?: string;
  position?: string | null;
  dept?: string;
  department?: string | null;
  status?: "Active" | "On Leave";
  is_banned?: boolean;
  phone?: string | null;
  address?: string | null;
};

const demoStaff: StaffMember[] = [
  {
    name: "James Reyes",
    email: "j.reyes@aris.edu.ph",
    id: "CHK-0142",
    role: "Checker",
    dept: "Attendance",
    status: "Active" as const,
  },
  {
    name: "Marco Dela Cruz",
    email: "m.delacruz@aris.edu.ph",
    id: "CHK-0143",
    role: "Checker",
    dept: "Attendance",
    status: "Active" as const,
  },
  {
    name: "Ben Salvador",
    email: "b.salvador@aris.edu.ph",
    id: "CHK-0144",
    role: "Checker",
    dept: "Records Review",
    status: "Active" as const,
  },
  {
    name: "Carla Ramos",
    email: "c.ramos@aris.edu.ph",
    id: "SEC-0071",
    role: "Secretary",
    dept: "Dean's Office",
    status: "Active" as const,
  },
  {
    name: "Liza Fernandez",
    email: "l.fernandez@aris.edu.ph",
    id: "SEC-0072",
    role: "Secretary",
    dept: "Registrar",
    status: "On Leave" as const,
  },
  {
    name: "Ana Bautista",
    email: "a.bautista@aris.edu.ph",
    id: "HR-0035",
    role: "HR",
    dept: "Human Resources",
    status: "Active" as const,
  },
  {
    name: "Rina Torres",
    email: "r.torres@aris.edu.ph",
    id: "HR-0036",
    role: "HR",
    dept: "Recruitment",
    status: "Active" as const,
  },
  {
    name: "Paolo Garcia",
    email: "p.garcia@aris.edu.ph",
    id: "ACC-0028",
    role: "Accounting",
    dept: "Finance",
    status: "Active" as const,
  },
  {
    name: "Nina Villanueva",
    email: "n.villanueva@aris.edu.ph",
    id: "ACC-0029",
    role: "Accounting",
    dept: "Payroll",
    status: "Active" as const,
  },
];

const staffStatusTone = { Active: "green", "On Leave": "amber" } as const;
const statusDotColor = { Active: "#3a7d4e", "On Leave": "#d99a2b" } as const;
const roleColor: Record<string, string> = {
  Checker: "#3a7d4e",
  Secretary: "#3f8ecc",
  HR: "#8a63c4",
  Accounting: "#d99a2b",
};

function staffImportValidationFrom(
  value: unknown,
): StaffImportValidation | null {
  if (!value || typeof value !== "object") return null;
  const validation = value as Partial<StaffImportValidation>;
  if (
    !Array.isArray(validation.rows) ||
    typeof validation.validCount !== "number" ||
    typeof validation.invalidCount !== "number"
  ) {
    return null;
  }
  return validation as StaffImportValidation;
}

function staffImportErrorMessage(error: unknown): string {
  if (error && typeof error === "object" && "response" in error) {
    const response = error.response;
    if (response && typeof response === "object" && "data" in response) {
      const data = response.data;
      if (data && typeof data === "object" && "message" in data) {
        const message = data.message;
        if (typeof message === "string") return message;
        if (
          Array.isArray(message) &&
          message.every((item) => typeof item === "string")
        ) {
          return message.join("; ");
        }
      }
    }
  }
  return error instanceof Error ? error.message : "The staff import failed.";
}

function staffImportValidationFromError(
  error: unknown,
): StaffImportValidation | null {
  if (!error || typeof error !== "object" || !("response" in error))
    return null;
  const response = error.response;
  if (!response || typeof response !== "object" || !("data" in response)) {
    return null;
  }
  const data = response.data;
  if (!data || typeof data !== "object" || !("validation" in data)) {
    return null;
  }
  return staffImportValidationFrom(data.validation);
}

/* ------------------------------------------------------------------ */
/* Row action menu (portal, so it never gets clipped by the table)     */
/* ------------------------------------------------------------------ */

type MenuItem = { label: string; onClick: () => void; danger?: boolean };

function RowMenu({ label, items }: { label: string; items: MenuItem[] }) {
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{
    top?: number;
    bottom?: number;
    right: number;
  } | null>(null);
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
    const openUp =
      rect.bottom + menuHeight + 8 > window.innerHeight &&
      rect.top > menuHeight + 8;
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
            style={{
              borderColor: "#e2e8e4",
              top: pos.top,
              bottom: pos.bottom,
              right: pos.right,
            }}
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
                  item.danger
                    ? "text-red-700 hover:bg-[#fbecec]"
                    : "text-[#111c14] hover:bg-[#f4f6f5]"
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
      <div
        className="w-full min-w-0 max-w-full px-4 py-12 text-center text-[13px]"
        style={{ color: "#8fa394" }}
      >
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
                <th className="w-full whitespace-nowrap py-2.5 pl-5 pr-4 font-semibold">
                  {primaryHeader}
                </th>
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
                  <th
                    key={c.header}
                    className="whitespace-nowrap px-4 py-2.5 font-semibold"
                  >
                    {c.header}
                  </th>
                ),
              )}
              <th className="whitespace-nowrap py-2.5 pl-4 pr-5 text-right font-semibold">
                Action
              </th>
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
                  <td
                    key={c.header}
                    className="px-4 py-3 align-middle text-[13px]"
                    style={{ color: "#3d4a41" }}
                  >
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
            <div className="flex min-w-0 flex-1 items-center gap-3">
              {renderPrimary(row, pageStart + i)}
            </div>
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

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export default function Staff() {
  const navigate = useNavigate();
  const [tab, setTab] = useState("All");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All statuses");
  const [deptFilter, setDeptFilter] = useState("All departments");
  const [sortBy, setSortBy] = useState<"default" | "name" | "role" | "dept" | "email" | "status">("default");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [selected, setSelected] = useState<StaffMember | null>(null);
  const [modalMode, setModalMode] = useState<"view" | "edit">("view");
  const [pendingStatus, setPendingStatus] = useState<StaffMember | null>(null);
  const [pendingDelete, setPendingDelete] = useState<StaffMember | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [importRows, setImportRows] = useState<StaffImportRow[]>([]);
  const [importValidation, setImportValidation] =
    useState<StaffImportValidation | null>(null);
  const [importOnlyValid, setImportOnlyValid] = useState(false);
  const [importBusy, setImportBusy] = useState(false);
  const [importError, setImportError] = useState("");
  const [importComplete, setImportComplete] = useState("");
  const importFileInput = useRef<HTMLInputElement>(null);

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

  useEffect(() => {
    updateTabsEdge();
    window.addEventListener("resize", updateTabsEdge);
    return () => window.removeEventListener("resize", updateTabsEdge);
    
  }, [tab]);

  const {
    data: resourceStaff,
    setData: setResourceStaff,
    reload: reloadStaff,
  } = useResource<StaffMember[]>("/staff", demoStaff);
  const { data: deptResources } = useResource<{ id: string; name: string }[]>(
    "/curriculum/departments?active=true",
    [],
  );

  const staff = resourceStaff.map((person) => ({
    ...person,
    id: person.id ?? person.employee_id ?? "",
    name:
      person.name ??
      ([person.firstname, person.middlename, person.lastname]
        .filter(Boolean)
        .join(" ") ||
        "Unknown staff member"),
    role: person.role ?? person.position ?? "Staff",
    dept: person.dept ?? person.department ?? "Unassigned",
    status: person.status ?? (person.is_banned ? "On Leave" : "Active"),
    phone: person.phone ?? null,
    address: person.address ?? null,
  }));
  const setStaff = (nextStaff: StaffMember[]) => setResourceStaff(nextStaff);
  const tabs = ["All", "Checker", "Secretary", "HR", "Accounting"];

  const loadedDeptNames =
    Array.isArray(deptResources) && deptResources.length > 0
      ? deptResources.map((d) => d.name)
      : [
          "Engineering",
          "Computer Science",
          "Business",
          "Sciences",
          "Arts & Humanities",
          "Human Resources",
          "Finance",
          "Payroll",
          "Registrar",
          "Dean's Office",
          "Attendance",
        ];
  const departments = [...new Set(loadedDeptNames)].filter(Boolean);
  const modalDepartments =
    selected?.dept &&
    selected.dept !== "Unassigned" &&
    !departments.includes(selected.dept)
      ? [selected.dept, ...departments]
      : departments;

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
      setSortDir("asc");
    }
  };

  const hasActiveFilters =
    tab !== "All" ||
    statusFilter !== "All statuses" ||
    deptFilter !== "All departments" ||
    sortBy !== "default" ||
    search.trim().length > 0;

  const resetFilters = () => {
    setTab("All");
    setStatusFilter("All statuses");
    setDeptFilter("All departments");
    setSortBy("default");
    setSortDir("asc");
    setSearch("");
  };

  const rows = useMemo(() => {
    const filtered = staff.filter((person) => {
      const matchesRole = tab === "All" || person.role === tab;
      const matchesStatus =
        statusFilter === "All statuses" || person.status === statusFilter;
      const matchesDept =
        deptFilter === "All departments" || person.dept === deptFilter;
      const matchesSearch =
        `${person.name} ${person.email} ${person.id} ${person.role} ${person.dept}`
          .toLowerCase()
          .includes(search.toLowerCase());
      return matchesRole && matchesStatus && matchesDept && matchesSearch;
    });

    if (sortBy === "default") return filtered;
    const dir = sortDir === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      switch (sortBy) {
        case "name":
          return dir * a.name.localeCompare(b.name);
        case "role":
          return dir * a.role.localeCompare(b.role);
        case "dept":
          return dir * (a.dept || "").localeCompare(b.dept || "");
        case "email":
          return dir * a.email.localeCompare(b.email);
        case "status":
          return dir * a.status.localeCompare(b.status);
        default:
          return 0;
      }
    });
  }, [staff, tab, statusFilter, deptFilter, search, sortBy, sortDir]);

  const getStaffModalData = (
    s: StaffMember | null,
  ): ProfileModalData | null => {
    if (!s) return null;
    let fn = s.firstname ?? "";
    let mn = s.middlename ?? "";
    let ln = s.lastname ?? "";
    if (!fn && !ln && s.name) {
      const parts = s.name.trim().split(/\s+/);
      fn = parts[0] || "";
      ln = parts.length > 1 ? parts[parts.length - 1] : "";
      mn = parts.length > 2 ? parts.slice(1, -1).join(" ") : "";
    }
    return {
      id: s.id,
      firstname: fn,
      middlename: mn,
      lastname: ln,
      email: s.email,
      department: s.dept ?? s.department ?? "",
      roleOrRank: s.role ?? s.position ?? "Checker",
      status: s.status ?? "Active",
      phone: s.phone || "",
      address: s.address || "",
    };
  };

  const handleSaveStaff = async (updatedData: ProfileModalData) => {
    if (!selected?.id)
      throw new Error("This staff member does not have a server ID.");
    const isActive = updatedData.status === "Active";
    const updated = await saveResource<StaffMember>(
      `/staff/${selected.id}`,
      {
        firstname: updatedData.firstname.trim(),
        middlename: updatedData.middlename?.trim() || null,
        lastname: updatedData.lastname.trim(),
        email: updatedData.email.trim().toLowerCase(),
        position: updatedData.roleOrRank?.trim() || null,
        department: updatedData.department?.trim() || null,
        phone: updatedData.phone?.trim() || null,
        address: updatedData.address?.trim() || null,
        active: isActive,
        password: updatedData.password?.trim() || undefined,
      },
      "PATCH",
    );

    const updatedFullName = [
      updatedData.firstname.trim(),
      updatedData.middlename?.trim(),
      updatedData.lastname.trim(),
    ]
      .filter(Boolean)
      .join(" ");

    const updatedStaff: StaffMember = {
      ...selected,
      ...updated,
      firstname: updatedData.firstname.trim(),
      middlename: updatedData.middlename?.trim() || null,
      lastname: updatedData.lastname.trim(),
      name: updatedFullName || selected.name,
      email: updatedData.email.trim().toLowerCase(),
      role: updatedData.roleOrRank,
      position: updatedData.roleOrRank,
      dept: updatedData.department?.trim() || "Unassigned",
      department: updatedData.department?.trim() || null,
      status: updatedData.status as "Active" | "On Leave",
      phone: updatedData.phone?.trim() || null,
      address: updatedData.address?.trim() || null,
      is_banned: !isActive,
    };

    setStaff(
      staff.map((item) => (item.id === selected.id ? updatedStaff : item)),
    );
    setSelected(updatedStaff);
  };

  const updateStatus = async (person: StaffMember) => {
    const updated = staff.map((item) =>
      item.id === person.id
        ? {
            ...item,
            status:
              item.status === "Active"
                ? ("On Leave" as const)
                : ("Active" as const),
          }
        : item,
    );
    setStaff(updated);
    setPendingStatus(null);
    try {
      if (!person.id)
        throw new Error("This staff member does not have a server ID.");
      await saveResource<void>(
        `/staff/${person.id}/status`,
        { active: person.status !== "Active" },
        "PATCH",
      );
      setSaveError(null);
    } catch (reason) {
      setSaveError(
        reason instanceof Error
          ? reason.message
          : "Unable to update staff status.",
      );
    }
  };

  const deleteStaff = async (person: StaffMember) => {
    setPendingDelete(null);
    try {
      if (!person.id)
        throw new Error("This staff member does not have a server ID.");
      await saveResource<void>(`/staff/${person.id}`, undefined, "DELETE");
      setStaff(staff.filter((item) => item.id !== person.id));
      setSaveError(null);
    } catch (reason) {
      setSaveError(
        reason instanceof Error
          ? reason.message
          : "Unable to delete staff member.",
      );
    }
  };

  const resetStaffImport = () => {
    setImportRows([]);
    setImportValidation(null);
    setImportOnlyValid(false);
    setImportError("");
    setImportComplete("");
    if (importFileInput.current) importFileInput.current.value = "";
  };

  const selectStaffImportFile = async (file?: File) => {
    if (!file) return;
    setImportError("");
    setImportComplete("");
    setImportBusy(true);
    try {
      const parsed = await parseStaffFile(file);
      setImportRows(parsed);
      const response = await apiClient.post<StaffImportValidation>(
        "/staff/validate-import",
        { rows: parsed },
      );
      const validation = staffImportValidationFrom(response.data);
      if (!validation) {
        throw new Error(
          "Unexpected staff validation response; expected a rows array.",
        );
      }
      setImportValidation(validation);
    } catch (error) {
      setImportError(staffImportErrorMessage(error));
      setImportRows([]);
      setImportValidation(null);
    } finally {
      setImportBusy(false);
    }
  };

  const confirmStaffImport = async () => {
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
        `${warningCount} low-severity warning(s) were found. Continue importing ${importOnlyValid ? "only valid" : "all valid"} staff rows?`,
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
        "/staff/import",
        { rows: importRows, import_only_valid: importOnlyValid },
        { timeout: 60_000 },
      );
      setImportRows([]);
      setImportValidation(null);
      setImportOnlyValid(false);
      setImportComplete(
        `Added ${response.data.inserted} staff account(s); skipped ${response.data.skipped} row(s) with high-severity errors.`,
      );
      reloadStaff();
    } catch (error) {
      const validation = staffImportValidationFromError(error);
      if (validation) setImportValidation(validation);
      setImportError(staffImportErrorMessage(error));
    } finally {
      setImportBusy(false);
    }
  };

  const downloadTemplate = async () => {
    try {
      await downloadStaffTemplate();
    } catch (error) {
      setImportError(staffImportErrorMessage(error));
    }
  };

  const counts = {
    Checker: staff.filter((s) => s.role === "Checker").length,
    Secretary: staff.filter((s) => s.role === "Secretary").length,
    HR: staff.filter((s) => s.role === "HR").length,
    Accounting: staff.filter((s) => s.role === "Accounting").length,
  };

  type Row = (typeof staff)[number];

  const columns: (TableColumn<Row> & { sortKey?: string })[] = [
    {
      header: "Role",
      sortKey: "role",
      cell: (s) => (
        <span className="flex items-center gap-2">
          <span
            className="h-1.5 w-1.5 rounded-full"
            style={{ background: roleColor[s.role] ?? "#b6c3ba" }}
          />
          {s.role}
        </span>
      ),
    },
    { header: "Department", sortKey: "dept", maxWidth: 220, minWidth: 140, cell: (s) => s.dept },
    {
      header: "Contact",
      sortKey: "email",
      maxWidth: 280,
      minWidth: 180,
      cell: (s) => (
        <div className="text-[12.5px]" style={{ color: "#5a6b5e" }}>
          {s.email}
          {s.phone && <span className="ml-2">• {s.phone}</span>}
        </div>
      ),
    },
    {
      header: "Status",
      sortKey: "status",
      cell: (s) => (
        <Badge tone={staffStatusTone[s.status]} dot>
          {s.status}
        </Badge>
      ),
    },
  ];
  const importWarningCount =
    importValidation?.rows.reduce(
      (count, row) => count + row.warnings.length,
      0,
    ) ?? 0;
  const importValidationByRow = new Map(
    (importValidation?.rows ?? []).map((row) => [row.index, row]),
  );

  return (
    <div className="pb-2">
      <PageTitle
        title="Staff Management"
        subtitle="Support staff by role — checkers, secretaries, HR, and accounting."
        action={
          <div className="grid w-full grid-cols-2 gap-2 xl:flex xl:w-auto">
            <GhostButton className="w-full justify-center sm:w-auto" onClick={() => void downloadTemplate()}>
              <Download size={15} />
              Template
            </GhostButton>
            <GhostButton className="w-full justify-center sm:w-auto" onClick={() => importFileInput.current?.click()}>
              <FileUp size={15} />
              Import Excel
            </GhostButton>
            <PrimaryButton className="col-span-2 w-full justify-center sm:w-auto" onClick={() => navigate("/staff/new")}>
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                className="w-4 h-4"
              >
                <path d="M12 5v14M5 12h14" />
              </svg>
              Add Staff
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
          void selectStaffImportFile(file);
        }}
      />
      {importComplete && (
        <p
          role="status"
          className="mb-3 rounded-xl border border-green-200 bg-green-50 px-3 py-2 text-[12px] text-green-800"
        >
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
                {importRows.length} staff row(s). Passwords are validated but
                never shown in this preview.
              </p>
            </div>
            <button
              type="button"
              onClick={resetStaffImport}
              disabled={importBusy}
              aria-label="Close staff import preview"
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
            <p
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[12px] text-red-800"
            >
              {importError}
            </p>
          )}

          {importRows.length > 0 && (
            <div className="overflow-auto rounded-xl border border-[#e3eae5]">
              <table className="w-full min-w-[1050px] text-left text-[11px]">
                <thead className="sticky top-0 bg-[#f4f8f5] text-[#5d6c62]">
                  <tr>
                    {[
                      "Result",
                      "Row",
                      "Employee ID",
                      "Staff member",
                      "Email",
                      "Username",
                      "Role",
                      "Department",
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
                        <td className="px-3 py-2.5">
                          {row.employee_id || "—"}
                        </td>
                        <td className="px-3 py-2.5">{name || "—"}</td>
                        <td className="px-3 py-2.5">{row.email || "—"}</td>
                        <td className="px-3 py-2.5">{row.username || "—"}</td>
                        <td className="px-3 py-2.5">{row.position || "—"}</td>
                        <td className="px-3 py-2.5">{row.department || "—"}</td>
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
              Validating or importing staff rows…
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
                {importValidation.invalidCount} row(s) with high-severity
                errors.
              </span>
            </label>
          )}

          {importValidation && (
            <div className="flex flex-wrap justify-end gap-2 border-t border-[#edf1ee] pt-3">
              <GhostButton onClick={resetStaffImport} disabled={importBusy}>
                Cancel
              </GhostButton>
              <PrimaryButton
                onClick={() => void confirmStaffImport()}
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
      {saveError && (
        <p role="alert" className="mb-3 text-[12px] text-red-700">
          {saveError}
        </p>
      )}
      <StatGrid
        columns={2}
        className="mb-4 grid-cols-2 sm:grid-cols-4 lg:!grid-cols-5"
      >
        <StatCard label="Total Staff" value={staff.length} />

        {(["Checker", "Secretary", "HR", "Accounting"] as const).map((r) => (
          <StatCard
            key={r}
            className={
              r === "Accounting"
                ? "col-span-2 w-[48%] sm:col-span-1 sm:w-full mx-auto"
                : ""
            }
            label={
              <span className="flex items-center gap-1.5">
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ background: roleColor[r] }}
                />
                {r}
              </span>
            }
            value={counts[r]}
          />
        ))}
      </StatGrid>

      <Card className="min-w-0 overflow-hidden p-0">
        <TableFilterBar
          primaryLeft={
            <div className="relative min-w-0 max-w-full">
              <div
                ref={tabsScrollRef}
                onScroll={updateTabsEdge}
                className="min-w-0 overflow-x-auto [&_button]:flex-shrink-0 [&_button]:whitespace-nowrap"
              >
                <Tabs tabs={tabs} value={tab} onChange={setTab} />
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
          search={{
            value: search,
            onChange: setSearch,
            placeholder: "Search staff, email, or ID...",
          }}
          filters={[
            {
              label: "Status",
              value: statusFilter,
              onChange: setStatusFilter,
              options: ["All statuses", "Active", "On Leave"].map((status) => ({
                label: status,
                value: status,
              })),
            },
            {
              label: "Department",
              value: deptFilter,
              onChange: setDeptFilter,
              options: [
                { label: "All departments", value: "All departments" },
                ...departments.map((d) => ({ label: d, value: d })),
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
              { label: "Role (A–Z)", value: "role:asc" },
              { label: "Department (A–Z)", value: "dept:asc" },
              { label: "Status (A–Z)", value: "status:asc" },
            ],
          }}
          countText={`${rows.length} of ${staff.length}`}
          hasActiveFilters={hasActiveFilters}
          onReset={resetFilters}
        />

        <DataTable<Row>
          rows={rows}
          getKey={(s) => s.id || s.email}
          primaryHeader="Name"
          columns={columns}
          sortBy={sortBy}
          sortDir={sortDir}
          onSort={handleSort}
          emptyText="No staff found matching your criteria."
          onRowClick={(s) => {
            setSelected(s);
            setModalMode("view");
          }}
          rowLabel={(s) => `View details for ${s.name}`}
          menuLabel={(s) => `Actions for ${s.name}`}
          mobileMeta={(s) => (
            <span
              className="inline-block h-2 w-2 rounded-full"
              style={{ background: statusDotColor[s.status] }}
              aria-label={s.status}
            />
          )}
          renderPrimary={(s) => (
            <>
              <Avatar
                initials={s.name
                  .split(" ")
                  .map((w) => w[0])
                  .join("")
                  .slice(0, 2)
                  .toUpperCase()}
                color={roleColor[s.role] ?? "#8fa394"}
              />
              <div className="min-w-0">
                <p
                  className="truncate text-[13.5px] font-medium"
                  style={{ color: "#111c14" }}
                >
                  {s.name}
                </p>
                <p
                  className="truncate text-[11.5px]"
                  style={{ color: "#8fa394" }}
                >
                  {s.email}
                </p>
              </div>
            </>
          )}
          getMenu={(s) => [
            {
              label: "View details",
              onClick: () => {
                setSelected(s);
                setModalMode("view");
              },
            },
            {
              label: "Edit staff",
              onClick: () => {
                setSelected(s);
                setModalMode("edit");
              },
            },
            {
              label: s.status === "Active" ? "Set on leave" : "Reactivate",
              onClick: () => setPendingStatus(s),
            },
            {
              label: "Delete",
              danger: true,
              onClick: () => setPendingDelete(s),
            },
          ]}
        />
      </Card>

      {/* Unified Profile Details & Edit Modal */}
      <ProfileDetailsModal
        isOpen={Boolean(selected)}
        onClose={() => setSelected(null)}
        heading="Staff ID"
        initialMode={modalMode}
        data={getStaffModalData(selected)}
        departmentOptions={modalDepartments}
        roleOrRankOptions={["Checker", "Secretary", "HR", "Accounting"]}
        roleOrRankLabel="Role"
        statusOptions={[
          { label: "Active", value: "Active" },
          { label: "On Leave", value: "On Leave" },
        ]}
        onSave={handleSaveStaff}
      />

      <Modal
        isOpen={Boolean(pendingStatus)}
        onClose={() => setPendingStatus(null)}
        title={
          pendingStatus?.status === "Active"
            ? "Set staff member on leave?"
            : "Reactivate staff member?"
        }
        actions={
          <>
            <GhostButton onClick={() => setPendingStatus(null)}>
              Cancel
            </GhostButton>
            <PrimaryButton
              onClick={() => pendingStatus && void updateStatus(pendingStatus)}
            >
              {pendingStatus?.status === "Active"
                ? "Set on leave"
                : "Reactivate"}
            </PrimaryButton>
          </>
        }
      >
        {pendingStatus && <>Confirm status change for {pendingStatus.name}?</>}
      </Modal>
      <Modal
        isOpen={Boolean(pendingDelete)}
        onClose={() => setPendingDelete(null)}
        title="Delete staff member?"
        actions={
          <>
            <GhostButton onClick={() => setPendingDelete(null)}>
              Cancel
            </GhostButton>
            <PrimaryButton
              onClick={() => pendingDelete && void deleteStaff(pendingDelete)}
            >
              Delete
            </PrimaryButton>
          </>
        }
      >
        {pendingDelete && (
          <>
            Are you sure you want to permanently delete {pendingDelete.name}?
            This action cannot be undone.
          </>
        )}
      </Modal>
    </div>
  );
}