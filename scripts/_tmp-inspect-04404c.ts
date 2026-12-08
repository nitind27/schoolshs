import { prisma } from "../src/lib/db";

function hasScore(remarks: string | null, obtained: number | null) {
  if (obtained != null && obtained > 0) return true;
  if (!remarks) return false;
  try {
    const p = JSON.parse(remarks) as {
      first?: number | null;
      second?: number | null;
      scores?: Record<string, number | null>;
      absent?: Record<string, boolean>;
    };
    if (p.first != null || p.second != null) return true;
    if (p.scores && Object.values(p.scores).some((v) => typeof v === "number")) return true;
    if (p.absent && Object.values(p.absent).some(Boolean)) return true;
    return false;
  } catch {
    return false;
  }
}

async function main() {
  const exams = await prisma.exam.findMany({
    where: { school: { code: "24261004404" }, academicYear: "2026-27" },
    select: {
      id: true,
      standard: true,
      section: true,
      subjects: { select: { id: true, code: true, name: true, maxMarks: true } },
    },
  });
  for (const exam of exams) {
    const results = await prisma.examResult.findMany({
      where: { examId: exam.id },
      select: { subjectId: true, marksObtained: true, remarks: true, isAbsent: true },
    });
    const bySub = new Map<string, number>();
    for (const r of results) {
      if (r.isAbsent || hasScore(r.remarks, r.marksObtained)) {
        bySub.set(r.subjectId, (bySub.get(r.subjectId) || 0) + 1);
      }
    }
    const parts = exam.subjects.map((s) => {
      const n = bySub.get(s.id) || 0;
      return `${s.code}:${n}`;
    });
    const withData = exam.subjects.filter((s) => (bySub.get(s.id) || 0) > 0);
    const sum = withData.reduce((a, s) => a + (s.maxMarks || 0), 0);
    console.log(
      `${exam.standard}-${exam.section} ${exam.id.slice(-6)} scoredSubjects=${withData.length} totalIfScored=${sum} | ${parts.join(" ")}`,
    );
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
