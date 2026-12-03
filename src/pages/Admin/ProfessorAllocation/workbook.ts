export const IMPORT_HEADERS = [
  "Professor ID/Email",
  "Program Code",
  "Course Code",
  "Year Level",
  "Section",
  "Academic Year",
  "Semester",
  "Class Type",
  "Room",
  "Day 1",
  "Start 1",
  "Day 2",
  "Start 2",
] as const;

export type ImportedSchedule = {
  day_of_week: string;
  start_time: string;
};

export type ImportedRow = {
  rowNumber: number;
  professor: string;
  program: string;
  course: string;
  year_level: string;
  section: string;
  academic_year: string;
  semester: string;
  class_type: string;
  room: string;
  schedules: ImportedSchedule[];
};

export type AllocationExportRow = {
  professor_email: string;
  program_code: string;
  course_code: string;
  course_title: string;
  year_level: number;
  section: string;
  academic_year: string;
  semester: string;
  class_type: string;
  room?: string | null;
  course_units: number;
  schedules: {
    day_of_week: string;
    start_time: string;
    end_time: string;
    hours: number;
  }[];
};

export type AllocationErrorReportRow = {
  row_number: number;
  column: string;
  value: string;
  message: string;
  source?: string;
};

function cellTime(value: unknown): string {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return `${String(value.getUTCHours()).padStart(2, "0")}:${String(value.getUTCMinutes()).padStart(2, "0")}`;
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    const minutes = Math.round((value - Math.floor(value)) * 1440) % 1440;
    return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
  }
  const raw = String(value ?? "").trim();
  const timeMatch = /(?:T|\s)?(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?$/i.exec(
    raw,
  );
  if (!timeMatch) return raw;
  let hours = Number(timeMatch[1]);
  const minutes = Number(timeMatch[2]);
  if (timeMatch[3]) {
    hours = (hours % 12) + (timeMatch[3].toUpperCase() === "PM" ? 12 : 0);
  }
  if (hours > 23 || minutes > 59) return raw;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

export async function downloadAllocationTemplate() {
  const XLSX = await import("@e965/xlsx");
  const workbook = XLSX.utils.book_new();
  const data = XLSX.utils.aoa_to_sheet([
    [...IMPORT_HEADERS],
    [
      "professor@aris.edu.ph",
      "BSIT",
      "CS101",
      1,
      "A",
      "2026-2027",
      "1st",
      "F2F",
      "ROOM 101",
      "Monday",
      "8:00 AM",
      "",
      "",
    ],
  ]);
  data["!cols"] = [
    { wch: 28 },
    { wch: 18 },
    { wch: 18 },
    { wch: 12 },
    { wch: 12 },
    { wch: 18 },
    { wch: 14 },
    { wch: 16 },
    { wch: 20 },
    { wch: 16 },
    { wch: 16 },
    { wch: 16 },
    { wch: 16 },
  ];
  XLSX.utils.book_append_sheet(workbook, data, "Allocations");

  const notes = XLSX.utils.aoa_to_sheet([
    ["Professor Subject Allocation - Import Notes"],
    ["Column", "Format / valid values"],
    [
      "Professor ID/Email",
      "Use an active professor's exact ID or email address.",
    ],
    ["Program Code", "Use an active program code, for example BSIT."],
    ["Course Code", "Use a course in the selected program's department."],
    ["Year Level", "Whole number from 1 to 4."],
    ["Section", "A, B, C, or D."],
    [
      "Academic Year",
      "Consecutive years formatted YYYY-YYYY, for example 2026-2027.",
    ],
    ["Semester", "1st, 2nd, or Summer (case-insensitive)."],
    [
      "Class Type",
      "Online, Hybrid, or F2F. Case-insensitive; face-to-face is accepted as F2F.",
    ],
    ["Room", "Required for F2F and Hybrid. Ignored for Online classes."],
    [
      "Day 1 / Start 1",
      "Required. Use Monday through Sunday and a 24-hour HH:mm or Excel time value.",
    ],
    [
      "Day 2 / Start 2",
      "Required only for courses over 3 units. End times are computed from course units.",
    ],
    [
      "Class duration",
      "1-3 units use one day; 4-6 units use two days (first day 3 hours, second day remaining hours).",
    ],
    [
      "Schedule times",
      "Times are Asia/Manila. Start times must use 30-minute steps and sessions must end by 21:00.",
    ],
    [
      "Blank rows",
      "Blank rows are ignored. Do not change or reorder the header columns.",
    ],
    [
      "Import safety",
      "Rows are validated and previewed first. Nothing is saved until Confirm Import is selected.",
    ],
    [
      "Duplicate rule",
      "A course/year/section can have only one professor in the same academic year and semester.",
    ],
    [
      "Example row",
      "Replace the example professor, program, and course values with records from your ARIS database.",
    ],
  ]);
  notes["!cols"] = [{ wch: 26 }, { wch: 110 }];
  XLSX.utils.book_append_sheet(workbook, notes, "Notes");
  XLSX.writeFile(workbook, "professor-subject-allocation-template.xlsx");
}

export async function downloadAllocationExport(rows: AllocationExportRow[]) {
  const XLSX = await import("@e965/xlsx");
  const workbook = XLSX.utils.book_new();
  const data = XLSX.utils.aoa_to_sheet([
    [
      "Professor Email",
      "Program",
      "Course Code",
      "Course Title",
      "Year Level",
      "Section",
      "Academic Year",
      "Semester",
      "Class Type",
      "Room",
      "Units",
      "Schedules",
    ],
    ...rows.map((row) => [
      row.professor_email,
      row.program_code,
      row.course_code,
      row.course_title,
      row.year_level,
      row.section,
      row.academic_year,
      row.semester,
      row.class_type,
      row.room ?? "",
      row.course_units,
      row.schedules
        .map(
          (schedule) =>
            `${schedule.day_of_week} ${schedule.start_time}-${schedule.end_time} (${schedule.hours} hrs)`,
        )
        .join("; "),
    ]),
  ]);
  XLSX.utils.book_append_sheet(workbook, data, "Allocations");
  XLSX.writeFile(workbook, "professor-subject-allocations.xlsx");
}

export async function downloadAllocationErrorReport(
  rows: AllocationErrorReportRow[],
) {
  const XLSX = await import("@e965/xlsx");
  const workbook = XLSX.utils.book_new();
  const data = XLSX.utils.json_to_sheet(
    rows.map((row) => ({
      "Row #": row.row_number,
      Column: row.column,
      Value: row.value,
      Source: row.source ?? "",
      Error: row.message,
    })),
  );
  XLSX.utils.book_append_sheet(workbook, data, "Validation Errors");
  XLSX.writeFile(workbook, "professor-allocation-errors.xlsx");
}

export async function parseAllocationFile(file: File): Promise<ImportedRow[]> {
  const XLSX = await import("@e965/xlsx");
  const extension = file.name.split(".").pop()?.toLowerCase();
  if (!["xlsx", "xls", "csv"].includes(extension ?? "")) {
    throw new Error("Choose an .xlsx, .xls, or .csv file.");
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error("The file must be 10 MB or smaller.");
  }

  const workbook = XLSX.read(await file.arrayBuffer(), {
    type: "array",
    cellDates: true,
  });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName)
    throw new Error("The file does not contain a worksheet.");
  const rows = XLSX.utils.sheet_to_json<unknown[]>(
    workbook.Sheets[firstSheetName],
    { header: 1, raw: true, defval: "", blankrows: true },
  );
  const header = (rows[0] ?? []).map((value) =>
    String(value ?? "")
      .trim()
      .toLowerCase(),
  );
  const expected = IMPORT_HEADERS.map((value) => value.toLowerCase());
  if (
    header.length !== expected.length ||
    header.some((value, index) => value !== expected[index])
  ) {
    throw new Error(
      `Wrong headers. Use these exact columns in order: ${IMPORT_HEADERS.join(" | ")}`,
    );
  }

  const dataRows = rows
    .slice(1)
    .map((row, index) => ({ row, rowNumber: index + 2 }))
    .filter(({ row }) =>
      row.some((value) => String(value ?? "").trim() !== ""),
    );
  if (!dataRows.length) throw new Error("The file has no allocation rows.");
  if (dataRows.length > 5000)
    throw new Error("The file cannot contain more than 5,000 nonblank rows.");

  return dataRows.map(({ row, rowNumber }) => {
    const value = (column: number) => row[column] ?? "";
    return {
      rowNumber,
      professor: String(value(0)).trim(),
      program: String(value(1)).trim(),
      course: String(value(2)).trim(),
      year_level: String(value(3)).trim(),
      section: String(value(4)).trim(),
      academic_year: String(value(5)).trim(),
      semester: String(value(6)).trim(),
      class_type: String(value(7)).trim(),
      room: String(value(8)).trim(),
      schedules: [
        {
          day_of_week: String(value(9)).trim(),
          start_time: cellTime(value(10)),
        },
        {
          day_of_week: String(value(11)).trim(),
          start_time: cellTime(value(12)),
        },
      ].filter((schedule) => schedule.day_of_week || schedule.start_time),
    };
  });
}
