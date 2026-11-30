/**
 * Finish the 5 RAJISTAR rows that failed GR match (missing/wrong GR in DB).
 *   npx tsx scripts/apply-rajistar-unmatched-04405.ts --apply
 */
import path from "path";
import dotenv from "dotenv";
dotenv.config({ path: path.resolve(process.cwd(), ".env") });
import { createPrismaClient } from "../src/lib/prisma-factory";
import { convertTeraToUnicode } from "../src/lib/gujarati-font";

const APPLY = process.argv.includes("--apply");
const prisma = createPrismaClient();

function cleanGu(s: string) {
  return s.replace(/\u200c|\u200d/g, "").replace(/\s+/g, " ").trim();
}

function splitNameGu(full: string) {
  const parts = cleanGu(full).split(" ").filter(Boolean);
  if (parts.length <= 1) {
    return { firstNameGu: parts[0] || "", middleNameGu: null as string | null, surnameGu: parts[0] || "" };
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

const FIXES: Array<{
  excelGr: string;
  nameGu: string;
  find: (s: {
    id: string;
    grNumber: string | null;
    rollNumber: string | null;
    firstName: string;
    middleName: string | null;
    surname: string;
    standard: string | null;
    section: string | null;
  }) => boolean;
  setGr?: boolean;
}> = [
  {
    excelGr: "16574",
    nameGu: "હાસીમ વસીમ શેખ",
    setGr: true,
    find: (s) =>
      s.standard === "12" &&
      s.section === "A" &&
      s.rollNumber === "34" &&
      s.firstName.toLowerCase().startsWith("hasim"),
  },
  {
    excelGr: "16813",
    nameGu: "શ્વેતાબેન સુનિલભાઈ ગામીત",
    setGr: true,
    find: (s) =>
      s.standard === "12" &&
      s.section === "B" &&
      s.firstName.toLowerCase().includes("shweta") &&
      s.surname.toLowerCase() === "gamit",
  },
  {
    excelGr: "17012",
    nameGu: "એંજલબેન અમીરભાઈ ગામીત",
    setGr: true,
    find: (s) =>
      s.standard === "11" &&
      s.section === "D" &&
      s.rollNumber === "1" &&
      (s.firstName.toLowerCase().includes("anjal") ||
        s.firstName.toLowerCase().includes("angel")),
  },
  {
    excelGr: "17097",
    nameGu: "અસ્મીતભાઈ અજીતભાઈ ગામીત",
    setGr: false, // DB already has 17197 — don't overwrite with possibly typo GR
    find: (s) =>
      s.standard === "11" &&
      s.section === "E" &&
      s.firstName.toLowerCase().includes("asmit") &&
      s.surname.toLowerCase() === "gamit",
  },
];

async function main() {
  const school = await prisma.school.findFirst({
    where: { code: "24261004405" },
    select: { id: true },
  });
  if (!school) throw new Error("school missing");

  const students = await prisma.student.findMany({
    where: { schoolId: school.id },
    select: {
      id: true,
      grNumber: true,
      rollNumber: true,
      firstName: true,
      middleName: true,
      surname: true,
      standard: true,
      section: true,
      firstNameGu: true,
      middleNameGu: true,
      surnameGu: true,
      aadhaarNameGu: true,
    },
  });

  for (const fix of FIXES) {
    const hits = students.filter(fix.find);
    console.log("\nfix", fix.excelGr, "hits=", hits.length, hits.map((h) => ({
      id: h.id,
      gr: h.grNumber,
      roll: h.rollNumber,
      en: `${h.firstName} ${h.surname}`,
      before: h.aadhaarNameGu,
    })));
    if (hits.length !== 1) {
      console.warn("skip — need exactly 1 match");
      continue;
    }
    const s = hits[0];
    const parts = splitNameGu(fix.nameGu);
    const aadhaarNameGu = [parts.firstNameGu, parts.middleNameGu, parts.surnameGu]
      .filter(Boolean)
      .join(" ");
    const data: Record<string, string | null> = {
      firstNameGu: parts.firstNameGu,
      middleNameGu: parts.middleNameGu,
      surnameGu: parts.surnameGu,
      aadhaarNameGu,
    };
    if (fix.setGr) data.grNumber = fix.excelGr;
    console.log("patch", data);
    if (APPLY) {
      await prisma.student.update({ where: { id: s.id }, data });
      console.log("applied");
    }
  }

  // Janvi 17163 — no DB student; report only
  console.log(
    "\nNOTE: Excel GR 17163 જાનવીકુમારી પરેશભાઈ પટેલ (11-A roll 62) has no matching student in DB — needs full insert with more fields."
  );
  // sanity: convert still works
  console.log("tera check", convertTeraToUnicode("VlDTFA[G"));
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
