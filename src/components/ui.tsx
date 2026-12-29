import { useEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, X } from "lucide-react";
import { BRAND } from "@/config/navigation";
import PdfViewer from "@/components/PdfViewer";
import { buildArPreviewFromRecord } from "@/services/arPreviewBuilder";
import {
  base64ToBytes,
  convertDocxPreview,
  fetchMainReportFormat,
  triggerDocxDownload,
} from "@/services/reportFormatService";

export function Card({
  children,
  className = "",
  style,
  onClick,
}: {
  children: ReactNode;
  className?: string;
  style?: React.CSSProperties;
  onClick?: React.MouseEventHandler<HTMLDivElement>;
}) {
  return (
    <div
      className={`rounded-3xl bg-white p-5 ${className}`}
      style={{ boxShadow: "0 1px 2px rgba(16,32,20,0.05)", ...style }}
      onClick={onClick}
    >
      {children}
    </div>
  );
}


export function StatCard({
  label,
  value,
  valueColor = "#111c14",
  detail,
  badge,
  footer,
  hideDetailOnMobile = false,
  className = "",
}: {
  label: ReactNode;
  value: ReactNode;
  valueColor?: string;
  detail?: ReactNode;
  badge?: ReactNode;
  footer?: ReactNode;
  hideDetailOnMobile?: boolean;
  className?: string;
}) {
  return (
    <Card className={`p-4 min-w-0 ${className}`}>
      <p
        className="text-[12px] leading-snug break-words"
        style={{ color: "#8fa394" }}
      >
        {label}
      </p>

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mt-2">
        <p
          className="text-[24px] font-bold tracking-tight tabular-nums break-words"
          style={{ color: valueColor }}
        >
          {value}
        </p>

        {badge && (
          <div className="self-start sm:self-auto shrink-0">
            {badge}
          </div>
        )}
      </div>

      {detail && (
        <div
          className={`${hideDetailOnMobile ? "hidden sm:block" : ""} mt-2 text-[11.5px] break-words`}
          style={{ color: "#8fa394" }}
        >
          {detail}
        </div>
      )}

      {footer}
    </Card>
  );
}


export function StatGrid({
  children,
  columns = 4,
  className = "",
}: {
  children: ReactNode;
  columns?: 2 | 3 | 4 | 5;
  className?: string;
}) {
  const columnClass = {
    2: "grid-cols-2 sm:grid-cols-2",
    3: "grid-cols-2 sm:grid-cols-2 lg:grid-cols-3",
    4: "grid-cols-2 sm:grid-cols-2 lg:grid-cols-4",
    5: "grid-cols-2 sm:grid-cols-2 lg:grid-cols-5",
  }[columns];

  return (
    <div className={`grid ${columnClass} ${className} gap-3`}>
      {children}
    </div>
  );
}



export function CardHeader({
  title,
  titleColor = "#6B7A6F",
  description,
  action,
  className = "",
}: {
  title: string;
  titleColor: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={`flex items-start justify-between gap-3 ${className}`}>
      <div className="min-w-0">
        <h2 className="text-[13px] font-medium" style={{ color: titleColor  }}>{title}</h2>
        {description && <p className="text-[12px] mt-0.5" style={{ color: "#8fa394" }}>{description}</p>}
      </div>
      {action}
    </div>
  );
}

const toneMap: Record<string, { bg: string; c: string }> = {
  green: { bg: "#eaf4ee", c: "#2f7043" },
  amber: { bg: "#fbf1de", c: "#996515" },
  red: { bg: "#fbecec", c: "#c0392b" },
  blue: { bg: "#e7f1fa", c: "#2b6ca3" },
  gray: { bg: "#f0f2f0", c: "#5a6b5e" },
};

export function Badge({
  children,
  tone = "gray",
  dot = false,
}: {
  children: ReactNode;
  tone?: keyof typeof toneMap;
  dot?: boolean;
}) {
  const t = toneMap[tone];
  return (
    <span
      className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold px-2 py-0.5 rounded-full"
      style={{ background: t.bg, color: t.c }}
    >
      {dot && (
        <span
          className="w-1.5 h-1.5 rounded-full"
          style={{ background: t.c }}
        />
      )}
      {children}
    </span>
  );
}

export function Avatar({
  initials,
  color = BRAND,
  size = 36,
}: {
  initials: string;
  color?: string;
  size?: number;
}) {
  return (
    <div
      className="rounded-full flex items-center justify-center font-semibold flex-shrink-0"
      style={{
        width: size,
        height: size,
        background: color + "22",
        color,
        fontSize: size * 0.32,
      }}
    >
      {initials}
    </div>
  );
}

export function PageTitle({
  title,
  subtitle,
  action,
  pageTitle
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  pageTitle?: string;
}) {
  // Automatically update browser tab title
  useEffect(() => {
    document.title = `${pageTitle || title} - ARIS`;
  }, [title, pageTitle]);

  return (
    <div className="mb-4 flex min-w-0 flex-col gap-3 2xl:flex-row 2xl:items-end 2xl:justify-between">
      <div>
        <h1
          className="text-[22px] font-bold tracking-tight"
          style={{ color: "#111c14" }}
        >
          {title}
        </h1>

        {subtitle && (
          <p
            className="text-[13.5px] mt-0.5"
            style={{ color: "#8fa394" }}
          >
            {subtitle}
          </p>
        )}
      </div>

      {action && (
        <div className="flex justify-end w-full min-w-0 flex-wrap items-center gap-2 2xl:w-auto">
          {action}
        </div>
      )}
    </div>
  );
}

export function PrimaryButton({
  children,
  onClick,
  disabled = false,
  type = "button",
  className = "",
  mobileFullWidth = false,
}: {
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  type?: "button" | "submit" | "reset";
  className?: string;
  mobileFullWidth?: boolean;
}) {
  return (
    <button
      type={type}
      disabled={disabled}
      onClick={disabled ? undefined : onClick}
      className={`flex h-11 w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl px-4 text-[13px] font-semibold text-white transition-all cursor-pointer sm:h-9 xl:w-auto ${
        mobileFullWidth ? "col-span-2 xl:col-span-1" : ""
      } ${className} ${
        disabled
          ? "opacity-50 cursor-not-allowed"
          : "active:scale-[0.99] hover:opacity-95"
      }`}
      style={{ background: BRAND }}
    >
      {children}
    </button>
  );
}

export function GhostButton({
  children,
  onClick,
  disabled = false,
  type = "button",
  className = "",
  mobileFullWidth = false,
}: {
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  type?: "button" | "submit" | "reset";
  className?: string;
  mobileFullWidth?: boolean;
}) {
  return (
    <button
      type={type}
      disabled={disabled}
      onClick={disabled ? undefined : onClick}
      className={`flex h-11 w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl border bg-white px-3.5 text-[13px] font-medium transition-colors cursor-pointer sm:h-9 xl:w-auto ${
        mobileFullWidth ? "col-span-2 xl:col-span-1" : ""
      } ${className} ${
        disabled
          ? "opacity-50 cursor-not-allowed"
          : "hover:bg-[#f7f9f8]"
      }`}
      style={{ borderColor: "#e2e8e4", color: "#3d4a41" }}
    >
      {children}
    </button>
  );
}

export function SearchInput({
  placeholder = "Search",
  value,
  onChange,
  className = "w-44",
}: {
  placeholder?: string;
  /** Provide to control the field from the parent; omit for internal state. */
  value?: string;
  onChange?: (v: string) => void;
  className?: string;
}) {
  const [internal, setInternal] = useState("");
  const v = value ?? internal;
  const update = (next: string) => {
    setInternal(next);
    onChange?.(next);
  };
  return (
    <div
      className="flex h-11 w-full min-w-0 items-center gap-2 rounded-xl border bg-white px-3 sm:h-9 lg:w-auto"
      style={{ borderColor: "#e2e8e4" }}
    >
      <svg
        viewBox="0 0 16 16"
        fill="none"
        stroke="#8fa394"
        strokeWidth="1.6"
        className="w-4 h-4 flex-shrink-0"
      >
        <circle cx="7" cy="7" r="4.5" />
        <path d="M10.5 10.5l3 3" />
      </svg>
      <input
        value={v}
        onChange={(e) => update(e.target.value)}
        placeholder={placeholder}
        className={`min-w-0 flex-1 bg-transparent text-[13px] outline-none ${className}`}
        style={{ color: "#111c14" }}
      />
    </div>
  );
}

export function Toggle({
  on,
  onChange,
}: {
  on: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      onClick={() => onChange(!on)}
      className="w-10 h-6 rounded-full p-0.5 transition-colors flex-shrink-0"
      style={{ background: on ? BRAND : "#d6ded8" }}
      role="switch"
      aria-checked={on}
    >
      <span
        className="block w-5 h-5 rounded-full bg-white transition-transform"
        style={{
          transform: on ? "translateX(16px)" : "translateX(0)",
          boxShadow: "0 1px 2px rgba(0,0,0,0.2)",
        }}
      />
    </button>
  );
}

export function Tabs({
  tabs,
  value,
  className,
  onChange,
}: {
  tabs: string[];
  value: string;
  className?: string;
  onChange: (v: string) => void;
}) {
  return (
    <div
      className={`flex gap-1 p-0.5 rounded-xl w-fit ${className}`}
      style={{ background: "#f0f2f0" }}
    >
      {tabs.map((t) => (
        <button
          key={t}
          onClick={() => onChange(t)}
          className="min-h-11 whitespace-nowrap rounded-lg px-3 text-[12.5px] font-medium transition-colors sm:min-h-0 sm:py-1.5"
          style={{
            background: value === t ? "#fff" : "transparent",
            color: value === t ? "#111c14" : "#8fa394",
            boxShadow: value === t ? "0 1px 2px rgba(0,0,0,0.06)" : "none",
          }}
        >
          {t}
        </button>
      ))}
    </div>
  );
}

export const initialsColor = (i: number) =>
  ["#3a7d4e", "#3f8ecc", "#d99a2b", "#8a63c4", "#c0563a", "#2b9c8a"][i % 6];

export function Modal({
  isOpen,
  onClose,
  title,
  children,
  actions,
  icon,
  size = "sm",
  align = "center",
  fullScreenMobile = false,
  portalToBody = false,
  closeOnBackdropClick = true,
}: {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  actions?: ReactNode;
  icon?: ReactNode;
  /** Dialog width: `sm` for confirms, `lg` for detail panels, `full` for document previews. */
  size?: "sm" | "lg" | "full";
  /** Content alignment. Confirm dialogs center, detail panels left-align. */
  align?: "center" | "left";
  /** Expand detail dialogs to the viewport on mobile while retaining desktop sizing. */
  fullScreenMobile?: boolean;
  /** Render the overlay outside scrollable page containers. */
  portalToBody?: boolean;
  /** Whether clicking the backdrop closes the modal. */
  closeOnBackdropClick?: boolean;
}) {
  if (!isOpen) return null;
  const isWide = size === "lg" || size === "full";
  const desktopSizeClass =
    size === "full"
      ? "max-w-[980px]"
      : size === "lg"
        ? "max-w-3xl"
        : "max-w-sm";
  const mobileDesktopSizeClass =
    size === "full"
      ? "sm:max-h-[92vh] sm:max-w-[980px]"
      : "sm:max-h-[88vh] sm:max-w-3xl";
  const modal = (
    <div className={`fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm animate-in fade-in duration-200 ${fullScreenMobile ? "p-3 sm:p-4" : "p-4"}`} onClick={closeOnBackdropClick ? onClose : undefined}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
        className={`flex w-full flex-col bg-white shadow-2xl ${desktopSizeClass} ${
          fullScreenMobile
            ? `h-[calc(100dvh-1.5rem)] max-h-[calc(100dvh-1.5rem)] max-w-none rounded-2xl p-0 sm:h-auto ${mobileDesktopSizeClass} sm:rounded-3xl sm:p-6`
            : `${size === "full" ? "max-h-[92vh]" : "max-h-[88vh]"} rounded-3xl p-6`
        } ${
          align === "center" ? "items-center text-center" : "text-left"
        } transform transition-all scale-100`}
      >
        {icon && <div className="mb-4">{icon}</div>}
        {fullScreenMobile ? (
          <div className="flex w-full shrink-0 items-center justify-between gap-3 border-b border-[#eef1ef] px-4 py-3 sm:mb-2 sm:border-0 sm:px-0 sm:py-0">
            <h2 className="min-w-0 flex-1 break-words text-[16px] font-bold leading-snug tracking-tight text-[#111c14] sm:text-[18px]">
              {title}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close dialog"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[#5a6b5e] hover:bg-[#f4f6f5] sm:hidden"
            >
              <X size={19} />
            </button>
          </div>
        ) : (
          <h2 className="mb-2 text-[18px] font-bold tracking-tight" style={{ color: "#111c14" }}>
            {title}
          </h2>
        )}
        <div
          className={`text-[14px] leading-relaxed ${
            fullScreenMobile
              ? "mb-0 min-h-0 w-full flex-1 overflow-y-auto overscroll-contain px-4 pb-4 sm:mb-6 sm:px-0 sm:pb-0"
              : `mb-6 ${isWide ? "overflow-y-auto pr-1 min-h-0" : ""}`
          }`}
          style={{ color: "#5a6b5e" }}
        >
          {children}
        </div>
        {actions && (
          <div className={`flex w-full shrink-0 items-center justify-center gap-3 ${fullScreenMobile ? "border-t border-[#eef1ef] p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:border-0 sm:p-0" : ""}`}>
            {actions}
          </div>
        )}
      </div>
    </div>
  );
  return portalToBody ? createPortal(modal, document.body) : modal;
}

/* ─── Shared submission detail ─────────────────────────────────────────────── */
// The AR / DTR "record + status" panel used by the Audit Logs modal and the
// professor Submission History modal. Mirrors the Submit Record page
// (/prof/submit): record info, faculty info, course tables, content, status.

export type RecordTable = {
  title: string;
  meta?: string;
  datesHeld?: string;
  topics?: string;
  tasks?: string;
  columns: string[];
  rows: (string | number)[][];
};

/** A filed AR / DTR payload, as captured on the Submit Record page. */
export type RecordPayload = {
  period: string;
  reference: string;
  facultyName: string;
  facultyNumber: string;
  college: string;
  tables: RecordTable[];
  topics?: string;
  tasks?: string;
  notes?: string;
  attachment?: string;
  exportFile?: {
    name?: string;
    mimetype?: string;
    content?: string;
  };
  reviewer: string;
  reviewedAt: string;
  remark: string;
};

export type RecordKind = "AR" | "DTR";

export type StatusKind =
  | "Submitted"
  | "Approved"
  | "Disapproved"
  | "Rejected"
  | "Flagged"
  | "Pending"
  | "Missing";

export const statusTone: Record<
  StatusKind,
  "blue" | "green" | "red" | "amber" | "gray"
> = {
  Submitted: "blue",
  Approved: "green",
  Disapproved: "red",
  Rejected: "red",
  Flagged: "amber",
  Pending: "amber",
  Missing: "gray",
};

export const AR_COLUMNS = [
  "Code",
  "Program, Year & Section",
  "Units",
  "Days",
  "Time",
  "Campus",
];

export const DTR_COLUMNS = ["Date", "Time In", "Time Out", "Hours"];

export const arTable = (
  title: string,
  meta: string,
  rows: (string | number)[][],
): RecordTable => ({ title, meta, columns: AR_COLUMNS, rows });

export const dtrTable = (
  title: string,
  meta: string,
  rows: (string | number)[][],
): RecordTable => ({ title, meta, columns: DTR_COLUMNS, rows });

function DetailField({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="min-w-0">
      <p
        className="text-[10.5px] font-bold uppercase tracking-widest"
        style={{ color: "#8fa394" }}
      >
        {label}
      </p>
      <p
        className="text-[13px] mt-1 font-medium break-words"
        style={{ color: "#111c14" }}
      >
        {value}
      </p>
    </div>
  );
}

function DetailSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="rounded-2xl border p-4" style={{ borderColor: "#eef1ef" }}>
      <p className="text-[12px] font-bold mb-3" style={{ color: "#111c14" }}>
        {title}
      </p>
      {children}
    </div>
  );
}

function DetailTable({ num, table }: { num: string; table: RecordTable }) {
  return (
    <div
      className="rounded-2xl border overflow-hidden"
      style={{ borderColor: "#eef1ef" }}
    >
      <div
        className="flex items-center justify-between gap-3 px-4 py-2.5 border-b"
        style={{ background: "#fafbfa", borderColor: "#eef1ef" }}
      >
        <p
          className="text-[11.5px] font-bold tracking-wide"
          style={{ color: "#111c14" }}
        >
          {num} · {table.title}
        </p>
        {table.meta && (
          <p className="text-[11px]" style={{ color: "#8fa394" }}>
            {table.meta}
          </p>
        )}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr style={{ color: "#b6c3ba" }}>
              {table.columns.map((c) => (
                <th
                  key={c}
                  className="px-4 py-2 text-[10.5px] uppercase tracking-wide font-semibold whitespace-nowrap"
                >
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row, ri) => (
              <tr
                key={ri}
                className="border-t"
                style={{ borderColor: "#f2f4f2" }}
              >
                {row.map((cell, ci) => (
                  <td
                    key={ci}
                    className="px-4 py-2.5 text-[12.5px] whitespace-nowrap"
                    style={{
                      color: ci === 0 ? "#111c14" : "#5a6b5e",
                      fontWeight: ci === 0 ? 600 : 400,
                    }}
                  >
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export type TableFilterSelect = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { label: string; value: string }[];
  maxWidthClassName?: string;
};

export type TableSortOption = {
  label: string;
  value: string;
};

export function TableFilterBar({
  primaryLeft,
  search,
  filters = [],
  sort,
  countText,
  hasActiveFilters = false,
  onReset,
}: {
  primaryLeft?: ReactNode;
  search?: { value: string; onChange: (value: string) => void; placeholder?: string };
  filters?: TableFilterSelect[];
  sort?: { value: string; onChange: (value: string) => void; options: TableSortOption[] };
  countText?: string;
  hasActiveFilters?: boolean;
  onReset?: () => void;
}) {
  const showSecondaryRow =
    filters.length > 0 || Boolean(sort) || Boolean(countText) || (hasActiveFilters && Boolean(onReset));

  return (
    <div className="border-b" style={{ borderColor: "#eef1ef" }}>
      {(primaryLeft || search) && (
        <div className="flex min-w-0 flex-col gap-3 p-3 sm:p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 flex-wrap items-center gap-2.5">{primaryLeft}</div>
          {search && (
            <div className="w-full min-w-0 lg:w-72">
              <SearchInput
                placeholder={search.placeholder ?? "Search..."}
                value={search.value}
                onChange={search.onChange}
                className="w-full"
              />
            </div>
          )}
        </div>
      )}

      {showSecondaryRow && (
        <div
          className="flex flex-col gap-2.5 border-t px-3 py-2.5 sm:px-4 lg:flex-row lg:items-center lg:justify-between"
          style={{ borderColor: "#f2f4f2", background: "#fafbfa" }}
        >
          <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center sm:gap-3">
            {filters.map((f) => (
              <label key={f.label} className="flex items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#8fa394] whitespace-nowrap">
                  {f.label}
                </span>
                <select
                  value={f.value}
                  onChange={(e) => f.onChange(e.target.value)}
                  className={`h-8 flex-1 sm:flex-initial ${f.maxWidthClassName ?? "sm:max-w-[200px]"} text-[12.5px] font-medium px-2.5 rounded-lg border bg-white focus:outline-none`}
                  style={{ borderColor: "#e2e8e4", color: "#3d4a41" }}
                >
                  {f.options.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2.5 lg:justify-end">
            {sort && (
              <label className="flex items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#8fa394] whitespace-nowrap">
                  Sort
                </span>
                <select
                  value={sort.value}
                  onChange={(e) => sort.onChange(e.target.value)}
                  className="h-8 text-[12.5px] font-medium px-2.5 rounded-lg border bg-white focus:outline-none"
                  style={{ borderColor: "#e2e8e4", color: "#3d4a41" }}
                >
                  {sort.options.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
            )}

            {countText && (
              <span className="text-[11.5px] font-medium text-[#8fa394] tabular-nums">
                {countText}
              </span>
            )}

            {hasActiveFilters && onReset && (
              <button
                type="button"
                onClick={onReset}
                className="h-8 text-[12px] font-semibold px-3 rounded-lg border border-[#e2e8e4] bg-white text-[#5a6b5e] hover:bg-[#f4f6f5] transition-colors cursor-pointer"
              >
                Reset
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function SortableHeaderButton({
  label,
  active,
  dir,
  onClick,
  align = "left",
}: {
  label: string;
  active: boolean;
  dir: "asc" | "desc";
  onClick: () => void;
  align?: "left" | "right";
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1 uppercase tracking-wide transition-colors hover:text-[#111c14] cursor-pointer ${
        align === "right" ? "justify-end" : "justify-start"
      } ${active ? "text-[#111c14]" : ""}`}
    >
      <span>{label}</span>
      {active ? (
        dir === "asc" ? (
          <ArrowUp className="w-3 h-3 shrink-0" />
        ) : (
          <ArrowDown className="w-3 h-3 shrink-0" />
        )
      ) : (
        <ArrowUpDown className="w-3 h-3 shrink-0 opacity-50" />
      )}
    </button>
  );
}

export function SortableTh({
  label,
  active,
  dir,
  onClick,
  align = "left",
  className = "",
}: {
  label: string;
  active: boolean;
  dir: "asc" | "desc";
  onClick: () => void;
  align?: "left" | "right";
  className?: string;
}) {
  return (
    <th className={`${className} ${align === "right" ? "text-right" : "text-left"}`}>
      <SortableHeaderButton label={label} active={active} dir={dir} onClick={onClick} align={align} />
    </th>
  );
}

export function SubmissionDetail({
  record: r,
  type,
  status,
  initials,
  colorIndex = 0,
  loggedAt,
  event,
  showDocumentPreview = true,
}: {
  record: RecordPayload;
  type: RecordKind;
  status: StatusKind;
  initials: string;
  colorIndex?: number;
  loggedAt: string;
  /** Optional one-line event summary, e.g. "AR submitted · Sep Cycle 1 · 18 outputs". */
  event?: string;
  showDocumentPreview?: boolean;
}) {
  const nextNum = String(3 + r.tables.length + (event ? 1 : 0)).padStart(2, "0");
  const hasContent = Boolean(r.topics || r.tasks || r.notes || r.attachment);
  const tone = statusTone[status];

  return (
    <div className="min-w-0 space-y-3.5">
      {/* Subject + status */}
      <div
        className="flex items-center justify-between gap-3 rounded-2xl px-4 py-3"
        style={{ background: "#fafbfa", border: "1px solid #eef1ef" }}
      >
        <div className="flex items-center gap-3 min-w-0">
          <Avatar
            initials={initials}
            color={
              status === "Rejected" ? "#c0392b" : initialsColor(colorIndex)
            }
            size={38}
          />
          <div className="min-w-0">
            <p
              className="text-[13.5px] font-semibold truncate"
              style={{ color: "#111c14" }}
            >
              {r.facultyName}
            </p>
            <p className="text-[11.5px] truncate" style={{ color: "#8fa394" }}>
              Faculty #{r.facultyNumber} · {r.college}
            </p>
          </div>
        </div>
        <Badge tone={tone} dot>
          {status}
        </Badge>
      </div>

      <DetailSection title="01 · Record Information">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:gap-4">
          <DetailField
            label="Record Type"
            value={
              type === "AR"
                ? "Accomplishment Report (AR)"
                : "Daily Time Record (DTR)"
            }
          />
          <DetailField label="Period" value={r.period} />
          <DetailField label="Reference" value={r.reference} />
          <DetailField label="Logged Time" value={loggedAt} />
        </div>
      </DetailSection>

      {event && (
        <DetailSection title="02 · Action Details">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
            <DetailField label="Action" value={<span className="font-medium">{event}</span>} />
            <DetailField label="Status" value={<Badge tone={tone} dot>{status}</Badge>} />
          </div>
        </DetailSection>
      )}

      <DetailSection title="03 · Faculty Information">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
          <DetailField label="Name" value={r.facultyName} />
          <DetailField label="Faculty #" value={r.facultyNumber} />
          <DetailField label="College" value={r.college} />
        </div>
      </DetailSection>

      {r.tables.length > 0 ? (
        r.tables.map((t, i) => (
          <DetailTable
            key={t.title}
            num={String(4 + i).padStart(2, "0")}
            table={t}
          />
        ))
      ) : (
        <div
          className="rounded-2xl border px-4 py-6 text-center text-[12.5px]"
          style={{
            borderColor: "#eef1ef",
            background: "#fafbfa",
            color: "#8fa394",
          }}
        >
          No submission was received for this period.
        </div>
      )}

      {hasContent && (
        <DetailSection title={`${nextNum} · Content`}>
          <div className="space-y-3">
            {r.topics && (
              <DetailField
                label="Topics Covered"
                value={
                  <span className="whitespace-pre-line font-normal">
                    {r.topics}
                  </span>
                }
              />
            )}
            {r.tasks && (
              <DetailField
                label="Tasks & Activities"
                value={
                  <span className="whitespace-pre-line font-normal">
                    {r.tasks}
                  </span>
                }
              />
            )}
            {r.notes && (
              <DetailField
                label="Notes"
                value={
                  <span className="whitespace-pre-line font-normal">
                    {r.notes}
                  </span>
                }
              />
            )}
            <DetailField label="Attachment" value={r.attachment ?? "None"} />
          </div>
        </DetailSection>
      )}

      {type === "AR" && showDocumentPreview && <DocumentPreviewSection type={type} record={r} />}

      <DetailSection title="Status & Review">
        <div className="space-y-3">
          <div className="flex items-center gap-2 flex-wrap">
            <Badge tone={tone} dot>
              {status}
            </Badge>
          </div>
          <DetailField label="Reviewed At" value={r.reviewedAt} />
          <DetailField
            label="Remark"
            value={<span className="font-normal">{r.remark}</span>}
          />
        </div>
      </DetailSection>
    </div>
  );
}

export function DocumentPreviewSection({
  type,
  record,
  embedded = false,
}: {
  type: RecordKind;
  record: RecordPayload;
  embedded?: boolean;
}) {
  const [generatedBytes, setGeneratedBytes] = useState<Uint8Array | null>(null);
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [previewPdfBytes, setPreviewPdfBytes] = useState<Uint8Array | null>(
    null,
  );
  const [converting, setConverting] = useState(false);
  const [conversionError, setConversionError] = useState<string | null>(null);

  const attachedContent = record.exportFile?.content;
  const fileName =
    record.exportFile?.name ||
    `${record.reference || (type === "DTR" ? "Daily_Time_Record" : "Accomplishment_Report")}.docx`;

  const { attachedBytes, decodeError } = useMemo(() => {
    if (!attachedContent) return { attachedBytes: null, decodeError: null };
    try {
      return { attachedBytes: base64ToBytes(attachedContent), decodeError: null };
    } catch {
      return {
        attachedBytes: null,
        decodeError: "Unable to decode the attached .docx preview.",
      };
    }
  }, [attachedContent]);

  useEffect(() => {
    if (attachedContent || type === "DTR") {
      setGeneratedBytes(null);
      setGenError(null);
      setGenerating(false);
      return;
    }

    let cancelled = false;
    setGenerating(true);
    setGenError(null);
    setGeneratedBytes(null);

    fetchMainReportFormat("ar")
      .then((tpl) => {
        if (cancelled) return;
        const built = buildArPreviewFromRecord(tpl.bytes, record);
        if (!cancelled) setGeneratedBytes(built);
      })
      .catch((err) => {
        if (!cancelled) {
          setGenError(
            err instanceof Error
              ? err.message
              : "Unable to generate .docx preview from the main AR template.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setGenerating(false);
      });

    return () => {
      cancelled = true;
    };
  }, [attachedContent, record, type]);

  const activeBytes = attachedBytes ?? generatedBytes;
  const errorMessage = decodeError || genError || conversionError;

  useEffect(() => {
    if (!activeBytes) {
      setPreviewPdfBytes(null);
      setConversionError(null);
      setConverting(false);
      return;
    }

    let cancelled = false;
    setPreviewPdfBytes(null);
    setConversionError(null);
    setConverting(true);

    convertDocxPreview(type === "DTR" ? "dtr" : "ar", activeBytes)
      .then((pdf) => {
        if (!cancelled) setPreviewPdfBytes(pdf);
      })
      .catch((err) => {
        if (!cancelled) {
          setConversionError(
            err instanceof Error
              ? err.message
              : "Unable to convert the DOCX preview to PDF.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setConverting(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeBytes, type]);

  const handleDownload = () => {
    if (attachedContent) {
      triggerDocxDownload(fileName, attachedContent);
      return;
    }
    if (!generatedBytes) return;
    const blob = new Blob([generatedBytes as BlobPart], {
      type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const body = type === "DTR" && !attachedContent ? (
    <p className="text-[13px] text-[#5a6b5e]">This DTR submission has no saved Word document.</p>
  ) : (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span
          className="text-[12px] font-medium truncate"
          style={{ color: "#5a6b5e" }}
        >
          {fileName}
          {!attachedContent && generatedBytes ? " · Generated from main AR template" : ""}
        </span>
        {activeBytes && (
          <GhostButton type="button" onClick={handleDownload}>
            Download .docx
          </GhostButton>
        )}
      </div>

      {generating || converting ? (
        <div
          className="rounded-xl border border-[#e2e8e4] bg-[#fafbfa] py-12 text-center text-[13px]"
          style={{ color: "#5a6b5e" }}
        >
          {generating
            ? "Generating document preview..."
            : "Converting DOCX to PDF with LibreOffice..."}
        </div>
      ) : errorMessage ? (
        <div
          className="rounded-xl border px-3.5 py-2.5 text-[12.5px]"
          style={{
            background: "#fef2f2",
            borderColor: "#fecaca",
            color: "#991b1b",
          }}
        >
          {errorMessage}
        </div>
      ) : (
        <PdfViewer bytes={previewPdfBytes} />
      )}
    </div>
  );

  if (embedded) return body;

  return <DetailSection title="Document Preview">{body}</DetailSection>;
}

export function usePagination<T>(items: T[], pageSize = 10) {
  const [page, setPage] = useState(1);
  const total = items.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const currentPage = Math.min(Math.max(1, page), pageCount);
  const pageStart = (currentPage - 1) * pageSize;

  const pageItems = useMemo(
    () => items.slice(pageStart, pageStart + pageSize),
    [items, pageStart, pageSize],
  );

  return {
    page: currentPage,
    setPage,
    pageCount,
    pageStart,
    pageSize,
    pageItems,
    total,
  };
}

export function TablePagination({
  total,
  page,
  pageSize = 10,
  onPageChange,
  itemLabel = "records",
  className = "",
}: {
  total: number;
  page: number;
  pageSize?: number;
  onPageChange: (nextPage: number) => void;
  itemLabel?: string;
  className?: string;
}) {
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const currentPage = Math.min(Math.max(1, page), pageCount);
  const [pageInput, setPageInput] = useState(String(currentPage));

  useEffect(() => {
    setPageInput(String(currentPage));
  }, [currentPage]);

  if (total === 0) return null;

  const pageStart = (currentPage - 1) * pageSize;
  const pageEnd = Math.min(pageStart + pageSize, total);

  const commitPage = () => {
    const parsed = parseInt(pageInput.trim(), 10);
    if (Number.isNaN(parsed)) {
      setPageInput(String(currentPage));
      return;
    }
    const clamped = Math.min(Math.max(1, parsed), pageCount);
    setPageInput(String(clamped));
    if (clamped !== currentPage) {
      onPageChange(clamped);
    }
  };

  return (
    <div
      className={`flex flex-col gap-3 border-t border-[#eef1ef] p-3 sm:flex-row sm:items-center sm:justify-between sm:px-4 ${className}`}
    >
      <p className="text-center text-[11.5px] text-[#8fa394] sm:text-left">
        Showing {pageStart + 1}–{pageEnd} of {total} {itemLabel} · Page{" "}
        {currentPage} of {pageCount}
      </p>
      <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-end">
        <GhostButton
          className="justify-center"
          disabled={currentPage <= 1}
          onClick={() => onPageChange(Math.max(1, currentPage - 1))}
        >
          <ChevronLeft size={14} /> Previous
        </GhostButton>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            commitPage();
          }}
          className="flex items-center gap-1.5 text-[11.5px] text-[#8fa394]"
        >
          <span>Page</span>
          <input
            type="number"
            min={1}
            max={pageCount}
            value={pageInput}
            onChange={(event) => setPageInput(event.target.value)}
            onBlur={commitPage}
            aria-label="Page number"
            className="h-8 w-14 rounded-lg border border-[#e2e8e4] bg-white px-2 text-center text-[12px] font-medium text-[#111c14] tabular-nums focus:border-[#3a7d4e] focus:outline-none"
          />
          <span>of {pageCount}</span>
        </form>
        <GhostButton
          className="justify-center"
          disabled={currentPage >= pageCount}
          onClick={() => onPageChange(Math.min(pageCount, currentPage + 1))}
        >
          Next <ChevronRight size={14} />
        </GhostButton>
      </div>
    </div>
  );
}

