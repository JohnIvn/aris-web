export const COURSE_IMPORT_HEADERS = [
  "Code",
  "Course Title",
  "Department",
  "Units",
  "Description",
  "Active",
] as const;

export type CourseImportRow = {
  rowNumber: number;
  code: string;
  title: string;
  department: string;
  units: string;
  description: string;
  active: string;
};

export async function downloadCourseTemplate() {
  const XLSX = await import("@e965/xlsx");
  const workbook = XLSX.utils.book_new();
  const courses = XLSX.utils.aoa_to_sheet([[...COURSE_IMPORT_HEADERS]]);
  courses["!cols"] = [
    { wch: 16 },
    { wch: 36 },
    { wch: 36 },
    { wch: 12 },
    { wch: 48 },
    { wch: 12 },
  ];
  XLSX.utils.book_append_sheet(workbook, courses, "Courses");

  const notes = XLSX.utils.aoa_to_sheet([
    ["Course Import Notes"],
    ["Column", "Requirements"],
    ["Code", "Required and unique. Course codes are compared without regard to letter case."],
    ["Course Title", "Required."],
    ["Department", "Optional. Use the exact name of an existing department, or leave blank for General / None."],
    ["Units", "Optional; defaults to 3. If provided, use a whole number from 1 to 12."],
    ["Description", "Optional."],
    ["Active", "Optional; defaults to TRUE. Accepted values: TRUE or FALSE."],
    ["Import", "Rows are previewed before saving. Invalid rows are skipped; valid rows are created individually."],
    ["Maximum rows", "Up to 100 nonblank rows per file."],
    ["Headers", "Keep all headers exactly as provided and in the same order."],
  ]);
  notes["!cols"] = [{ wch: 24 }, { wch: 100 }];
  XLSX.utils.book_append_sheet(workbook, notes, "Notes");
  XLSX.writeFile(workbook, "course-import-template.xlsx");
}

export async function parseCourseFile(file: File): Promise<CourseImportRow[]> {
  const XLSX = await import("@e965/xlsx");
  const extension = file.name.split(".").pop()?.toLowerCase();
  if (!["xlsx", "xls", "csv"].includes(extension ?? "")) {
    throw new Error("Choose an .xlsx, .xls, or .csv file.");
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error("The file must be 10 MB or smaller.");
  }

  const workbook = XLSX.read(await file.arrayBuffer(), { type: "array" });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) throw new Error("The file does not contain a worksheet.");
  const rows = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[firstSheetName], {
    header: 1,
    raw: true,
    defval: "",
    blankrows: true,
  });
  const headers = (rows[0] ?? []).map((value) => String(value ?? "").trim().toLowerCase());
  const expectedHeaders = COURSE_IMPORT_HEADERS.map((header) => header.toLowerCase());
  if (
    headers.length !== expectedHeaders.length ||
    headers.some((header, index) => header !== expectedHeaders[index])
  ) {
    throw new Error(`Wrong headers. Use these exact columns in order: ${COURSE_IMPORT_HEADERS.join(" | ")}`);
  }

  const dataRows = rows
    .slice(1)
    .map((row, index) => ({ row, rowNumber: index + 2 }))
    .filter(({ row }) => row.some((value) => String(value ?? "").trim() !== ""));
  if (!dataRows.length) throw new Error("The file has no course rows.");
  if (dataRows.length > 100) throw new Error("The file cannot contain more than 100 nonblank rows.");

  return dataRows.map(({ row, rowNumber }) => {
    const value = (column: number) => String(row[column] ?? "").trim();
    return {
      rowNumber,
      code: value(0),
      title: value(1),
      department: value(2),
      units: value(3),
      description: value(4),
      active: value(5),
    };
  });
}