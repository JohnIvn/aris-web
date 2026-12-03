import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { Download, FileUp, Plus, Search, Trash2, X } from "lucide-react";
import { apiClient } from "@/services/apiClient";
import {
  Badge,
  Card,
  GhostButton,
  PageTitle,
  PrimaryButton,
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
  class_type: "Online" | "Hybrid" | "F2F";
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
      allocation.class_type === "F2F"
        ? allocation.class_type
        : "F2F",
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
      return {
        index:
          typeof row.index === "number" && Number.isInteger(row.index)
            ? row.index
            : index + 1,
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
  class_type: "F2F",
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

function professorName(professor: Professor | Allocation) {
  const names = [professor.firstname, professor.middlename, professor.lastname]
    .filter(Boolean)
    .join(" ");
  return names || professor.professor_email;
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

function errorsSummary(errors: Record<string, string[]>) {
  return Object.entries(errors).flatMap(([field, messages]) =>
    messages.map((message) => `${FIELD_LABELS[field] ?? field}: ${message}`),
  );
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
    <label className="relative block text-[12px] font-medium text-[#526257]">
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
        className={`mt-1 h-10 w-full rounded-xl border bg-white px-3 text-[13px] font-normal text-[#25342a] outline-none focus:border-[#3a7d4e] disabled:cursor-not-allowed disabled:bg-[#f4f6f4] ${error?.length ? "border-red-400" : "border-[#dfe7e1]"}`}
      />
      {open && (
        <div className="absolute z-30 mt-1 max-h-52 w-full overflow-auto rounded-xl border border-[#dfe7e1] bg-white py-1 shadow-lg">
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
                className={`block w-full px-3 py-2 text-left text-[12px] hover:bg-[#f4f7f5] ${index === activeIndex ? "bg-[#f4f7f5]" : ""}`}
              >
                <span className="block text-[#25342a]">{option.label}</span>
                {option.detail && (
                  <span className="block text-[11px] text-[#829087]">
                    {option.detail}
                  </span>
                )}
              </button>
            ))
          ) : (
            <p className="px-3 py-2 text-[12px] text-[#829087]">
              No matches found.
            </p>
          )}
        </div>
      )}
      {helperText && (
        <span className="mt-1 block text-[10px] font-normal text-[#829087]">
          {helperText}
        </span>
      )}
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
    <label className="relative block text-[12px] font-medium text-[#526257]">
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
        className={`mt-1 h-10 w-full rounded-xl border bg-white px-3 text-[13px] font-normal outline-none focus:border-[#3a7d4e] focus:ring-2 focus:ring-[#3a7d4e]/20 ${error?.length ? "border-red-400" : "border-[#dfe7e1]"}`}
      />
      {open && (
        <div className="absolute z-30 mt-1 max-h-52 w-full overflow-auto rounded-xl border border-[#dfe7e1] bg-white py-1 shadow-lg">
          {visible.map((item) => (
            <button
              type="button"
              key={item.room}
              disabled={item.occupied}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                onChange(item.room);
                setQuery(item.room);
                setOpen(false);
              }}
              className="flex w-full items-center justify-between px-3 py-2 text-left text-[12px] hover:bg-[#f4f7f5] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span>{item.room}</span>
              <span
                className={item.occupied ? "text-red-700" : "text-[#748178]"}
              >
                {item.occupied ? "Occupied" : "Available"}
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
              className="block w-full px-3 py-2 text-left text-[12px] text-[#28633b] hover:bg-[#f4f7f5]"
            >
              Use new room: {normalizedQuery}
            </button>
          )}
          {!visible.length && queryIsKnown && (
            <p className="px-3 py-2 text-[12px] text-[#829087]">
              This room is occupied at the selected time.
            </p>
          )}
          {!visible.length && !normalizedQuery && (
            <p className="px-3 py-2 text-[12px] text-[#829087]">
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
  const [options, setOptions] = useState<AllocationOptions>({
    programs: [],
    courses: [],
    professors: [],
    rooms: [],
  });
  const [allocations, setAllocations] = useState<AllocationPage>({
    items: [],
    total: 0,
    page: 1,
    page_size: 10,
    pages: 0,
  });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [optionsError, setOptionsError] = useState("");
  const [revision, setRevision] = useState(0);
  const [optionsRevision, setOptionsRevision] = useState(0);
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
  const [editingId, setEditingId] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<AllocationForm>(emptyForm);
  const [formErrors, setFormErrors] = useState<Record<string, string[]>>({});
  const [liveErrors, setLiveErrors] = useState<Record<string, string[]>>({});
  const [formMessage, setFormMessage] = useState("");
  const [roomConflictModalOpen, setRoomConflictModalOpen] = useState(false);
  const [formSaving, setFormSaving] = useState(false);
  const [importRows, setImportRows] = useState<ImportedRow[]>([]);
  const [importValidation, setImportValidation] =
    useState<ValidationResult | null>(null);
  const [importOnlyValid, setImportOnlyValid] = useState(false);
  const [importError, setImportError] = useState("");
  const [importBusy, setImportBusy] = useState(false);
  const [importComplete, setImportComplete] = useState("");
  const [exportBusy, setExportBusy] = useState(false);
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
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([key, value]) => {
      if (value) params.set(key, value);
    });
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
  }, [filters, debouncedSearch, page, revision]);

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
    setEditingId("");
    const term = detectTerm(new Date(), options.allocation_config);
    setForm(
      emptyForm({
        ...term,
        academic_year: "2026-2027",
        ...lastUsed.current,
      }),
    );
    setFormErrors({});
    setLiveErrors({});
    setRoomAvailability([]);
    setRoomAvailabilityError("");
    setFormMessage("");
    setFormOpen(true);
  };

  const startEdit = (allocation: Allocation) => {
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
    setLiveErrors({});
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
    try {
      const selectedRoom = normalizeRoomValue(form.room);
      if (form.class_type !== "Online" && selectedRoom && selectedCourse) {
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
        if (schedules.length > 0 && schedules.length === form.schedules.length) {
          const availability = await apiClient.post<unknown>(
            "/professor-allocations/room-availability",
            {
              academic_year: form.academic_year,
              semester: form.semester,
              schedules,
              exclude_id: editingId || undefined,
            },
          );
          const rooms = asRecord(availability.data)?.rooms;
          if (!Array.isArray(rooms)) {
            throw new Error(
              "Unexpected room availability response; expected a rooms array.",
            );
          }
          const roomIsOccupied = objectArray<Record<string, unknown>>(
            rooms,
          ).some(
            (room) =>
              typeof room.room === "string" &&
              normalizeRoomValue(room.room) === selectedRoom &&
              room.occupied === true,
          );
          if (roomIsOccupied) {
            setRoomConflictModalOpen(true);
            return;
          }
        }
      }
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
        const errors = validation.rows[0]?.errors ?? {};
        setFormErrors(errors);
        focusFirstInvalid(errors);
        setFormMessage("Please correct all highlighted fields before saving.");
        return;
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
          }),
        );
        setFormErrors({});
        setLiveErrors({});
      } else {
        setFormOpen(false);
      }
      saveAndAdd.current = false;
      reload();
    } catch (error) {
      const validation = validationFromError(error);
      if (validation?.rows[0]) {
        setFormErrors(validation.rows[0].errors);
        focusFirstInvalid(validation.rows[0].errors);
      }
      setFormMessage(errorMessage(error));
    } finally {
      saveAndAdd.current = false;
      setFormSaving(false);
    }
  };

  const removeAllocation = async (allocation: Allocation) => {
    if (
      !window.confirm(
        `Delete the ${allocation.course_code} allocation for Section ${allocation.section}?`,
      )
    )
      return;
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
    setImportError("");
    setImportComplete("");
    if (fileInput.current) fileInput.current.value = "";
  };

  const selectImportFile = async (file?: File) => {
    if (!file) return;
    setImportError("");
    setImportComplete("");
    setImportBusy(true);
    try {
      const parsed = await parseAllocationFile(file);
      setImportRows(parsed);
      const checked = await apiClient.post<unknown>(
        "/professor-allocations/validate",
        { rows: parsed },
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
    setImportBusy(true);
    setImportError("");
    try {
      const response = await apiClient.post<{
        inserted: number;
        skipped: number;
      }>("/professor-allocations/import", {
        rows: importRows,
        import_only_valid: importOnlyValid,
      });
      const completionMessage = `Imported ${response.data.inserted} allocation${response.data.inserted === 1 ? "" : "s"}; skipped ${response.data.skipped} invalid row${response.data.skipped === 1 ? "" : "s"}.`;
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
    setLiveErrors((current) => ({ ...current, [key]: [] }));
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
  const requiredHours = selectedCourse
    ? sessionHours(Number(selectedCourse.units), options.allocation_config)
    : [];
  const totalScheduledHours = form.schedules.reduce(
    (total, schedule, index) => total + (requiredHours[index] ?? 0),
    0,
  );
  const liveScheduleMessages = liveErrors.schedules ?? [];
  const scheduleTimeOptions = timeChoices(options.allocation_config);
  const allocationItems = Array.isArray(allocations.items)
    ? allocations.items
    : [];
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

  return (
    <div className="space-y-4">
      <PageTitle
        title="Professor Subject Allocation"
        subtitle="Assign instructors to curriculum sections and manage class schedules."
        action={
          <>
            <GhostButton
              onClick={() => {
                const term = detectTerm(new Date(), options.allocation_config);
                setRoomScheduleRoom(options.rooms[0] ?? "");
                setRoomScheduleAcademicYear("2026-2027");
                setRoomScheduleSemester(term.semester);
                setRoomScheduleOpen(true);
              }}
            >
              Room Schedule
            </GhostButton>
            <GhostButton
              onClick={() => void exportAllocations()}
              disabled={exportBusy}
            >
              <Download size={15} />{" "}
              {exportBusy ? "Exporting…" : "Export Excel"}
            </GhostButton>
            <GhostButton onClick={() => void downloadAllocationTemplate()}>
              <Download size={15} /> Download Template
            </GhostButton>
            <GhostButton onClick={() => fileInput.current?.click()}>
              <FileUp size={15} /> Import Excel
            </GhostButton>
            <PrimaryButton onClick={showCreateForm}>
              <Plus size={16} /> New Allocation
            </PrimaryButton>
          </>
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
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-800"
        >
          <div className="space-y-1">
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
          className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-[13px] text-green-800"
        >
          {importComplete}
        </p>
      )}

      {(importBusy || importRows.length > 0 || importError) && (
        <Card className="space-y-4 border border-[#dfe7e1]">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-[15px] font-semibold text-[#17231a]">
                Excel Import Preview
              </h2>
              <p className="mt-1 text-[12px] text-[#748178]">
                Upload → Parse → Validate → Preview → Confirm → Commit. No
                records are saved before confirmation.
              </p>
            </div>
            <button
              type="button"
              aria-label="Close import preview"
              onClick={resetImport}
              className="rounded-lg p-2 text-[#728078] hover:bg-[#f2f5f3]"
            >
              <X size={17} />
            </button>
          </div>
          {importBusy && (
            <p className="text-[13px] text-[#526257]">
              Processing the workbook…
            </p>
          )}
          {importError && (
            <p
              role="alert"
              className="rounded-lg bg-red-50 p-3 text-[12px] text-red-800"
            >
              {importError}
            </p>
          )}
          {importValidation && (
            <>
              <div className="flex flex-wrap gap-2">
                <Badge tone="green">{importValidation.validCount} valid</Badge>
                <Badge tone={importValidation.invalidCount ? "red" : "gray"}>
                  {importValidation.invalidCount} with errors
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
              {importValidation.invalidCount > 0 && (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-[12px] text-red-900">
                  <p className="font-semibold">
                    Validation results — {importValidation.invalidCount} row(s)
                    need attention.
                  </p>
                  <div className="mt-2 max-h-44 space-y-2 overflow-auto">
                    {importValidation.rows
                      .filter((row) => Object.keys(row.errors ?? {}).length)
                      .map((result) => (
                        <p key={result.index}>
                          <strong>
                            Spreadsheet row{" "}
                            {importRows[result.index - 1]?.rowNumber ??
                              result.index + 1}
                            :
                          </strong>{" "}
                          {errorsSummary(result.errors).join(" · ")}
                        </p>
                      ))}
                  </div>
                </div>
              )}
              <div className="overflow-auto rounded-xl border border-[#e5ebe6]">
                <table className="min-w-[900px] w-full text-left text-[11px]">
                  <thead className="bg-[#f7f9f7] text-[#68766d]">
                    <tr>
                      {[
                        "Result",
                        "Row",
                        "Professor",
                        "Program",
                        "Course",
                        "Year / Section",
                        "AY / Semester",
                        "Class Type",
                        "Room",
                        "Schedule starts",
                        "Errors",
                      ].map((heading) => (
                        <th key={heading} className="px-3 py-2 font-semibold">
                          {heading}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {importRows.map((row, index) => {
                      const validationRow = importValidationByRow.get(
                        index + 1,
                      );
                      const rowErrors = validationRow?.errors ?? {};
                      const hasErrors = Object.keys(rowErrors).length > 0;
                      const rowWarnings = validationRow?.warnings ?? [];
                      const roomConflicts = validationRow?.room_conflicts ?? [];
                      const conflictMessages = new Set(
                        roomConflicts.map((conflict) => conflict.message),
                      );
                      const regularErrors = Object.entries(rowErrors).flatMap(
                        ([field, messages]) =>
                          messages
                            .filter((message) => !conflictMessages.has(message))
                            .map(
                              (message) =>
                                `${FIELD_LABELS[field] ?? field}: ${message}`,
                            ),
                      );
                      const conflictDetails = roomConflicts.map((conflict) =>
                        roomConflictDescription(
                          conflict,
                          row.rowNumber,
                          conflict.conflict_source === "file" &&
                            conflict.conflict_row
                            ? importRows[conflict.conflict_row - 1]?.rowNumber
                            : undefined,
                        ),
                      );
                      const importProgram = options.programs.find(
                        (item) =>
                          item.code.toLowerCase() === row.program.toLowerCase(),
                      );
                      const courseUnits = options.courses.find((item) => {
                        const sameDepartment =
                          importProgram?.department_id && item.department_id
                            ? importProgram.department_id === item.department_id
                            : Boolean(importProgram?.department_name) &&
                              importProgram?.department_name
                                ?.trim()
                                .toLowerCase() ===
                                item.department_name?.trim().toLowerCase();
                        return (
                          item.code.toLowerCase() ===
                            row.course.toLowerCase() && sameDepartment
                        );
                      })?.units;
                      const importedHours = courseUnits
                        ? sessionHours(
                            Number(courseUnits),
                            options.allocation_config,
                          )
                        : [];
                      return (
                        <tr
                          key={row.rowNumber}
                          className={`border-t border-[#edf1ee] align-top ${hasErrors ? "bg-red-50/60" : rowWarnings.length ? "bg-amber-50/60" : ""}`}
                        >
                          <td className="px-3 py-2">
                            {hasErrors ? (
                              <Badge tone="red">Error</Badge>
                            ) : rowWarnings.length ? (
                              <Badge tone="amber">Warning</Badge>
                            ) : (
                              <Badge tone="green">Valid</Badge>
                            )}
                          </td>
                          <td className="px-3 py-2">{row.rowNumber}</td>
                          <td className="px-3 py-2">{row.professor}</td>
                          <td className="px-3 py-2">{row.program}</td>
                          <td className="px-3 py-2">{row.course}</td>
                          <td className="px-3 py-2">
                            {row.year_level} / {row.section}
                          </td>
                          <td className="px-3 py-2">
                            {row.academic_year} / {row.semester}
                          </td>
                          <td className="px-3 py-2">{row.class_type}</td>
                          <td className="px-3 py-2">{row.room || "—"}</td>
                          <td className="px-3 py-2">
                            {row.schedules
                              .map((schedule, scheduleIndex) => {
                                const end = endTime(
                                  schedule.start_time,
                                  importedHours[scheduleIndex] ?? 0,
                                );
                                return `${schedule.day_of_week} ${displayTime(schedule.start_time)}-${displayTime(end)} (${importedHours[scheduleIndex] ?? 0}h)`;
                              })
                              .join(" · ") || "—"}
                          </td>
                          <td className="max-w-72 px-3 py-2 text-red-800">
                            {[
                              ...regularErrors,
                              ...conflictDetails,
                              ...rowWarnings.map(
                                (warning) => `Warning: ${warning}`,
                              ),
                            ].join("; ") || "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {importValidation.invalidCount > 0 && (
                <label className="flex items-start gap-2 text-[12px] text-[#35443a]">
                  <input
                    type="checkbox"
                    checked={importOnlyValid}
                    onChange={(event) =>
                      setImportOnlyValid(event.target.checked)
                    }
                    className="mt-0.5 accent-[#3a7d4e]"
                  />
                  <span>
                    <strong>Import only valid rows</strong> — commit{" "}
                    {importValidation.validCount} valid row(s) and skip{" "}
                    {importValidation.invalidCount} row(s) with errors.
                  </span>
                </label>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#edf1ee] pt-3">
                <p className="text-[11px] text-[#728078]">
                  Default mode is all-or-nothing. Any invalid row prevents the
                  entire import.
                </p>
                <PrimaryButton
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

      {roomScheduleOpen && (
        <Card className="space-y-4 border border-[#dfe7e1]">
          <div className="flex items-start justify-between">
            <div>
              <h2 className="text-[15px] font-semibold text-[#17231a]">
                Room Schedule
              </h2>
              <p className="mt-1 text-[12px] text-[#748178]">
                Read-only weekly view of F2F and Hybrid room bookings.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setRoomScheduleOpen(false)}
              aria-label="Close room schedule"
              className="rounded-lg p-2 text-[#728078] hover:bg-[#f2f5f3]"
            >
              <X size={17} />
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-[12px] font-medium text-[#526257]">
              Room
              <select
                value={roomScheduleRoom}
                onChange={(event) => setRoomScheduleRoom(event.target.value)}
                className="mt-1 h-10 w-full rounded-xl border border-[#dfe7e1] bg-white px-3 text-[12px]"
              >
                <option value="">Select a room</option>
                {(options.rooms ?? []).map((room) => (
                  <option key={room}>{room}</option>
                ))}
              </select>
              {(options.rooms ?? []).length === 0 && (
                <span className="mt-1 block text-[10px] text-[#829087]">
                  No rooms have been saved yet.
                </span>
              )}
            </label>
            <label className="text-[12px] font-medium text-[#526257]">
              Academic Year
              <select
                value={roomScheduleAcademicYear}
                onChange={(event) =>
                  setRoomScheduleAcademicYear(event.target.value)
                }
                className="mt-1 h-10 w-full rounded-xl border border-[#dfe7e1] bg-white px-3 text-[12px]"
              >
                {ACADEMIC_YEARS.map((academicYear) => (
                  <option key={academicYear} value={academicYear}>
                    {academicYear}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-[12px] font-medium text-[#526257]">
              Semester
              <select
                value={roomScheduleSemester}
                onChange={(event) =>
                  setRoomScheduleSemester(event.target.value)
                }
                className="mt-1 h-10 w-full rounded-xl border border-[#dfe7e1] bg-white px-3 text-[12px]"
              >
                <option value="">Select semester</option>
                {SEMESTERS.map((semester) => (
                  <option key={semester}>{semester}</option>
                ))}
              </select>
            </label>
          </div>
          {roomScheduleError && (
            <div
              role="alert"
              className="flex items-center justify-between gap-3 rounded-lg bg-red-50 p-3 text-[12px] text-red-800"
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
          <div className="overflow-auto rounded-xl border border-[#e5ebe6]">
            <table className="min-w-[700px] w-full text-left text-[11px]">
              <thead className="bg-[#f7f9f7] text-[#68766d]">
                <tr>
                  <th className="px-3 py-2 font-semibold">Day</th>
                  <th className="px-3 py-2 font-semibold">Room bookings</th>
                </tr>
              </thead>
              <tbody>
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
                    <tr
                      key={day}
                      className="border-t border-[#edf1ee] align-top"
                    >
                      <th className="w-32 px-3 py-3 font-semibold text-[#35443a]">
                        {day}
                      </th>
                      <td className="space-y-2 px-3 py-2">
                        {roomScheduleLoading ? (
                          <span className="text-[#829087]">Loading…</span>
                        ) : sessions.length ? (
                          sessions.map(({ allocation, schedule }) => (
                            <div
                              key={`${allocation.id}-${schedule.day_of_week}`}
                              className="rounded-lg border border-[#e5ebe6] bg-white p-2"
                            >
                              <strong>
                                {displayTime(schedule.start_time)}-
                                {displayTime(schedule.end_time ?? "")}
                              </strong>
                              <span className="ml-2">
                                {allocation.course_code} ·{" "}
                                {allocation.program_code}{" "}
                                {allocation.year_level}-{allocation.section}
                              </span>
                              <span className="ml-2 text-[#748178]">
                                {professorName(allocation)} ·{" "}
                                {allocation.class_type}
                              </span>
                            </div>
                          ))
                        ) : (
                          <span className="text-[#829087]">No bookings</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {formOpen && (
        <Card className="border border-[#dfe7e1]">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-[15px] font-semibold text-[#17231a]">
                {editingId ? "Edit Allocation" : "Create Allocation"}
              </h2>
              <p className="mt-1 text-[12px] text-[#748178]">
                Times are Asia/Manila (UTC+8). Academic Year and Semester are
                auto-detected from today's date.
              </p>
            </div>
            <button
              type="button"
              aria-label="Close form"
              onClick={() => setFormOpen(false)}
              className="rounded-lg p-2 text-[#728078] hover:bg-[#f2f5f3]"
            >
              <X size={17} />
            </button>
          </div>
          {formMessage && (
            <div
              role="alert"
              className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-[12px] text-red-800"
            >
              <strong>Validation summary</strong>
              <p className="mt-1">{formMessage}</p>
              {errorsSummary(displayedErrors).length > 0 && (
                <ul className="mt-2 list-inside list-disc space-y-0.5">
                  {errorsSummary(displayedErrors).map((message) => (
                    <li key={message}>{message}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
          <form
            ref={formElement}
            onSubmit={(event) => void submitForm(event)}
            className="space-y-4"
          >
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className="block text-[12px] font-medium text-[#526257]">
                Academic Year <span className="text-red-600">*</span>
                <select
                  name="academic_year"
                  required
                  value={form.academic_year}
                  onChange={(event) =>
                    updateForm("academic_year", event.target.value)
                  }
                  className={`mt-1 h-10 w-full rounded-xl border bg-white px-3 text-[13px] font-normal outline-none focus:border-[#3a7d4e] focus:ring-2 focus:ring-[#3a7d4e]/20 ${displayedErrors.academic_year?.length ? "border-red-400" : "border-[#dfe7e1]"}`}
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
                </select>
                <span className="mt-1 block text-[10px] font-normal text-[#829087]">
                  New allocations default to 2026-2027.
                </span>
                <FieldError messages={displayedErrors.academic_year} />
              </label>
              <label className="block text-[12px] font-medium text-[#526257]">
                Semester <span className="text-red-600">*</span>
                <select
                  name="semester"
                  value={form.semester}
                  onChange={(event) => {
                    updateForm("semester", event.target.value);
                    updateForm("course", "");
                    updateForm("schedules", []);
                  }}
                  className={`mt-1 h-10 w-full rounded-xl border bg-white px-3 text-[13px] font-normal outline-none focus:ring-2 focus:ring-[#3a7d4e]/20 ${displayedErrors.semester?.length ? "border-red-400" : "border-[#dfe7e1]"}`}
                >
                  <option value="">Select semester</option>
                  {SEMESTERS.map((semester) => (
                    <option key={semester}>{semester}</option>
                  ))}
                </select>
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
              <label className="block text-[12px] font-medium text-[#526257]">
                Year Level <span className="text-red-600">*</span>
                <select
                  name="year_level"
                  disabled={!form.program}
                  value={form.year_level}
                  onChange={(event) => {
                    updateForm("year_level", event.target.value);
                    updateForm("course", "");
                    updateForm("schedules", []);
                  }}
                  className={`mt-1 h-10 w-full rounded-xl border bg-white px-3 text-[13px] font-normal outline-none focus:ring-2 focus:ring-[#3a7d4e]/20 ${displayedErrors.year_level?.length ? "border-red-400" : "border-[#dfe7e1]"}`}
                >
                  <option value="">Select year</option>
                  {YEARS.map((year) => (
                    <option key={year} value={year}>
                      Year {year}
                    </option>
                  ))}
                </select>
                {!form.program && (
                  <span className="mt-1 block text-[10px] font-normal text-[#829087]">
                    Select a program first.
                  </span>
                )}
                <FieldError messages={displayedErrors.year_level} />
              </label>
              <label className="block text-[12px] font-medium text-[#526257]">
                Section <span className="text-red-600">*</span>
                <select
                  name="section"
                  disabled={!form.year_level}
                  value={form.section}
                  onChange={(event) =>
                    updateForm("section", event.target.value)
                  }
                  className={`mt-1 h-10 w-full rounded-xl border bg-white px-3 text-[13px] font-normal outline-none focus:ring-2 focus:ring-[#3a7d4e]/20 disabled:bg-[#f4f6f4] ${displayedErrors.section?.length ? "border-red-400" : "border-[#dfe7e1]"}`}
                >
                  <option value="">Select section</option>
                  {SECTIONS.map((section) => (
                    <option key={section}>{section}</option>
                  ))}
                </select>
                {!form.year_level && (
                  <span className="mt-1 block text-[10px] font-normal text-[#829087]">
                    Select a year level first.
                  </span>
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
              <div className="block text-[12px] font-medium text-[#526257]">
                Units
                <div className="mt-1 flex h-10 items-center rounded-xl border border-[#dfe7e1] bg-[#f4f6f4] px-3 text-[13px] font-normal text-[#526257]">
                  {selectedCourse
                    ? `${selectedCourse.units} units`
                    : "Select a course"}
                </div>
                {selectedCourse && (
                  <span className="mt-1 block text-[10px] font-normal text-[#829087]">
                    1 unit = 1 contact hour per week.
                  </span>
                )}
              </div>
              <SearchPicker
                label="Professor *"
                name="professor"
                value={form.professor}
                placeholder="Search by name, email, or ID"
                options={professorChoices}
                selectedLabel={
                  professorChoices.find((item) => item.value === form.professor)
                    ?.label ?? ""
                }
                onChange={(value) => updateForm("professor", value)}
                disabled={!form.course}
                helperText={!form.course ? "Select a course first." : undefined}
                error={displayedErrors.professor}
              />
              <label className="block text-[12px] font-medium text-[#526257]">
                Class Type <span className="text-red-600">*</span>
                <select
                  name="class_type"
                  required
                  value={form.class_type}
                  onChange={(event) => {
                    updateForm("class_type", event.target.value);
                    if (event.target.value === "Online") {
                      updateForm("room", "");
                    }
                  }}
                  className={`mt-1 h-10 w-full rounded-xl border bg-white px-3 text-[13px] font-normal outline-none focus:ring-2 focus:ring-[#3a7d4e]/20 ${displayedErrors.class_type?.length ? "border-red-400" : "border-[#dfe7e1]"}`}
                >
                  {["Online", "Hybrid", "F2F"].map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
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
                  {roomAvailabilityLoading && (
                    <p className="mt-1 text-[10px] text-[#829087]">
                      Checking room availability…
                    </p>
                  )}
                  {roomAvailabilityError && (
                    <div
                      role="alert"
                      className="mt-1 flex items-center justify-between gap-2 text-[10px] text-red-700"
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
                    <p className="mt-1 text-[10px] text-[#829087]">
                      Rooms booked at the selected day and time are marked
                      Occupied.
                    </p>
                  )}
                </div>
              )}
            </div>
            <fieldset>
              <legend className="text-[12px] font-medium text-[#526257]">
                Days & Times <span className="text-red-600">*</span>
              </legend>
              <p className="mt-1 text-[10px] text-[#829087]">
                {selectedCourse
                  ? `Select ${requiredHours.length} day${requiredHours.length === 1 ? "" : "s"}; each meeting is at most ${options.allocation_config?.maxSessionHours ?? 3} hours.`
                  : "Select a course to see the required days and durations."}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {DAYS.map((day) => (
                  <label
                    key={day}
                    className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] ${form.schedules.some((schedule) => schedule.day_of_week === day) ? "border-[#3a7d4e] bg-[#edf6ef] text-[#28633b]" : "border-[#dfe7e1] text-[#526257]"} ${!selectedCourse || (form.schedules.length >= requiredHours.length && !form.schedules.some((schedule) => schedule.day_of_week === day)) ? "cursor-not-allowed opacity-50" : "cursor-pointer"}`}
                  >
                    <input
                      name="schedules"
                      type="checkbox"
                      checked={form.schedules.some(
                        (schedule) => schedule.day_of_week === day,
                      )}
                      disabled={
                        !selectedCourse ||
                        (form.schedules.length >= requiredHours.length &&
                          !form.schedules.some(
                            (schedule) => schedule.day_of_week === day,
                          ))
                      }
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
                      className="accent-[#3a7d4e]"
                    />
                    {day}
                  </label>
                ))}
              </div>
              {requiredHours.length === 2 && (
                <p className="mt-1 text-[10px] text-[#829087]">
                  Max 2 days for this course.
                </p>
              )}
              <div className="mt-3 space-y-2">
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
                      className="grid gap-2 rounded-xl border border-[#e5ebe6] bg-[#fafbfa] p-3 sm:grid-cols-[minmax(100px,0.8fr)_minmax(150px,1fr)_minmax(150px,1fr)_auto] sm:items-end"
                    >
                      <strong className="pb-2 text-[12px] text-[#35443a]">
                        {schedule.day_of_week}
                      </strong>
                      <label className="block text-[11px] font-medium text-[#526257]">
                        Start Time
                        <select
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
                          className={`mt-1 h-9 w-full rounded-lg border bg-white px-2 text-[12px] outline-none focus:ring-2 focus:ring-[#3a7d4e]/20 ${pastCap ? "border-red-400" : "border-[#dfe7e1]"}`}
                        >
                          <option value="">Select time</option>
                          {scheduleTimeOptions.map((time) => (
                            <option key={time} value={time}>
                              {displayTime(time)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="block text-[11px] font-medium text-[#526257]">
                        End Time
                        <div className="mt-1 flex h-9 items-center rounded-lg border border-[#dfe7e1] bg-[#f0f3f1] px-2 text-[12px] text-[#526257]">
                          {end ? displayTime(end) : "Auto-computed"}
                        </div>
                        {pastCap && (
                          <span className="mt-1 block text-[10px] text-red-700">
                            Must end by{" "}
                            {displayTime(options.allocation_config!.latestEnd)}.
                          </span>
                        )}
                      </label>
                      <Badge>{hours} hrs</Badge>
                    </div>
                  );
                })}
              </div>
              <FieldError messages={displayedErrors.schedules} />
              {liveScheduleMessages.length > 0 && (
                <ul className="mt-2 space-y-1 text-[11px] text-red-700">
                  {liveScheduleMessages.map((message, index) => (
                    <li key={`${message}-${index}`}>{message}</li>
                  ))}
                </ul>
              )}
            </fieldset>
            <div className="rounded-xl border border-[#dfe7e1] bg-[#f7f9f7] p-3 text-[12px] text-[#35443a]">
              <strong className="text-[#1d2c22]">Allocation summary</strong>
              <p className="mt-1">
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
            <div className="flex justify-end gap-2 border-t border-[#edf1ee] pt-3">
              <GhostButton type="button" onClick={() => setFormOpen(false)}>
                Cancel
              </GhostButton>
              {!editingId && (
                <GhostButton
                  type="button"
                  disabled={formSaving}
                  onClick={() => {
                    saveAndAdd.current = true;
                    formElement.current?.requestSubmit();
                  }}
                >
                  Save & Add Another
                </GhostButton>
              )}
              <PrimaryButton type="submit" disabled={formSaving}>
                {formSaving
                  ? "Validating…"
                  : editingId
                    ? "Save Changes"
                    : "Validate & Save"}
              </PrimaryButton>
            </div>
          </form>
        </Card>
      )}

      <Card className="space-y-4">
        <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
          <div>
            <h2 className="text-[15px] font-semibold text-[#17231a]">
              Existing Allocations
            </h2>
            <p className="mt-1 text-[12px] text-[#748178]">
              {allocations.total} allocation(s)
            </p>
          </div>
          <div className="relative w-full lg:w-64">
            <Search
              size={15}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8a968e]"
            />
            <input
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              placeholder="Search professor, course, section…"
              className="h-9 w-full rounded-xl border border-[#dfe7e1] bg-white pl-9 pr-3 text-[12px] outline-none focus:border-[#3a7d4e]"
            />
          </div>
        </div>
        <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-7">
          <input
            value={filters.academic_year}
            onChange={(event) => {
              setFilters({ ...filters, academic_year: event.target.value });
              setPage(1);
            }}
            placeholder="AY (e.g. 2026-2027)"
            className="h-9 rounded-lg border border-[#dfe7e1] px-2 text-[11px]"
          />
          <select
            value={filters.semester}
            onChange={(event) => {
              setFilters({ ...filters, semester: event.target.value });
              setPage(1);
            }}
            className="h-9 rounded-lg border border-[#dfe7e1] bg-white px-2 text-[11px]"
          >
            <option value="">All semesters</option>
            {SEMESTERS.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
          <select
            value={filters.program_id}
            onChange={(event) => {
              setFilters({ ...filters, program_id: event.target.value });
              setPage(1);
            }}
            className="h-9 rounded-lg border border-[#dfe7e1] bg-white px-2 text-[11px]"
          >
            <option value="">All programs</option>
            {(options.programs ?? []).map((item) => (
              <option key={item.id} value={item.id}>
                {item.code}
              </option>
            ))}
          </select>
          <select
            value={filters.year_level}
            onChange={(event) => {
              setFilters({ ...filters, year_level: event.target.value });
              setPage(1);
            }}
            className="h-9 rounded-lg border border-[#dfe7e1] bg-white px-2 text-[11px]"
          >
            <option value="">All years</option>
            {YEARS.map((item) => (
              <option key={item} value={item}>
                Year {item}
              </option>
            ))}
          </select>
          <select
            value={filters.section}
            onChange={(event) => {
              setFilters({ ...filters, section: event.target.value });
              setPage(1);
            }}
            className="h-9 rounded-lg border border-[#dfe7e1] bg-white px-2 text-[11px]"
          >
            <option value="">All sections</option>
            {SECTIONS.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
          <select
            value={filters.professor_id}
            onChange={(event) => {
              setFilters({ ...filters, professor_id: event.target.value });
              setPage(1);
            }}
            className="h-9 rounded-lg border border-[#dfe7e1] bg-white px-2 text-[11px]"
          >
            <option value="">All professors</option>
            {(options.professors ?? []).map((item) => (
              <option key={item.id} value={item.id}>
                {item.firstname} {item.lastname}
              </option>
            ))}
          </select>
          <select
            value={filters.class_type}
            onChange={(event) => {
              setFilters({ ...filters, class_type: event.target.value });
              setPage(1);
            }}
            className="h-9 rounded-lg border border-[#dfe7e1] bg-white px-2 text-[11px]"
          >
            <option value="">All class types</option>
            {["Online", "Hybrid", "F2F"].map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </div>
        <div className="overflow-x-auto rounded-xl border border-[#edf1ee]">
          <table className="min-w-[1000px] w-full text-left text-[12px]">
            <thead className="bg-[#f7f9f7] text-[10px] uppercase tracking-wide text-[#718078]">
              <tr>
                {[
                  "Professor",
                  "Program / Course",
                  "Year / Section",
                  "Academic Term",
                  "Class Type",
                  "Schedule",
                  "Updated (Manila)",
                  "Actions",
                ].map((heading) => (
                  <th key={heading} className="px-3 py-2.5 font-semibold">
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td
                    colSpan={8}
                    className="px-3 py-10 text-center text-[#87938a]"
                  >
                    Loading allocations…
                  </td>
                </tr>
              ) : allocationItems.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="px-3 py-10 text-center text-[#87938a]"
                  >
                    No allocations match these filters.
                  </td>
                </tr>
              ) : (
                allocationItems.map((allocation) => (
                  <tr
                    key={allocation.id}
                    className="border-t border-[#edf1ee] text-[#39483e]"
                  >
                    <td className="px-3 py-3">
                      <span className="block font-medium text-[#1d2c22]">
                        {professorName(allocation)}
                      </span>
                      <span className="text-[10px] text-[#849087]">
                        {allocation.professor_email}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      <span className="block font-medium">
                        {allocation.program_code} · {allocation.program_name}
                      </span>
                      <span className="text-[10px] text-[#849087]">
                        {allocation.course_code} · {allocation.course_title}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      Year {allocation.year_level} · {allocation.section}
                    </td>
                    <td className="px-3 py-3">
                      {allocation.academic_year}
                      <span className="ml-1 text-[#839087]">
                        · {allocation.semester}
                      </span>
                    </td>
                    <td className="px-3 py-3">{allocation.class_type}</td>
                    <td className="px-3 py-3">
                      <span className="block">
                        {(allocation.schedules ?? [])
                          .map(
                            (schedule) =>
                              `${schedule.day_of_week} ${displayTime(schedule.start_time)}-${displayTime(schedule.end_time ?? "")} (${schedule.hours ?? 0}h)`,
                          )
                          .join(", ")}
                      </span>
                      <span className="text-[10px] text-[#849087]">
                        {allocation.course_units} units
                        {allocation.room ? ` · ${allocation.room}` : ""}
                      </span>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      {formattedTimestamp(allocation.updated_at)}
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => startEdit(allocation)}
                          className="rounded-lg border border-[#dfe7e1] px-2.5 py-1.5 text-[11px] hover:bg-[#f4f7f5]"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => void removeAllocation(allocation)}
                          aria-label="Delete allocation"
                          className="rounded-lg border border-red-200 px-2 py-1.5 text-red-700 hover:bg-red-50"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between text-[11px] text-[#758279]">
          <span>
            Page {allocations.pages ? allocations.page : 0} of{" "}
            {allocations.pages}
          </span>
          <div className="flex gap-2">
            <GhostButton
              disabled={page <= 1}
              onClick={() => setPage((value) => Math.max(1, value - 1))}
            >
              Previous
            </GhostButton>
            <GhostButton
              disabled={page >= allocations.pages}
              onClick={() => setPage((value) => value + 1)}
            >
              Next
            </GhostButton>
          </div>
        </div>
      </Card>
      {roomConflictModalOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="room-conflict-title"
            aria-describedby="room-conflict-description"
            className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl"
          >
            <h2
              id="room-conflict-title"
              className="text-[16px] font-semibold text-[#17231a]"
            >
              Room unavailable
            </h2>
            <p
              id="room-conflict-description"
              className="mt-2 text-[13px] text-[#526257]"
            >
              This room is already booked during the selected schedule. Choose
              another room or schedule to continue.
            </p>
            <div className="mt-5 flex justify-end">
              <PrimaryButton
                type="button"
                onClick={() => setRoomConflictModalOpen(false)}
              >
                OK
              </PrimaryButton>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
