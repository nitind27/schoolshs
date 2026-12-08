import { prisma } from "../src/lib/db";

async function main() {
  const school = await prisma.school.findFirst({
    where: { OR: [{ code: "24261004404" }, { udiseCode: "24261004404" }] },
    select: { id: true, code: true, name: true, udiseCode: true },
  });
  console.log("SCHOOL", JSON.stringify(school));
  if (!school) return;

  const exams = await prisma.exam.findMany({
    where: { schoolId: school.id },
    select: {
      id: true,
      name: true,
      standard: true,
      section: true,
      academicYear: true,
      maxMarks: true,
      passingMarks: true,
      termMeta: true,
      subjects: {
        select: { name: true, code: true, maxMarks: true, sortOrder: true },
        orderBy: { sortOrder: "asc" },
      },
    },
    orderBy: [{ academicYear: "desc" }, { standard: "asc" }, { section: "asc" }],
  });
  for (const e of exams) {
    const sum = e.subjects.reduce((s, x) => s + (x.maxMarks || 0), 0);
    let termSummary = "";
    try {
      const meta = JSON.parse(e.termMeta || "{}") as {
        terms?: Array<{
          key?: string;
          role?: string;
          labelGu?: string;
          maxMarks?: number;
          totalMax?: number;
          internalMax?: number;
          passMarks?: number;
        }>;
      };
      termSummary = (meta.terms || [])
        .map(
          (t) =>
            `${t.key}/${t.role}/${t.labelGu}:paper${t.maxMarks}+int${t.internalMax}=tot${t.totalMax} pass${t.passMarks}`,
        )
        .join(" | ");
    } catch {
      termSummary = "bad-meta";
    }
    console.log(
      JSON.stringify({
        id: e.id,
        name: e.name,
        std: e.standard,
        sec: e.section,
        year: e.academicYear,
        examMax: e.maxMarks,
        pass: e.passingMarks,
        subjectCount: e.subjects.length,
        subjectSum: sum,
        terms: termSummary,
        subjects: e.subjects.map((s) => `${s.code}:${s.name}/${s.maxMarks}`),
      }),
    );
  }

  const classes = await prisma.schoolClass.findMany({
    where: { schoolId: school.id },
    select: {
      id: true,
      standard: true,
      section: true,
      academicYear: true,
      classSubjects: {
        where: { isActive: true },
        select: { name: true, code: true, maxMarks: true, type: true },
        orderBy: { sortOrder: "asc" },
      },
    },
    orderBy: [{ academicYear: "desc" }, { standard: "asc" }, { section: "asc" }],
  });
  for (const c of classes) {
    const sum = c.classSubjects.reduce(
      (s, x) => s + (x.type === "grade" ? 0 : x.maxMarks || 0),
      0,
    );
    console.log(
      "CLASS",
      JSON.stringify({
        id: c.id,
        std: c.standard,
        sec: c.section,
        year: c.academicYear,
        n: c.classSubjects.length,
        sum,
        subjects: c.classSubjects.map(
          (s) => `${s.code}:${s.name}/${s.maxMarks}/${s.type}`,
        ),
      }),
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
