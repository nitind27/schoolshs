import { ANNUAL_RESULT_TOTAL_MARKS } from "./config";
import {
  DEFAULT_EXAM_RULES,
  allSubjectsPassing,
  gradeFromPercent,
  isPassingPercent,
  type ExamRules,
} from "./exam-rules";

export type SubjectMarkInput = {
  marksObtained: number;
  achievementMarks?: number;
  graceMarks?: number;
  maxMarks: number;
  passMarks?: number | null;
  isAbsent?: boolean;
};

export function subjectFinalMarks(m: SubjectMarkInput): number {
  if (m.isAbsent) return 0;
  return (m.marksObtained || 0) + (m.achievementMarks || 0) + (m.graceMarks || 0);
}

export function computeStudentTotals(
  marks: SubjectMarkInput[],
  rules: ExamRules = DEFAULT_EXAM_RULES,
) {
  const totalObtained = marks.reduce((s, m) => s + (m.isAbsent ? 0 : m.marksObtained || 0), 0);
  const totalAchievement = marks.reduce((s, m) => s + (m.achievementMarks || 0), 0);
  const totalGrace = marks.reduce((s, m) => s + (m.graceMarks || 0), 0);
  const totalFinal = marks.reduce((s, m) => s + subjectFinalMarks(m), 0);
  const maxMarks = marks.reduce((s, m) => s + m.maxMarks, 0) || ANNUAL_RESULT_TOTAL_MARKS;
  const percentage = maxMarks > 0 ? (totalFinal / maxMarks) * 100 : 0;
  return {
    totalObtained,
    totalAchievement,
    totalGrace,
    totalFinal,
    maxMarks,
    percentage,
    grade: gradeFromPercent(percentage, rules),
  };
}

/**
 * Pass only if every subject has ≥33/100 (33% of that subject's max).
 * One subject below 33 → નાપાસ, even if overall % is high.
 */
export function computeResultStatus(
  percentage: number,
  totalGrace: number,
  rules: ExamRules = DEFAULT_EXAM_RULES,
  subjects?: SubjectMarkInput[],
  explicitPassMarks?: number | null,
): string {
  if (subjects && subjects.length > 0) {
    const rows = subjects
      .filter((m) => Number(m.maxMarks) > 0)
      .map((m) => ({
        obtained: subjectFinalMarks(m),
        graceMarks: Number(m.graceMarks) || 0,
        maxMarks: Number(m.maxMarks) || 0,
        passMarks: m.passMarks ?? explicitPassMarks ?? null,
        isAbsent: Boolean(m.isAbsent),
      }));
    if (!allSubjectsPassing(rows, rules, explicitPassMarks)) return "નાપાસ થાય છે";
    // "ઉપર ચઢાવવામાં આવે છે" fakt tyare j jyare grace vagar napas thato hoy
    // ane grace male ne pass thayo hoy. Potana marks par j pass hoy to "પાસ".
    if (totalGrace > 0) {
      const withoutGrace = rows.map((r) => ({
        ...r,
        obtained: Math.max(0, r.obtained - r.graceMarks),
      }));
      if (!allSubjectsPassing(withoutGrace, rules, explicitPassMarks)) {
        return "ઉપર ચઢાવવામાં આવે છે";
      }
    }
    return "પાસ થાય છે";
  }
  if (!isPassingPercent(percentage, rules)) {
    return "નાપાસ થાય છે";
  }
  if (totalGrace > 0) return "ઉપર ચઢાવવામાં આવે છે";
  return "પાસ થાય છે";
}

export function assignRanks<T extends { studentId: string; percentage: number; totalFinal: number }>(
  rows: T[],
): (T & { rank: number })[] {
  // Tie rule (sab schools/classes me same): jiska TOTAL same, uska rank same;
  // uske baad wala rank skip hoga — 2 students rank 14 par to next 16,
  // 3 students 14 par to next 17 (competition ranking).
  const sorted = [...rows].sort((a, b) => {
    if (b.totalFinal !== a.totalFinal) return b.totalFinal - a.totalFinal;
    return b.percentage - a.percentage;
  });
  const ranked: (T & { rank: number })[] = [];
  let rank = 1;
  for (let i = 0; i < sorted.length; i++) {
    if (i > 0 && sorted[i].totalFinal !== sorted[i - 1].totalFinal) rank = i + 1;
    ranked.push({ ...sorted[i], rank });
  }
  return ranked;
}
