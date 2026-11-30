import ExcelJS from "exceljs";
import {
  convertLegacyGujarati,
  type GujaratiFontProfile,
} from "./index";

export type ExcelConvertStats = {
  sheets: number;
  cellsScanned: number;
  cellsChanged: number;
  samples: Array<{ sheet: string; address: string; before: string; after: string }>;
};

function cellText(value: ExcelJS.CellValue): string | null {
  if (value == null || value === "") return null;
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return null;
  if (value instanceof Date) return null;
  if (typeof value === "object") {
    // Rich text
    if ("richText" in value && Array.isArray(value.richText)) {
      return value.richText.map((r) => r.text ?? "").join("");
    }
    // Formula result
    if ("result" in value && typeof value.result === "string") {
      return value.result;
    }
    if ("text" in value && typeof value.text === "string") {
      return value.text;
    }
  }
  return null;
}

export async function convertExcelBuffer(
  input: Buffer,
  profile: GujaratiFontProfile
): Promise<{ buffer: Buffer; stats: ExcelConvertStats }> {
  const workbook = new ExcelJS.Workbook();
  // exceljs types accept Buffer via load
  await workbook.xlsx.load(input as unknown as ExcelJS.Buffer);

  const stats: ExcelConvertStats = {
    sheets: 0,
    cellsScanned: 0,
    cellsChanged: 0,
    samples: [],
  };

  for (const sheet of workbook.worksheets) {
    stats.sheets += 1;
    sheet.eachRow({ includeEmpty: false }, (row) => {
      row.eachCell({ includeEmpty: false }, (cell) => {
        const before = cellText(cell.value);
        if (before == null) return;
        stats.cellsScanned += 1;
        const after = convertLegacyGujarati(before, profile);
        if (after !== before) {
          stats.cellsChanged += 1;
          // Preserve formula cells: only overwrite plain / rich text
          if (
            typeof cell.value === "object" &&
            cell.value !== null &&
            "formula" in cell.value
          ) {
            cell.value = {
              ...cell.value,
              result: after,
            } as ExcelJS.CellValue;
          } else {
            cell.value = after;
          }
          if (stats.samples.length < 12) {
            stats.samples.push({
              sheet: sheet.name,
              address: cell.address,
              before: before.slice(0, 80),
              after: after.slice(0, 80),
            });
          }
        }
      });
    });
  }

  const out = await workbook.xlsx.writeBuffer();
  return {
    buffer: Buffer.from(out),
    stats,
  };
}
