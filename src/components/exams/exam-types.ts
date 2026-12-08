import type { ExamSubjectScope, ExamTermRole, MarksDisplayMode } from "@/lib/results/exam-terms";

export type TemplateItem = {
  key: string;
  labelEn: string;
  labelGu: string;
  totalMax: number;
  maxMarks: number;
  role: ExamTermRole;
  internalMax?: number;
  marksDisplay?: MarksDisplayMode;
  passMarks?: number;
  computerOutOf?: number;
  subjectScope?: ExamSubjectScope;
  createdByName?: string | null;
};

export type ClassExamRow = {
  id: string;
  name: string;
  standard: string;
  section: string;
  stream: string;
  academicYear: string;
  examId: string | null;
  isPublished?: boolean;
  midExamCount: number;
  totalOutOf: number;
  /** Active ClassSubject count — source of marks sheet / result subjects */
  subjectCount?: number;
  termsList?: TemplateItem[];
  _count: { students: number };
};

export type ClassTermStats = {
  key: string;
  counts: {
    total: number;
    passed: number;
    failed: number;
    pending: number;
    passPercent: number;
  };
};

export type ClassOverviewStats = {
  classId: string;
  isPublished: boolean;
  terms: ClassTermStats[];
};

export type ExamsStatsSummary = {
  counts: {
    total: number;
    passed: number;
    failed: number;
    pending: number;
    passPercent: number;
  };
  byClassId: Record<string, ClassOverviewStats>;
};

export function isComputerItem(item: TemplateItem): boolean {
  return item.subjectScope === "computer";
}
