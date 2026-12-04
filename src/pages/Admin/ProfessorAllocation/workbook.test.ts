import { describe, expect, it } from "vitest";
import * as XLSX from "@e965/xlsx";
import { IMPORT_HEADERS, parseAllocationFile } from "./workbook";

function createWorkbookFile(rows: unknown[][]) {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.aoa_to_sheet(rows),
    "Allocations",
  );
  const content = XLSX.write(workbook, { type: "array", bookType: "xlsx" });
  return new File([content], "allocations.xlsx");
}

describe("allocation workbook parser", () => {
  it("normalizes headers and values, retains spreadsheet row numbers, and reads Excel time serials", async () => {
    const file = createWorkbookFile([
      IMPORT_HEADERS.map((header) => ` ${header.toUpperCase()} `),
      [
        " professor@example.com ",
        " BSIT ",
        " CS101 ",
        1,
        " a ",
        "2026-2027",
        "1ST",
        " f2f ",
        " room  101 ",
        " Monday ",
        0.5,
        "",
        "",
      ],
      [],
      [
        "professor@example.com",
        "BSIT",
        "CS102",
        2,
        "B",
        "2026-2027",
        "2nd",
        "Online",
        "Room 2",
        "Tuesday",
        0.25,
        "Thursday",
        0.5,
      ],
    ]);

    const result = await parseAllocationFile(file);

    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({
      rowNumber: 2,
      professor: "professor@example.com",
      section: "a",
      class_type: "f2f",
      room: "room  101",
      schedules: [{ day_of_week: "Monday", start_time: "12:00" }],
    });
    expect(result[1].schedules).toEqual([
      { day_of_week: "Tuesday", start_time: "06:00" },
      { day_of_week: "Thursday", start_time: "12:00" },
    ]);
    expect(result[1].rowNumber).toBe(4);
  });

  it("rejects reordered or missing headers with an actionable message", async () => {
    const file = createWorkbookFile([["Course Code", "Professor ID/Email"]]);
    await expect(parseAllocationFile(file)).rejects.toThrow("Wrong headers");
  });
});
