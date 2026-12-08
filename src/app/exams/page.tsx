"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Armchair,
  Award,
  BookOpenCheck,
  CheckCircle2,
  CheckSquare,
  ClipboardCheck,
  Eye,
  FileSpreadsheet,
  GraduationCap,
  Layers,
  Monitor,
  Plus,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  Star,
  Trash2,
  Users,
} from "lucide-react";
import {
  makeTermKey,
  normalizeMarksDisplay,
  type MarksDisplayMode,
} from "@/lib/results/exam-terms";
import { requiredMarksForTotal } from "@/lib/results/exam-rules";
import { PageShell } from "@/components/layout/page-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Spinner } from "@/components/ui/loader";
import { useT } from "@/i18n/locale-provider";
import { FINANCIAL_YEARS, DEFAULT_ACADEMIC_YEAR } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { toast } from "@/components/ui/toast";
import { useSchoolFeatures } from "@/components/school/use-school-features";
import { ExamRulesPanel } from "@/components/exams/exam-rules-panel";
import {
  AddExamTypeModal,
  ClassExamInspectorModal,
  DeleteExamModal,
  ExamWizardModal,
} from "@/components/exams/exam-hub-modals";
import {
  isComputerItem,
  type ClassExamRow,
  type ClassOverviewStats,
  type ExamsStatsSummary,
  type TemplateItem,
} from "@/components/exams/exam-types";
import "../subjects/subjects-hub.css";
import "./exams-hub.css";

type TabId = "classes" | "types" | "rules";
type ClassFilter = "all" | "ready" | "empty";
type StdBandFilter = "all" | "primary" | "sec" | "hs";
type WizardStep = "type" | "marks";

function emptyTemplate(): TemplateItem[] {
  return [];
}

/** 24261004404: two exams, each paper-only out of 100. */
function upperPrimaryTemplate(): TemplateItem[] {
  const pass = requiredMarksForTotal(100);
  return [
    {
      key: "mid1",
      labelEn: "First Exam",
      labelGu: "પ્રથમ પરીક્ષા",
      totalMax: 100,
      maxMarks: 100,
      internalMax: 0,
      marksDisplay: "paper",
      passMarks: pass,
      role: "component",
    },
    {
      key: "final",
      labelEn: "Second Exam",
      labelGu: "દ્વિતીય પરીક્ષા",
      totalMax: 100,
      maxMarks: 100,
      internalMax: 0,
      marksDisplay: "paper",
      passMarks: pass,
      role: "final",
    },
  ];
}

function isLegacyUpperPrimaryTemplate(items: TemplateItem[]) {
  const split = (item: TemplateItem, paper: number, internal: number) =>
    item.maxMarks === paper &&
    (item.internalMax ?? 0) === internal &&
    item.totalMax === paper + internal;
  if (items.length === 2) {
    const [first, final] = items;
    return (
      !!first &&
      !!final &&
      final.role === "final" &&
      first.key === "mid1" &&
      split(first, 80, 20) &&
      split(final, 80, 20)
    );
  }
  if (items.length !== 3) return false;
  const [first, second, final] = items;
  if (!first || !second || !final || final.role !== "final") return false;
  const stock =
    first.key === "mid1" &&
    split(first, 50, 0) &&
    second.key === "mid2" &&
    split(second, 50, 0) &&
    split(final, 80, 20);
  const triple =
    first.key === "mid1" &&
    first.role === "component" &&
    split(first, 80, 20) &&
    second.key === "mid2" &&
    second.role === "component" &&
    split(second, 80, 20) &&
    split(final, 80, 20);
  return stock || triple;
}

function mapTemplateItems(source: TemplateItem[]): TemplateItem[] {
  return source.map((item) => {
    const internalMax = item.internalMax ?? 0;
    return {
      key: item.key,
      labelEn: item.labelEn,
      labelGu: item.labelGu || item.labelEn,
      totalMax: item.totalMax ?? item.maxMarks + internalMax,
      maxMarks: item.maxMarks,
      role: item.role === "final" ? "final" : "component",
      internalMax,
      marksDisplay: normalizeMarksDisplay(item.marksDisplay, internalMax),
      passMarks:
        item.passMarks != null && Number.isFinite(Number(item.passMarks))
          ? Math.max(0, Number(item.passMarks))
          : requiredMarksForTotal(
              normalizeMarksDisplay(item.marksDisplay, internalMax) === "total"
                ? (item.totalMax ?? item.maxMarks + internalMax)
                : item.maxMarks,
            ),
      computerOutOf: item.computerOutOf ?? 0,
      subjectScope: item.subjectScope === "computer" ? "computer" : "all",
    };
  });
}

function marksDisplayLabel(
  mode: MarksDisplayMode,
  t: (key: string, params?: Record<string, string | number>) => string,
) {
  if (mode === "split") return t("examsHub.marksDisplaySplit");
  if (mode === "total") return t("examsHub.marksDisplayTotal");
  return t("examsHub.marksDisplayPaper");
}

function normStdNum(std: string): number {
  const n = Number(String(std || "").replace(/\D/g, ""));
  return Number.isFinite(n) ? n : 0;
}

function stdBandTone(std: string): "primary" | "sec" | "hs" {
  const n = normStdNum(std);
  if (n >= 11) return "hs";
  if (n >= 9) return "sec";
  return "primary";
}

export default function ExamsHubPage() {
  const t = useT();
  const { letterhead } = useSchoolFeatures();
  const schoolCode = (letterhead?.code || letterhead?.udiseCode || "").trim();
  const upperPrimarySchool = schoolCode === "24261004404";

  const [tab, setTab] = useState<TabId>("classes");
  const [year, setYear] = useState(DEFAULT_ACADEMIC_YEAR);
  const [classes, setClasses] = useState<ClassExamRow[]>([]);
  const [statsSummary, setStatsSummary] = useState<ExamsStatsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [applyingBatchTemplate, setApplyingBatchTemplate] = useState(false);
  const [templateSaving, setTemplateSaving] = useState(false);
  const [template, setTemplate] = useState<TemplateItem[]>(() => emptyTemplate());
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [classSearch, setClassSearch] = useState("");
  const [classFilter, setClassFilter] = useState<ClassFilter>("all");
  const [stdBand, setStdBand] = useState<StdBandFilter>("all");

  // Modals
  const [createOpen, setCreateOpen] = useState(false);
  const [wizardStep, setWizardStep] = useState<WizardStep>("type");
  const [pickedKey, setPickedKey] = useState<string | null>(null);
  const [addingType, setAddingType] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [addSaving, setAddSaving] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [draftNameGu, setDraftNameGu] = useState("");
  const [draftMax, setDraftMax] = useState(80);
  const [draftInternalMax, setDraftInternalMax] = useState(20);
  const [draftTotalMax, setDraftTotalMax] = useState(100);
  const [draftFinal, setDraftFinal] = useState(false);
  const [draftMarksDisplay, setDraftMarksDisplay] = useState<MarksDisplayMode>("split");
  const [draftPassMarks, setDraftPassMarks] = useState(33);
  const [draftPassTouched, setDraftPassTouched] = useState(false);
  const [editingTerm, setEditingTerm] = useState<TemplateItem | null>(null);
  const [deleteKey, setDeleteKey] = useState<string | null>(null);
  const [inspectClassId, setInspectClassId] = useState<string | null>(null);
  const [removingTermKey, setRemovingTermKey] = useState<string | null>(null);

  const applyApiPayload = useCallback(
    (
      examsData: { classes?: ClassExamRow[]; savedTemplate?: TemplateItem[] | null },
      statsData: {
        counts?: ExamsStatsSummary["counts"];
        classes?: ClassOverviewStats[];
      } | null,
    ) => {
      const rows: ClassExamRow[] = examsData.classes || [];
      setClasses(rows);

      const saved = Array.isArray(examsData.savedTemplate)
        ? (examsData.savedTemplate as TemplateItem[])
        : null;
      const sample = rows.find((r) => r.examId && r.termsList?.length);
      const source = saved?.length ? saved : sample?.termsList;
      if (source?.length) {
        const next = mapTemplateItems(source);
        setTemplate(
          upperPrimarySchool && isLegacyUpperPrimaryTemplate(next)
            ? upperPrimaryTemplate()
            : next,
        );
      } else if (upperPrimarySchool) {
        setTemplate(upperPrimaryTemplate());
      } else {
        setTemplate(emptyTemplate());
      }

      if (statsData?.classes) {
        const byClassId: Record<string, ClassOverviewStats> = {};
        for (const item of statsData.classes) {
          byClassId[item.classId] = item;
        }
        setStatsSummary({
          counts: statsData.counts || {
            total: 0,
            passed: 0,
            failed: 0,
            pending: 0,
            passPercent: 0,
          },
          byClassId,
        });
      } else {
        setStatsSummary(null);
      }
    },
    [upperPrimarySchool],
  );

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [examsRes, statsRes] = await Promise.all([
        fetch(`/api/exams?academicYear=${encodeURIComponent(year)}`, { cache: "no-store" }),
        fetch(`/api/exams/stats?academicYear=${encodeURIComponent(year)}`, {
          cache: "no-store",
        }).catch(() => null),
      ]);
      const data = await examsRes.json();
      if (!examsRes.ok) throw new Error(data.error || "Failed");
      const statsJson = statsRes && statsRes.ok ? await statsRes.json().catch(() => null) : null;
      applyApiPayload(data, statsJson);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("examsHub.loadFailed"));
    } finally {
      setLoading(false);
    }
  }, [year, t, applyApiPayload]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch(`/api/exams?academicYear=${encodeURIComponent(year)}`, { cache: "no-store" }).then(
        (res) => res.json().then((d) => ({ ok: res.ok, d })),
      ),
      fetch(`/api/exams/stats?academicYear=${encodeURIComponent(year)}`, { cache: "no-store" })
        .then((res) => (res.ok ? res.json().catch(() => null) : null))
        .catch(() => null),
    ])
      .then(([{ ok, d }, statsJson]) => {
        if (cancelled) return;
        if (!ok) throw new Error(d?.error || "Failed");
        applyApiPayload(d, statsJson);
      })
      .catch((e) => {
        if (!cancelled) {
          toast.error(e instanceof Error ? e.message : t("examsHub.loadFailed"));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [year, t, applyApiPayload]);

  const totalOutOf = useMemo(() => {
    return template.reduce((sum, item) => {
      if (isComputerItem(item)) return sum;
      return sum + Math.max(0, Number(item.totalMax) || 0);
    }, 0);
  }, [template]);

  const generalItems = template.filter((item) => !isComputerItem(item));
  const computerItems = template.filter((item) => isComputerItem(item));
  const generalComponentCount = template.filter(
    (x) => x.role === "component" && x.subjectScope !== "computer",
  ).length;
  const generalExamCount = generalItems.length;
  const hasInvalidSplit = template.some(
    (x) => x.maxMarks + (x.internalMax ?? 0) !== x.totalMax,
  );
  const hasEnoughExams = generalExamCount >= 1;
  const splitValid = draftMax + draftInternalMax === draftTotalMax;
  const draftEntryOutOf = draftMarksDisplay === "total" ? draftTotalMax : draftMax;
  const passMarksValid = draftPassMarks >= 0 && draftPassMarks <= draftEntryOutOf;
  const paperPct = draftTotalMax > 0 ? Math.round((draftMax / draftTotalMax) * 100) : 0;

  const readyCount = classes.filter((row) => (row.termsList || []).length > 0).length;
  const emptyCount = classes.length - readyCount;
  const totalStudents = useMemo(
    () => classes.reduce((sum, row) => sum + (row._count?.students ?? 0), 0),
    [classes],
  );
  const readinessPct = classes.length ? Math.round((readyCount / classes.length) * 100) : 0;

  const filteredClasses = useMemo(() => {
    const q = classSearch.trim().toLowerCase();
    return classes.filter((row) => {
      const hasExams = (row.termsList || []).length > 0;
      if (classFilter === "ready" && !hasExams) return false;
      if (classFilter === "empty" && hasExams) return false;
      const n = normStdNum(row.standard);
      if (stdBand === "primary" && !(n >= 1 && n <= 8)) return false;
      if (stdBand === "sec" && !(n >= 9 && n <= 10)) return false;
      if (stdBand === "hs" && !(n >= 11)) return false;
      if (!q) return true;
      const hay = `${row.name} ${row.standard} ${row.section} ${row.stream}`.toLowerCase();
      return hay.includes(q);
    });
  }, [classes, classFilter, stdBand, classSearch]);

  const selectedClasses = useMemo(
    () => classes.filter((row) => selected.has(row.id)),
    [classes, selected],
  );

  const inspectClassRow = useMemo(
    () => (inspectClassId ? classes.find((c) => c.id === inspectClassId) || null : null),
    [classes, inspectClassId],
  );

  const pickedItem = template.find((item) => item.key === pickedKey) || null;
  const alreadyOnCount = pickedItem
    ? selectedClasses.filter((row) =>
        (row.termsList || []).some((term) => term.key === pickedItem.key),
      ).length
    : 0;

  const toggleClass = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    if (selected.size === filteredClasses.length && filteredClasses.length > 0) {
      setSelected(new Set());
    } else {
      setSelected(new Set(filteredClasses.map((c) => c.id)));
    }
  };

  const selectByStandard = (std: string) => {
    const matching = classes
      .filter((c) => String(c.standard).replace(/^0+/, "") === std)
      .map((c) => c.id);
    if (!matching.length) {
      toast.info(`ધોરણ ${std} નો કોઈ વર્ગ નથી`);
      return;
    }
    setSelected(new Set(matching));
    toast.push({
      title: `ધોરણ ${std} ના ${matching.length} વર્ગ પસંદ થયા`,
      variant: "info",
      duration: 2000,
    });
  };

  const updateItem = (key: string, patch: Partial<TemplateItem>) => {
    setTemplate((prev) => prev.map((item) => (item.key === key ? { ...item, ...patch } : item)));
  };

  const suggestedPassFor = (total: number, paper: number, mode: MarksDisplayMode) => {
    const outOf = mode === "total" ? total : paper;
    return requiredMarksForTotal(outOf);
  };

  const setDraftSplit = (
    total: number,
    paper: number,
    internal: number,
    modeOverride?: MarksDisplayMode,
    forceSyncPass?: boolean,
  ) => {
    const safeTotal = Math.max(0, total);
    const safePaper = Math.max(0, Math.min(paper, safeTotal));
    const safeInternal = Math.max(0, Math.min(internal, safeTotal - safePaper));
    setDraftTotalMax(safeTotal);
    setDraftMax(safePaper);
    setDraftInternalMax(safeInternal);
    const mode = modeOverride ?? draftMarksDisplay;
    if (forceSyncPass || !draftPassTouched) {
      setDraftPassMarks(suggestedPassFor(safeTotal, safePaper, mode));
    }
  };

  const applyPreset = (
    total: number,
    paper: number,
    internal: number,
    mode: MarksDisplayMode,
    pass: number,
  ) => {
    setDraftMarksDisplay(mode);
    setDraftSplit(total, paper, internal, mode, false);
    setDraftPassMarks(pass);
    setDraftPassTouched(true);
  };

  const resetWizard = (stdHint?: string) => {
    setWizardStep("type");
    setPickedKey(null);
    setEditingTerm(null);
    setAddingType(false);
    setDraftName("");
    setDraftNameGu("");
    setDraftFinal(false);
    setDraftPassTouched(false);
    const normStd = String(stdHint || "").trim().replace(/^0+/, "");
    if (upperPrimarySchool || ["6", "7", "8"].includes(normStd || "")) {
      setDraftMarksDisplay("paper");
      setDraftSplit(100, 100, 0, "paper", true);
    } else if (normStd === "9") {
      setDraftMarksDisplay("paper");
      setDraftSplit(50, 50, 0, "paper", true);
    } else if (normStd === "10") {
      setDraftMarksDisplay("paper");
      setDraftSplit(80, 80, 0, "paper", true);
    } else {
      setDraftMarksDisplay("split");
      setDraftSplit(100, 80, 20, "split", true);
    }
  };

  const applyMarksDisplay = (mode: MarksDisplayMode) => {
    setDraftMarksDisplay(mode);
    if (mode === "paper") {
      setDraftSplit(draftTotalMax || draftMax, draftTotalMax || draftMax, 0, mode);
    } else if (draftInternalMax <= 0) {
      const total = draftTotalMax || 100;
      const paper = Math.round(total * 0.8);
      setDraftSplit(total, paper, total - paper, mode);
    } else if (!draftPassTouched) {
      setDraftPassMarks(suggestedPassFor(draftTotalMax, draftMax, mode));
    }
  };

  const openAdd = () => {
    const n = generalComponentCount + 1;
    setDraftName(`Exam ${n}`);
    setDraftNameGu(`પરીક્ષા ${n}`);
    setDraftPassTouched(false);
    if (upperPrimarySchool) {
      setDraftMarksDisplay("paper");
      setDraftSplit(100, 100, 0, "paper", true);
    } else {
      setDraftMarksDisplay("split");
      setDraftSplit(100, 80, 20, "split", true);
    }
    setDraftFinal(false);
    setAddOpen(true);
  };

  const openCreate = (classIds?: string[]) => {
    if (classIds?.length) setSelected(new Set(classIds));
    const nextSelected = classIds?.length ? classIds : [...selected];
    if (!nextSelected.length) {
      toast.error(t("examsHub.selectClassHint"));
      return;
    }
    if (!template.length) {
      toast.warning(t("examsHub.needTypeFirst"));
      setTab("types");
      openAdd();
      return;
    }
    const targetStds = new Set(
      classes
        .filter((c) => nextSelected.includes(c.id))
        .map((c) => String(c.standard || "").trim().replace(/^0+/, "")),
    );
    const onlyStd = targetStds.size === 1 ? [...targetStds][0] : undefined;
    resetWizard(onlyStd);
    setCreateOpen(true);
  };

  /** Inspector modal mathi: ek class ni juni alag Computer pariksha kadho */
  const removeClassComputerTerm = async (row: ClassExamRow, term: TemplateItem) => {
    if (!row.examId) {
      toast.error("આ વર્ગની પરીક્ષા હજી સેવ થઈ નથી");
      return;
    }
    setRemovingTermKey(term.key);
    try {
      const res = await fetch("/api/exams", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "remove_term",
          examId: row.examId,
          termKey: term.key,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "પરીક્ષા કાઢી શકાઈ નહીં");
      toast.success("કોમ્પ્યુટર પરીક્ષા કાઢી નાખી");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "પરીક્ષા કાઢી શકાઈ નહીં");
    } finally {
      setRemovingTermKey(null);
    }
  };

  const openEditClassExam = (row: ClassExamRow, term: TemplateItem) => {
    setInspectClassId(null);
    setSelected(new Set([row.id]));
    setPickedKey(term.key);
    setEditingTerm(term);
    setAddingType(false);
    setDraftName(term.labelEn);
    setDraftNameGu(term.labelGu || term.labelEn);
    setDraftFinal(term.role === "final");
    const mode = normalizeMarksDisplay(term.marksDisplay, term.internalMax ?? 0);
    setDraftMarksDisplay(mode);
    setDraftPassTouched(true);
    setDraftSplit(term.totalMax, term.maxMarks, term.internalMax ?? 0, mode, false);
    setDraftPassMarks(
      term.passMarks != null
        ? term.passMarks
        : suggestedPassFor(term.totalMax, term.maxMarks, mode),
    );
    setWizardStep("marks");
    setCreateOpen(true);
  };

  const confirmAdd = () => {
    const labelEn = draftName.trim();
    if (!labelEn) {
      toast.warning(t("examsHub.addNameRequired"));
      return;
    }
    if (!splitValid) {
      toast.warning(t("examsHub.splitMismatch"));
      return;
    }
    if (!passMarksValid) {
      toast.warning(t("examsHub.passError", { pass: draftPassMarks, max: draftEntryOutOf }));
      return;
    }
    setAddSaving(true);
    const key = draftFinal ? "final" : makeTermKey(labelEn, template.map((x) => x.key));
    const item: TemplateItem = {
      key,
      labelEn,
      labelGu: draftNameGu.trim() || labelEn,
      totalMax: Math.max(0, Number(draftTotalMax) || 0),
      maxMarks: Math.max(0, Number(draftMax) || 0),
      internalMax: Math.max(0, Number(draftInternalMax) || 0),
      marksDisplay: normalizeMarksDisplay(draftMarksDisplay, draftInternalMax),
      passMarks: Math.max(0, Number(draftPassMarks) || 0),
      role: draftFinal ? "final" : "component",
      subjectScope: "all",
    };
    setTemplate((prev) => {
      const withoutFinal = draftFinal
        ? prev.map((row) => (row.role === "final" ? { ...row, role: "component" as const } : row))
        : prev;
      const filtered = withoutFinal.filter((row) => row.key !== key);
      const finalIdx = filtered.findIndex((x) => x.role === "final");
      if (item.role === "final" || finalIdx < 0) return [...filtered, item];
      const next = [...filtered];
      next.splice(finalIdx, 0, item);
      return next;
    });
    setAddOpen(false);
    setAddSaving(false);
    toast.success(t("examsHub.examAdded"));
    if (selected.size > 0) {
      setPickedKey(key);
      setDraftName(item.labelEn);
      setDraftNameGu(item.labelGu);
      setDraftFinal(item.role === "final");
      setDraftMarksDisplay(item.marksDisplay || "split");
      setDraftPassTouched(true);
      setDraftSplit(
        item.totalMax,
        item.maxMarks,
        item.internalMax ?? 0,
        item.marksDisplay || "split",
        false,
      );
      setDraftPassMarks(
        item.passMarks ??
          suggestedPassFor(item.totalMax, item.maxMarks, item.marksDisplay || "split"),
      );
      setWizardStep("marks");
      setCreateOpen(true);
    }
  };

  const pickExamType = (item: TemplateItem) => {
    setPickedKey(item.key);
    setEditingTerm(null);
    setAddingType(false);
    setDraftName(item.labelEn);
    setDraftNameGu(item.labelGu);
    const computer = isComputerItem(item);
    setDraftFinal(item.role === "final");
    const targetStds = new Set(
      selectedClasses.map((c) => String(c.standard || "").trim().replace(/^0+/, "")),
    );
    const onlyStd = targetStds.size === 1 ? [...targetStds][0] : undefined;
    if (computer) {
      const total = item.totalMax || item.maxMarks || 50;
      setDraftMarksDisplay("paper");
      setDraftPassTouched(false);
      setDraftSplit(total, total, 0, "paper", true);
    } else if (onlyStd === "9" && item.totalMax === 100 && item.maxMarks === 80) {
      setDraftMarksDisplay("paper");
      setDraftPassTouched(true);
      setDraftSplit(50, 50, 0, "paper", false);
      setDraftPassMarks(17);
    } else if (onlyStd === "10" && item.totalMax === 100 && item.maxMarks === 80) {
      setDraftMarksDisplay("paper");
      setDraftPassTouched(true);
      setDraftSplit(80, 80, 0, "paper", false);
      setDraftPassMarks(26);
    } else if (upperPrimarySchool) {
      const total = item.totalMax || item.maxMarks || 100;
      setDraftMarksDisplay("paper");
      setDraftPassTouched(item.passMarks != null);
      setDraftSplit(total, total, 0, "paper", false);
      setDraftPassMarks(
        item.passMarks != null ? item.passMarks : requiredMarksForTotal(total),
      );
    } else {
      const mode = normalizeMarksDisplay(item.marksDisplay, item.internalMax ?? 0);
      setDraftMarksDisplay(mode);
      setDraftPassTouched(item.passMarks != null);
      setDraftSplit(item.totalMax, item.maxMarks, item.internalMax ?? 0, mode, false);
      setDraftPassMarks(
        item.passMarks != null
          ? item.passMarks
          : suggestedPassFor(item.totalMax, item.maxMarks, mode),
      );
    }
    setWizardStep("marks");
  };

  const startNewTypeInWizard = () => {
    setAddingType(true);
    setPickedKey(null);
    setDraftFinal(false);
    setDraftName("");
    setDraftNameGu("");
    if (upperPrimarySchool) {
      setDraftMarksDisplay("paper");
      setDraftSplit(100, 100, 0, "paper", true);
    } else {
      setDraftMarksDisplay("split");
      setDraftSplit(100, 80, 20);
    }
    setWizardStep("type");
  };

  const confirmNewTypeThenMarks = () => {
    const labelEn = draftName.trim();
    if (!labelEn) {
      toast.warning(t("examsHub.addNameRequired"));
      return;
    }
    const key = draftFinal ? "final" : makeTermKey(labelEn, template.map((x) => x.key));
    const item: TemplateItem = {
      key,
      labelEn,
      labelGu: draftNameGu.trim() || labelEn,
      totalMax: draftTotalMax,
      maxMarks: draftMax,
      internalMax: draftInternalMax,
      marksDisplay: normalizeMarksDisplay(draftMarksDisplay, draftInternalMax),
      passMarks: Math.max(0, Number(draftPassMarks) || 0),
      role: draftFinal ? "final" : "component",
      subjectScope: "all",
    };
    setTemplate((prev) => {
      if (upperPrimarySchool) {
        // 404: only First + Second(final). Replacing final updates Second; never 3 exams.
        const paperItem: TemplateItem = {
          ...item,
          totalMax: item.totalMax || 100,
          maxMarks: item.totalMax || item.maxMarks || 100,
          internalMax: 0,
          marksDisplay: "paper",
        };
        if (draftFinal || paperItem.role === "final") {
          const rest = prev.filter((row) => row.role !== "final" && row.key !== "final");
          const first = rest[0] || {
            key: "mid1",
            labelEn: "First Exam",
            labelGu: "પ્રથમ પરીક્ષા",
            totalMax: 100,
            maxMarks: 100,
            internalMax: 0,
            marksDisplay: "paper" as const,
            role: "component" as const,
          };
          return [
            { ...first, role: "component" as const },
            { ...paperItem, key: "final", role: "final" as const },
          ];
        }
        const finalRow = prev.find((row) => row.role === "final") || {
          key: "final",
          labelEn: "Second Exam",
          labelGu: "દ્વિતીય પરીક્ષા",
          totalMax: 100,
          maxMarks: 100,
          internalMax: 0,
          marksDisplay: "paper" as const,
          role: "final" as const,
        };
        return [
          { ...paperItem, key: "mid1", role: "component" as const },
          finalRow,
        ];
      }
      const withoutFinal = draftFinal
        ? prev.map((row) => (row.role === "final" ? { ...row, role: "component" as const } : row))
        : prev;
      const filtered = withoutFinal.filter((row) => row.key !== key);
      return [...filtered, item];
    });
    setPickedKey(key);
    setAddingType(false);
    setWizardStep("marks");
    toast.success(t("examsHub.typeAdded"));
  };

  const confirmDelete = () => {
    if (!deleteKey) return;
    const target = template.find((x) => x.key === deleteKey);
    if (!target) {
      setDeleteKey(null);
      return;
    }
    if (template.length <= 1) {
      toast.warning("ઓછામાં ઓછી એક પરીક્ષા હોવી જ જોઈએ");
      setDeleteKey(null);
      return;
    }
    const nextTemplate = template.filter((x) => x.key !== deleteKey);
    const hasFinal = nextTemplate.some((x) => x.role === "final");
    if (!hasFinal) {
      const lastGeneralIdx = [...nextTemplate]
        .map((x, i) => ({ x, i }))
        .filter(({ x }) => !isComputerItem(x))
        .pop();
      if (lastGeneralIdx) {
        nextTemplate[lastGeneralIdx.i] = {
          ...nextTemplate[lastGeneralIdx.i]!,
          role: "final",
        };
      }
    }
    setTemplate(nextTemplate);
    setDeleteKey(null);
    toast.success(t("examsHub.examDeleted"));
  };

  const setAsFinal = (key: string) => {
    setTemplate((prev) =>
      prev.map((item) => {
        if (item.key === key) return { ...item, role: "final" };
        if (item.role === "final") return { ...item, role: "component" };
        return item;
      }),
    );
    toast.success("અંતિમ પરીક્ષા બદલાઈ");
  };

  const saveTemplate = async () => {
    if (hasInvalidSplit) {
      toast.error(t("examsHub.fixSplitBeforeApply"));
      return;
    }
    if (!hasEnoughExams) {
      toast.error("ઓછામાં ઓછી એક પરીક્ષા ઉમેરો");
      return;
    }
    setTemplateSaving(true);
    try {
      const res = await fetch("/api/exams", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save_template",
          templateTerms: template,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed");
      toast.success(t("examsHub.templateSaved"));
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : t("examsHub.templateSaveFailed"),
      );
    } finally {
      setTemplateSaving(false);
    }
  };

  const applyFullTemplateToClasses = async (targetClassIds: string[]) => {
    if (!targetClassIds.length) {
      toast.error(t("examsHub.selectClassHint"));
      return;
    }
    if (hasInvalidSplit) {
      toast.error(t("examsHub.fixSplitBeforeApply"));
      return;
    }
    if (!hasEnoughExams) {
      toast.warning(t("examsHub.needTypeFirst"));
      setTab("types");
      return;
    }
    setApplyingBatchTemplate(true);
    try {
      const res = await fetch("/api/exams", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "apply",
          classIds: targetClassIds,
          templateTerms: template,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed");
      toast.push({
        title: `${data.applied ?? targetClassIds.length} વર્ગોમાં આખું પરીક્ષા ટેમ્પ્લેટ લાગુ થયું`,
        variant: "success",
        duration: 3200,
      });
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("examsHub.applyFailed"));
    } finally {
      setApplyingBatchTemplate(false);
    }
  };

  const createExam = async () => {
    if (!selected.size) {
      toast.error(t("examsHub.selectClassHint"));
      return;
    }
    const item = template.find((row) => row.key === pickedKey) ?? editingTerm;
    if (!item) {
      toast.error(t("examsHub.needTypeFirst"));
      return;
    }
    if (!splitValid) {
      toast.error(t("examsHub.splitMismatch"));
      return;
    }
    if (!passMarksValid) {
      toast.error(t("examsHub.passError", { pass: draftPassMarks, max: draftEntryOutOf }));
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/exams", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "apply_exam",
          classIds: [...selected],
          examTerm: {
            ...item,
            labelEn: draftName.trim() || item.labelEn,
            labelGu: draftNameGu.trim() || item.labelGu,
            totalMax: draftTotalMax,
            maxMarks: draftMax,
            internalMax: draftInternalMax,
            marksDisplay: normalizeMarksDisplay(draftMarksDisplay, draftInternalMax),
            passMarks: Math.max(0, Number(draftPassMarks) || 0),
            computerOutOf: 0,
            role: draftFinal ? "final" : item.role,
            subjectScope: "all",
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed");
      // Keep Types tab + wizard in sync with the pass marks just saved.
      const savedPass = Math.max(0, Number(draftPassMarks) || 0);
      const savedKey = item.key;
      setTemplate((prev) =>
        prev.map((row) =>
          row.key === savedKey || (item.role === "final" && row.role === "final")
            ? {
                ...row,
                labelEn: draftName.trim() || row.labelEn,
                labelGu: draftNameGu.trim() || row.labelGu,
                totalMax: draftTotalMax,
                maxMarks: draftMax,
                internalMax: draftInternalMax,
                marksDisplay: normalizeMarksDisplay(draftMarksDisplay, draftInternalMax),
                passMarks: savedPass,
                role: draftFinal ? "final" : row.role,
              }
            : row,
        ),
      );
      toast.push({
        title: t("examsHub.examCreated", { count: data.applied }),
        variant: "success",
        duration: 3200,
      });
      setCreateOpen(false);
      resetWizard();
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("examsHub.applyFailed"));
    } finally {
      setSaving(false);
    }
  };

  const renderExamCard = (item: TemplateItem, label: string, canDelete: boolean) => {
    const isFinal = item.role === "final";
    const isComputer = isComputerItem(item);
    const itemSplitValid = item.maxMarks + (item.internalMax ?? 0) === item.totalMax;
    const pctPaper =
      item.totalMax > 0 ? Math.round((item.maxMarks / item.totalMax) * 100) : 100;

    return (
      <div
        key={item.key}
        className={cn(
          "rounded-2xl border p-3.5 sm:p-4 space-y-3 transition-all shadow-xs",
          isFinal
            ? "border-amber-200 bg-gradient-to-br from-amber-50/80 via-white to-amber-50/30"
            : isComputer
              ? "border-sky-200 bg-sky-50/40"
              : "border-slate-200 bg-white",
        )}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <span className="inline-flex items-center rounded-lg bg-[#0f294a] px-2 py-0.5 text-[10px] font-black uppercase tracking-wide text-white">
              {label}
            </span>
            {isFinal && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 border border-amber-200 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-800">
                <Star className="h-3 w-3" />
                {t("examsHub.roleFinal")}
              </span>
            )}
            {isComputer && (
              <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-sky-800">
                <Monitor className="h-3 w-3" />
                {t("examsHub.computerBadge")}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1 flex-shrink-0">
            {!isFinal && !isComputer && (
              <button
                type="button"
                title="આ પરીક્ષાને અંતિમ બનાવો"
                className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 text-[10px] font-bold text-amber-800 hover:bg-amber-100 transition"
                onClick={() => setAsFinal(item.key)}
              >
                <Star className="h-3 w-3" />
                {t("examsHub.roleFinal")}
              </button>
            )}
            {canDelete && (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="text-rose-600 hover:bg-rose-50"
                onClick={() => setDeleteKey(item.key)}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            )}
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Input
            label={t("examsHub.labelEn")}
            value={item.labelEn}
            onChange={(e) => updateItem(item.key, { labelEn: e.target.value })}
          />
          <Input
            label={t("examsHub.labelGu")}
            value={item.labelGu}
            onChange={(e) => updateItem(item.key, { labelGu: e.target.value })}
          />
        </div>

        {/* Display Mode Cards */}
        <div className="space-y-1.5">
          <p className="text-xs font-bold text-slate-600">{t("examsHub.marksDisplayTitle")}</p>
          <div className="grid gap-2 sm:grid-cols-3">
            {(["split", "total", "paper"] as MarksDisplayMode[]).map((mode) => {
              const on =
                normalizeMarksDisplay(item.marksDisplay, item.internalMax ?? 0) === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  className={cn(
                    "rounded-xl border px-2.5 py-2 text-left text-xs transition",
                    on
                      ? "border-sky-500 bg-sky-50 text-sky-950 ring-1 ring-sky-300"
                      : "border-slate-200 bg-white text-slate-700 hover:border-slate-300",
                  )}
                  onClick={() => {
                    const patch: Partial<TemplateItem> = { marksDisplay: mode };
                    if (mode === "paper") {
                      patch.internalMax = 0;
                      patch.maxMarks = item.totalMax;
                    } else if ((item.internalMax ?? 0) <= 0) {
                      const total = item.totalMax || 100;
                      patch.maxMarks = Math.round(total * 0.8);
                      patch.internalMax = total - (patch.maxMarks || 0);
                      patch.totalMax = total;
                    }
                    updateItem(item.key, patch);
                  }}
                >
                  <strong className="block">{marksDisplayLabel(mode, t)}</strong>
                  <span className="mt-0.5 block text-[10px] opacity-80">
                    {mode === "split"
                      ? t("examsHub.marksDisplaySplitHint")
                      : mode === "total"
                        ? t("examsHub.marksDisplayTotalHint")
                        : t("examsHub.marksDisplayPaperHint")}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Quick Preset Chips per template row */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-extrabold text-slate-500 uppercase">પ્રીસેટ:</span>
          {[
            { label: "50 (પાસ 17)", total: 50, paper: 50, internal: 0, mode: "paper" as const, pass: 17 },
            { label: "80 (પાસ 26)", total: 80, paper: 80, internal: 0, mode: "paper" as const, pass: 26 },
            { label: "100 (પાસ 33)", total: 100, paper: 100, internal: 0, mode: "paper" as const, pass: 33 },
            { label: "80+20=100", total: 100, paper: 80, internal: 20, mode: "split" as const, pass: 33 },
          ].map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() =>
                updateItem(item.key, {
                  totalMax: p.total,
                  maxMarks: p.paper,
                  internalMax: p.internal,
                  marksDisplay: p.mode,
                  passMarks: p.pass,
                })
              }
              className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-bold text-slate-700 hover:border-teal-400 hover:bg-teal-50"
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="grid gap-3 sm:grid-cols-4">
          <Input
            label={t("examsHub.totalOutOf")}
            type="number"
            min={0}
            value={item.totalMax}
            onChange={(e) => {
              const total = Math.max(0, Number(e.target.value) || 0);
              const mode = normalizeMarksDisplay(item.marksDisplay, item.internalMax ?? 0);
              const paper = mode === "paper" ? total : item.maxMarks;
              updateItem(item.key, {
                totalMax: total,
                ...(mode === "paper" ? { maxMarks: total, internalMax: 0 } : {}),
                passMarks: requiredMarksForTotal(mode === "total" ? total : paper),
              });
            }}
          />
          <Input
            label={t("examsHub.paperOutOf")}
            type="number"
            min={0}
            value={item.maxMarks}
            onChange={(e) => {
              const paper = Math.max(0, Number(e.target.value) || 0);
              const mode = normalizeMarksDisplay(item.marksDisplay, item.internalMax ?? 0);
              updateItem(item.key, {
                maxMarks: paper,
                ...(mode === "paper" ? { totalMax: paper, internalMax: 0 } : {}),
                ...(mode !== "total" ? { passMarks: requiredMarksForTotal(paper) } : {}),
              });
            }}
          />
          <Input
            label={t("examsHub.teacherOutOf")}
            type="number"
            min={0}
            value={item.internalMax ?? 0}
            disabled={normalizeMarksDisplay(item.marksDisplay, item.internalMax ?? 0) === "paper"}
            onChange={(e) =>
              updateItem(item.key, {
                internalMax: Math.max(0, Number(e.target.value) || 0),
              })
            }
          />
          <Input
            label={t("examsHub.passOutOf")}
            type="number"
            min={0}
            max={
              normalizeMarksDisplay(item.marksDisplay, item.internalMax ?? 0) === "total"
                ? item.totalMax
                : item.maxMarks
            }
            value={
              item.passMarks ??
              requiredMarksForTotal(
                normalizeMarksDisplay(item.marksDisplay, item.internalMax ?? 0) === "total"
                  ? item.totalMax
                  : item.maxMarks,
              )
            }
            onChange={(e) =>
              updateItem(item.key, {
                passMarks: Math.max(0, Number(e.target.value) || 0),
              })
            }
          />
        </div>

        {(item.internalMax ?? 0) > 0 && itemSplitValid && (
          <div className="examhub-split" aria-hidden="true">
            <div className="examhub-split__paper" style={{ width: `${Math.max(pctPaper, 10)}%` }}>
              પેપર {item.maxMarks}
            </div>
            <div
              className="examhub-split__internal"
              style={{ width: `${Math.max(100 - pctPaper, 10)}%` }}
            >
              આંતરિક {item.internalMax}
            </div>
          </div>
        )}

        {!itemSplitValid && (
          <p className="examhub-warn">
            {t("examsHub.splitError", {
              paper: item.maxMarks,
              internal: item.internalMax ?? 0,
              sum: item.maxMarks + (item.internalMax ?? 0),
              total: item.totalMax,
            })}
          </p>
        )}
      </div>
    );
  };

  return (
    <PageShell
      title={t("examsHub.title")}
      subtitle={t("examsHub.subtitle")}
      breadcrumbs={[
        { label: t("nav.dashboard"), href: "/dashboard" },
        { label: t("examsHub.title") },
      ]}
      icon={<BookOpenCheck className="h-5 w-5" />}
      actions={
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap">
          <Link href="/results/pass-fail" className="w-full sm:w-auto">
            <Button type="button" variant="outline" size="sm" className="w-full sm:w-auto">
              <FileSpreadsheet className="h-3.5 w-3.5" />
              {t("examsHub.passFail")}
            </Button>
          </Link>
          <Link href="/exam-seat-numbers" className="w-full sm:w-auto">
            <Button type="button" variant="outline" size="sm" className="w-full sm:w-auto">
              <Armchair className="h-3.5 w-3.5" />
              {t("examSeats.title")}
            </Button>
          </Link>
          <Link href="/subjects" className="w-full sm:w-auto">
            <Button type="button" variant="outline" size="sm" className="w-full sm:w-auto">
              {t("nav.subjects")}
            </Button>
          </Link>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-full sm:w-auto"
            onClick={() => void load()}
          >
            <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
            {t("examsHub.reload")}
          </Button>
        </div>
      }
    >
      <div className="subhub examhub">
        {/* Royal Navy Command Hero */}
        <section className="examhub-hero">
          <div className="examhub-hero__grid">
            <div>
              <span className="examhub-hero__badge">
                <Sparkles className="h-3 w-3" />
                {year} · પરીક્ષા અને ગુણ વ્યવસ્થાપન
              </span>
              <h2 className="examhub-hero__title">{t("examsHub.introTitle")}</h2>
              <p className="examhub-hero__desc">
                વર્ગ ખોલો → વિષયો + કુલ ગુણ સેટ કરો → પરીક્ષા ટર્મ અને પાસ માર્ક્સ સેટ કરો. આ જ સેટિંગ માર્ક્સ એન્ટ્રી અને પરિણામ પત્રકમાં દેખાશે.
              </p>
              <div className="examhub-hero__steps">
                <span className="examhub-hero__step-pill">1. વિષયો + ગુણ</span>
                <span className="examhub-hero__step-pill">2. પરીક્ષા + પાસ</span>
                <span className="examhub-hero__step-pill">3. માર્ક્સ / પરિણામ</span>
              </div>
              <div className="mt-3 flex items-start gap-2 rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-[11px] text-sky-100">
                <Monitor className="h-3.5 w-3.5 text-amber-300 shrink-0 mt-0.5" />
                <span>
                  <strong className="text-white">{t("examsHub.computerSubjectNoteTitle")}:</strong>{" "}
                  {t("examsHub.computerSubjectNote")}
                </span>
              </div>
            </div>

            <div className="examhub-hero__kpis tabular-nums">
              <div className="examhub-hero__kpi">
                <span>વર્ગ પરીક્ષા તૈયારી</span>
                <strong>
                  {readyCount} / {classes.length}
                </strong>
                <div className="examhub-hero__bar">
                  <i style={{ width: `${readinessPct}%` }} />
                </div>
              </div>
              <div className="examhub-hero__kpi">
                <span>કુલ વિદ્યાર્થીઓ</span>
                <strong>{totalStudents.toLocaleString("en-IN")}</strong>
                <span className="!mt-1 text-emerald-300">
                  {emptyCount > 0 ? `${emptyCount} વર્ગ બાકી` : "બધા વર્ગ તૈયાર"}
                </span>
              </div>
              <div className="examhub-hero__kpi">
                <span>શાળા ટેમ્પ્લેટ</span>
                <strong>{generalExamCount} પરીક્ષા</strong>
                <span className="!mt-1 text-amber-300">કુલ {totalOutOf} ગુણ</span>
              </div>
              <div className="examhub-hero__kpi">
                <span>લાઈવ પાસ ટકાવારી</span>
                <strong>
                  {statsSummary ? `${statsSummary.counts.passPercent}%` : "—"}
                </strong>
                <span className="!mt-1 text-sky-200">
                  {statsSummary
                    ? `${statsSummary.counts.passed} પાસ · ${statsSummary.counts.pending} બાકી`
                    : "પરિણામ સ્ટેટસ"}
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Tabs */}
        <div className="subhub__tabs">
          {(
            [
              { id: "classes" as const, icon: GraduationCap, label: t("examsHub.tabClasses") },
              { id: "types" as const, icon: Layers, label: t("examsHub.tabTypes") },
              { id: "rules" as const, icon: Award, label: "પાસ % અને ગ્રેડ નિયમો" },
            ] as const
          ).map((tabItem) => (
            <button
              key={tabItem.id}
              type="button"
              className={cn("subhub__tab", tab === tabItem.id && "subhub__tab--active")}
              onClick={() => setTab(tabItem.id)}
            >
              <tabItem.icon className="h-3.5 w-3.5" />
              {tabItem.label}
            </button>
          ))}
        </div>

        {tab === "classes" && (
          <div className="subhub__panel">
            <div className="subhub__panel-head">
              <div>
                <h2 className="subhub__panel-title">{t("examsHub.classesTitle")}</h2>
                <p className="subhub__panel-desc">{t("examsHub.classesDesc")}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {selected.size > 0 && hasEnoughExams && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={applyingBatchTemplate}
                    onClick={() => void applyFullTemplateToClasses([...selected])}
                  >
                    {applyingBatchTemplate ? <Spinner size="sm" /> : <Layers className="h-3.5 w-3.5" />}
                    આખું ટેમ્પ્લેટ લાગુ કરો ({selected.size})
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  disabled={!selected.size}
                  onClick={() => openCreate()}
                >
                  <Plus className="h-3.5 w-3.5" />
                  {t("examsHub.createExam")}
                </Button>
              </div>
            </div>

            <div className="space-y-4 p-3 sm:p-4">
              {/* 4 KPI Summary Strip */}
              <div className="examhub-stats tabular-nums">
                <div className="examhub-stat examhub-stat--navy">
                  <strong>{classes.length}</strong>
                  <span>{t("examsHub.classesTitle")}</span>
                </div>
                <div className="examhub-stat examhub-stat--teal">
                  <strong>{selected.size}</strong>
                  <span>{t("examsHub.selectedClasses")}</span>
                </div>
                <div className="examhub-stat examhub-stat--sky">
                  <strong>{readyCount}</strong>
                  <span>{t("examsHub.filterReady")}</span>
                </div>
                <div className="examhub-stat examhub-stat--amber">
                  <strong>{emptyCount}</strong>
                  <span>{t("examsHub.filterEmpty")}</span>
                </div>
              </div>

              {/* Filter & Quick Standard Selector Bar */}
              <div className="examhub-toolbar">
                <div className="examhub-toolbar__filters">
                  <Select
                    value={year}
                    onChange={(e) => setYear(e.target.value)}
                    options={FINANCIAL_YEARS.map((y) => ({ value: y, label: y }))}
                    hideEmptyOption
                  />
                  <div className="examhub-search relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <Input
                      value={classSearch}
                      onChange={(e) => setClassSearch(e.target.value)}
                      placeholder={t("examsHub.searchClass")}
                      className="pl-9"
                    />
                  </div>
                </div>
                <div className="examhub-pills">
                  {(
                    [
                      { id: "all" as const, label: t("examsHub.filterAll") },
                      { id: "ready" as const, label: t("examsHub.filterReady") },
                      { id: "empty" as const, label: t("examsHub.filterEmpty") },
                    ] as const
                  ).map((pill) => (
                    <button
                      key={pill.id}
                      type="button"
                      className={cn("examhub-pill", classFilter === pill.id && "examhub-pill--on")}
                      onClick={() => setClassFilter(pill.id)}
                    >
                      {pill.label}
                    </button>
                  ))}
                  <button type="button" className="examhub-pill" onClick={toggleAll}>
                    <CheckSquare className="h-3.5 w-3.5" />
                    {selected.size === filteredClasses.length && filteredClasses.length > 0
                      ? t("examsHub.unselectAll")
                      : t("examsHub.selectAll")}
                  </button>
                </div>
              </div>

              {/* Standard Band & Quick Multi-Select Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-extrabold text-slate-500 mr-1">
                    ધોરણ વિભાગ:
                  </span>
                  {(
                    [
                      { id: "all" as const, label: "બધા ધોરણ" },
                      { id: "primary" as const, label: "ધો. 1–8" },
                      { id: "sec" as const, label: "ધો. 9–10" },
                      { id: "hs" as const, label: "ધો. 11–12" },
                    ] as const
                  ).map((band) => (
                    <button
                      key={band.id}
                      type="button"
                      onClick={() => setStdBand(band.id)}
                      className={cn(
                        "rounded-lg border px-2.5 py-1 text-[11px] font-bold transition",
                        stdBand === band.id
                          ? "border-[#0f294a] bg-[#0f294a] text-white"
                          : "border-slate-200 bg-white text-slate-700 hover:border-teal-300",
                      )}
                    >
                      {band.label}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-bold text-slate-500">ઝડપી પસંદગી:</span>
                  {["9", "10", "11", "12"].map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => selectByStandard(s)}
                      className="rounded-lg border border-teal-200 bg-teal-50 px-2 py-0.5 text-[11px] font-bold text-teal-800 hover:bg-teal-100"
                    >
                      ધો. {s} બધા
                    </button>
                  ))}
                </div>
              </div>

              {loading ? (
                <div className="flex justify-center py-16">
                  <Spinner />
                </div>
              ) : filteredClasses.length === 0 ? (
                <div className="examhub-empty">
                  <GraduationCap className="h-8 w-8 text-slate-300" />
                  <p>{t("examsHub.noClasses")}</p>
                </div>
              ) : (
                <div className="examhub-grid">
                  {filteredClasses.map((row) => {
                    const checked = selected.has(row.id);
                    const terms = row.termsList || [];
                    const general = terms.filter((x) => !isComputerItem(x));
                    const computers = terms.filter((x) => isComputerItem(x));
                    const clsStats = statsSummary?.byClassId[row.id];
                    const tone = stdBandTone(row.standard);
                    const latestTermKey = general[0]?.key || terms[0]?.key;

                    return (
                      <div
                        key={row.id}
                        className={cn("examhub-card", checked && "examhub-card--on")}
                        onClick={() => toggleClass(row.id)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            toggleClass(row.id);
                          }
                        }}
                      >
                        <div className="examhub-card__top">
                          <input
                            type="checkbox"
                            className="examhub-card__check"
                            checked={checked}
                            onChange={() => toggleClass(row.id)}
                            onClick={(e) => e.stopPropagation()}
                          />
                          <span
                            className={cn(
                              "examhub-card__mark",
                              tone === "sec" && "examhub-card__mark--sec",
                              tone === "hs" && "examhub-card__mark--hs",
                            )}
                          >
                            {row.standard}
                          </span>
                          <div className="examhub-card__copy">
                            <strong className="truncate">{row.name}</strong>
                            <span>
                              {row.standard}-{row.section}
                              {row.stream ? ` · ${row.stream}` : ""}
                              {row.totalOutOf > 0 ? ` · કુલ ${row.totalOutOf}` : ""}
                            </span>
                          </div>
                        </div>

                        <div className="examhub-card__meta">
                          <span className="examhub-chip examhub-chip--count">
                            <Users className="h-3 w-3" />
                            {t("examsHub.studentsCount", { count: row._count.students })}
                          </span>
                          <span className="examhub-chip examhub-chip--count">
                            વિષય {row.subjectCount ?? 0}
                          </span>
                          {(row.isPublished || clsStats?.isPublished) && (
                            <span className="examhub-chip examhub-chip--pub">
                              <CheckCircle2 className="h-3 w-3" />
                              Published
                            </span>
                          )}
                          {general.length === 0 && computers.length === 0 ? (
                            <span className="examhub-chip examhub-chip--empty">
                              {t("examsHub.noExamYet")}
                            </span>
                          ) : (
                            <>
                              {general.map((term) => (
                                <button
                                  key={term.key}
                                  type="button"
                                  title={t("examsHub.editExamTitle")}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openEditClassExam(row, term);
                                  }}
                                  className={cn(
                                    "examhub-chip cursor-pointer hover:ring-1 hover:ring-slate-400 transition",
                                    term.role === "final"
                                      ? "examhub-chip--final"
                                      : "examhub-chip--exam",
                                  )}
                                >
                                  {term.role === "final" && <Star className="h-2.5 w-2.5" />}
                                  {term.labelGu || term.labelEn}
                                  <span className="opacity-80 tabular-nums">
                                    ({term.totalMax}
                                    {term.passMarks != null
                                      ? ` · પાસ ${term.passMarks}/${term.marksDisplay === "total" ? term.totalMax : term.maxMarks || term.totalMax}`
                                      : ""}
                                    )
                                  </span>
                                </button>
                              ))}
                              {computers.map((term) => (
                                <span key={term.key} className="examhub-chip examhub-chip--comp">
                                  <Monitor className="h-2.5 w-2.5" />
                                  {term.labelGu || term.labelEn}
                                  <span className="opacity-75">({term.totalMax})</span>
                                </span>
                              ))}
                            </>
                          )}
                        </div>

                        {/* Action Buttons Top-Right */}
                        <div className="examhub-card__actions">
                          <button
                            type="button"
                            className="examhub-card__go"
                            title="વર્ગની વિગત અને પરિણામ જુઓ"
                            onClick={(e) => {
                              e.stopPropagation();
                              setInspectClassId(row.id);
                            }}
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            className="examhub-card__go"
                            title={t("examsHub.createForClass")}
                            onClick={(e) => {
                              e.stopPropagation();
                              openCreate([row.id]);
                            }}
                          >
                            <Plus className="h-4 w-4" />
                          </button>
                        </div>

                        {/* Card Footer Quick Links */}
                        <div className="examhub-card__foot" onClick={(e) => e.stopPropagation()}>
                          {latestTermKey ? (
                            <Link
                              href={`/results/term?classId=${row.id}&term=${encodeURIComponent(latestTermKey)}`}
                              className="inline-flex items-center gap-1 rounded-lg bg-teal-50 border border-teal-200/80 px-2 py-1 text-[10px] font-extrabold text-teal-800 hover:bg-teal-100"
                            >
                              <ClipboardCheck className="h-3 w-3" />
                              માર્ક્સ એન્ટ્રી
                            </Link>
                          ) : (
                            <span className="text-[10px] font-semibold text-amber-700">
                              + પરીક્ષા ઉમેરવી બાકી
                            </span>
                          )}
                          <div className="flex items-center gap-1.5">
                            {general.length > 0 && (
                              <Link
                                href={`/results/pass-fail?classId=${row.id}`}
                                className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-[10px] font-bold text-slate-700 hover:bg-slate-200"
                              >
                                <FileSpreadsheet className="h-3 w-3" />
                                {t("examsHub.passFail")}
                              </Link>
                            )}
                            <button
                              type="button"
                              onClick={() => setInspectClassId(row.id)}
                              className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2 py-1 text-[10px] font-bold text-indigo-800 hover:bg-indigo-100"
                            >
                              વિગત
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {selected.size > 0 && (
              <div className="examhub-dock">
                <div>
                  <p>{t("examsHub.selectedCount", { count: selected.size })}</p>
                  <span>{t("examsHub.dockHint")}</span>
                </div>
                <div className="examhub-dock__actions">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="!bg-white/10 !text-white !border-white/25 hover:!bg-white/20"
                    onClick={() => setSelected(new Set())}
                  >
                    {t("examsHub.unselectAll")}
                  </Button>
                  {hasEnoughExams && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="!bg-amber-400 !text-slate-950 !border-amber-300 hover:!bg-amber-300 font-bold"
                      disabled={applyingBatchTemplate}
                      onClick={() => void applyFullTemplateToClasses([...selected])}
                    >
                      {applyingBatchTemplate ? (
                        <Spinner size="sm" />
                      ) : (
                        <Layers className="h-3.5 w-3.5" />
                      )}
                      આખું ટેમ્પ્લેટ લાગુ કરો
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    className="!bg-teal-500 hover:!bg-teal-400 !text-white font-bold"
                    onClick={() => openCreate()}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {t("examsHub.createExam")}
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "types" && (
          <div className="subhub__panel">
            <div className="subhub__panel-head">
              <div>
                <h2 className="subhub__panel-title">{t("examsHub.typesTitle")}</h2>
                <p className="subhub__panel-desc">{t("examsHub.typesDesc")}</p>
              </div>
              <div className="subhub__actions">
                <Button
                  type="button"
                  variant="success"
                  size="sm"
                  disabled={templateSaving || hasInvalidSplit || !hasEnoughExams}
                  onClick={() => void saveTemplate()}
                >
                  {templateSaving ? <Spinner size="sm" /> : <Save className="h-3.5 w-3.5" />}
                  {templateSaving ? t("common.saving") : t("examsHub.saveTemplate")}
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={() => openAdd()}>
                  <Plus className="h-3.5 w-3.5" />
                  {t("examsHub.addExam")}
                </Button>
              </div>
            </div>

            <div className="space-y-3 p-3 sm:p-4">
              <div>
                <h3 className="text-sm font-black text-slate-800">
                  {t("examsHub.subjectExamsTitle")}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">{t("examsHub.subjectExamsDesc")}</p>
              </div>

              {generalItems.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
                  <Plus className="h-8 w-8 mx-auto mb-2 text-slate-300" />
                  <p>{t("examsHub.emptyTypes")}</p>
                </div>
              ) : (
                generalItems.map((item, idx) => {
                  const isFinal = item.role === "final";
                  const compNumber = generalItems
                    .slice(0, idx + 1)
                    .filter((x) => x.role === "component").length;
                  const label = isFinal
                    ? t("examTerms.final")
                    : `${t("examsHub.componentExam")} ${compNumber}`;
                  return renderExamCard(item, label, generalItems.length > 1);
                })
              )}

              <Button
                type="button"
                variant="outline"
                className="w-full border-dashed"
                onClick={() => openAdd()}
              >
                <Plus className="h-4 w-4" />
                {t("examsHub.addExam")}
              </Button>

              {generalItems.length > 0 && (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-sm text-emerald-900">
                  <p className="font-bold flex items-center gap-2">
                    <BookOpenCheck className="h-4 w-4" />
                    {t("examsHub.autoTotal", { total: totalOutOf })}
                  </p>
                  <p className="text-xs mt-1 text-emerald-800/85">
                    {t("examsHub.templateCount", { count: generalComponentCount })} ·{" "}
                    {t("examsHub.autoTotalHint")}
                  </p>
                </div>
              )}

              {computerItems.length > 0 && (
                <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-3 sm:p-4 space-y-3">
                  <p className="text-xs font-bold text-amber-900">
                    {t("examsHub.computerLegacyTitle")}
                  </p>
                  <p className="text-xs text-amber-800/90">{t("examsHub.computerSubjectNote")}</p>
                  {computerItems.map((item, idx) =>
                    renderExamCard(item, `${t("examsHub.computerExam")} ${idx + 1}`, true),
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {tab === "rules" && <ExamRulesPanel />}
      </div>

      {/* Redesigned 2-Step Create/Edit Exam Wizard Modal */}
      <ExamWizardModal
        isOpen={createOpen}
        onClose={() => !saving && setCreateOpen(false)}
        t={t}
        saving={saving}
        wizardStep={wizardStep}
        setWizardStep={setWizardStep}
        editingTerm={editingTerm}
        selectedClasses={selectedClasses}
        allClasses={classes}
        template={template}
        generalItems={generalItems}
        pickedKey={pickedKey}
        pickedItem={pickedItem}
        addingType={addingType}
        alreadyOnCount={alreadyOnCount}
        draftName={draftName}
        setDraftName={setDraftName}
        draftNameGu={draftNameGu}
        setDraftNameGu={setDraftNameGu}
        draftFinal={draftFinal}
        setDraftFinal={setDraftFinal}
        draftTotalMax={draftTotalMax}
        draftMax={draftMax}
        draftInternalMax={draftInternalMax}
        draftMarksDisplay={draftMarksDisplay}
        draftPassMarks={draftPassMarks}
        setDraftPassMarks={setDraftPassMarks}
        setDraftPassTouched={setDraftPassTouched}
        draftEntryOutOf={draftEntryOutOf}
        splitValid={splitValid}
        passMarksValid={passMarksValid}
        paperPct={paperPct}
        onPickExamType={pickExamType}
        onStartNewType={startNewTypeInWizard}
        onConfirmNewType={confirmNewTypeThenMarks}
        onApplyMarksDisplay={applyMarksDisplay}
        onApplyPreset={applyPreset}
        onSetDraftSplit={setDraftSplit}
        onCreateExam={() => void createExam()}
      />

      {/* Redesigned Add Template Exam Modal */}
      <AddExamTypeModal
        isOpen={addOpen}
        onClose={() => !addSaving && setAddOpen(false)}
        t={t}
        saving={addSaving}
        draftName={draftName}
        setDraftName={setDraftName}
        draftNameGu={draftNameGu}
        setDraftNameGu={setDraftNameGu}
        draftFinal={draftFinal}
        setDraftFinal={setDraftFinal}
        draftMarksDisplay={draftMarksDisplay}
        draftTotalMax={draftTotalMax}
        draftMax={draftMax}
        draftInternalMax={draftInternalMax}
        draftPassMarks={draftPassMarks}
        setDraftPassMarks={setDraftPassMarks}
        setDraftPassTouched={setDraftPassTouched}
        draftEntryOutOf={draftEntryOutOf}
        splitValid={splitValid}
        passMarksValid={passMarksValid}
        onApplyMarksDisplay={applyMarksDisplay}
        onSetDraftSplit={setDraftSplit}
        onConfirmAdd={confirmAdd}
      />

      {/* Delete Exam Confirm Modal */}
      <DeleteExamModal
        isOpen={deleteKey != null}
        target={template.find((x) => x.key === deleteKey) || null}
        totalTemplateCount={template.length}
        onClose={() => setDeleteKey(null)}
        onConfirm={confirmDelete}
        t={t}
      />

      {/* Class Exam Quick Inspector Modal */}
      <ClassExamInspectorModal
        classRow={inspectClassRow}
        stats={inspectClassRow ? statsSummary?.byClassId[inspectClassRow.id] || null : null}
        templateCount={generalExamCount}
        applyingTemplate={applyingBatchTemplate}
        onClose={() => setInspectClassId(null)}
        onEditTerm={openEditClassExam}
        onAddExamForClass={(row) => {
          setInspectClassId(null);
          openCreate([row.id]);
        }}
        onApplyTemplateToClass={(row) => void applyFullTemplateToClasses([row.id])}
        onRemoveTerm={(row, term) => void removeClassComputerTerm(row, term)}
        removingTermKey={removingTermKey}
        onSubjectsSaved={() => void load()}
      />
    </PageShell>
  );
}
