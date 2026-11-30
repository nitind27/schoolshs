/**
 * Push corrected student Gujarati names into GR register rows (DB direct).
 * Run: npx tsx scripts/sync-04403-gr-names.ts
 */
import { prisma } from "../src/lib/db";
import { entryPayloadFromStudent } from "../src/lib/certificates/general-register";
import { DEFAULT_ACADEMIC_YEAR } from "../src/lib/constants";

const SCHOOL_CODE = "24261004403";

async function main() {
  const school = await prisma.school.findFirst({
    where: { OR: [{ code: SCHOOL_CODE }, { udiseCode: SCHOOL_CODE }] },
    select: { id: true, name: true, udiseCode: true, code: true },
  });
  if (!school) throw new Error(`School ${SCHOOL_CODE} not found`);

  const students = await prisma.student.findMany({
    where: { schoolId: school.id, status: { not: "archived" } },
    include: { schoolClass: { select: { academicYear: true } } },
  });

  let updated = 0;
  let skipped = 0;

  for (const student of students) {
    const grNumber = student.grNumber?.trim();
    if (!grNumber || student.status === "draft") {
      skipped++;
      continue;
    }

    const academicYear =
      student.schoolClass?.academicYear ||
      student.financialYear ||
      DEFAULT_ACADEMIC_YEAR;

    const payload = entryPayloadFromStudent(
      student,
      academicYear,
      grNumber,
      school.udiseCode || school.code,
    );

    const data = {
      studentId: student.id,
      surname: payload.surname,
      firstName: payload.firstName,
      fatherName: payload.fatherName,
      motherName: payload.motherName,
      religionCaste: payload.religionCaste,
      admissionDate: payload.admissionDate || undefined,
    };

    const byStudent = await prisma.generalRegisterEntry.findFirst({
      where: { schoolId: school.id, academicYear, studentId: student.id },
    });
    const byGr = await prisma.generalRegisterEntry.findFirst({
      where: { schoolId: school.id, academicYear, grNumber },
    });

    if (byStudent) {
      await prisma.generalRegisterEntry.update({
        where: { id: byStudent.id },
        data,
      });
      updated++;
      continue;
    }

    if (byGr) {
      await prisma.generalRegisterEntry.update({
        where: { id: byGr.id },
        data,
      });
      updated++;
      continue;
    }

    await prisma.generalRegisterEntry.create({
      data: {
        schoolId: school.id,
        academicYear,
        grNumber,
        studentId: student.id,
        surname: payload.surname,
        firstName: payload.firstName,
        fatherName: payload.fatherName,
        motherName: payload.motherName,
        religionCaste: payload.religionCaste,
        birthPlaceJson: JSON.stringify(payload.birthPlaceLines || []),
        dateOfBirth: payload.dateOfBirth || "",
        dobWordsGu: payload.dobWordsGu || "",
        childUidDigits: payload.childUidDigits || "",
        lastSchool: payload.lastSchool || "",
        udiseDigits: payload.udiseDigits || "",
        admissionDate: payload.admissionDate || "",
        feeStatus: payload.feeStatus || "",
        standard: payload.standard || "",
        section: payload.section || "",
        progress: payload.progress || "",
        conduct: payload.conduct || "સારી",
        leavingDate: payload.leavingDate || "",
        leavingStdClass: payload.leavingStdClass || "",
        lcIssueDate: payload.lcIssueDate || "",
        remarks: payload.remarks || "",
      },
    });
    updated++;
  }

  console.log({
    school: school.name,
    students: students.length,
    grSynced: updated,
    skipped,
  });
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
