import { prisma } from "../src/lib/db";

async function main() {
  const examIds = [
    "cmt6qpxnm0032ejl6e3l1tv44",
    "cmuv0vnao000viul6qecgci27",
    "cmuv0vnat000wiul61kt7os9b",
    "cmtiive6f002or7l6gvdo7whm",
  ];
  for (const examId of examIds) {
    const subjects = await prisma.examSubject.findMany({
      where: { examId },
      orderBy: { sortOrder: "asc" },
      select: { id: true, code: true, name: true, maxMarks: true },
    });
    const results = await prisma.examResult.groupBy({
      by: ["subjectId"],
      where: { examId },
      _count: { _all: true },
    });
    const countBy = new Map(results.map((r) => [r.subjectId, r._count._all]));
    const students = await prisma.examResult.findMany({
      where: { examId },
      select: { studentId: true },
      distinct: ["studentId"],
    });
    console.log(
      "EXAM",
      examId,
      "studentsWithMarks",
      students.length,
      "subjects",
      subjects
        .map((s) => `${s.code}/${s.maxMarks}/rows${countBy.get(s.id) || 0}`)
        .join(", "),
    );
  }

  // sample one student on the 1200 exam
  const sample = await prisma.examResult.findFirst({
    where: { examId: "cmt6qpxnm0032ejl6e3l1tv44" },
    select: { studentId: true },
  });
  if (sample) {
    const rows = await prisma.examResult.findMany({
      where: { examId: "cmt6qpxnm0032ejl6e3l1tv44", studentId: sample.studentId },
      include: { subject: { select: { code: true, name: true, maxMarks: true } } },
    });
    console.log("SAMPLE", sample.studentId);
    for (const r of rows) {
      console.log(
        r.subject.code,
        r.subject.name,
        "max",
        r.subject.maxMarks,
        "obt",
        r.marksObtained,
        "abs",
        r.isAbsent,
        "rem",
        (r.remarks || "").slice(0, 180),
      );
    }
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
