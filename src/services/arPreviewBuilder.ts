import PizZip from "pizzip";
import Docxtemplater from "docxtemplater";
import type { RecordPayload } from "@/components/ui";

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

const PREFILL: [string[], (r: RecordPayload) => string][] = [
  [["period", "reportingperiod"], (r) => r.period],
  [["name", "facultyname", "submittedby"], (r) => r.facultyName],
  [["facultynumber", "facultyno", "facultyid", "employeeid"], (r) => r.facultyNumber],
  [
    ["college", "department", "office", "officedepartment", "collegedepartment", "school"],
    (r) => r.college,
  ],
  [["notes", "remarks", "remarksnotes"], (r) => r.notes ?? ""],
];

const TEMPLATE_PARTS = /^word\/(document|header\d*|footer\d*)\.xml$/;

function scanTemplateFields(template: Uint8Array): string[] {
  const zip = new PizZip(template);
  const found = new Set<string>();
  for (const name of Object.keys(zip.files)) {
    if (!TEMPLATE_PARTS.test(name)) continue;
    const text = (zip.file(name)?.asText() ?? "")
      .replace(/<\/w:p>/g, "\n")
      .replace(/<[^>]+>/g, "");
    for (const m of text.matchAll(/\{([^{}\n]+)\}/g)) {
      const tag = m[1].trim();
      if (tag && !"#/^@&!".includes(tag[0])) found.add(tag);
    }
  }
  return [...found];
}

function resolveFieldValues(fields: string[], record: RecordPayload): Record<string, string> {
  return Object.fromEntries(
    fields.map((field) => {
      const preset = PREFILL.find(([keys]) => keys.includes(norm(field)));
      return [field, preset?.[1](record) ?? ""];
    }),
  );
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const esc = (value: unknown) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const run = (text: string, o: { bold?: boolean; size?: number } = {}) => {
  const sz = o.size ? `<w:sz w:val="${o.size * 2}"/><w:szCs w:val="${o.size * 2}"/>` : "";
  return `<w:r><w:rPr>${o.bold ? "<w:b/>" : ""}${sz}</w:rPr><w:t xml:space="preserve">${esc(text)}</w:t></w:r>`;
};

const para = (
  text: string,
  o: { bold?: boolean; size?: number; align?: "left" | "center" | "right"; pageBreakBefore?: boolean; after?: number; runs?: string } = {},
) =>
  `<w:p><w:pPr>${o.pageBreakBefore ? "<w:pageBreakBefore/>" : ""}<w:spacing w:before="0" w:after="${o.after ?? 120}" w:line="276" w:lineRule="auto"/><w:ind w:left="0" w:right="0" w:firstLine="0"/>${
    o.align ? `<w:jc w:val="${o.align}"/>` : ""
  }</w:pPr>${o.runs ?? run(text, o)}</w:p>`;

const labelPara = (label: string, value: string) =>
  para("", {
    after: 60,
    runs: run(`${label}: `, { bold: true, size: 11 }) + run(value || "—", { size: 11 }),
  });

const CELL_PAD_V = 100;
const CELL_PAD_H = 160;
const cellMar = `<w:tcMar><w:top w:w="${CELL_PAD_V}" w:type="dxa"/><w:left w:w="${CELL_PAD_H}" w:type="dxa"/><w:bottom w:w="${CELL_PAD_V}" w:type="dxa"/><w:right w:w="${CELL_PAD_H}" w:type="dxa"/></w:tcMar>`;

const cell = (
  text: string,
  o: { w: number; bold?: boolean; span?: number; fill?: string; align?: "left" | "center"; size?: number },
) =>
  `<w:tc><w:tcPr><w:tcW w:w="${o.w}" w:type="dxa"/>${
    o.span ? `<w:gridSpan w:val="${o.span}"/>` : ""
  }${o.fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${o.fill}"/>` : ""}${cellMar}<w:vAlign w:val="center"/></w:tcPr>${para(
    text,
    { bold: o.bold, size: o.size ?? 10, align: o.align, after: 0 },
  )}</w:tc>`;

const row = (cells: string[]) => `<w:tr><w:trPr><w:cantSplit/></w:trPr>${cells.join("")}</w:tr>`;
const border = (side: string) => `<w:${side} w:val="single" w:sz="8" w:space="0" w:color="000000"/>`;
const table = (grid: number[], rows: string[]) =>
  `<w:tbl><w:tblPr><w:tblW w:w="${grid.reduce((a, b) => a + b, 0)}" w:type="dxa"/><w:tblBorders>${[
    "top",
    "left",
    "bottom",
    "right",
    "insideH",
    "insideV",
  ]
    .map(border)
    .join("")}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="${CELL_PAD_V}" w:type="dxa"/><w:left w:w="${CELL_PAD_H}" w:type="dxa"/><w:bottom w:w="${CELL_PAD_V}" w:type="dxa"/><w:right w:w="${CELL_PAD_H}" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${grid
    .map((w) => `<w:gridCol w:w="${w}"/>`)
    .join("")}</w:tblGrid>${rows.join("")}</w:tbl>`;

const spacer = () => para("", { after: 120 });

const splitGrid = (total: number, ratios: number[]) => {
  const widths = ratios.map((r) => Math.floor(total * r));
  widths[widths.length - 1] += total - widths.reduce((a, b) => a + b, 0);
  return widths;
};

function formatHeldDates(value: string) {
  const dates = value
    .split(",")
    .map((d) => d.trim())
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .map((d) => {
      const [y, m, day] = d.split("-").map(Number);
      return `${MONTHS[m - 1]} ${day}, ${y}`;
    });
  return dates.length ? dates.join("; ") : value;
}

function readContentWidth(xml: string): number {
  const idx = xml.lastIndexOf("<w:sectPr");
  if (idx === -1) return 9360;
  const sect = xml.slice(idx);
  const pageW = Number(/<w:pgSz[^>]*w:w="(\d+)"/.exec(sect)?.[1]);
  const left = Number(/<w:pgMar[^>]*w:left="(\d+)"/.exec(sect)?.[1]);
  const right = Number(/<w:pgMar[^>]*w:right="(\d+)"/.exec(sect)?.[1]);
  if (!pageW || Number.isNaN(left) || Number.isNaN(right)) return 9360;
  const width = pageW - left - right;
  return width > 3000 ? width : 9360;
}

function trimTrailingEmptyParagraphs(head: string): string {
  const TRAILING_PARA = /<w:p(?:\s[^>]*)?>(?:(?!<w:p[\s>]|<\/w:p>)[\s\S])*<\/w:p>\s*$/;
  const KEEP = /<w:(?:drawing|pict|object|fldChar|fldSimple|sectPr)\b|<w:br\b[^>]*w:type="page"/;
  for (let i = 0; i < 200; i++) {
    const match = TRAILING_PARA.exec(head);
    if (!match) break;
    const p = match[0];
    if (KEEP.test(p)) break;
    const text = [...p.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g)]
      .map((m) => m[1])
      .join("")
      .trim();
    if (text) break;
    head = head.slice(0, match.index);
  }
  return head;
}

function buildArPage(record: RecordPayload, width: number): string {
  const out: string[] = [];
  out.push(
    para("ACCOMPLISHMENT REPORT", {
      bold: true,
      size: 14,
      align: "center",
      pageBreakBefore: true,
      after: 60,
    }),
    para(record.period, { bold: true, size: 11, align: "center", after: 200 }),
    labelPara("Faculty Name", record.facultyName),
    labelPara("Faculty #", record.facultyNumber),
    labelPara("College / Department", record.college),
  );

  const scheduleGrid = splitGrid(width, [0.12, 0.3, 0.08, 0.16, 0.22, 0.12]);
  const headers = ["Code", "Program, Year & Section", "Units", "Days", "Time", "Campus"];
  const labelGrid = splitGrid(width, [0.3, 0.7]);

  record.tables.forEach((tbl, idx) => {
    out.push(spacer());
    const heldRaw = tbl.datesHeld || tbl.meta || "";
    const rows: string[] = [
      row([
        cell(`COURSE ${idx + 1}`, {
          w: scheduleGrid[0] + scheduleGrid[1],
          span: 2,
          bold: true,
          align: "center",
          fill: "F2F4F3",
          size: 11,
        }),
        cell(tbl.title.toUpperCase(), {
          w: width - scheduleGrid[0] - scheduleGrid[1],
          span: 4,
          bold: true,
          size: 11,
        }),
      ]),
      row(
        headers.map((h, i) =>
          cell(h, { w: scheduleGrid[i], bold: true, align: "center", fill: "F2F4F3" }),
        ),
      ),
      ...(tbl.rows.length
        ? tbl.rows.map((r) =>
            row(
              r.slice(0, 6).map((v, i) =>
                cell(String(v ?? "—"), { w: scheduleGrid[i], align: "center" }),
              ),
            ),
          )
        : [
            row([
              cell("No class section schedule.", { w: width, span: 6, align: "center" }),
            ]),
          ]),
      row([
        cell(`Classes held: ${heldRaw ? formatHeldDates(heldRaw) : "—"}`, {
          w: width,
          span: 6,
          fill: "F2F4F3",
        }),
      ]),
    ];
    out.push(table(scheduleGrid, rows));

    out.push(spacer());
    out.push(
      table(labelGrid, [
        row([
          cell("Topics Discussed", { w: labelGrid[0], bold: true, fill: "F2F4F3" }),
          cell(tbl.topics || record.topics || "—", { w: labelGrid[1] }),
        ]),
        row([
          cell("Task/Activity Description", { w: labelGrid[0], bold: true, fill: "F2F4F3" }),
          cell(tbl.tasks || record.tasks || "—", { w: labelGrid[1] }),
        ]),
      ]),
    );
  });

  if (record.notes?.trim()) {
    out.push(spacer(), labelPara("Remarks & Notes", record.notes.trim()));
  }
  out.push(para("", { after: 0 }));
  return out.join("");
}

export function buildArPreviewFromRecord(template: Uint8Array, record: RecordPayload): Uint8Array {
  const fields = scanTemplateFields(template);
  const fieldValues = resolveFieldValues(fields, record);

  const doc = new Docxtemplater(new PizZip(template), {
    paragraphLoop: true,
    linebreaks: true,
    nullGetter: () => "",
    parser: (tag: string) => ({
      get: (scope: Record<string, string>) => scope[tag.trim()] ?? "",
    }),
  });
  doc.render(fieldValues);

  const zip = doc.getZip();
  const xml = zip.file("word/document.xml")?.asText();
  if (!xml) throw new Error("The AR template is not a valid .docx file");

  const bodyEnd = xml.lastIndexOf("</w:body>");
  if (bodyEnd === -1) throw new Error("The AR template has no document body");

  let at = xml.lastIndexOf("<w:sectPr");
  if (at === -1 || xml.slice(at, bodyEnd).includes("</w:p>")) at = bodyEnd;
  const page = buildArPage(record, readContentWidth(xml));
  const head = trimTrailingEmptyParagraphs(xml.slice(0, at));
  zip.file("word/document.xml", head + page + xml.slice(at));
  return zip.generate({ type: "uint8array", compression: "DEFLATE" });
}
