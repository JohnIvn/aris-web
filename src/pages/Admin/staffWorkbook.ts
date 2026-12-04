export const STAFF_IMPORT_HEADERS = [
  "Employee ID",
  "Username",
  "First Name",
  "Middle Name",
  "Last Name",
  "Email",
  "Password",
  "Staff Role",
  "Department",
] as const;

export type StaffImportRow = {
  rowNumber: number;
  employee_id: string;
  username: string;
  firstname: string;
  middlename: string;
  lastname: string;
  email: string;
  password: string;
  position: string;
  department: string;
};

export type StaffImportValidationRow = {
  index: number;
  row_number: number;
  action: "new" | "error";
  errors: Record<string, string[]>;
  warnings: string[];
};

export type StaffImportValidation = {
  rows: StaffImportValidationRow[];
  validCount: number;
  invalidCount: number;
};

export async function downloadStaffTemplate() {
  const XLSX = await import("@e965/xlsx");
  const workbook = XLSX.utils.book_new();
  const data = XLSX.utils.aoa_to_sheet([[...STAFF_IMPORT_HEADERS]]);
  data["!cols"] = [
    { wch: 20 },
    { wch: 20 },
    { wch: 18 },
    { wch: 18 },
    { wch: 18 },
    { wch: 30 },
    { wch: 20 },
    { wch: 24 },
    { wch: 36 },
  ];
  XLSX.utils.book_append_sheet(workbook, data, "Staff");

  const notes = XLSX.utils.aoa_to_sheet([
    ["Staff Import Notes"],
    ["Column", "Requirements"],
    [
      "Employee ID",
      "Required. Use the role prefix followed by a hyphen and digits, for example CHK-0001.",
    ],
    ["Username", "Required, 3-50 characters, and unique across all accounts."],
    [
      "First Name / Last Name",
      "Required. Use letters, spaces, apostrophes, hyphens, or periods. Up to 60 characters.",
    ],
    ["Middle Name", "Optional; up to 60 characters."],
    ["Email", "Required, valid, and unique across all accounts."],
    [
      "Password",
      "Required per staff member: 8-15 characters with a capital letter, number, and symbol.",
    ],
    [
      "Staff Role",
      "Required. Use the exact name of an active staff role in ARIS; the Employee ID prefix must match that role.",
    ],
    ["Department", "Optional. Blank values appear as low-severity warnings."],
    [
      "Account type",
      "Imported accounts are local accounts and are active by default.",
    ],
    [
      "Password safety",
      "Use a different initial password for each staff member. Do not use a shared or default password, and securely delete the workbook after import.",
    ],
    [
      "Import safety",
      "Rows are validated before saving. High-severity errors block import unless you choose to import valid rows only. Low-severity warnings require confirmation.",
    ],
    ["Maximum rows", "Up to 100 nonblank rows per file."],
    ["Headers", "Keep all headers exactly as provided and in the same order."],
  ]);
  notes["!cols"] = [{ wch: 28 }, { wch: 110 }];
  XLSX.utils.book_append_sheet(workbook, notes, "Notes");
  XLSX.writeFile(workbook, "staff-import-template.xlsx");
}

export async function parseStaffFile(file: File): Promise<StaffImportRow[]> {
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
  const headers = (rows[0] ?? []).map((value) =>
    String(value ?? "")
      .trim()
      .toLowerCase(),
  );
  const expectedHeaders = STAFF_IMPORT_HEADERS.map((header) =>
    header.toLowerCase(),
  );
  if (
    headers.length !== expectedHeaders.length ||
    headers.some((header, index) => header !== expectedHeaders[index])
  ) {
    throw new Error(
      `Wrong headers. Use these exact columns in order: ${STAFF_IMPORT_HEADERS.join(" | ")}`,
    );
  }

  const dataRows = rows
    .slice(1)
    .map((row, index) => ({ row, rowNumber: index + 2 }))
    .filter(({ row }) =>
      row.some((value) => String(value ?? "").trim() !== ""),
    );
  if (!dataRows.length) throw new Error("The file has no staff rows.");
  if (dataRows.length > 100) {
    throw new Error("The file cannot contain more than 100 nonblank rows.");
  }

  return dataRows.map(({ row, rowNumber }) => {
    const value = (column: number) => String(row[column] ?? "");
    const trimmed = (column: number) => value(column).trim();
    return {
      rowNumber,
      employee_id: trimmed(0),
      username: trimmed(1),
      firstname: trimmed(2),
      middlename: trimmed(3),
      lastname: trimmed(4),
      email: trimmed(5),
      password: value(6),
      position: trimmed(7),
      department: trimmed(8),
    };
  });
}
