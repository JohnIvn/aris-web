import { describe, expect, it } from "vitest";
import * as XLSX from "@e965/xlsx";
import { COURSE_IMPORT_HEADERS, parseCourseFile } from "./curriculumWorkbook";

function createWorkbookFile(rows: unknown[][]) {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), "Courses");
  const content = XLSX.write(workbook, { type: "array", bookType: "xlsx" });
  return new File([content], "courses.xlsx");
}

describe("course workbook parser", () => {
  it("normalizes headers, retains spreadsheet row numbers, and reads course values", async () => {
    const file = createWorkbookFile([
      COURSE_IMPORT_HEADERS.map((header) => ` ${header.toUpperCase()} `),
      [" cs101 ", " Introduction to Computing ", " Computer Studies Department ", 3, " Basics ", true],
      [],
      ["CS201", "Data Structures", "Computer Studies Department", 4, "", false],
    ]);

    const result = await parseCourseFile(file);

    expect(result).toEqual([
      {
        rowNumber: 2,
        code: "cs101",
        title: "Introduction to Computing",
        department: "Computer Studies Department",
        units: "3",
        description: "Basics",
        active: "true",
      },
      {
        rowNumber: 4,
        code: "CS201",
        title: "Data Structures",
        department: "Computer Studies Department",
        units: "4",
        description: "",
        active: "false",
      },
    ]);
  });

  it("rejects headers that are missing or out of order", async () => {
    const file = createWorkbookFile([["Course Title", "Code"]]);
    await expect(parseCourseFile(file)).rejects.toThrow("Wrong headers");
  });
});