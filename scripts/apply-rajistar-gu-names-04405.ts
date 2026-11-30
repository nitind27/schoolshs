/**
 * Apply Unicode Gujarati student names from RAJISTAR Excel (TeraFont)
 * onto school 24261004405, matching by GR number within class sheets.
 *
 *   npx tsx scripts/apply-rajistar-gu-names-04405.ts
 *   npx tsx scripts/apply-rajistar-gu-names-04405.ts --apply
 */
import path from "path";
import dotenv from "dotenv";
dotenv.config({ path: path.resolve(process.cwd(), ".env") });

import ExcelJS from "exceljs";
import { createPrismaClient } from "../src/lib/prisma-factory";
import { convertTeraToUnicode } from "../src/lib/gujarati-font";

const SCHOOL_CODE = "24261004405";
const EXCEL_FILE = path.join(process.cwd(), "RAJISTAR 2026-27 1.xlsx");
const APPLY = process.argv.includes("--apply");

const prisma = createPrismaClient();

type ExcelRow = {
  sheet: string;
  standard: string;
  section: string;
  grNumber: string;
  rollNumber: string;
  rawName: string;
  nameGu: string;
  firstNameGu: string;
  middleNameGu: string | null;
  surnameGu: string;
  casteGu: string | null;
};

function sheetToClass(name: string): { standard: string; section: string } | null {
  const m = name.trim().replace(/\s+/g, " ").match(/^(\d+)\s*([A-Ea-e])/);
  if (!m) return null;
  return { standard: m[1], section: m[2].toUpperCase() };
}

function cellStr(value: ExcelJS.CellValue): string {
  if (value == null) return "";
  if (typeof value === "string" || typeof value === "number") return String(value).trim();
  if (value instanceof Date) return "";
  if (typeof value === "object") {
    if ("richText" in value && Array.isArray(value.richText)) {
      return value.richText.map((r) => r.text ?? "").join("").trim();
    }
    if ("text" in value && typeof value.text === "string") return value.text.trim();
    if ("result" in value && value.result != null) return String(value.result).trim();
  }
  return String(value).trim();
}

function cleanGu(s: string): string {
  return s
    .replace(/\u200c|\u200d/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Split full Gujarati name into first / middle / surname */
function splitNameGu(full: string): {
  firstNameGu: string;
  middleNameGu: string | null;
  surnameGu: string;
} {
  const parts = cleanGu(full).split(" ").filter(Boolean);
  if (parts.length === 0) {
    return { firstNameGu: "", middleNameGu: null, surnameGu: "" };
  }
  if (parts.length === 1) {
    return { firstNameGu: parts[0], middleNameGu: null, surnameGu: parts[0] };
  }
  if (parts.length === 2) {
    return { firstNameGu: parts[0], middleNameGu: null, surnameGu: parts[1] };
  }
  return {
    firstNameGu: parts[0],
    middleNameGu: parts.slice(1, -1).join(" "),
    surnameGu: parts[parts.length - 1],
  };
}

function normalizeGr(gr: string): string {
  return gr.replace(/\s+/g, "").replace(/^0+/, "") || gr.trim();
}

async function readExcel(): Promise<ExcelRow[]> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(EXCEL_FILE);
  const rows: ExcelRow[] = [];

  for (const sheet of wb.worksheets) {
    const cls = sheetToClass(sheet.name);
    if (!cls) {
      console.warn("skip sheet (not class):", sheet.name);
      continue;
    }
    for (let r = 3; r <= sheet.rowCount; r++) {
      const row = sheet.getRow(r);
      const grNumber = cellStr(row.getCell(2).value);
      const rawName = cellStr(row.getCell(13).value);
      const rollNumber = cellStr(row.getCell(12).value);
      const rawCaste = cellStr(row.getCell(3).value);
      if (!grNumber || !rawName) continue;
      // Skip header repeats
      if (/રજીસ્ટર|ક્રમાંક|GFD|lJnFY/i.test(grNumber + rawName)) continue;

      const nameGu = cleanGu(convertTeraToUnicode(rawName));
      if (!nameGu || !/[\u0A80-\u0AFF]/.test(nameGu)) continue;
      const parts = splitNameGu(nameGu);
      if (!parts.firstNameGu || !parts.surnameGu) continue;

      const casteGu = rawCaste
        ? cleanGu(convertTeraToUnicode(rawCaste)) || null
        : null;

      rows.push({
        sheet: sheet.name,
        standard: cls.standard,
        section: cls.section,
        grNumber: grNumber.replace(/\s+/g, ""),
        rollNumber,
        rawName,
        nameGu,
        firstNameGu: parts.firstNameGu,
        middleNameGu: parts.middleNameGu,
        surnameGu: parts.surnameGu,
        casteGu,
      });
    }
  }
  return rows;
}

async function main() {
  console.log(`mode=${APPLY ? "APPLY" : "DRY-RUN"} file=${EXCEL_FILE}`);
  const excelRows = await readExcel();
  console.log(`excel students parsed=${excelRows.length}`);

  const school = await prisma.school.findFirst({
    where: { code: SCHOOL_CODE },
    select: { id: true, name: true, code: true },
  });
  if (!school) throw new Error(`School ${SCHOOL_CODE} not found`);

  const students = await prisma.student.findMany({
    where: { schoolId: school.id },
    select: {
      id: true,
      grNumber: true,
      rollNumber: true,
      standard: true,
      section: true,
      firstName: true,
      middleName: true,
      surname: true,
      firstNameGu: true,
      middleNameGu: true,
      surnameGu: true,
      aadhaarNameGu: true,
      caste: true,
      classId: true,
    },
  });
  console.log(`db students=${students.length}`);

  const byGr = new Map<string, typeof students>();
  for (const s of students) {
    const g = normalizeGr(String(s.grNumber ?? ""));
    if (!g) continue;
    const list = byGr.get(g) ?? [];
    list.push(s);
    byGr.set(g, list);
  }

  let matched = 0;
  let updated = 0;
  let unchanged = 0;
  let unmatched = 0;
  const unmatchedSamples: ExcelRow[] = [];
  const changeSamples: Array<Record<string, unknown>> = [];

  for (const ex of excelRows) {
    const key = normalizeGr(ex.grNumber);
    let candidates = byGr.get(key) ?? [];
    // Prefer same class
    const classMatch = candidates.filter(
      (s) =>
        String(s.standard ?? "") === ex.standard &&
        String(s.section ?? "").toUpperCase() === ex.section
    );
    if (classMatch.length === 1) candidates = classMatch;
    else if (classMatch.length > 1) candidates = classMatch;

    if (candidates.length === 0) {
      unmatched++;
      if (unmatchedSamples.length < 25) unmatchedSamples.push(ex);
      continue;
    }

    // If still multiple, try roll
    let student = candidates[0];
    if (candidates.length > 1) {
      const byRoll = candidates.find(
        (s) => String(s.rollNumber ?? "") === String(ex.rollNumber)
      );
      student = byRoll ?? candidates[0];
    }

    matched++;
    const aadhaarNameGu = [
      ex.firstNameGu,
      ex.middleNameGu,
      ex.surnameGu,
    ]
      .filter(Boolean)
      .join(" ");

    const patch: Record<string, string | null> = {};
    if ((student.firstNameGu ?? "") !== ex.firstNameGu) {
      patch.firstNameGu = ex.firstNameGu;
    }
    if ((student.middleNameGu ?? "") !== (ex.middleNameGu ?? "")) {
      patch.middleNameGu = ex.middleNameGu;
    }
    if ((student.surnameGu ?? "") !== ex.surnameGu) {
      patch.surnameGu = ex.surnameGu;
    }
    if ((student.aadhaarNameGu ?? "") !== aadhaarNameGu) {
      patch.aadhaarNameGu = aadhaarNameGu;
    }

    if (Object.keys(patch).length === 0) {
      unchanged++;
      continue;
    }

    if (changeSamples.length < 30) {
      changeSamples.push({
        gr: ex.grNumber,
        class: `${ex.standard}-${ex.section}`,
        en: `${student.firstName} ${student.middleName ?? ""} ${student.surname}`.replace(
          /\s+/g,
          " "
        ),
        before: student.aadhaarNameGu,
        after: aadhaarNameGu,
        patch,
      });
    }

    if (APPLY) {
      await prisma.student.update({
        where: { id: student.id },
        data: patch,
      });
    }
    updated++;
  }

  console.log(
    JSON.stringify(
      {
        matched,
        updated,
        unchanged,
        unmatched,
        changeSamples,
        unmatchedSamples: unmatchedSamples.map((u) => ({
          sheet: u.sheet,
          gr: u.grNumber,
          roll: u.rollNumber,
          nameGu: u.nameGu,
        })),
      },
      null,
      2
    )
  );

  if (!APPLY) {
    console.log("\nDry-run only. Re-run with --apply to write DB.");
  } else {
    console.log(`\nApplied ${updated} student Gu name updates.`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
