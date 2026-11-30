/**
 * Remove Computer from Std 11–12 for school 24261004405.
 *   npx tsx scripts/cleanup-hs-computer-04405.ts --apply
 */
import path from "path";
import dotenv from "dotenv";
dotenv.config({ path: path.resolve(process.cwd(), ".env") });
import { createPrismaClient } from "../src/lib/prisma-factory";
import {
  getClassMarksSheetConfig,
  pruneExamSubjectsNotInConfig,
} from "../src/lib/class-subjects";

const APPLY = process.argv.includes("--apply");
const prisma = createPrismaClient();

function isComputer(code?: string | null, name?: string | null) {
  return (
    String(code || "").toUpperCase() === "COMP" ||
    /કોમ્પ્યુટર|કમ્પ્યુટર|computer|ict/i.test(String(name || ""))
  );
}

async function main() {
  const school = await prisma.school.findFirst({
    where: { code: "24261004405" },
    select: { id: true },
  });
  if (!school) throw new Error("school missing");

  const classes = await prisma.schoolClass.findMany({
    where: {
      schoolId: school.id,
      OR: [{ standard: "11" }, { standard: "12" }],
    },
  });

  for (const cls of classes) {
    const classSubjects = await prisma.classSubject.findMany({
      where: { classId: cls.id },
    });
    for (const s of classSubjects.filter((x) => isComputer(x.code, x.name))) {
      console.log(`classSubject COMP ${cls.standard}-${cls.section}`);
      if (APPLY) await prisma.classSubject.delete({ where: { id: s.id } });
    }

    const exam = await prisma.exam.findFirst({
      where: {
        schoolId: school.id,
        standard: cls.standard,
        section: cls.section,
        academicYear: cls.academicYear,
        examType: "Annual",
      },
      include: { subjects: true },
    });
    if (!exam) continue;

    const sheet = await getClassMarksSheetConfig(
      cls.id,
      cls.standard,
      cls.stream,
      school.id,
    );
    const orphans = exam.subjects.filter((s) => {
      const keep = sheet.subjects.some(
        (k) =>
          k.code.toUpperCase() === String(s.code || "").toUpperCase() ||
          k.name === s.name,
      );
      return !keep || isComputer(s.code, s.name);
    });
    console.log(
      `${cls.standard}-${cls.section} prune`,
      orphans.map((o) => o.code).join(",") || "—",
    );
    if (APPLY) {
      await pruneExamSubjectsNotInConfig(exam.id, sheet.subjects);
      // belt-and-suspenders for COMP
      for (const s of exam.subjects.filter((x) => isComputer(x.code, x.name))) {
        await prisma.examResult.deleteMany({ where: { subjectId: s.id } });
        await prisma.examSubject.delete({ where: { id: s.id } }).catch(() => null);
      }
    }
  }
  console.log(APPLY ? "done" : "dry-run — pass --apply");
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
