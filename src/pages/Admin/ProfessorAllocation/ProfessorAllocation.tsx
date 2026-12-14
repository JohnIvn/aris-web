import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
  type SelectHTMLAttributes,
} from "react";
import {
  ArrowLeft,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  Download,
  FileUp,
  MapPin,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { useNavigate, useParams } from "react-router";
import { apiClient } from "@/services/apiClient";
import {
  Badge,
  Card,
  GhostButton,
  Modal,
  PageTitle,
  PrimaryButton,
  SortableTh,
  TablePagination,
} from "@/components/ui";
import {
  downloadAllocationErrorReport,
  downloadAllocationExport,
  downloadAllocationTemplate,
  parseAllocationFile,
  type AllocationErrorReportRow,
  type AllocationExportRow,
  type ImportedRow,
} from "./workbook";

type Option = {
  id: string;
  code: string;
  name?: string;
  title?: string;
  units?: number;
  department_id?: string | null;
  department_name?: string | null;
};

type Professor = {
  id: string;
  email: string;
  firstname: string;
  middlename?: string | null;
  lastname: string;
  professor_email?: string;
};

type AllocationConfig = {
  timeZone: string;
  maxSessionHours: number;
  maxDays: number;
  earliestStart: string;
  latestEnd: string;
  semesterBoundaries: {
    first: {
      startMonth: number;
      startDay: number;
      endMonth: number;
      endDay: number;
    };
    second: {
      startMonth: number;
      startDay: number;
      endMonth: number;
      endDay: number;
    };
    summer: {
      startMonth: number;
      startDay: number;
      endMonth: number;
      endDay: number;
    };
  };
};

type Schedule = {
  day_of_week: string;
  start_time: string;
  end_time?: string;
  hours?: number;
  sequence_number?: number;
};

type AllocationOptions = {
  programs: Option[];
  courses: Option[];
  professors: Professor[];
  rooms: string[];
  allocation_config?: AllocationConfig;
};

type Allocation = {
  id: string;
  professor_id: string;
  professor_email: string;
  firstname: string;
  middlename?: string | null;
  lastname: string;
  program_id: string;
  program_code: string;
  program_name: string;
  course_id: string;
  course_code: string;
  course_title: string;
  year_level: number;
  section: string;
  academic_year: string;
  semester: string;
  class_type: "Online" | "Hybrid" | "Face to Face";
  schedules: Schedule[];
  course_units: number;
  room?: string | null;
  created_at: string;
  updated_at: string;
};

type AllocationForm = {
  professor: string;
  program: string;
  course: string;
  year_level: string;
  section: string;
  academic_year: string;
  semester: string;
  class_type: string;
  schedules: Schedule[];
  room: string;
};

type ValidationRow = {
  index: number;
  action?: "new" | "edited" | "error";
  errors: Record<string, string[]>;
  warnings?: string[];
  room_conflicts?: {
    schedule_index: number;
    value: string;
    day_of_week: string;
    start_time: string;
    end_time: string;
    conflict_source: "database" | "file";
    conflict_row?: number;
    message: string;
  }[];
  schedule_conflicts?: {
    schedule_index: number;
    kind: "professor" | "room";
    message: string;
  }[];
};

type ValidationResult = {
  rows: ValidationRow[];
  validCount: number;
  invalidCount: number;
};

type ConfirmationPrompt = {
  title: string;
  message: string;
  confirmLabel: string;
  destructive?: boolean;
  resolve: (confirmed: boolean) => void;
};

type AllocationPage = {
  items: Allocation[];
  total: number;
  page: number;
  page_size: number;
  pages: number;
};

type RoomAvailability = { room: string; occupied: boolean };

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function objectArray<T>(value: unknown): T[] {
  return Array.isArray(value)
    ? value.filter(
        (item): item is T =>
          item !== null && typeof item === "object" && !Array.isArray(item),
      )
    : [];
}

function isBoundaryRange(
  value: unknown,
): value is AllocationConfig["semesterBoundaries"]["first"] {
  const range = asRecord(value);
  return (
    typeof range?.startMonth === "number" &&
    typeof range.startDay === "number" &&
    typeof range.endMonth === "number" &&
    typeof range.endDay === "number"
  );
}

function isAllocationConfig(value: unknown): value is AllocationConfig {
  const config = asRecord(value);
  const boundaries = asRecord(config?.semesterBoundaries);
  return (
    typeof config?.timeZone === "string" &&
    typeof config.maxSessionHours === "number" &&
    typeof config.maxDays === "number" &&
    typeof config.earliestStart === "string" &&
    typeof config.latestEnd === "string" &&
    isBoundaryRange(boundaries?.first) &&
    isBoundaryRange(boundaries?.second) &&
    isBoundaryRange(boundaries?.summer)
  );
}

function normalizeOptionsResponse(value: unknown) {
  const data = asRecord(value);
  const fields = ["programs", "courses", "professors", "rooms"] as const;
  const missing: string[] = fields.filter(
    (field) => !Array.isArray(data?.[field]),
  );
  const programRows = objectArray<Record<string, unknown>>(data?.programs);
  const courseRows = objectArray<Record<string, unknown>>(data?.courses);
  const professorRows = objectArray<Record<string, unknown>>(data?.professors);
  const rooms = Array.isArray(data?.rooms)
    ? data.rooms.filter((room): room is string => typeof room === "string")
    : [];
  const config = isAllocationConfig(data?.allocation_config)
    ? data.allocation_config
    : undefined;
  if (!config && !missing.includes("allocation_config")) {
    missing.push("allocation_config");
  }
  return {
    options: {
      programs: programRows.filter(
        (item) => typeof item.id === "string" && typeof item.code === "string",
      ) as Option[],
      courses: courseRows.filter(
        (item) =>
          typeof item.id === "string" &&
          typeof item.code === "string" &&
          typeof item.title === "string",
      ) as Option[],
      professors: professorRows.filter(
        (item) =>
          typeof item.id === "string" &&
          typeof item.email === "string" &&
          typeof item.firstname === "string" &&
          typeof item.lastname === "string",
      ) as Professor[],
      rooms,
      allocation_config: config,
    },
    error: missing.length
      ? `Unexpected Professor Allocation options response; missing array field(s): ${missing.join(", ")}.`
      : "",
  };
}

function normalizeScheduleRows(value: unknown): Schedule[] {
  return objectArray<Record<string, unknown>>(value)
    .filter(
      (schedule) =>
        typeof schedule.day_of_week === "string" &&
        typeof schedule.start_time === "string",
    )
    .map((schedule) => ({
      day_of_week: schedule.day_of_week as string,
      start_time: schedule.start_time as string,
      end_time:
        typeof schedule.end_time === "string" ? schedule.end_time : undefined,
      hours: typeof schedule.hours === "number" ? schedule.hours : undefined,
      sequence_number:
        typeof schedule.sequence_number === "number"
          ? schedule.sequence_number
          : undefined,
    }));
}

function normalizeAllocationItems(value: unknown): Allocation[] {
  return objectArray<Record<string, unknown>>(value).map((allocation) => ({
    ...allocation,
    class_type:
      allocation.class_type === "Online" ||
      allocation.class_type === "Hybrid" ||
      allocation.class_type === "Face to Face"
        ? allocation.class_type
        : "Face to Face",
    schedules: normalizeScheduleRows(allocation.schedules),
  })) as Allocation[];
}

function normalizeAllocationResponse(value: unknown) {
  const data = asRecord(value);
  const rawItems = data?.items;
  const items = normalizeAllocationItems(rawItems);
  const total = Number(data?.total);
  const page = Number(data?.page);
  const pageSize = Number(data?.page_size);
  const rawPages = Number(data?.pages);
  const pageSizeValue =
    Number.isFinite(pageSize) && pageSize > 0 ? pageSize : 10;
  const pageCount = Number.isFinite(rawPages)
    ? Math.max(0, rawPages)
    : Math.ceil(
        (Number.isFinite(total) ? total : items.length) / pageSizeValue,
      );
  return {
    allocations: {
      items,
      total: Number.isFinite(total) ? total : items.length,
      page: Number.isFinite(page) && page > 0 ? page : 1,
      page_size: pageSizeValue,
      pages: pageCount,
    },
    error:
      Array.isArray(rawItems) &&
      objectArray<Record<string, unknown>>(rawItems).length === rawItems.length
        ? ""
        : "Unexpected Professor Allocation response; expected an items array.",
  };
}

function normalizeValidationResponse(value: unknown): ValidationResult | null {
  const data = asRecord(value);
  if (!Array.isArray(data?.rows)) return null;
  const rows = objectArray<Record<string, unknown>>(data.rows).map(
    (row, index) => {
      const rawErrors = asRecord(row.errors);
      const errors = Object.fromEntries(
        Object.entries(rawErrors ?? {}).map(([field, messages]) => [
          field,
          Array.isArray(messages)
            ? messages.filter(
                (message): message is string => typeof message === "string",
              )
            : [],
        ]),
      ) as Record<string, string[]>;
      const action: ValidationRow["action"] =
        row.action === "new"
          ? "new"
          : row.action === "edited"
            ? "edited"
            : row.action === "error"
              ? "error"
              : undefined;
      return {
        index:
          typeof row.index === "number" && Number.isInteger(row.index)
            ? row.index
            : index + 1,
        action,
        errors,
        warnings: Array.isArray(row.warnings)
          ? row.warnings.filter(
              (warning): warning is string => typeof warning === "string",
            )
          : [],
        room_conflicts: objectArray<
          NonNullable<ValidationRow["room_conflicts"]>[number]
        >(row.room_conflicts),
        schedule_conflicts: objectArray<
          NonNullable<ValidationRow["schedule_conflicts"]>[number]
        >(row.schedule_conflicts),
      };
    },
  );
  const computedValid = rows.filter(
    (row) => Object.keys(row.errors).length === 0,
  ).length;
  const validCount =
    typeof data.validCount === "number" && Number.isFinite(data.validCount)
      ? data.validCount
      : computedValid;
  const invalidCount =
    typeof data.invalidCount === "number" && Number.isFinite(data.invalidCount)
      ? data.invalidCount
      : rows.length - computedValid;
  return { rows, validCount, invalidCount };
}

const DAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];
const SEMESTERS = ["1st", "2nd", "Summer"];
const ACADEMIC_YEARS = ["2025-2026", "2026-2027"];
const YEARS = ["1", "2", "3", "4"];
const SECTIONS = ["A", "B", "C", "D"];
const IMPORT_PAGE_SIZE = 10;
const FIELD_LABELS: Record<string, string> = {
  professor: "Professor",
  program: "Program",
  course: "Course",
  year_level: "Year Level",
  section: "Section",
  academic_year: "Academic Year",
  semester: "Semester",
  class_type: "Class Type",
  room: "Room",
  schedules: "Days & Times",
};

const emptyForm = (defaults: Partial<AllocationForm> = {}): AllocationForm => ({
  professor: "",
  program: defaults.program ?? "",
  course: "",
  year_level: defaults.year_level ?? "",
  section: "",
  academic_year: defaults.academic_year ?? "",
  semester: defaults.semester ?? "",
  class_type: "Face to Face",
  schedules: [],
  room: "",
});

function detectTerm(date: Date, config?: AllocationConfig) {
  if (!config) return { academic_year: "", semester: "" };
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: config.timeZone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(date);
  const part = (type: "year" | "month" | "day") =>
    Number(parts.find((item) => item.type === type)?.value);
  const year = part("year");
  const month = part("month");
  const day = part("day");
  const dateKey = month * 100 + day;
  const inRange = (range: {
    startMonth: number;
    startDay: number;
    endMonth: number;
    endDay: number;
  }) => {
    const start = range.startMonth * 100 + range.startDay;
    const end = range.endMonth * 100 + range.endDay;
    return start <= end
      ? dateKey >= start && dateKey <= end
      : dateKey >= start || dateKey <= end;
  };
  const semester = inRange(config.semesterBoundaries.first)
    ? "1st"
    : inRange(config.semesterBoundaries.second)
      ? "2nd"
      : inRange(config.semesterBoundaries.summer)
        ? "Summer"
        : "";
  const startYear =
    month >= config.semesterBoundaries.first.startMonth ? year : year - 1;
  return { academic_year: `${startYear}-${startYear + 1}`, semester };
}

function sessionHours(units: number, config?: AllocationConfig) {
  const maxHours = config?.maxSessionHours ?? 3;
  if (
    !Number.isInteger(units) ||
    units < 1 ||
    units > (config?.maxDays ?? 2) * maxHours
  )
    return [];
  return units <= maxHours ? [units] : [maxHours, units - maxHours];
}

function endTime(startTime: string, hours: number) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(startTime);
  if (!match) return "";
  const total = Number(match[1]) * 60 + Number(match[2]) + hours * 60;
  if (total >= 24 * 60) return "";
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

function displayTime(value: string) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
  if (!match) return value;
  const hour = Number(match[1]);
  return `${hour % 12 || 12}:${match[2]} ${hour < 12 ? "AM" : "PM"}`;
}

function normalizeRoomValue(value: string) {
  return value.trim().replace(/\s+/g, " ").toUpperCase();
}

function timeChoices(config?: AllocationConfig) {
  const earliest = config?.earliestStart ?? "07:00";
  const latest = config?.latestEnd ?? "21:00";
  const startMinutes =
    Number(earliest.slice(0, 2)) * 60 + Number(earliest.slice(3));
  const endMinutes = Number(latest.slice(0, 2)) * 60 + Number(latest.slice(3));
  const choices: string[] = [];
  for (let minutes = startMinutes; minutes <= endMinutes; minutes += 30) {
    choices.push(
      `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`,
    );
  }
  return choices;
}

function professorName(professor: Professor | Allocation): string {
  const names = [professor.firstname, professor.middlename, professor.lastname]
    .filter(Boolean)
    .join(" ");
  return (
    names ||
    professor.professor_email ||
    ("email" in professor ? professor.email : "") ||
    "Unknown"
  );
}

function errorMessage(error: unknown) {
  const response = (
    error as { response?: { data?: { message?: unknown; error?: unknown } } }
  )?.response?.data;
  const message = response?.message ?? response?.error;
  if (Array.isArray(message)) return message.join(", ");
  if (typeof message === "string") return message;
  return error instanceof Error ? error.message : "The request failed.";
}

function validationFromError(error: unknown): ValidationResult | null {
  const outer = asRecord(error);
  const response = asRecord(outer?.response);
  const data = asRecord(response?.data);
  return normalizeValidationResponse({ rows: data?.errors });
}

function formattedTimestamp(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-PH", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

type FormErrorGroup = {
  title: string;
  items: string[];
};

type ImportIssueKey =
  | "duplicate"
  | "schedule"
  | "other-error"
  | "room-time"
  | "other-warning";

type ImportIssueCategory = {
  key: ImportIssueKey;
  label: string;
  severity: "high" | "low";
  count: number;
};

const IMPORT_ISSUE_CATEGORIES: Omit<ImportIssueCategory, "count">[] = [
  { key: "duplicate", label: "Duplicate allocation", severity: "high" },
  { key: "schedule", label: "Professor schedule conflict", severity: "high" },
  { key: "other-error", label: "Other required/invalid info", severity: "high" },
  { key: "room-time", label: "Room/time warning", severity: "low" },
  { key: "other-warning", label: "Other warning", severity: "low" },
];

function conciseScheduleConflict(message: string) {
  const existingClass = message.match(
    /^Professor .+? already teaches (.+?) Section (.+?) on (.+)\.$/,
  );
  if (existingClass) {
    return `${existingClass[1]} · Section ${existingClass[2]} · ${existingClass[3]}`;
  }

  const submittedClass = message.match(
    /^Professor .+? has an overlapping class (.+?) on (.+?) in submitted row (\d+)\.$/,
  );
  if (submittedClass) {
    return `${submittedClass[1]} · ${submittedClass[2]} · spreadsheet row ${submittedClass[3]}`;
  }

  return message;
}

function conciseDuplicateError(message: string) {
  const duplicateSection = message.match(
    /^Section (.+?) already has course (.+?) assigned in this term;.*$/,
  );
  if (duplicateSection) {
    return `Section ${duplicateSection[1]} already has ${duplicateSection[2]} assigned this term.`;
  }
  if (/multiple spreadsheet rows target/i.test(message)) {
    return "Multiple spreadsheet rows target the same allocation.";
  }
  if (/multiple existing allocations match/i.test(message)) {
    return "Multiple existing allocations match this class and term.";
  }
  if (/only one course may be allocated/i.test(message)) {
    return "Another course is already assigned to this section for the term.";
  }
  return message;
}

function importIssueKeys(validation: ValidationRow | null): Set<ImportIssueKey> {
  const keys = new Set<ImportIssueKey>();
  for (const group of formErrorGroups(validation)) {
    if (group.title === "Duplicate allocation") keys.add("duplicate");
    else if (group.title === "Professor schedule conflict")
      keys.add("schedule");
    else keys.add("other-error");
  }

  const roomConflicts = validation?.room_conflicts ?? [];
  if (roomConflicts.length > 0) keys.add("room-time");
  const conflictMessages = new Set(
    roomConflicts.map((conflict) => conflict.message),
  );
  if (
    (validation?.warnings ?? []).some(
      (warning) => !conflictMessages.has(warning),
    )
  ) {
    keys.add("other-warning");
  }
  return keys;
}

function importIssueCount(validation: ValidationRow | null) {
  const groups = formErrorGroups(validation);
  const roomConflicts = validation?.room_conflicts ?? [];
  const conflictMessages = new Set(
    roomConflicts.map((conflict) => conflict.message),
  );
  const otherWarnings = (validation?.warnings ?? []).filter(
    (warning) => !conflictMessages.has(warning),
  );
  return (
    groups.reduce((count, group) => count + group.items.length, 0) +
    roomConflicts.length +
    otherWarnings.length
  );
}

function conciseRoomConflict(
  conflict: NonNullable<ValidationRow["room_conflicts"]>[number],
) {
  const existingBooking = conflict.message.match(
    /\bby (.+?)(?: \(Row \d+ of this file\))?\.?$/,
  );
  const existingDetails = existingBooking ? ` with ${existingBooking[1]}` : "";
  return `Room ${conflict.value} is also booked on ${conflict.day_of_week} ${displayTime(conflict.start_time)}-${displayTime(conflict.end_time)}${existingDetails}.`;
}

function formErrorGroups(validation: ValidationRow | null): FormErrorGroup[] {
  if (!validation) return [];

  const duplicates: string[] = [];
  const scheduleConflicts: string[] = [];
  const otherErrors: string[] = [];
  const structuredConflictMessages = new Set(
    (validation.schedule_conflicts ?? [])
      .filter((conflict) => conflict.kind === "professor")
      .map((conflict) => conflict.message),
  );

  for (const conflict of validation.schedule_conflicts ?? []) {
    if (conflict.kind === "professor") {
      scheduleConflicts.push(conciseScheduleConflict(conflict.message));
    }
  }

  for (const [field, messages] of Object.entries(validation.errors)) {
    for (const message of messages) {
      if (structuredConflictMessages.has(message)) continue;
      if (
        /already has course|duplicate|multiple spreadsheet rows target|multiple existing allocations match|only one course may be allocated/i.test(
          message,
        )
      ) {
        duplicates.push(conciseDuplicateError(message));
      } else if (/overlap|already teaches/i.test(message)) {
        scheduleConflicts.push(conciseScheduleConflict(message));
      } else {
        otherErrors.push(`${FIELD_LABELS[field] ?? field}: ${message}`);
      }
    }
  }

  const groups = [
    { title: "Duplicate allocation", items: duplicates },
    { title: "Professor schedule conflict", items: scheduleConflicts },
    { title: "Other required or invalid details", items: otherErrors },
  ];

  return groups.flatMap(({ title, items }) => {
    const uniqueItems = [...new Set(items)];
    return uniqueItems.length ? [{ title, items: uniqueItems }] : [];
  });
}

function roomConflictDescription(
  conflict: NonNullable<ValidationRow["room_conflicts"]>[number],
  rowNumber: number,
  conflictingRowNumber?: number,
) {
  const source =
    conflict.conflict_source === "database"
      ? "database record"
      : `Row ${conflictingRowNumber ?? conflict.conflict_row} of this file`;
  return `Row ${rowNumber} · Column Room · Value ${conflict.value} · ${conflict.day_of_week} ${displayTime(conflict.start_time)}-${displayTime(conflict.end_time)} · Conflicts with ${source}: ${conflict.message}`;
}

/* ───────────────────────── Design tokens (UI only) ───────────────────────── */

const focusRing =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3a7d4e]/30";
const labelCls = "block text-[12px] font-medium text-[#44544a]";
const hintCls = "mt-1 block text-[11px] font-normal text-[#829087]";
const panelCls =
  "border border-[#e3eae5] shadow-[0_1px_2px_rgba(16,32,20,0.04)]";
const fieldCls = (invalid?: boolean) =>
  `h-11 w-full rounded-xl border bg-white px-3 text-[13px] font-normal text-[#25342a] outline-none transition-colors placeholder:text-[#9aa59d] focus:border-[#3a7d4e] focus:ring-2 focus:ring-[#3a7d4e]/20 disabled:cursor-not-allowed disabled:bg-[#f4f6f4] disabled:text-[#9aa59d] sm:h-10 ${
    invalid ? "border-red-400" : "border-[#dfe7e1] hover:border-[#c5d3c9]"
  }`;

const TYPE_STYLE: Record<Allocation["class_type"], string> = {
  "Face to Face": "bg-[#edf6ef] text-[#28633b] ring-[#cfe5d5]",
  Hybrid: "bg-amber-50 text-amber-800 ring-amber-200",
  Online: "bg-sky-50 text-sky-800 ring-sky-200",
};

function Select({
  className = "",
  children,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <div className="relative mt-1.5">
      <select {...props} className={`${className} appearance-none pr-9`}>
        {children}
      </select>
      <ChevronDown
        size={15}
        className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[#8a968e]"
      />
    </div>
  );
}

function PanelHeader({
  title,
  subtitle,
  onClose,
  closeLabel,
}: {
  title: string;
  subtitle: string;
  onClose: () => void;
  closeLabel: string;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-[16px] font-semibold text-[#17231a]">{title}</h2>
        <p className="mt-1 text-[12px] leading-relaxed text-[#748178]">
          {subtitle}
        </p>
      </div>
      <button
        type="button"
        aria-label={closeLabel}
        onClick={onClose}
        className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg text-[#728078] transition-colors hover:bg-[#f2f5f3] ${focusRing}`}
      >
        <X size={17} />
      </button>
    </div>
  );
}

function TypeChip({ type }: { type: Allocation["class_type"] }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${TYPE_STYLE[type]}`}
    >
      {type}
    </span>
  );
}

function Avatar({
  allocation,
}: {
  allocation: Pick<Allocation, "firstname" | "lastname">;
}) {
  const initials =
    `${allocation.firstname?.[0] ?? ""}${allocation.lastname?.[0] ?? ""}`.toUpperCase() ||
    "?";
  return (
    <span
      aria-hidden
      className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#e4f2e8] to-[#cfe5d5] text-[13px] font-semibold text-[#28633b]"
    >
      {initials}
    </span>
  );
}

function Chip({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center rounded-md bg-[#f1f5f2] px-2 py-0.5 text-[11px] font-medium text-[#44544a]">
      {children}
    </span>
  );
}

function SelectFilter({
  value,
  onChange,
  label,
  children,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="relative min-w-0">
      <select
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={`h-10 w-full appearance-none truncate rounded-xl border pl-3 pr-8 text-[12px] transition-colors ${focusRing} ${
          value
            ? "border-[#3a7d4e] bg-[#f4faf6] font-medium text-[#28633b]"
            : "border-[#dfe7e1] bg-white text-[#526257] hover:border-[#c5d3c9]"
        }`}
      >
        {children}
      </select>
      <ChevronDown
        size={14}
        className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[#8a968e]"
      />
    </div>
  );
}

function ScheduleList({ allocation }: { allocation: Allocation }) {
  const schedules = allocation.schedules ?? [];
  if (!schedules.length)
    return <p className="text-[12px] text-[#829087]">No schedule set</p>;
  return (
    <ul className="space-y-1">
      {schedules.map((schedule) => (
        <li
          key={`${allocation.id}-${schedule.day_of_week}`}
          className="flex items-center gap-2.5 text-[12px] text-[#35443a]"
        >
          <span className="w-11 shrink-0 rounded-md bg-white py-0.5 text-center text-[11px] font-semibold text-[#28633b] ring-1 ring-[#dfe7e1]">
            {schedule.day_of_week.slice(0, 3)}
          </span>
          <span className="whitespace-nowrap tabular-nums">
            {displayTime(schedule.start_time)} –{" "}
            {displayTime(schedule.end_time ?? "")}
          </span>
          {schedule.hours ? (
            <span className="ml-auto text-[11px] text-[#829087]">
              {schedule.hours}h
            </span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

function RowActions({
  allocation,
  onEdit,
  onDelete,
}: {
  allocation: Allocation;
  onEdit: (allocation: Allocation) => void;
  onDelete: (allocation: Allocation) => void;
}) {
  return (
    <div className="flex shrink-0 gap-1.5">
      <button
        type="button"
        onClick={() => onEdit(allocation)}
        className={`inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#cfe5d5] bg-[#f4faf6] px-3 text-[12px] font-medium text-[#28633b] transition-colors hover:bg-[#e4f2e8] ${focusRing}`}
      >
        <Pencil size={13} /> Edit
      </button>
      <button
        type="button"
        onClick={() => onDelete(allocation)}
        aria-label={`Delete ${allocation.course_code} allocation`}
        className={`grid h-9 w-9 place-items-center rounded-lg border border-red-200 text-red-700 transition-colors hover:bg-red-50 ${focusRing}`}
      >
        <Trash2 size={15} />
      </button>
    </div>
  );
}

function AllocationCard({
  allocation,
  onEdit,
  onDelete,
}: {
  allocation: Allocation;
  onEdit: (allocation: Allocation) => void;
  onDelete: (allocation: Allocation) => void;
}) {
  return (
    <article className="flex min-w-0 flex-col rounded-2xl border border-[#e3eae5] bg-white shadow-[0_1px_2px_rgba(16,32,20,0.04)] transition hover:border-[#c9dccd] hover:shadow-[0_8px_24px_-12px_rgba(40,99,59,0.35)]">
      <header className="flex items-center gap-3 p-3 pb-2">
        <Avatar allocation={allocation} />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-[14px] font-semibold text-[#17231a]">
            {professorName(allocation)}
          </h3>
          <p className="truncate text-[11px] text-[#829087]">
            {allocation.professor_email}
          </p>
        </div>
        <TypeChip type={allocation.class_type} />
      </header>

      <div className="space-y-2 px-3 pb-3">
        <div>
          <p className="text-[13px] font-semibold leading-snug text-[#17231a]">
            {allocation.course_code}
          </p>
          <p
            title={allocation.course_title}
            className="mt-0.5 line-clamp-1 text-[12px] leading-snug text-[#5d6c62]"
          >
            {allocation.course_title}
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1">
            <Chip>{allocation.program_code}</Chip>
            <Chip>
              Year {allocation.year_level} · Sec {allocation.section}
            </Chip>
            <Chip>{allocation.course_units} units</Chip>
          </div>
        </div>

        <div className="rounded-xl border-l-[3px] border-[#3a7d4e] bg-[#f7f9f7] px-2.5 py-2">
          <ScheduleList allocation={allocation} />
        </div>

        <div className="grid grid-cols-2 gap-2 text-[11px]">
          <div className="flex min-w-0 items-start gap-1.5 text-[#44544a]">
            <MapPin size={14} className="mt-0.5 shrink-0 text-[#3a7d4e]" />
            <span className="truncate">{allocation.room || "No room"}</span>
          </div>
          <div className="flex min-w-0 items-start gap-1.5 text-[#44544a]">
            <CalendarDays size={14} className="mt-0.5 shrink-0 text-[#3a7d4e]" />
            <span className="truncate">
              {allocation.academic_year}, {allocation.semester}
            </span>
          </div>
        </div>
      </div>

      <footer className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-[#edf1ee] px-3 py-2">
        <span className="text-[10px] text-[#9aa59d]">
          Updated {formattedTimestamp(allocation.updated_at)}
        </span>
        <RowActions
          allocation={allocation}
          onEdit={onEdit}
          onDelete={onDelete}
        />
      </footer>
    </article>
  );
}

function CardSkeleton() {
  return (
    <div className="animate-pulse space-y-4 rounded-2xl border border-[#e3eae5] bg-white p-4">
      <div className="flex items-center gap-3">
        <div className="h-10 w-10 rounded-full bg-[#eef3ef]" />
        <div className="flex-1 space-y-2">
          <div className="h-3 w-2/3 rounded bg-[#eef3ef]" />
          <div className="h-2.5 w-1/2 rounded bg-[#f3f6f4]" />
        </div>
      </div>
      <div className="h-3 w-3/4 rounded bg-[#eef3ef]" />
      <div className="h-16 rounded-xl bg-[#f3f6f4]" />
    </div>
  );
}

/* ───────────────────────────── Pickers ───────────────────────────── */

const dropdownCls =
  "absolute z-30 mt-1 max-h-60 w-full overflow-auto rounded-xl border border-[#dfe7e1] bg-white p-1 shadow-[0_12px_32px_-12px_rgba(16,32,20,0.3)]";

function SearchPicker({
  label,
  name,
  value,
  placeholder,
  options,
  selectedLabel,
  onChange,
  error,
  disabled = false,
  helperText,
}: {
  label: string;
  name: string;
  value: string;
  placeholder: string;
  options: { value: string; label: string; detail?: string }[];
  selectedLabel: string;
  onChange: (value: string) => void;
  error?: string[];
  disabled?: boolean;
  helperText?: string;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const visible = options.filter((option) =>
    `${option.label} ${option.detail ?? ""}`
      .toLowerCase()
      .includes(query.toLowerCase()),
  );
  return (
    <label className={`relative ${labelCls}`}>
      <span>{label}</span>
      <input
        name={name}
        value={open ? query : selectedLabel}
        placeholder={placeholder}
        disabled={disabled}
        onFocus={() => {
          setQuery("");
          setOpen(true);
        }}
        onChange={(event) => {
          setQuery(event.target.value);
          setActiveIndex(0);
          if (value) onChange("");
        }}
        onBlur={() => window.setTimeout(() => setOpen(false), 120)}
        onKeyDown={(event) => {
          if (!open) return;
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setActiveIndex((index) => Math.min(index + 1, visible.length - 1));
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setActiveIndex((index) => Math.max(index - 1, 0));
          } else if (event.key === "Enter" && visible[activeIndex]) {
            event.preventDefault();
            onChange(visible[activeIndex].value);
            setQuery("");
            setOpen(false);
          } else if (event.key === "Escape") {
            setOpen(false);
          }
        }}
        className={`mt-1.5 ${fieldCls(Boolean(error?.length))}`}
      />
      {open && (
        <div className={dropdownCls}>
          {visible.length ? (
            visible.map((option, index) => (
              <button
                type="button"
                key={option.value}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  onChange(option.value);
                  setQuery("");
                  setOpen(false);
                }}
                className={`block w-full rounded-lg px-3 py-2.5 text-left text-[12px] transition-colors hover:bg-[#f1f7f3] ${index === activeIndex ? "bg-[#edf6ef]" : ""}`}
              >
                <span className="block font-medium text-[#25342a]">
                  {option.label}
                </span>
                {option.detail && (
                  <span className="mt-0.5 block text-[11px] text-[#829087]">
                    {option.detail}
                  </span>
                )}
              </button>
            ))
          ) : (
            <p className="px-3 py-2.5 text-[12px] text-[#829087]">
              No matches found.
            </p>
          )}
        </div>
      )}
      {helperText && <span className={hintCls}>{helperText}</span>}
      {error?.map((message) => (
        <span className="mt-1 block text-[11px] text-red-700" key={message}>
          {message}
        </span>
      ))}
    </label>
  );
}

function RoomPicker({
  value,
  rooms,
  onChange,
  error,
}: {
  value: string;
  rooms: { room: string; occupied: boolean }[];
  onChange: (value: string) => void;
  error?: string[];
}) {
  const [query, setQuery] = useState(value);
  const [open, setOpen] = useState(false);
  const visible = rooms.filter((item) =>
    item.room.toLowerCase().includes(query.toLowerCase()),
  );
  const normalizedQuery = normalizeRoomValue(query);
  const queryIsKnown = rooms.some((item) => item.room === normalizedQuery);
  return (
    <label className={`relative ${labelCls}`}>
      Room <span className="text-red-600">*</span>
      <input
        name="room"
        value={open ? query : value}
        placeholder="Search or enter a room"
        autoComplete="off"
        onFocus={() => {
          setQuery(value);
          setOpen(true);
        }}
        onChange={(event) => {
          setQuery(event.target.value);
          onChange(event.target.value);
          setOpen(true);
        }}
        onBlur={() => {
          window.setTimeout(() => setOpen(false), 120);
          onChange(normalizeRoomValue(query));
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") setOpen(false);
          if (event.key === "Enter" && open) {
            event.preventDefault();
            onChange(normalizedQuery);
            setQuery(normalizedQuery);
            setOpen(false);
          }
        }}
        className={`mt-1.5 ${fieldCls(Boolean(error?.length))}`}
      />
      {open && (
        <div className={dropdownCls}>
          {visible.map((item) => (
            <button
              type="button"
              key={item.room}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                onChange(item.room);
                setQuery(item.room);
                setOpen(false);
              }}
              className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left text-[12px] transition-colors hover:bg-[#f1f7f3]"
            >
              <span className="font-medium text-[#25342a]">{item.room}</span>
              <span
                className={
                  item.occupied
                    ? "rounded-full bg-amber-50 px-2 py-0.5 text-[11px] text-amber-800"
                    : "rounded-full bg-[#edf6ef] px-2 py-0.5 text-[11px] text-[#28633b]"
                }
              >
                {item.occupied ? "Booked (warning)" : "Available"}
              </span>
            </button>
          ))}
          {normalizedQuery && !queryIsKnown && (
            <button
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                onChange(normalizedQuery);
                setQuery(normalizedQuery);
                setOpen(false);
              }}
              className="block w-full rounded-lg px-3 py-2.5 text-left text-[12px] font-medium text-[#28633b] hover:bg-[#f1f7f3]"
            >
              Use new room: {normalizedQuery}
            </button>
          )}
          {!visible.length && queryIsKnown && (
            <p className="px-3 py-2.5 text-[12px] text-[#829087]">
              This room has an overlapping booking; confirmation is required to proceed.
            </p>
          )}
          {!visible.length && !normalizedQuery && (
            <p className="px-3 py-2.5 text-[12px] text-[#829087]">
              No rooms have been used yet. Enter a new room.
            </p>
          )}
        </div>
      )}
      {error?.map((message) => (
        <span className="mt-1 block text-[11px] text-red-700" key={message}>
          {message}
        </span>
      ))}
    </label>
  );
}

function FieldError({ messages }: { messages?: string[] }) {
  if (!messages?.length) return null;
  return (
    <div className="mt-1 space-y-0.5 text-[11px] text-red-700">
      {messages.map((message) => (
        <p key={message}>{message}</p>
      ))}
    </div>
  );
}

export default function ProfessorAllocation() {
  const { professorId } = useParams<{ professorId?: string }>();
  const navigate = useNavigate();
  const [options, setOptions] = useState<AllocationOptions>({
    programs: [],
    courses: [],
    professors: [],
    rooms: [],
  });
  const [optionsLoading, setOptionsLoading] = useState(true);
  const [allocations, setAllocations] = useState<AllocationPage>({
    items: [],
    total: 0,
    page: 1,
    page_size: 10,
    pages: 0,
  });
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [optionsError, setOptionsError] = useState("");
  const [revision, setRevision] = useState(0);
  const [optionsRevision, setOptionsRevision] = useState(0);
  const [professorSearch, setProfessorSearch] = useState("");
  const [professorPage, setProfessorPage] = useState(1);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState({
    academic_year: "",
    semester: "",
    program_id: "",
    year_level: "",
    section: "",
    professor_id: "",
    class_type: "",
  });
  const [filtersExpanded, setFiltersExpanded] = useState(false);
  const advancedFilterCount = [
    filters.program_id,
    filters.year_level,
    filters.section,
    professorId ? "" : filters.professor_id,
    filters.class_type,
  ].filter(Boolean).length;
  const [editingId, setEditingId] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [activePanel, setActivePanel] = useState<"form" | "roomSchedule">(
    "form",
  );
  const [form, setForm] = useState<AllocationForm>(emptyForm);
  const [formErrors, setFormErrors] = useState<Record<string, string[]>>({});
  const [formValidation, setFormValidation] = useState<ValidationRow | null>(
    null,
  );
  const [confirmation, setConfirmation] =
    useState<ConfirmationPrompt | null>(null);
  const [liveErrors, setLiveErrors] = useState<Record<string, string[]>>({});
  const [liveWarnings, setLiveWarnings] = useState<string[]>([]);
  const [formMessage, setFormMessage] = useState("");
  const [formSaving, setFormSaving] = useState(false);
  const [importRows, setImportRows] = useState<ImportedRow[]>([]);
  const [importValidation, setImportValidation] =
    useState<ValidationResult | null>(null);
  const [selectedImportRowIndex, setSelectedImportRowIndex] = useState<
    number | null
  >(null);
  const [importIssueFilters, setImportIssueFilters] = useState<
    ImportIssueKey[]
  >([]);
  const [importPage, setImportPage] = useState(1);
  const [importOnlyValid, setImportOnlyValid] = useState(false);
  const [importError, setImportError] = useState("");
  const [importBusy, setImportBusy] = useState(false);
  const [importComplete, setImportComplete] = useState("");
  const [exportBusy, setExportBusy] = useState(false);

  const requestConfirmation = (
    prompt: Omit<ConfirmationPrompt, "resolve">,
  ) =>
    new Promise<boolean>((resolve) => {
      setConfirmation({ ...prompt, resolve });
    });

  const resolveConfirmation = (confirmed: boolean) => {
    const pending = confirmation;
    setConfirmation(null);
    pending?.resolve(confirmed);
  };
  const [roomAvailability, setRoomAvailability] = useState<RoomAvailability[]>(
    [],
  );
  const [roomAvailabilityRevision, setRoomAvailabilityRevision] = useState(0);
  const [roomAvailabilityLoading, setRoomAvailabilityLoading] = useState(false);
  const [roomAvailabilityError, setRoomAvailabilityError] = useState("");
  const [roomScheduleOpen, setRoomScheduleOpen] = useState(false);
  const [roomScheduleRoom, setRoomScheduleRoom] = useState("");
  const [roomScheduleAcademicYear, setRoomScheduleAcademicYear] = useState("");
  const [roomScheduleSemester, setRoomScheduleSemester] = useState("");
  const [roomScheduleRows, setRoomScheduleRows] = useState<Allocation[]>([]);
  const [roomScheduleRevision, setRoomScheduleRevision] = useState(0);
  const [roomScheduleError, setRoomScheduleError] = useState("");
  const [roomScheduleLoading, setRoomScheduleLoading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const formElement = useRef<HTMLFormElement>(null);
  const saveAndAdd = useRef(false);
  const lastUsed = useRef<Pick<
    AllocationForm,
    "academic_year" | "semester" | "program" | "year_level"
  > | null>(null);

  useEffect(() => {
    let active = true;
    setOptionsLoading(true);
    setOptionsError("");
    apiClient
      .get<unknown>("/professor-allocations/options")
      .then(async (response) => {
        const normalized = normalizeOptionsResponse(response.data);
        let courses = normalized.options.courses;
        let courseUnitsError = "";
        try {
          const courseResponse =
            await apiClient.get<unknown>("/curriculum/courses");
          const courseRows = objectArray<Record<string, unknown>>(
            Array.isArray(courseResponse.data)
              ? courseResponse.data
              : asRecord(courseResponse.data)?.data,
          );
          const unitsByCourseId = new Map<string, number>();
          for (const course of courseRows) {
            if (
              typeof course.id === "string" &&
              typeof course.units === "number"
            ) {
              unitsByCourseId.set(course.id, course.units);
            }
          }
          courses = courses.map((course) => ({
            ...course,
            units: unitsByCourseId.get(course.id) ?? course.units,
          }));
        } catch (error) {
          courseUnitsError = `Unable to load course units: ${errorMessage(error)}`;
        }
        if (active) {
          setOptions({ ...normalized.options, courses });
          setOptionsError(
            [normalized.error, courseUnitsError].filter(Boolean).join(" "),
          );
        }
      })
      .catch((error: unknown) => {
        if (active) setOptionsError(errorMessage(error));
      })
      .finally(() => {
        if (active) setOptionsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [optionsRevision]);

  useEffect(() => {
    const timer = window.setTimeout(
      () => setDebouncedSearch(search.trim()),
      250,
    );
    return () => window.clearTimeout(timer);
  }, [search]);

  const reload = useCallback(() => setRevision((value) => value + 1), []);
  const retryPageData = useCallback(() => {
    setLoadError("");
    setOptionsError("");
    setRevision((value) => value + 1);
    setOptionsRevision((value) => value + 1);
  }, []);

  useEffect(() => {
    setPage(1);
    setSearch("");
    setDebouncedSearch("");
    setLoadError("");
  }, [professorId]);

  useEffect(() => {
    if (!professorId) {
      setAllocations({
        items: [],
        total: 0,
        page: 1,
        page_size: 10,
        pages: 0,
      });
      setLoading(false);
      return;
    }
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([key, value]) => {
      if (value) params.set(key, value);
    });
    params.set("professor_id", professorId);
    if (debouncedSearch) params.set("search", debouncedSearch);
    params.set("page", String(page));
    params.set("page_size", "10");
    setLoading(true);
    apiClient
      .get<unknown>(`/professor-allocations?${params.toString()}`)
      .then((response) => {
        const normalized = normalizeAllocationResponse(response.data);
        setAllocations(normalized.allocations);
        setLoadError(normalized.error);
      })
      .catch((error: unknown) => setLoadError(errorMessage(error)))
      .finally(() => setLoading(false));
  }, [filters, debouncedSearch, page, professorId, revision]);

  useEffect(() => {
    if (
      !roomScheduleOpen ||
      !roomScheduleRoom ||
      !roomScheduleAcademicYear ||
      !roomScheduleSemester
    ) {
      setRoomScheduleRows([]);
      return;
    }
    let active = true;
    setRoomScheduleLoading(true);
    setRoomScheduleError("");
    const params = new URLSearchParams({
      room: roomScheduleRoom,
      academic_year: roomScheduleAcademicYear,
      semester: roomScheduleSemester,
    });
    apiClient
      .get<unknown>(`/professor-allocations/room-schedule?${params.toString()}`)
      .then((response) => {
        if (!active) return;
        const data = asRecord(response.data);
        const items = data?.items;
        setRoomScheduleRows(normalizeAllocationItems(items));
        if (
          !Array.isArray(items) ||
          objectArray<Record<string, unknown>>(items).length !== items.length
        ) {
          setRoomScheduleError(
            "Unexpected Room Schedule response; expected an items array.",
          );
        }
      })
      .catch((error: unknown) => {
        if (active) setRoomScheduleError(errorMessage(error));
      })
      .finally(() => {
        if (active) setRoomScheduleLoading(false);
      });
    return () => {
      active = false;
    };
  }, [
    roomScheduleOpen,
    roomScheduleRoom,
    roomScheduleAcademicYear,
    roomScheduleSemester,
    roomScheduleRevision,
  ]);

  const selectedProgram = options.programs.find(
    (item) => item.id === form.program,
  );
  const selectedCourse = options.courses.find(
    (item) => item.id === form.course,
  );
  const filteredCourses = useMemo(() => {
    if (!selectedProgram || !form.year_level || !form.semester) return [];
    return options.courses.filter((course) => {
      if (selectedProgram.department_id && course.department_id) {
        return selectedProgram.department_id === course.department_id;
      }
      return (
        Boolean(selectedProgram.department_name) &&
        selectedProgram.department_name?.trim().toLowerCase() ===
          course.department_name?.trim().toLowerCase()
      );
    });
  }, [options.courses, selectedProgram, form.year_level, form.semester]);
  const professorChoices = (options.professors ?? []).map((item) => ({
    value: item.id,
    label: `${item.firstname} ${item.lastname}`,
    detail: `${item.email} · ${item.id}`,
  }));
  const programChoices = (options.programs ?? []).map((item) => ({
    value: item.id,
    label: `${item.code} — ${item.name}`,
    detail: item.department_name ?? "",
  }));
  const courseChoices = (filteredCourses ?? []).map((item) => ({
    value: item.id,
    label: `${item.code} — ${item.title} (${item.units ?? "?"} units)`,
    detail: item.department_name ?? "",
  }));
  const roomAvailabilityByName = new Map(
    (roomAvailability ?? []).map((item) => [item.room, item.occupied]),
  );
  const roomChoices = (options.rooms ?? []).map((room) => ({
    room,
    occupied: roomAvailabilityByName.get(room) ?? false,
  }));

  const showCreateForm = () => {
    setActivePanel("form");
    if (formOpen && !editingId) return;
    setEditingId("");
    const term = detectTerm(new Date(), options.allocation_config);
    setForm(
      emptyForm({
        ...term,
        academic_year: "2026-2027",
        ...lastUsed.current,
        ...(professorId ? { professor: professorId } : {}),
      }),
    );
    setFormErrors({});
    setFormValidation(null);
    setLiveErrors({});
    setLiveWarnings([]);
    setRoomAvailability([]);
    setRoomAvailabilityError("");
    setFormMessage("");
    setFormOpen(true);
  };

  const startEdit = (allocation: Allocation) => {
    setActivePanel("form");
    setEditingId(allocation.id);
    setForm({
      professor: allocation.professor_id,
      program: allocation.program_id,
      course: allocation.course_id,
      year_level: String(allocation.year_level),
      section: allocation.section,
      academic_year: allocation.academic_year,
      semester: allocation.semester,
      class_type: allocation.class_type,
      schedules: (allocation.schedules ?? []).map((schedule) => ({
        ...schedule,
        start_time: schedule.start_time.slice(0, 5),
      })),
      room: allocation.room ?? "",
    });
    setFormErrors({});
    setFormValidation(null);
    setLiveErrors({});
    setLiveWarnings([]);
    setRoomAvailability([]);
    setRoomAvailabilityError("");
    setFormMessage("");
    setFormOpen(true);
  };

  const focusFirstInvalid = (errors: Record<string, string[]>) => {
    const field = Object.keys(errors).find((key) => errors[key]?.length);
    if (!field) return;
    window.requestAnimationFrame(() => {
      const target = formElement.current?.querySelector<HTMLElement>(
        `[name="${field}"], [name^="${field}_"]`,
      );
      target?.focus();
    });
  };

  const submitForm = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormSaving(true);
    setFormMessage("");
    setFormErrors({});
    setFormValidation(null);
    try {
      const body = {
        rows: [
          {
            ...form,
            room:
              form.class_type === "Online" ? "" : normalizeRoomValue(form.room),
            id: editingId || undefined,
          },
        ],
      };
      const checked = await apiClient.post<unknown>(
        "/professor-allocations/validate",
        body,
      );
      const validation = normalizeValidationResponse(checked.data);
      if (!validation) {
        throw new Error(
          "Unexpected allocation validation response; expected a rows array.",
        );
      }
      if (validation.invalidCount) {
        const row = validation.rows[0] ?? null;
        const errors = row?.errors ?? {};
        setFormValidation(row);
        setFormErrors(errors);
        focusFirstInvalid(errors);
        setFormMessage("Please correct all highlighted fields before saving.");
        return;
      }
      const roomConflicts = validation.rows.flatMap(
        (row) => row.room_conflicts ?? [],
      );
      setLiveWarnings(roomConflicts.map((conflict) => conflict.message));
      if (roomConflicts.length > 0) {
        const proceed = await requestConfirmation({
          title: "Room/time warning",
          message: `${roomConflicts.length} low-severity room/time conflict(s) were found. Save this allocation anyway?`,
          confirmLabel: "Save anyway",
        });
        if (!proceed) return;
      }
      if (editingId) {
        await apiClient.patch(`/professor-allocations/${editingId}`, body);
      } else {
        await apiClient.post("/professor-allocations", body);
      }
      lastUsed.current = {
        academic_year: form.academic_year,
        semester: form.semester,
        program: form.program,
        year_level: form.year_level,
      };
      if (saveAndAdd.current && !editingId) {
        setForm(
          emptyForm({
            academic_year: form.academic_year,
            semester: form.semester,
            program: form.program,
            year_level: form.year_level,
            ...(professorId ? { professor: professorId } : {}),
          }),
        );
        setFormErrors({});
        setFormValidation(null);
        setLiveErrors({});
      } else {
        setFormOpen(false);
      }
      saveAndAdd.current = false;
      reload();
    } catch (error) {
      const validation = validationFromError(error);
      if (validation?.rows[0]) {
        const row = validation.rows[0];
        setFormValidation(row);
        setFormErrors(row.errors);
        focusFirstInvalid(row.errors);
      }
      setFormMessage(errorMessage(error));
    } finally {
      saveAndAdd.current = false;
      setFormSaving(false);
    }
  };

  const removeAllocation = async (allocation: Allocation) => {
    const proceed = await requestConfirmation({
      title: "Delete allocation?",
      message: `Delete the ${allocation.course_code} allocation for Section ${allocation.section}?`,
      confirmLabel: "Delete allocation",
      destructive: true,
    });
    if (!proceed) return;
    try {
      await apiClient.delete(`/professor-allocations/${allocation.id}`);
      reload();
    } catch (error) {
      setLoadError(errorMessage(error));
    }
  };

  const resetImport = () => {
    setImportRows([]);
    setImportValidation(null);
    setImportOnlyValid(false);
    setSelectedImportRowIndex(null);
    setImportIssueFilters([]);
    setImportPage(1);
    setImportError("");
    setImportComplete("");
    if (fileInput.current) fileInput.current.value = "";
  };

  const selectImportFile = async (file?: File) => {
    if (!file) return;
    setImportError("");
    setImportComplete("");
    setSelectedImportRowIndex(null);
    setImportIssueFilters([]);
    setImportPage(1);
    setImportBusy(true);
    try {
      const parsed = await parseAllocationFile(file);
      setImportRows(parsed);
      const checked = await apiClient.post<unknown>(
        "/professor-allocations/validate",
        { rows: parsed, import_mode: true },
      );
      const validation = normalizeValidationResponse(checked.data);
      if (!validation) {
        throw new Error(
          "Unexpected import validation response; expected a rows array.",
        );
      }
      setImportValidation(validation);
    } catch (error) {
      setImportError(errorMessage(error));
      setImportRows([]);
      setImportValidation(null);
    } finally {
      setImportBusy(false);
    }
  };

  const confirmImport = async () => {
    if (
      !importValidation ||
      (importValidation.invalidCount > 0 && !importOnlyValid)
    )
      return;
    const roomConflictCount = importValidation.rows.reduce(
      (count, row) => count + (row.room_conflicts?.length ?? 0),
      0,
    );
    if (roomConflictCount > 0) {
      const proceed = await requestConfirmation({
        title: "Room/time warnings",
        message: `${roomConflictCount} low-severity room/time conflict(s) were found. Import the valid rows anyway?`,
        confirmLabel: "Import anyway",
      });
      if (!proceed) return;
    }
    setImportBusy(true);
    setImportError("");
    try {
      const response = await apiClient.post<{
        inserted: number;
        updated: number;
        skipped: number;
      }>("/professor-allocations/import", {
        rows: importRows,
        import_only_valid: importOnlyValid,
      });
      const completionMessage = `Added ${response.data.inserted} new allocation${response.data.inserted === 1 ? "" : "s"}; updated ${response.data.updated} existing allocation${response.data.updated === 1 ? "" : "s"}; skipped ${response.data.skipped} error row${response.data.skipped === 1 ? "" : "s"}.`;
      reload();
      resetImport();
      setImportComplete(completionMessage);
    } catch (error) {
      const validation = validationFromError(error);
      if (validation) setImportValidation(validation);
      setImportError(errorMessage(error));
    } finally {
      setImportBusy(false);
    }
  };

  const exportAllocations = async () => {
    setExportBusy(true);
    setLoadError("");
    try {
      const exported: Allocation[] = [];
      let totalPages = 1;
      for (let currentPage = 1; currentPage <= totalPages; currentPage += 1) {
        const params = new URLSearchParams();
        Object.entries(filters).forEach(([key, value]) => {
          if (value) params.set(key, value);
        });
        if (professorId) params.set("professor_id", professorId);
        if (debouncedSearch) params.set("search", debouncedSearch);
        params.set("page", String(currentPage));
        params.set("page_size", "100");
        const response = await apiClient.get<unknown>(
          `/professor-allocations?${params.toString()}`,
        );
        const normalized = normalizeAllocationResponse(response.data);
        if (normalized.error) throw new Error(normalized.error);
        exported.push(...normalized.allocations.items);
        totalPages = normalized.allocations.pages;
      }
      const rows: AllocationExportRow[] = exported.map((allocation) => ({
        professor_email: allocation.professor_email,
        program_code: allocation.program_code,
        course_code: allocation.course_code,
        course_title: allocation.course_title,
        year_level: allocation.year_level,
        section: allocation.section,
        academic_year: allocation.academic_year,
        semester: allocation.semester,
        class_type: allocation.class_type,
        room: allocation.room,
        course_units: allocation.course_units,
        schedules: (allocation.schedules ?? []).map((schedule) => ({
          day_of_week: schedule.day_of_week,
          start_time: schedule.start_time,
          end_time: schedule.end_time ?? "",
          hours: schedule.hours ?? 0,
        })),
      }));
      await downloadAllocationExport(rows);
    } catch (error) {
      setLoadError(errorMessage(error));
    } finally {
      setExportBusy(false);
    }
  };

  const updateForm = <K extends keyof AllocationForm>(
    key: K,
    value: AllocationForm[K],
  ) => {
    setForm((current) => ({ ...current, [key]: value }));
    setFormErrors((current) => ({ ...current, [key]: [] }));
    setFormValidation(null);
    setLiveErrors((current) => ({ ...current, [key]: [] }));
    setLiveWarnings([]);
    setFormMessage("");
  };

  useEffect(() => {
    if (
      !formOpen ||
      !selectedCourse ||
      !form.professor ||
      !form.program ||
      !form.year_level ||
      !form.section ||
      !form.academic_year ||
      !form.semester
    ) {
      setLiveErrors({});
      setLiveWarnings([]);
      return;
    }
    const expectedDays = sessionHours(
      Number(selectedCourse.units),
      options.allocation_config,
    ).length;
    if (
      !expectedDays ||
      form.schedules.length !== expectedDays ||
      form.schedules.some(
        (schedule) => !schedule.day_of_week || !schedule.start_time,
      )
    ) {
      setLiveErrors({});
      setLiveWarnings([]);
      return;
    }
    let active = true;
    const timer = window.setTimeout(() => {
      apiClient
        .post<unknown>("/professor-allocations/validate", {
          rows: [
            {
              ...form,
              room:
                form.class_type === "Online"
                  ? ""
                  : normalizeRoomValue(form.room),
              id: editingId || undefined,
            },
          ],
        })
        .then((response) => {
          if (!active) return;
          const validation = normalizeValidationResponse(response.data);
          if (!validation) {
            setFormMessage(
              "Live validation returned an unexpected response shape.",
            );
            return;
          }
          setLiveErrors(validation.rows[0]?.errors ?? {});
          setLiveWarnings(
            (validation.rows[0]?.room_conflicts ?? []).map(
              (conflict) => conflict.message,
            ),
          );
          setFormMessage("");
        })
        .catch((error: unknown) => {
          if (active)
            setFormMessage(`Live validation failed: ${errorMessage(error)}`);
        });
    }, 350);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [form, formOpen, editingId, selectedCourse, options.allocation_config]);

  useEffect(() => {
    if (
      !formOpen ||
      form.class_type === "Online" ||
      !form.academic_year ||
      !form.semester ||
      !selectedCourse
    ) {
      setRoomAvailability([]);
      setRoomAvailabilityLoading(false);
      setRoomAvailabilityError("");
      return;
    }
    const hours = sessionHours(
      Number(selectedCourse.units),
      options.allocation_config,
    );
    const schedules = form.schedules.flatMap((schedule, index) => {
      const end = endTime(schedule.start_time, hours[index] ?? 0);
      return schedule.start_time && end
        ? [
            {
              day_of_week: schedule.day_of_week,
              start_time: schedule.start_time,
              end_time: end,
            },
          ]
        : [];
    });
    if (!schedules.length) {
      setRoomAvailability([]);
      setRoomAvailabilityLoading(false);
      setRoomAvailabilityError("");
      return;
    }
    let active = true;
    const timer = window.setTimeout(() => {
      setRoomAvailabilityLoading(true);
      setRoomAvailabilityError("");
      apiClient
        .post<unknown>("/professor-allocations/room-availability", {
          academic_year: form.academic_year,
          semester: form.semester,
          schedules,
          exclude_id: editingId || undefined,
        })
        .then((response) => {
          if (!active) return;
          const data = asRecord(response.data);
          if (!Array.isArray(data?.rooms)) {
            setRoomAvailability([]);
            setRoomAvailabilityError(
              "Unexpected room availability response; expected a rooms array.",
            );
            return;
          }
          setRoomAvailability(
            objectArray<Record<string, unknown>>(data.rooms)
              .filter(
                (room) =>
                  typeof room.room === "string" &&
                  typeof room.occupied === "boolean",
              )
              .map((room) => ({
                room: room.room as string,
                occupied: room.occupied as boolean,
              })),
          );
        })
        .catch((error: unknown) => {
          if (active) setRoomAvailabilityError(errorMessage(error));
        })
        .finally(() => {
          if (active) setRoomAvailabilityLoading(false);
        });
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [
    formOpen,
    form.class_type,
    form.academic_year,
    form.semester,
    form.schedules,
    selectedCourse,
    options.allocation_config,
    editingId,
    roomAvailabilityRevision,
  ]);

  const displayedErrors = { ...liveErrors, ...formErrors };
  const groupedFormErrors = formErrorGroups(formValidation);
  const requiredHours = selectedCourse
    ? sessionHours(Number(selectedCourse.units), options.allocation_config)
    : [];
  const totalScheduledHours = form.schedules.reduce(
    (total, schedule, index) => total + (requiredHours[index] ?? 0),
    0,
  );
  const liveScheduleMessages = liveErrors.schedules ?? [];
  const scheduleTimeOptions = timeChoices(options.allocation_config);
  const [allocSortBy, setAllocSortBy] = useState<"default" | "course" | "year_section" | "term" | "class_type">("default");
  const [allocSortDir, setAllocSortDir] = useState<"asc" | "desc">("asc");
  const handleAllocSort = (field: Exclude<typeof allocSortBy, "default">) => {
    if (allocSortBy === field) {
      if (allocSortDir === "asc") setAllocSortDir("desc");
      else {
        setAllocSortBy("default");
        setAllocSortDir("asc");
      }
    } else {
      setAllocSortBy(field);
      setAllocSortDir("asc");
    }
  };
  const allocationItems = useMemo(() => {
    const base = Array.isArray(allocations.items) ? allocations.items : [];
    if (allocSortBy === "default") return base;
    const dir = allocSortDir === "asc" ? 1 : -1;
    return [...base].sort((a, b) => {
      switch (allocSortBy) {
        case "course":
          return dir * (a.course_code || "").localeCompare(b.course_code || "");
        case "year_section":
          return (
            dir *
            `${a.year_level}-${a.section}`.localeCompare(`${b.year_level}-${b.section}`)
          );
        case "term":
          return (
            dir *
            `${a.academic_year}-${a.semester}`.localeCompare(`${b.academic_year}-${b.semester}`)
          );
        case "class_type":
          return dir * (a.class_type || "").localeCompare(b.class_type || "");
        default:
          return 0;
      }
    });
  }, [allocations.items, allocSortBy, allocSortDir]);
  const roomScheduleItems = Array.isArray(roomScheduleRows)
    ? roomScheduleRows
    : [];

  const importValidationByRow = useMemo(() => {
    const map = new Map<number, ValidationRow>();
    for (const result of importValidation?.rows ?? []) {
      map.set(result.index, result);
    }
    return map;
  }, [importValidation]);
  const importErrorReport = useMemo<AllocationErrorReportRow[]>(() => {
    const report: AllocationErrorReportRow[] = [];
    for (const result of importValidation?.rows ?? []) {
      const imported = importRows[result.index - 1];
      const rowNumber = imported?.rowNumber ?? result.index + 1;
      const roomConflictMessages = new Set(
        (result.room_conflicts ?? []).map((conflict) => conflict.message),
      );
      for (const [field, messages] of Object.entries(result.errors ?? {})) {
        for (const message of messages) {
          if (field === "room" && roomConflictMessages.has(message)) continue;
          const value =
            field === "room"
              ? imported?.room
              : field === "class_type"
                ? imported?.class_type
                : "";
          report.push({
            row_number: rowNumber,
            column: FIELD_LABELS[field] ?? field,
            value: value ?? "",
            message,
          });
        }
      }
      for (const conflict of result.room_conflicts ?? []) {
        const conflictingIndex = conflict.conflict_row;
        const conflictingRowNumber =
          conflict.conflict_source === "file" && conflictingIndex
            ? importRows[conflictingIndex - 1]?.rowNumber
            : undefined;
        report.push({
          row_number: rowNumber,
          column: "Room",
          value: conflict.value,
          source:
            conflict.conflict_source === "database"
              ? "Database record"
              : `Row ${conflictingRowNumber ?? conflictingIndex} of this file`,
          message: roomConflictDescription(
            conflict,
            rowNumber,
            conflictingRowNumber,
          ),
        });
      }
      for (const warning of result.warnings ?? []) {
        report.push({
          row_number: rowNumber,
          column: "Class Type",
          value: imported?.class_type ?? "",
          message: warning,
        });
      }
    }
    return report;
  }, [importRows, importValidation]);
  const selectedImportRow =
    selectedImportRowIndex === null
      ? null
      : importRows[selectedImportRowIndex] ?? null;
  const selectedImportValidation =
    selectedImportRowIndex === null
      ? null
      : (importValidationByRow.get(selectedImportRowIndex + 1) ?? null);
  const selectedImportErrorGroups = formErrorGroups(selectedImportValidation);
  const selectedImportRoomConflicts =
    selectedImportValidation?.room_conflicts ?? [];
  const selectedImportConflictMessages = new Set(
    selectedImportRoomConflicts.map((conflict) => conflict.message),
  );
  const selectedImportWarnings = (selectedImportValidation?.warnings ?? []).filter(
    (warning) => !selectedImportConflictMessages.has(warning),
  );
  const importIssueCategories = useMemo(() => {
    const categoryCounts = new Map<ImportIssueKey, number>(
      IMPORT_ISSUE_CATEGORIES.map((category) => [category.key, 0]),
    );
    for (const validation of importValidation?.rows ?? []) {
      for (const key of importIssueKeys(validation)) {
        categoryCounts.set(key, (categoryCounts.get(key) ?? 0) + 1);
      }
    }

    return IMPORT_ISSUE_CATEGORIES.map((category) => ({
      ...category,
      count: categoryCounts.get(category.key) ?? 0,
    })).sort((left, right) => {
      const byFrequency = right.count - left.count;
      if (byFrequency !== 0) return byFrequency;
      if (left.severity !== right.severity)
        return left.severity === "high" ? -1 : 1;
      return (
        IMPORT_ISSUE_CATEGORIES.findIndex(
          (category) => category.key === left.key,
        ) -
        IMPORT_ISSUE_CATEGORIES.findIndex(
          (category) => category.key === right.key,
        )
      );
    });
  }, [importValidation]);
  const visibleImportRows = useMemo(
    () =>
      importRows
        .map((row, index) => {
          const validation = importValidationByRow.get(index + 1) ?? null;
          return {
            row,
            index,
            issueKeys: importIssueKeys(validation),
            issueCount: importIssueCount(validation),
          };
        })
        .filter(
          (item) =>
            importIssueFilters.length === 0 ||
            importIssueFilters.some((key) => item.issueKeys.has(key)),
        )
        .sort(
          (left, right) =>
            right.issueCount - left.issueCount ||
            left.row.rowNumber - right.row.rowNumber,
        ),
    [importRows, importValidationByRow, importIssueFilters],
  );
  const importPageCount = Math.max(
    1,
    Math.ceil(visibleImportRows.length / IMPORT_PAGE_SIZE),
  );
  const currentImportPage = Math.min(importPage, importPageCount);
  const paginatedImportRows = useMemo(() => {
    const start = (currentImportPage - 1) * IMPORT_PAGE_SIZE;
    return visibleImportRows.slice(start, start + IMPORT_PAGE_SIZE);
  }, [visibleImportRows, currentImportPage]);

  const selectedProfessor = useMemo(
    () =>
      professorId
        ? options.professors.find((item) => item.id === professorId) ?? null
        : null,
    [options.professors, professorId],
  );
  const [profSortBy, setProfSortBy] = useState<"default" | "name" | "email">("default");
  const [profSortDir, setProfSortDir] = useState<"asc" | "desc">("asc");
  const handleProfSort = (field: Exclude<typeof profSortBy, "default">) => {
    if (profSortBy === field) {
      if (profSortDir === "asc") setProfSortDir("desc");
      else {
        setProfSortBy("default");
        setProfSortDir("asc");
      }
    } else {
      setProfSortBy(field);
      setProfSortDir("asc");
    }
    setProfessorPage(1);
  };
  const filteredProfessors = useMemo(() => {
    const term = professorSearch.trim().toLowerCase();
    const filtered = !term
      ? options.professors
      : options.professors.filter((item) => {
          const fullName = professorName(item).toLowerCase();
          return (
            fullName.includes(term) ||
            item.email.toLowerCase().includes(term)
          );
        });
    if (profSortBy === "default") return filtered;
    const dir = profSortDir === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      switch (profSortBy) {
        case "name":
          return dir * professorName(a).localeCompare(professorName(b));
        case "email":
          return dir * a.email.localeCompare(b.email);
        default:
          return 0;
      }
    });
  }, [options.professors, professorSearch, profSortBy, profSortDir]);
  const PROFESSOR_PAGE_SIZE = 10;
  const professorPageCount = Math.max(
    1,
    Math.ceil(filteredProfessors.length / PROFESSOR_PAGE_SIZE),
  );
  const currentProfessorPage = Math.min(professorPage, professorPageCount);
  const paginatedProfessors = useMemo(() => {
    const start = (currentProfessorPage - 1) * PROFESSOR_PAGE_SIZE;
    return filteredProfessors.slice(start, start + PROFESSOR_PAGE_SIZE);
  }, [filteredProfessors, currentProfessorPage]);

  const detailTitle = selectedProfessor
    ? professorName(selectedProfessor)
    : allocationItems[0]
      ? professorName(allocationItems[0])
      : "Professor Allocated Subjects";
  const detailSubtitle =
    selectedProfessor?.email ??
    allocationItems[0]?.professor_email ??
    "View and manage allocated subjects for this instructor.";

  return (
    <div className="min-w-0 w-full max-w-full space-y-5">
      {professorId && (
        <div>
          <button
            type="button"
            onClick={() => navigate("/professor-allocation")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[12px] font-semibold text-[#28633b] transition-colors hover:bg-[#edf6ef] ${focusRing}`}
          >
            <ArrowLeft size={15} />
            Back to Professors
          </button>
        </div>
      )}
      <PageTitle
        title={professorId ? detailTitle : "Professor Subject Allocation"}
        subtitle={
          professorId
            ? detailSubtitle
            : "Select a professor to view and manage their allocated subjects."
        }
        action={
          <div className="grid w-full grid-cols-2 gap-2 xl:flex xl:w-auto">
            <GhostButton
              
              onClick={() => void exportAllocations()}
              disabled={exportBusy}
            >
              <Download size={15} />{" "}
              <span className="sm:hidden">
                {exportBusy ? "Exporting…" : "Export"}
              </span>
              <span className="hidden sm:inline">
                {exportBusy ? "Exporting…" : "Export Excel"}
              </span>
            </GhostButton>
            <GhostButton
              
              onClick={() => void downloadAllocationTemplate()}
            >
              <Download size={15} />
              <span className="sm:hidden">Template</span>
              <span className="hidden sm:inline">Template</span>
            </GhostButton>
            <GhostButton
              
              onClick={() => fileInput.current?.click()}
            >
              <FileUp size={15} />
              <span className="sm:hidden">Import</span>
              <span className="hidden sm:inline">Import Excel</span>
            </GhostButton>
            <GhostButton
              
              onClick={() => {
                const term = detectTerm(new Date(), options.allocation_config);
                setActivePanel("roomSchedule");
                setRoomScheduleRoom(options.rooms[0] ?? "");
                setRoomScheduleAcademicYear("2026-2027");
                setRoomScheduleSemester(term.semester);
                setRoomScheduleOpen(true);
              }}
            >
              Room Schedule
            </GhostButton>
            <PrimaryButton
              className="col-span-2 w-full justify-center whitespace-nowrap xl:col-span-1 xl:w-auto"
              onClick={showCreateForm}
            >
              <Plus size={16} /> New Allocation
            </PrimaryButton>
          </div>
        }
      />
      <input
        ref={fileInput}
        type="file"
        accept=".xlsx,.xls,.csv"
        className="hidden"
        onChange={(event) => void selectImportFile(event.target.files?.[0])}
      />

      {(loadError || optionsError) && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-800"
        >
          <div className="min-w-0 space-y-1">
            {loadError && <p>{loadError}</p>}
            {optionsError && <p>{optionsError}</p>}
          </div>
          <GhostButton type="button" onClick={retryPageData}>
            Retry
          </GhostButton>
        </div>
      )}
      {importComplete && (
        <p
          role="status"
          className="rounded-2xl border border-[#cfe5d5] bg-[#edf6ef] px-4 py-3 text-[13px] text-[#28633b]"
        >
          {importComplete}
        </p>
      )}

      {(importBusy || importRows.length > 0 || importError) && (
        <Card className={`space-y-4 ${panelCls}`}>
          <PanelHeader
            title="Excel Import Preview"
            subtitle="Upload → Parse → Validate → Preview → Confirm → Commit. No records are saved before confirmation."
            closeLabel="Close import preview"
            onClose={resetImport}
          />
          {importBusy && (
            <p className="animate-pulse text-[13px] text-[#526257]">
              Processing the workbook…
            </p>
          )}
          {importError && (
            <p
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 p-3 text-[12px] text-red-800"
            >
              {importError}
            </p>
          )}
          {importValidation && (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="green">{importValidation.validCount} valid</Badge>
                <Badge tone={importValidation.invalidCount ? "red" : "gray"}>
                  {importValidation.invalidCount} high-severity error(s)
                </Badge>
                <Badge>{importRows.length} rows total</Badge>
                {importValidation.rows.some((row) => row.warnings?.length) && (
                  <Badge tone="amber">
                    {importValidation.rows.reduce(
                      (count, row) => count + (row.warnings?.length ?? 0),
                      0,
                    )}{" "}
                    warning(s)
                  </Badge>
                )}
                {importErrorReport.length > 0 && (
                  <GhostButton
                    onClick={() =>
                      void downloadAllocationErrorReport(importErrorReport)
                    }
                  >
                    <Download size={14} /> Export error report (.xlsx)
                  </GhostButton>
                )}
              </div>
              <div className="rounded-xl border border-[#e3eae5] bg-[#fafbfa] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[12px] font-semibold text-[#35443a]">
                      Filter by issue type
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#829087]">
                      Most common issues appear first. Multiple filters show
                      rows with any selected issue.
                    </p>
                  </div>
                  {importIssueFilters.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setImportIssueFilters([]);
                        setImportPage(1);
                      }}
                      className="rounded-lg px-2 py-1 text-[11px] font-semibold text-[#28633b] hover:bg-[#edf6ef]"
                    >
                      Clear filters
                    </button>
                  )}
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2 lg:flex lg:flex-wrap">
                  {importIssueCategories.map((category) => (
                    <label
                      key={category.key}
                      className={`inline-flex w-full cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-2 text-[11px] lg:w-auto ${
                        category.count === 0
                          ? "cursor-not-allowed border-[#edf1ee] bg-white text-[#9aa59d]"
                          : importIssueFilters.includes(category.key)
                            ? "border-[#3a7d4e] bg-[#edf6ef] text-[#28633b]"
                            : "border-[#e3eae5] bg-white text-[#526257] hover:border-[#c5d3c9]"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={importIssueFilters.includes(category.key)}
                        disabled={category.count === 0}
                        onChange={(event) => {
                          setImportPage(1);
                          setImportIssueFilters((current) =>
                            event.target.checked
                              ? [...current, category.key]
                              : current.filter((key) => key !== category.key),
                          );
                        }}
                        className="h-3.5 w-3.5 accent-[#3a7d4e]"
                      />
                      <span>
                        {category.label}{" "}
                        <strong className="tabular-nums">
                          {category.count}
                        </strong>
                      </span>
                    </label>
                  ))}
                </div>
              </div>
              <div className="space-y-2 xl:hidden">
                {visibleImportRows.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-[#d5e0d8] px-3 py-8 text-center text-[12px] text-[#829087]">
                    {importIssueFilters.length > 0
                      ? "No rows match the selected issue filters."
                      : "No allocation rows are available in this preview."}
                  </p>
                ) : (
                  paginatedImportRows.map(({ row, index, issueKeys }) => {
                    const validationRow = importValidationByRow.get(
                      index + 1,
                    );
                    const hasErrors = Object.keys(
                      validationRow?.errors ?? {},
                    ).length > 0;
                    const action =
                      validationRow?.action ?? (hasErrors ? "error" : "new");
                    const hasIssues = issueKeys.size > 0;
                    return (
                      <article
                        key={row.rowNumber}
                        className={`rounded-xl border p-3 ${
                          hasErrors
                            ? "border-red-200 bg-red-50/50"
                            : (validationRow?.warnings?.length ?? 0) > 0
                              ? "border-amber-200 bg-amber-50/50"
                              : "border-[#e3eae5] bg-white"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-[10px] font-semibold uppercase tracking-wide text-[#829087]">
                              Spreadsheet row {row.rowNumber}
                            </p>
                            <h3 className="mt-0.5 truncate text-[13px] font-semibold text-[#17231a]">
                              {row.professor}
                            </h3>
                            <p className="mt-1 break-words text-[11px] leading-snug text-[#526257]">
                              {row.course} · {row.program} · Year{" "}
                              {row.year_level}, Section {row.section}
                            </p>
                          </div>
                          <div className="flex shrink-0 flex-col items-end gap-1">
                            {action === "error" ? (
                              <Badge tone="red">Error</Badge>
                            ) : action === "edited" ? (
                              <Badge tone="gray">Edited</Badge>
                            ) : (
                              <Badge tone="green">New</Badge>
                            )}
                            {(validationRow?.room_conflicts?.length ?? 0) >
                              0 && <Badge tone="amber">Warning</Badge>}
                          </div>
                        </div>
                        <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-[#e3eae5] pt-3">
                          {importIssueCategories.map((category) => {
                            const hasIssue = issueKeys.has(category.key);
                            return (
                              <div
                                key={category.key}
                                className="flex min-w-0 items-center gap-1.5"
                              >
                                <span
                                  role="img"
                                  aria-label={
                                    hasIssue
                                      ? `${category.label} detected`
                                      : `${category.label} not detected`
                                  }
                                  className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                                    hasIssue
                                      ? category.severity === "high"
                                        ? "bg-red-100 text-red-700"
                                        : "bg-amber-100 text-amber-700"
                                      : "text-[#c0c9c3]"
                                  }`}
                                >
                                  {hasIssue ? "✓" : "—"}
                                </span>
                                <span className="min-w-0 text-[10px] leading-tight text-[#526257]">
                                  {category.label}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                        {hasIssues && (
                          <div className="mt-3 flex justify-end border-t border-[#e3eae5] pt-2">
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedImportRowIndex(index)
                              }
                              className="rounded-lg px-3 py-1.5 text-[11px] font-semibold text-[#28633b] hover:bg-[#edf6ef]"
                            >
                              View details
                            </button>
                          </div>
                        )}
                      </article>
                    );
                  })
                )}
              </div>
              <div className="hidden overflow-auto rounded-2xl border border-[#e3eae5] xl:block">
                <table className="w-full min-w-[760px] text-left text-[11px]">
                  <thead className="sticky top-0 bg-[#f4f8f5] text-[#5d6c62]">
                    <tr>
                      <th className="px-3 py-2.5 font-semibold">Result</th>
                      <th className="px-3 py-2.5 font-semibold">Row</th>
                      <th className="px-3 py-2.5 font-semibold">Professor</th>
                      <th className="px-3 py-2.5 font-semibold">
                        Course / section
                      </th>
                      {importIssueCategories.map((category) => (
                        <th
                          key={category.key}
                          title={`${category.label} · ${category.severity === "high" ? "high" : "low"} severity · ${category.count} row(s)`}
                          className="max-w-32 px-2 py-2.5 text-center font-semibold"
                        >
                          <span className="block leading-tight">
                            {category.label}
                          </span>
                          <span
                            className={`mt-1 block text-[9px] font-medium ${
                              category.severity === "high"
                                ? "text-red-700"
                                : "text-amber-700"
                            }`}
                          >
                            {category.severity === "high"
                              ? "High severity"
                              : "Low severity"}
                          </span>
                        </th>
                      ))}
                      <th className="px-3 py-2.5 font-semibold">Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleImportRows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={5 + importIssueCategories.length}
                          className="px-3 py-8 text-center text-[#829087]"
                        >
                          {importIssueFilters.length > 0
                            ? "No rows match the selected issue filters."
                            : "No allocation rows are available in this preview."}
                        </td>
                      </tr>
                    ) : (
                      paginatedImportRows.map(({ row, index, issueKeys }) => {
                      const validationRow = importValidationByRow.get(
                        index + 1,
                      );
                      const rowErrors = validationRow?.errors ?? {};
                      const hasErrors = Object.keys(rowErrors).length > 0;
                      const action =
                        validationRow?.action ?? (hasErrors ? "error" : "new");
                      const rowWarnings = validationRow?.warnings ?? [];
                      const hasIssues = issueKeys.size > 0;
                      return (
                        <tr
                          key={row.rowNumber}
                          className={`border-t border-[#edf1ee] align-top ${hasErrors ? "bg-red-50/60" : rowWarnings.length ? "bg-amber-50/60" : ""}`}
                        >
                          <td className="space-y-1 whitespace-nowrap px-3 py-2.5">
                            {action === "error" ? (
                              <Badge tone="red">Error Allocation</Badge>
                            ) : action === "edited" ? (
                              <Badge tone="gray">Edited Allocation</Badge>
                            ) : (
                              <Badge tone="green">New Allocation</Badge>
                            )}
                            {rowWarnings.length > 0 && (
                              <Badge tone="amber">Low severity</Badge>
                            )}
                          </td>
                          <td className="px-3 py-2.5">{row.rowNumber}</td>
                          <td className="max-w-40 px-3 py-2.5 font-medium text-[#25342a]">
                            <span className="block truncate">{row.professor}</span>
                          </td>
                          <td className="px-3 py-2.5">
                            <span className="block font-medium text-[#25342a]">
                              {row.course}
                            </span>
                            <span className="block text-[10px] text-[#829087]">
                              {row.program} · Year {row.year_level} · Section{" "}
                              {row.section}
                            </span>
                          </td>
                          {importIssueCategories.map((category) => {
                            const hasIssue = issueKeys.has(category.key);
                            return (
                              <td
                                key={category.key}
                                className="px-2 py-2.5 text-center"
                              >
                                <span
                                  role="img"
                                  aria-label={
                                    hasIssue
                                      ? `${category.label} detected`
                                      : `${category.label} not detected`
                                  }
                                  title={
                                    hasIssue
                                      ? `${category.label} detected`
                                      : undefined
                                  }
                                  className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-[13px] font-bold ${
                                    hasIssue
                                      ? category.severity === "high"
                                        ? "bg-red-100 text-red-700"
                                        : "bg-amber-100 text-amber-700"
                                      : "text-[#c0c9c3]"
                                  }`}
                                >
                                  {hasIssue ? "✓" : "—"}
                                </span>
                              </td>
                            );
                          })}
                          <td className="px-3 py-2.5">
                            {hasIssues ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setSelectedImportRowIndex(index)
                                }
                                className="rounded-lg px-2 py-1 text-[11px] font-semibold text-[#28633b] hover:bg-[#edf6ef]"
                              >
                                View
                              </button>
                            ) : (
                              <span className="text-[10px] text-[#829087]">
                                —
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                    )}
                  </tbody>
                </table>
              </div>
              {visibleImportRows.length > 0 && (
                <TablePagination
                  total={visibleImportRows.length}
                  page={currentImportPage}
                  pageSize={IMPORT_PAGE_SIZE}
                  onPageChange={setImportPage}
                  itemLabel="results"
                />
              )}
              {importValidation.invalidCount > 0 && (
                <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[#e3eae5] bg-[#fafbfa] p-3 text-[12px] text-[#35443a]">
                  <input
                    type="checkbox"
                    checked={importOnlyValid}
                    onChange={(event) =>
                      setImportOnlyValid(event.target.checked)
                    }
                    className="mt-0.5 h-4 w-4 accent-[#3a7d4e]"
                  />
                  <span>
                    <strong>Import only valid rows</strong> — commit{" "}
                    {importValidation.validCount} valid row(s) and skip{" "}
                    {importValidation.invalidCount} row(s) with high-severity errors.
                  </span>
                </label>
              )}
              <div className="flex flex-col gap-3 border-t border-[#edf1ee] pt-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-[11px] leading-relaxed text-[#728078]">
                  Default mode is all-or-nothing. Any invalid row prevents the
                  entire import.
                </p>
                <PrimaryButton
                  className="w-full justify-center sm:w-auto"
                  onClick={() => void confirmImport()}
                  disabled={
                    importBusy ||
                    (importValidation.invalidCount > 0 && !importOnlyValid) ||
                    importValidation.validCount === 0
                  }
                >
                  Confirm Import
                </PrimaryButton>
              </div>
            </>
          )}
        </Card>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
      {roomScheduleOpen && (
        <Card
          className={`space-y-5 ${panelCls}`}
          style={{ order: activePanel === "roomSchedule" ? -1 : 0 }}
        >
          <PanelHeader
            title="Room Schedule"
            subtitle="Read-only weekly view of Face to Face and Hybrid room bookings."
            closeLabel="Close room schedule"
            onClose={() => setRoomScheduleOpen(false)}
          />
          <div className="grid gap-3 sm:grid-cols-3">
            <label className={labelCls}>
              Room
              <Select
                value={roomScheduleRoom}
                onChange={(event) => setRoomScheduleRoom(event.target.value)}
                className={fieldCls()}
              >
                <option value="">Select a room</option>
                {(options.rooms ?? []).map((room) => (
                  <option key={room}>{room}</option>
                ))}
              </Select>
              {(options.rooms ?? []).length === 0 && (
                <span className={hintCls}>No rooms have been saved yet.</span>
              )}
            </label>
            <label className={labelCls}>
              Academic Year
              <Select
                value={roomScheduleAcademicYear}
                onChange={(event) =>
                  setRoomScheduleAcademicYear(event.target.value)
                }
                className={fieldCls()}
              >
                {ACADEMIC_YEARS.map((academicYear) => (
                  <option key={academicYear} value={academicYear}>
                    {academicYear}
                  </option>
                ))}
              </Select>
            </label>
            <label className={labelCls}>
              Semester
              <Select
                value={roomScheduleSemester}
                onChange={(event) =>
                  setRoomScheduleSemester(event.target.value)
                }
                className={fieldCls()}
              >
                <option value="">Select semester</option>
                {SEMESTERS.map((semester) => (
                  <option key={semester}>{semester}</option>
                ))}
              </Select>
            </label>
          </div>
          {roomScheduleError && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-3 text-[12px] text-red-800"
            >
              <p>{roomScheduleError}</p>
              <GhostButton
                type="button"
                onClick={() =>
                  setRoomScheduleRevision((revision) => revision + 1)
                }
              >
                Retry
              </GhostButton>
            </div>
          )}
          <div className="overflow-hidden rounded-2xl border border-[#e3eae5] divide-y divide-[#edf1ee]">
            {DAYS.map((day) => {
              const sessions = roomScheduleItems
                .flatMap((allocation) =>
                  (allocation.schedules ?? [])
                    .filter((schedule) => schedule.day_of_week === day)
                    .map((schedule) => ({ allocation, schedule })),
                )
                .sort((first, second) =>
                  first.schedule.start_time.localeCompare(
                    second.schedule.start_time,
                  ),
                );
              return (
                <section
                  key={day}
                  className="grid gap-2 p-3 sm:grid-cols-[7.5rem_1fr] sm:gap-4 sm:p-4"
                >
                  <h3 className="flex items-center gap-2 text-[12px] font-semibold text-[#28633b]">
                    {day}
                    {sessions.length > 0 && (
                      <span className="rounded-full bg-[#edf6ef] px-2 py-0.5 text-[10px]">
                        {sessions.length}
                      </span>
                    )}
                  </h3>
                  <div className="grid min-w-0 gap-2 md:grid-cols-2 xl:grid-cols-3">
                    {roomScheduleLoading ? (
                      <span className="animate-pulse text-[12px] text-[#829087]">
                        Loading…
                      </span>
                    ) : sessions.length ? (
                      sessions.map(({ allocation, schedule }) => (
                        <div
                          key={`${allocation.id}-${schedule.day_of_week}`}
                          className="min-w-0 rounded-xl border-l-[3px] border-[#3a7d4e] bg-[#f7f9f7] p-3 text-[12px]"
                        >
                          <strong className="block break-words text-[#17231a]">
                            {displayTime(schedule.start_time)} –{" "}
                            {displayTime(schedule.end_time ?? "")}
                          </strong>
                          <span className="mt-1 block break-words text-[#35443a]">
                            {allocation.course_code} · {allocation.program_code}{" "}
                            {allocation.year_level}-{allocation.section}
                            {allocation.course_title
                              ? ` · ${allocation.course_title}`
                              : ""}
                          </span>
                          <span className="mt-1 block break-words text-[11px] text-[#748178]">
                            {professorName(allocation)} · {allocation.class_type}
                          </span>
                        </div>
                      ))
                    ) : (
                      <span className="text-[12px] text-[#9aa59d]">
                        No bookings
                      </span>
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        </Card>
      )}

      {formOpen && (
        <Modal
          isOpen={formOpen}
          onClose={() => setFormOpen(false)}
          title={editingId ? "Edit Allocation" : "Create Allocation"}
          size="full"
          align="left"
          fullScreenMobile
          portalToBody
        >
          <p className="mb-5 text-[12px] text-[#829087]">
            Times are Asia/Manila (UTC+8). Academic Year and Semester are
            auto-detected from today&apos;s date.
          </p>
          {formMessage && (
            <div
              role="alert"
              className="mb-5 rounded-xl border border-red-200 bg-red-50 p-3 text-[12px] text-red-800"
            >
              <strong>High severity</strong>
              <p className="mt-1">
                {formValidation
                  ? "Resolve these issues before saving."
                  : formMessage}
              </p>
              {groupedFormErrors.map((group) => (
                <section key={group.title} className="mt-3">
                  <h3 className="font-semibold">
                    {group.title} ({group.items.length})
                  </h3>
                  <ol className="mt-1 list-inside list-decimal space-y-0.5">
                    {group.items.map((item, index) => (
                      <li key={`${group.title}-${index}`}>{item}</li>
                    ))}
                  </ol>
                </section>
              ))}
              {(formValidation?.room_conflicts?.length ?? 0) > 0 && (
                <section className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-amber-900">
                  <h3 className="font-semibold">
                    Low severity: Room/time warning (
                    {formValidation?.room_conflicts?.length})
                  </h3>
                  <ol className="mt-1 list-inside list-decimal space-y-0.5">
                    {formValidation?.room_conflicts?.map((conflict, index) => (
                      <li key={`${conflict.schedule_index}-${index}`}>
                        {conflict.message}
                      </li>
                    ))}
                  </ol>
                </section>
              )}
            </div>
          )}
          <form
            ref={formElement}
            onSubmit={(event) => void submitForm(event)}
            className="space-y-5"
          >
            <div className="grid gap-x-4 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
              <label className={labelCls}>
                Academic Year <span className="text-red-600">*</span>
                <Select
                  name="academic_year"
                  required
                  value={form.academic_year}
                  onChange={(event) =>
                    updateForm("academic_year", event.target.value)
                  }
                  className={fieldCls(Boolean(displayedErrors.academic_year?.length))}
                >
                  <option value="">Select academic year</option>
                  {form.academic_year &&
                    !ACADEMIC_YEARS.includes(form.academic_year) && (
                      <option value={form.academic_year}>
                        {form.academic_year}
                      </option>
                    )}
                  {ACADEMIC_YEARS.map((academicYear) => (
                    <option key={academicYear} value={academicYear}>
                      {academicYear}
                    </option>
                  ))}
                </Select>
                <span className={hintCls}>
                  New allocations default to 2026-2027.
                </span>
                <FieldError messages={displayedErrors.academic_year} />
              </label>
              <label className={labelCls}>
                Semester <span className="text-red-600">*</span>
                <Select
                  name="semester"
                  value={form.semester}
                  onChange={(event) => {
                    updateForm("semester", event.target.value);
                    updateForm("course", "");
                    updateForm("schedules", []);
                  }}
                  className={fieldCls(Boolean(displayedErrors.semester?.length))}
                >
                  <option value="">Select semester</option>
                  {SEMESTERS.map((semester) => (
                    <option key={semester}>{semester}</option>
                  ))}
                </Select>
                <FieldError messages={displayedErrors.semester} />
              </label>
              <SearchPicker
                label="Program *"
                name="program"
                value={form.program}
                placeholder="Search program code or name"
                options={programChoices}
                selectedLabel={
                  programChoices.find((item) => item.value === form.program)
                    ?.label ?? ""
                }
                onChange={(value) => {
                  updateForm("program", value);
                  updateForm("course", "");
                  updateForm("schedules", []);
                }}
                error={displayedErrors.program}
              />
              <label className={labelCls}>
                Year Level <span className="text-red-600">*</span>
                <Select
                  name="year_level"
                  disabled={!form.program}
                  value={form.year_level}
                  onChange={(event) => {
                    updateForm("year_level", event.target.value);
                    updateForm("course", "");
                    updateForm("schedules", []);
                  }}
                  className={fieldCls(Boolean(displayedErrors.year_level?.length))}
                >
                  <option value="">Select year</option>
                  {YEARS.map((year) => (
                    <option key={year} value={year}>
                      Year {year}
                    </option>
                  ))}
                </Select>
                {!form.program && (
                  <span className={hintCls}>Select a program first.</span>
                )}
                <FieldError messages={displayedErrors.year_level} />
              </label>
              <label className={labelCls}>
                Section <span className="text-red-600">*</span>
                <Select
                  name="section"
                  disabled={!form.year_level}
                  value={form.section}
                  onChange={(event) =>
                    updateForm("section", event.target.value)
                  }
                  className={fieldCls(Boolean(displayedErrors.section?.length))}
                >
                  <option value="">Select section</option>
                  {SECTIONS.map((section) => (
                    <option key={section}>{section}</option>
                  ))}
                </Select>
                {!form.year_level && (
                  <span className={hintCls}>Select a year level first.</span>
                )}
                <FieldError messages={displayedErrors.section} />
              </label>
              <SearchPicker
                label="Course *"
                name="course"
                value={form.course}
                placeholder={
                  !form.program
                    ? "Select a program first"
                    : !form.year_level
                      ? "Select a year level first"
                      : !form.semester
                        ? "Select a semester first"
                        : "Search course code or title"
                }
                options={courseChoices}
                selectedLabel={
                  courseChoices.find((item) => item.value === form.course)
                    ?.label ?? ""
                }
                disabled={!form.program || !form.year_level || !form.semester}
                helperText={
                  !form.program
                    ? "Select a program first."
                    : !form.year_level
                      ? "Select a year level first."
                      : !form.semester
                        ? "Select a semester first."
                        : "Showing curriculum courses for the selected program department."
                }
                onChange={(value) => {
                  updateForm("course", value);
                  updateForm("schedules", []);
                }}
                error={displayedErrors.course}
              />
              <div className={labelCls}>
                Units
                <div className="mt-1.5 flex h-11 items-center rounded-xl border border-[#dfe7e1] bg-[#f4f6f4] px-3 text-[13px] font-normal text-[#526257] sm:h-10">
                  {selectedCourse
                    ? `${selectedCourse.units} units`
                    : "Select a course"}
                </div>
                {selectedCourse && (
                  <span className={hintCls}>
                    1 unit = 1 contact hour per week.
                  </span>
                )}
              </div>
              {!editingId && !professorId && (
                <SearchPicker
                  label="Professor *"
                  name="professor"
                  value={form.professor}
                  placeholder="Search by name, email, or ID"
                  options={professorChoices}
                  selectedLabel={
                    professorChoices.find(
                      (item) => item.value === form.professor,
                    )?.label ?? ""
                  }
                  onChange={(value) => updateForm("professor", value)}
                  disabled={!form.course}
                  helperText={
                    !form.course ? "Select a course first." : undefined
                  }
                  error={displayedErrors.professor}
                />
              )}
              <label className={labelCls}>
                Class Type <span className="text-red-600">*</span>
                <Select
                  name="class_type"
                  required
                  value={form.class_type}
                  onChange={(event) => {
                    updateForm("class_type", event.target.value);
                    if (event.target.value === "Online") {
                      updateForm("room", "");
                    }
                  }}
                  className={fieldCls(Boolean(displayedErrors.class_type?.length))}
                >
                  {["Online", "Hybrid", "Face to Face"].map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </Select>
                <FieldError messages={displayedErrors.class_type} />
              </label>
              {form.class_type !== "Online" && (
                <div>
                  <RoomPicker
                    value={form.room}
                    rooms={roomChoices}
                    onChange={(value) => updateForm("room", value)}
                    error={displayedErrors.room}
                  />
                  {liveWarnings.length > 0 && (
                    <p className="mt-1.5 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800">
                      Low-severity room/time warning:{" "}
                      {liveWarnings.join(" · ")}
                    </p>
                  )}
                  {roomAvailabilityLoading && (
                    <p className="mt-1 animate-pulse text-[11px] text-[#829087]">
                      Checking room availability…
                    </p>
                  )}
                  {roomAvailabilityError && (
                    <div
                      role="alert"
                      className="mt-1 flex items-center justify-between gap-2 text-[11px] text-red-700"
                    >
                      <span>
                        Room availability check failed: {roomAvailabilityError}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setRoomAvailabilityRevision(
                            (revision) => revision + 1,
                          )
                        }
                        className="font-semibold underline"
                      >
                        Retry
                      </button>
                    </div>
                  )}
                  {form.schedules.some((schedule) => schedule.start_time) && (
                    <p className="mt-1 text-[11px] text-[#829087]">
                      Overlapping room bookings are marked as low-severity
                      warnings and require confirmation to save.
                    </p>
                  )}
                </div>
              )}
            </div>
            <fieldset className="rounded-2xl border border-[#e3eae5] bg-[#fcfdfc] p-4">
              <legend className="px-1.5 text-[12px] font-semibold text-[#28633b]">
                Days & Times <span className="text-red-600">*</span>
              </legend>
              <p className="text-[11px] text-[#829087]">
                {selectedCourse
                  ? `Select ${requiredHours.length} day${requiredHours.length === 1 ? "" : "s"}; each meeting is at most ${options.allocation_config?.maxSessionHours ?? 3} hours.`
                  : "Select a course to see the required days and durations."}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {DAYS.map((day) => {
                  const checked = form.schedules.some(
                    (schedule) => schedule.day_of_week === day,
                  );
                  const locked =
                    !selectedCourse ||
                    (form.schedules.length >= requiredHours.length && !checked);
                  return (
                    <label
                      key={day}
                      className={`flex min-h-[40px] items-center gap-2 rounded-xl border px-3 py-2 text-[12px] font-medium transition-colors ${checked ? "border-[#3a7d4e] bg-[#edf6ef] text-[#28633b]" : "border-[#dfe7e1] bg-white text-[#526257]"} ${locked ? "cursor-not-allowed opacity-50" : "cursor-pointer hover:border-[#3a7d4e]"}`}
                    >
                      <input
                        name="schedules"
                        type="checkbox"
                        checked={checked}
                        disabled={locked}
                        onChange={(event) => {
                          const selected = event.target.checked
                            ? [
                                ...form.schedules,
                                { day_of_week: day, start_time: "" },
                              ]
                            : form.schedules.filter(
                                (schedule) => schedule.day_of_week !== day,
                              );
                          updateForm("schedules", selected);
                        }}
                        className="h-4 w-4 accent-[#3a7d4e]"
                      />
                      {day}
                    </label>
                  );
                })}
              </div>
              {requiredHours.length === 2 && (
                <p className="mt-2 text-[11px] text-[#829087]">
                  Max 2 days for this course.
                </p>
              )}
              <div className="mt-3 space-y-2.5">
                {form.schedules.map((schedule, index) => {
                  const hours = requiredHours[index] ?? 0;
                  const end = endTime(schedule.start_time, hours);
                  const pastCap = Boolean(
                    end &&
                    options.allocation_config &&
                    end > options.allocation_config.latestEnd,
                  );
                  return (
                    <div
                      key={schedule.day_of_week}
                      className="grid gap-3 rounded-xl border-l-[3px] border-[#3a7d4e] bg-[#f7f9f7] p-3 sm:grid-cols-[minmax(100px,0.8fr)_minmax(150px,1fr)_minmax(150px,1fr)_auto] sm:items-end"
                    >
                      <div className="flex items-center justify-between gap-2 sm:block sm:pb-2.5">
                        <strong className="text-[13px] text-[#17231a]">
                          {schedule.day_of_week}
                        </strong>
                        <span className="sm:hidden">
                          <Badge>{hours} hrs</Badge>
                        </span>
                      </div>
                      <label className="block text-[11px] font-medium text-[#44544a]">
                        Start Time
                        <Select
                          name={`schedules_${index}`}
                          value={schedule.start_time}
                          onChange={(event) => {
                            const next = form.schedules.map(
                              (item, itemIndex) =>
                                itemIndex === index
                                  ? { ...item, start_time: event.target.value }
                                  : item,
                            );
                            updateForm("schedules", next);
                          }}
                          className={fieldCls(pastCap)}
                        >
                          <option value="">Select time</option>
                          {scheduleTimeOptions.map((time) => (
                            <option key={time} value={time}>
                              {displayTime(time)}
                            </option>
                          ))}
                        </Select>
                      </label>
                      <label className="block text-[11px] font-medium text-[#44544a]">
                        End Time
                        <div className="mt-1.5 flex h-11 items-center rounded-xl border border-[#dfe7e1] bg-[#eef2ef] px-3 text-[13px] font-normal text-[#526257] sm:h-10">
                          {end ? displayTime(end) : "Auto-computed"}
                        </div>
                        {pastCap && (
                          <span className="mt-1 block text-[11px] text-red-700">
                            Must end by{" "}
                            {displayTime(options.allocation_config!.latestEnd)}.
                          </span>
                        )}
                      </label>
                      <span className="hidden pb-2.5 sm:block">
                        <Badge>{hours} hrs</Badge>
                      </span>
                    </div>
                  );
                })}
              </div>
              <FieldError
                messages={
                  formValidation ? undefined : displayedErrors.schedules
                }
              />
              {!formValidation && liveScheduleMessages.length > 0 && (
                <ul className="mt-2 space-y-1 text-[11px] text-red-700">
                  {liveScheduleMessages.map((message, index) => (
                    <li key={`${message}-${index}`}>{message}</li>
                  ))}
                </ul>
              )}
            </fieldset>
            <div className="rounded-2xl border border-[#cfe5d5] bg-[#f4faf6] p-4 text-[12px] text-[#35443a]">
              <strong className="text-[13px] text-[#17231a]">
                Allocation summary
              </strong>
              <p className="mt-1.5 break-words leading-relaxed">
                {selectedProgram?.code ?? "Program"} {form.year_level || "Year"}
                -{form.section || "Section"} —{" "}
                {selectedCourse?.code ?? "Course"} —{" "}
                {professorChoices.find((item) => item.value === form.professor)
                  ?.label ?? "Professor"}{" "}
                —{" "}
                {form.schedules
                  .map(
                    (schedule, index) =>
                      `${schedule.day_of_week} ${displayTime(schedule.start_time)}-${displayTime(endTime(schedule.start_time, requiredHours[index] ?? 0))}`,
                  )
                  .join(", ") || "No schedule selected"}{" "}
                — {selectedCourse?.units ?? 0} units / {totalScheduledHours} hrs
              </p>
            </div>
            <div className="grid gap-2 border-t border-[#edf1ee] pt-4 sm:flex sm:justify-end">
              <GhostButton
                type="button"
                className="w-full justify-center whitespace-nowrap sm:w-auto"
                onClick={() => setFormOpen(false)}
              >
                Cancel
              </GhostButton>
              {!editingId && (
                <GhostButton
                  type="button"
                  className="w-full justify-center whitespace-nowrap sm:w-auto"
                  disabled={formSaving}
                  onClick={() => {
                    saveAndAdd.current = true;
                    formElement.current?.requestSubmit();
                  }}
                >
                  Save & Add Another
                </GhostButton>
              )}
              <PrimaryButton
                type="submit"
                className="w-full justify-center whitespace-nowrap sm:w-auto"
                disabled={formSaving}
              >
                {formSaving
                  ? "Validating…"
                  : editingId
                    ? "Save Changes"
                    : "Validate & Save"}
              </PrimaryButton>
            </div>
          </form>
        </Modal>
      )}
      </div>

      {!professorId ? (
        <Card className={`space-y-5 ${panelCls}`}>
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-center gap-2.5">
              <h2 className="text-[16px] font-semibold text-[#17231a]">
                Professors
              </h2>
              <span className="rounded-full bg-[#edf6ef] px-2.5 py-0.5 text-[11px] font-semibold text-[#28633b]">
                {filteredProfessors.length}
              </span>
            </div>
            <div className="relative w-full lg:w-72">
              <Search
                size={15}
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8a968e]"
              />
              <input
                value={professorSearch}
                onChange={(event) => {
                  setProfessorSearch(event.target.value);
                  setProfessorPage(1);
                }}
                placeholder="Search professor by name or email…"
                className={`h-10 w-full rounded-xl border border-[#dfe7e1] bg-[#fafbfa] pl-10 pr-3 text-[13px] transition-colors placeholder:text-[#9aa59d] focus:border-[#3a7d4e] focus:bg-white ${focusRing}`}
              />
            </div>
          </div>

          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,19rem),1fr))] gap-3 xl:hidden">
            {optionsLoading ? (
              Array.from({ length: 3 }, (_, index) => (
                <CardSkeleton key={index} />
              ))
            ) : paginatedProfessors.length === 0 ? (
              <div className="col-span-full rounded-2xl border border-dashed border-[#d5e0d8] bg-[#fafbfa] px-4 py-12 text-center">
                <Search size={22} className="mx-auto text-[#9fb3a5]" />
                <p className="mt-2 text-[13px] font-medium text-[#35443a]">
                  No professors match your search
                </p>
                <p className="mt-1 text-[12px] text-[#829087]">
                  Try a different name or email.
                </p>
              </div>
            ) : (
              paginatedProfessors.map((professor) => (
                <button
                  key={professor.id}
                  type="button"
                  onClick={() =>
                    navigate(`/professor-allocation/${professor.id}`)
                  }
                  className={`flex w-full items-center justify-between gap-3 rounded-2xl border border-[#e3eae5] bg-white p-4 text-left transition-all hover:border-[#c9dbd0] hover:shadow-sm ${focusRing}`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar allocation={professor} />
                    <div className="min-w-0">
                      <p className="truncate text-[14px] font-semibold text-[#17231a]">
                        {professorName(professor)}
                      </p>
                      <p className="truncate text-[12px] text-[#7a897f]">
                        {professor.email}
                      </p>
                    </div>
                  </div>
                  <ChevronRight
                    size={16}
                    className="shrink-0 text-[#829087]"
                  />
                </button>
              ))
            )}
          </div>

          <div className="hidden overflow-x-auto rounded-2xl border border-[#e3eae5] xl:block">
            <table className="w-full min-w-[640px] text-left text-[12px]">
              <thead className="bg-[#f4f8f5] text-[11px] text-[#5d6c62]">
                <tr>
                  <SortableTh label="Professor" active={profSortBy === "name"} dir={profSortDir} onClick={() => handleProfSort("name")} className="px-4 py-2.5 font-semibold" />
                  <SortableTh label="Email" active={profSortBy === "email"} dir={profSortDir} onClick={() => handleProfSort("email")} className="px-4 py-2.5 font-semibold" />
                  <th className="px-4 py-2.5 text-right font-semibold">Subjects</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf1ee]">
                {optionsLoading ? (
                  <tr>
                    <td
                      colSpan={3}
                      className="px-4 py-10 text-center text-[#87938a]"
                    >
                      Loading professors…
                    </td>
                  </tr>
                ) : paginatedProfessors.length === 0 ? (
                  <tr>
                    <td
                      colSpan={3}
                      className="px-4 py-10 text-center text-[#87938a]"
                    >
                      No professors match your search.
                    </td>
                  </tr>
                ) : (
                  paginatedProfessors.map((professor) => (
                    <tr
                      key={professor.id}
                      onClick={() =>
                        navigate(`/professor-allocation/${professor.id}`)
                      }
                      className="cursor-pointer align-middle text-[#39483e] transition-colors hover:bg-[#f6faf7]"
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <Avatar allocation={professor} />
                          <span className="font-semibold text-[#17231a]">
                            {professorName(professor)}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-[#5d6c62]">
                        {professor.email}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <span className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold text-[#28633b] hover:bg-[#edf6ef]">
                          View subjects
                          <ChevronRight size={14} />
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <TablePagination
            total={filteredProfessors.length}
            page={currentProfessorPage}
            pageSize={PROFESSOR_PAGE_SIZE}
            onPageChange={setProfessorPage}
            itemLabel="professors"
          />
        </Card>
      ) : (
        <Card className={`space-y-5 ${panelCls}`}>
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-center gap-2.5">
              <h2 className="text-[16px] font-semibold text-[#17231a]">
                Allocated subjects
              </h2>
              <span className="rounded-full bg-[#edf6ef] px-2.5 py-0.5 text-[11px] font-semibold text-[#28633b]">
                {allocations.total}
              </span>
            </div>
            <div className="relative w-full lg:w-72">
              <Search
                size={15}
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8a968e]"
              />
              <input
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(1);
                }}
                placeholder="Search course, section…"
                className={`h-10 w-full rounded-xl border border-[#dfe7e1] bg-[#fafbfa] pl-10 pr-3 text-[13px] transition-colors placeholder:text-[#9aa59d] focus:border-[#3a7d4e] focus:bg-white ${focusRing}`}
              />
            </div>
          </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
          <input
            value={filters.academic_year}
            onChange={(event) => {
              setFilters({ ...filters, academic_year: event.target.value });
              setPage(1);
            }}
            placeholder="AY (e.g. 2026-2027)"
            aria-label="Academic year"
            className={`h-10 min-w-0 rounded-xl border px-3 text-[12px] placeholder:text-[#9aa59d] ${focusRing} ${
              filters.academic_year
                ? "border-[#3a7d4e] bg-[#f4faf6] font-medium text-[#28633b]"
                : "border-[#dfe7e1] bg-white hover:border-[#c5d3c9]"
            }`}
          />
          <SelectFilter
            label="Semester"
            value={filters.semester}
            onChange={(value) => {
              setFilters({ ...filters, semester: value });
              setPage(1);
            }}
          >
            <option value="">All semesters</option>
            {SEMESTERS.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </SelectFilter>
          <button
            type="button"
            aria-expanded={filtersExpanded}
            aria-controls="allocation-advanced-filters"
            onClick={() => setFiltersExpanded((expanded) => !expanded)}
            className={`col-span-2 flex h-10 items-center justify-center gap-2 rounded-xl border px-3 text-[12px] font-medium transition-colors sm:col-span-1 ${focusRing} ${
              advancedFilterCount
                ? "border-[#3a7d4e] bg-[#f4faf6] text-[#28633b]"
                : "border-[#dfe7e1] bg-white text-[#526257] hover:border-[#c5d3c9]"
            }`}
          >
            <SlidersHorizontal size={15} />
            Filters
            {advancedFilterCount > 0 && (
              <span className="rounded-full bg-[#e1efe4] px-1.5 py-0.5 text-[10px]">
                {advancedFilterCount}
              </span>
            )}
            <ChevronDown
              size={14}
              className={`transition-transform ${filtersExpanded ? "rotate-180" : ""}`}
            />
          </button>
        </div>
        {filtersExpanded && (
          <div
            id="allocation-advanced-filters"
            className="grid grid-cols-2 gap-2 border-t border-[#edf1ee] pt-3 sm:grid-cols-3 xl:grid-cols-5"
          >
            <SelectFilter
              label="Program"
              value={filters.program_id}
              onChange={(value) => {
                setFilters({ ...filters, program_id: value });
                setPage(1);
              }}
            >
              <option value="">All programs</option>
              {(options.programs ?? []).map((item) => (
                <option key={item.id} value={item.id}>
                  {item.code}
                </option>
              ))}
            </SelectFilter>
            <SelectFilter
              label="Year level"
              value={filters.year_level}
              onChange={(value) => {
                setFilters({ ...filters, year_level: value });
                setPage(1);
              }}
            >
              <option value="">All years</option>
              {YEARS.map((item) => (
                <option key={item} value={item}>
                  Year {item}
                </option>
              ))}
            </SelectFilter>
            <SelectFilter
              label="Section"
              value={filters.section}
              onChange={(value) => {
                setFilters({ ...filters, section: value });
                setPage(1);
              }}
            >
              <option value="">All sections</option>
              {SECTIONS.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </SelectFilter>
            {!professorId && (
              <SelectFilter
                label="Professor"
                value={filters.professor_id}
                onChange={(value) => {
                  setFilters({ ...filters, professor_id: value });
                  setPage(1);
                }}
              >
                <option value="">All professors</option>
                {(options.professors ?? []).map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.firstname} {item.lastname}
                  </option>
                ))}
              </SelectFilter>
            )}
            <SelectFilter
              label="Class type"
              value={filters.class_type}
              onChange={(value) => {
                setFilters({ ...filters, class_type: value });
                setPage(1);
              }}
            >
              <option value="">All class types</option>
              {["Online", "Hybrid", "Face to Face"].map((item) => (
                <option key={item}>{item}</option>
              ))}
            </SelectFilter>
            {advancedFilterCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  setFilters({
                    ...filters,
                    program_id: "",
                    year_level: "",
                    section: "",
                    professor_id: "",
                    class_type: "",
                  });
                  setPage(1);
                }}
                className="col-span-2 justify-self-start px-1 text-[11px] font-medium text-[#28633b] hover:underline sm:col-span-1"
              >
                Clear additional filters
              </button>
            )}
          </div>
        )}

        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,19rem),1fr))] gap-3 xl:hidden">
          {loading ? (
            Array.from({ length: 3 }, (_, index) => (
              <CardSkeleton key={index} />
            ))
          ) : allocationItems.length === 0 ? (
            <div className="col-span-full rounded-2xl border border-dashed border-[#d5e0d8] bg-[#fafbfa] px-4 py-12 text-center">
              <Search size={22} className="mx-auto text-[#9fb3a5]" />
              <p className="mt-2 text-[13px] font-medium text-[#35443a]">
                No allocations match these filters
              </p>
              <p className="mt-1 text-[12px] text-[#829087]">
                Try a different search or clear a filter.
              </p>
            </div>
          ) : (
            allocationItems.map((allocation) => (
              <AllocationCard
                key={allocation.id}
                allocation={allocation}
                onEdit={startEdit}
                onDelete={(item) => void removeAllocation(item)}
              />
            ))
          )}
        </div>

        <div className="hidden overflow-x-auto rounded-2xl border border-[#e3eae5] xl:block">
          <table className="w-full min-w-[760px] text-left text-[12px]">
            <thead className="bg-[#f4f8f5] text-[11px] text-[#5d6c62]">
              <tr>
                <SortableTh label="Program / Course" active={allocSortBy === "course"} dir={allocSortDir} onClick={() => handleAllocSort("course")} className="px-3 py-2.5 font-semibold" />
                <SortableTh label="Year / Section" active={allocSortBy === "year_section"} dir={allocSortDir} onClick={() => handleAllocSort("year_section")} className="px-3 py-2.5 font-semibold" />
                <SortableTh label="Academic term" active={allocSortBy === "term"} dir={allocSortDir} onClick={() => handleAllocSort("term")} className="px-3 py-2.5 font-semibold" />
                <SortableTh label="Class type" active={allocSortBy === "class_type"} dir={allocSortDir} onClick={() => handleAllocSort("class_type")} className="px-3 py-2.5 font-semibold" />
                <th className="px-3 py-2.5 font-semibold">Schedule</th>
                <th className="px-3 py-2.5 font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#edf1ee]">
              {loading ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-3 py-10 text-center text-[#87938a]"
                  >
                    Loading allocated subjects…
                  </td>
                </tr>
              ) : allocationItems.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-3 py-10 text-center text-[#87938a]"
                  >
                    No allocated subjects match these filters.
                  </td>
                </tr>
              ) : (
                allocationItems.map((allocation) => (
                  <tr
                    key={allocation.id}
                    className="align-middle text-[#39483e] transition-colors hover:bg-[#f6faf7]"
                  >
                    <td className="px-3 py-2.5">
                      <p className="flex items-center gap-1.5 font-semibold text-[#17231a]">
                        {allocation.course_code}
                        <Chip>{allocation.program_code}</Chip>
                      </p>
                      <p
                        title={allocation.course_title}
                        className="max-w-[260px] truncate text-[11px] text-[#5d6c62]"
                      >
                        {allocation.course_title}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      Year {allocation.year_level}, Sec {allocation.section}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      {allocation.academic_year}
                      <span className="ml-1 text-[11px] text-[#829087]">
                        · {allocation.semester}
                      </span>
                    </td>
                    <td className="px-3 py-2.5">
                      <TypeChip type={allocation.class_type} />
                    </td>
                    <td className="px-3 py-2.5">
                      <ScheduleList allocation={allocation} />
                      <p className="mt-1 text-[11px] text-[#829087]">
                        {allocation.course_units} units
                        {allocation.room ? `, ${allocation.room}` : ""}
                      </p>
                    </td>
                    <td className="px-3 py-2.5">
                      <RowActions
                        allocation={allocation}
                        onEdit={startEdit}
                        onDelete={(item) => void removeAllocation(item)}
                      />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <TablePagination
          total={allocations.total}
          page={allocations.page}
          pageSize={allocations.page_size}
          onPageChange={setPage}
          itemLabel="subjects"
        />
      </Card>
      )}
      <Modal
        isOpen={Boolean(selectedImportRow)}
        onClose={() => setSelectedImportRowIndex(null)}
        title={
          selectedImportRow
            ? `Import details · Spreadsheet row ${selectedImportRow.rowNumber}`
            : "Import details"
        }
        size="lg"
        align="left"
        actions={
          <GhostButton onClick={() => setSelectedImportRowIndex(null)}>
            Close
          </GhostButton>
        }
      >
        {selectedImportRow && (
          <div className="space-y-4">
            <p className="text-[12px] text-[#526257]">
              {selectedImportRow.professor} · {selectedImportRow.course} ·
              Section {selectedImportRow.year_level}-
              {selectedImportRow.section}
            </p>
            {selectedImportErrorGroups.length > 0 && (
              <section className="rounded-xl border border-red-200 bg-red-50 p-3 text-red-900">
                <h3 className="text-[13px] font-semibold">High severity</h3>
                {selectedImportErrorGroups.map((group) => (
                  <div key={group.title} className="mt-2">
                    <h4 className="text-[12px] font-semibold">
                      {group.title}
                    </h4>
                    <ol className="mt-1 list-inside list-decimal space-y-1 text-[12px]">
                      {group.items.map((item, index) => (
                        <li key={`${group.title}-${index}`}>{item}</li>
                      ))}
                    </ol>
                  </div>
                ))}
              </section>
            )}
            {(selectedImportRoomConflicts.length > 0 ||
              selectedImportWarnings.length > 0) && (
              <section className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-950">
                <h3 className="text-[13px] font-semibold">
                  Low severity · Room/time warnings
                </h3>
                <ol className="mt-1 list-inside list-decimal space-y-1 text-[12px]">
                  {selectedImportRoomConflicts.map((conflict, index) => (
                    <li key={`${conflict.schedule_index}-${index}`}>
                      {conciseRoomConflict(conflict)}
                    </li>
                  ))}
                  {selectedImportWarnings.map((warning, index) => (
                    <li key={`warning-${index}`}>{warning}</li>
                  ))}
                </ol>
              </section>
            )}
          </div>
        )}
      </Modal>
      <Modal
        isOpen={Boolean(confirmation)}
        onClose={() => resolveConfirmation(false)}
        title={confirmation?.title ?? "Confirm action"}
        actions={
          <>
            <GhostButton onClick={() => resolveConfirmation(false)}>
              Cancel
            </GhostButton>
            <PrimaryButton
              className={confirmation?.destructive ? "!bg-red-600" : ""}
              onClick={() => resolveConfirmation(true)}
            >
              {confirmation?.confirmLabel ?? "Continue"}
            </PrimaryButton>
          </>
        }
      >
        <p>{confirmation?.message}</p>
      </Modal>
    </div>
  );
}