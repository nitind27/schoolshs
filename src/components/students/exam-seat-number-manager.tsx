"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import {
  AlertTriangle,
  Armchair,
  CheckCircle2,
  Download,
  Eraser,
  Eye,
  EyeOff,
  GraduationCap,
  Grid2x2,
  Printer,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Users,
  Wand2,
} from "lucide-react";
import { PageShell } from "@/components/layout/page-shell";
import { Button } from "@/components/ui/button";
import { PageLoader, Spinner } from "@/components/ui/loader";
import { Select } from "@/components/ui/select";
import { toast } from "@/components/ui/toast";
import { SeatNumbersGuide } from "@/components/students/seat-numbers-guide";
import {
  ClassroomDeskPreviewModal,
  CustomSeatGeneratorModal,
  SEAT_PATTERN,
} from "@/components/students/exam-seat-modals";
import "@/components/students/exam-seat-print.css";
import { useSchoolFeatures } from "@/components/school/use-school-features";
import { useLocale, useT } from "@/i18n/locale-provider";
import {
  assignSectionSeatNumbers,
  formatExamSeat,
  type ExamSeatSeries,
} from "@/lib/exam-seat-series";
import { studentListName } from "@/lib/student-names";
import { cn } from "@/lib/utils";

type ClassOption = {
  id: string;
  name: string;
  standard: string;
  section: string;
  stream?: string;
  academicYear: string;
  _count: { students: number };
};

type ExamTerm = {
  key: string;
  labelEn: string;
  labelGu: string;
  examDate?: string | null;
  published: boolean;
};

type SeatFilter = "all" | "assigned" | "missing" | "issues";

function formatSheetDate(value: string | null | undefined) {
  const raw = (value || "").trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  if (match) return `${match[3]}/${match[2]}/${match[1]}`;
  return raw;
}

type StudentRow = {
  id: string;
  firstName: string;
  middleName?: string | null;
  surname: string;
  firstNameGu?: string | null;
  middleNameGu?: string | null;
  surnameGu?: string | null;
  fatherName?: string | null;
  fatherNameGu?: string | null;
  grNumber?: string | null;
  rollNumber?: string | null;
  seatNumber: string;
};

export function ExamSeatNumberManager({
  teacher = false,
}: {
  teacher?: boolean;
}) {
  const t = useT();
  const { locale } = useLocale();
  const { letterhead } = useSchoolFeatures();
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [classId, setClassId] = useState("");
  const [terms, setTerms] = useState<ExamTerm[]>([]);
  const [termKey, setTermKey] = useState("");
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [savedDrafts, setSavedDrafts] = useState<Record<string, string>>({});
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [seatSeries, setSeatSeries] = useState<ExamSeatSeries | null>(null);
  const [search, setSearch] = useState("");
  const [seatFilter, setSeatFilter] = useState<SeatFilter>("all");
  const [loading, setLoading] = useState(true);
  const [rowsLoading, setRowsLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [isPublished, setIsPublished] = useState(false);
  const [assignedCount, setAssignedCount] = useState(0);
  const [printRoot, setPrintRoot] = useState<HTMLElement | null>(null);

  // Modals
  const [generatorOpen, setGeneratorOpen] = useState(false);
  const [deskPreviewOpen, setDeskPreviewOpen] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setPrintRoot(document.body), 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const onBeforePrint = () => document.body.classList.add("printing-exam-seats");
    const onAfterPrint = () => document.body.classList.remove("printing-exam-seats");
    window.addEventListener("beforeprint", onBeforePrint);
    window.addEventListener("afterprint", onAfterPrint);
    return () => {
      document.body.classList.remove("printing-exam-seats");
      window.removeEventListener("beforeprint", onBeforePrint);
      window.removeEventListener("afterprint", onAfterPrint);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/exam-seat-numbers")
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "Failed");
        if (cancelled) return;
        const list = (payload.classes || []) as ClassOption[];
        setClasses(list);
        const requested =
          new URLSearchParams(window.location.search).get("classId") || "";
        if (requested && list.some((item) => item.id === requested)) {
          setClassId(requested);
        } else if (list.length === 1) {
          setClassId(list[0].id);
        }
      })
      .catch((error) => {
        if (!cancelled) {
          toast.error(
            error instanceof Error ? error.message : t("examSeats.loadFailed"),
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [t]);

  const loadClass = useCallback(async () => {
    setTerms([]);
    setTermKey("");
    setStudents([]);
    setDrafts({});
    setSavedDrafts({});
    setSeatSeries(null);
    if (!classId) return;
    setRowsLoading(true);
    try {
      const response = await fetch(
        `/api/exam-seat-numbers?classId=${encodeURIComponent(classId)}`,
        { cache: "no-store" },
      );
      const payload = await response.json();
      if (!response.ok)
        throw new Error(payload.error || t("examSeats.loadFailed"));
      const nextTerms = (payload.terms || []) as ExamTerm[];
      setTerms(nextTerms);
      if (nextTerms.length >= 1) {
        const requestedTerm =
          new URLSearchParams(window.location.search).get("term") || "";
        if (requestedTerm && nextTerms.some((x) => x.key === requestedTerm)) {
          setTermKey(requestedTerm);
        } else {
          setTermKey(nextTerms[0].key);
        }
      }
      if (payload.seatSeries) setSeatSeries(payload.seatSeries as ExamSeatSeries);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : t("examSeats.loadFailed"),
      );
    } finally {
      setRowsLoading(false);
    }
  }, [classId, t]);

  useEffect(() => {
    const timer = window.setTimeout(() => void loadClass(), 0);
    return () => window.clearTimeout(timer);
  }, [loadClass]);

  const loadStudents = useCallback(async () => {
    setStudents([]);
    setDrafts({});
    setSavedDrafts({});
    setIsPublished(false);
    setAssignedCount(0);
    if (!classId || !termKey) return;
    setRowsLoading(true);
    try {
      const response = await fetch(
        `/api/exam-seat-numbers?classId=${encodeURIComponent(classId)}&termKey=${encodeURIComponent(termKey)}`,
        { cache: "no-store" },
      );
      const payload = await response.json();
      if (!response.ok)
        throw new Error(payload.error || t("examSeats.loadFailed"));
      const rows = (payload.students || []) as StudentRow[];
      const series = (payload.seatSeries || null) as ExamSeatSeries | null;
      const allEmpty = rows.every(
        (student) => !String(student.seatNumber || "").trim(),
      );
      const baseline = Object.fromEntries(
        rows.map((student) => [student.id, student.seatNumber || ""]),
      );
      const initialDrafts =
        allEmpty && series ? assignSectionSeatNumbers(rows, series) : baseline;
      setStudents(rows);
      setSeatSeries(series);
      setIsPublished(Boolean(payload.isPublished));
      setAssignedCount(Number(payload.assignedCount) || 0);
      setSavedDrafts(baseline);
      setDrafts(initialDrafts);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : t("examSeats.loadFailed"),
      );
    } finally {
      setRowsLoading(false);
    }
  }, [classId, termKey, t]);

  useEffect(() => {
    const timer = window.setTimeout(() => void loadStudents(), 0);
    return () => window.clearTimeout(timer);
  }, [loadStudents]);

  const duplicateIds = useMemo(() => {
    const groups = new Map<string, string[]>();
    for (const student of students) {
      const seat = (drafts[student.id] || "").trim().toLowerCase();
      if (!seat) continue;
      groups.set(seat, [...(groups.get(seat) || []), student.id]);
    }
    return new Set([...groups.values()].filter((ids) => ids.length > 1).flat());
  }, [drafts, students]);

  const invalidIds = useMemo(() => {
    const bad = new Set<string>();
    for (const student of students) {
      const seat = (drafts[student.id] || "").trim().toUpperCase();
      if (seat && !SEAT_PATTERN.test(seat)) bad.add(student.id);
    }
    return bad;
  }, [drafts, students]);

  const issueIds = useMemo(() => {
    const set = new Set<string>(duplicateIds);
    for (const id of invalidIds) set.add(id);
    return set;
  }, [duplicateIds, invalidIds]);

  const changedIds = useMemo(() => {
    const changed = new Set<string>();
    for (const student of students) {
      const cur = (drafts[student.id] || "").trim();
      const orig = (savedDrafts[student.id] || "").trim();
      if (cur !== orig) changed.add(student.id);
    }
    return changed;
  }, [drafts, savedDrafts, students]);

  const hasUnsavedChanges = changedIds.size > 0;
  const assignedDraftCount = useMemo(
    () => students.filter((s) => Boolean((drafts[s.id] || "").trim())).length,
    [drafts, students],
  );
  const missingDraftCount = students.length - assignedDraftCount;
  const coveragePct = students.length
    ? Math.round((assignedDraftCount / students.length) * 100)
    : 0;

  const seatRangeText = useMemo(() => {
    const filled = students
      .map((s) => (drafts[s.id] || "").trim())
      .filter(Boolean);
    if (!filled.length) return "—";
    if (filled.length === 1) return filled[0];
    return `${filled[0]} → ${filled[filled.length - 1]}`;
  }, [drafts, students]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return students.filter((student) => {
      const seatVal = (drafts[student.id] || "").trim();
      if (seatFilter === "assigned" && !seatVal) return false;
      if (seatFilter === "missing" && seatVal) return false;
      if (seatFilter === "issues" && !issueIds.has(student.id)) return false;
      if (!query) return true;
      return [
        student.firstName,
        student.middleName,
        student.surname,
        student.firstNameGu,
        student.surnameGu,
        student.grNumber,
        student.rollNumber,
        drafts[student.id],
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(query);
    });
  }, [drafts, issueIds, search, seatFilter, students]);

  const autoGenerate = () => {
    const selected = classes.find((item) => item.id === classId);
    const series = seatSeries ?? {
      section: (selected?.section || "").trim().toUpperCase(),
      offset: 0,
      priorStudents: 0,
    };
    setDrafts(assignSectionSeatNumbers(students, series));
    toast.push({
      title: `સ્કૂલ સિરીઝ (${series.section || "A"}) મુજબ બેઠક નંબર ભરાયા`,
      description: "કાયમી સેવ કરવા માટે 'સાચવો' (Save) બટન દબાવો.",
      variant: "info",
      duration: 2400,
    });
  };

  const clearAllSeats = () => {
    const empty: Record<string, string> = {};
    for (const s of students) empty[s.id] = "";
    setDrafts(empty);
    toast.push({
      title: "બધા બેઠક નંબર ડ્રાફ્ટમાંથી ખાલી કર્યા",
      variant: "info",
      duration: 2000,
    });
  };

  const resetToSaved = () => {
    setDrafts({ ...savedDrafts });
    toast.push({
      title: "છેલ્લે સેવ કરેલા નંબર ફરી લાવ્યા",
      variant: "info",
      duration: 2000,
    });
  };

  const save = async () => {
    if (!classId || !termKey || issueIds.size > 0) return;
    setSaving(true);
    try {
      const response = await fetch("/api/exam-seat-numbers", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          classId,
          termKey,
          updates: students.map((student) => ({
            studentId: student.id,
            seatNumber: drafts[student.id] || "",
          })),
        }),
      });
      const payload = await response.json();
      if (!response.ok)
        throw new Error(payload.error || t("examSeats.saveFailed"));
      toast.success(t("examSeats.saved", { count: payload.updated || 0 }));
      await loadStudents();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : t("examSeats.saveFailed"),
      );
    } finally {
      setSaving(false);
    }
  };

  const setPublishState = async (nextPublished: boolean) => {
    if (!classId || !termKey) return;
    setPublishing(true);
    try {
      const response = await fetch("/api/exam-seat-numbers", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          classId,
          termKey,
          action: nextPublished ? "publish" : "unpublish",
        }),
      });
      const payload = await response.json();
      if (!response.ok)
        throw new Error(
          payload.error ||
            (nextPublished
              ? t("examSeats.publishFailed")
              : t("examSeats.unpublishFailed")),
        );
      toast.success(
        nextPublished ? t("examSeats.published") : t("examSeats.unpublished"),
      );
      await loadStudents();
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : nextPublished
            ? t("examSeats.publishFailed")
            : t("examSeats.unpublishFailed"),
      );
    } finally {
      setPublishing(false);
    }
  };

  const exportCsv = () => {
    const selectedClass = classes.find((item) => item.id === classId);
    const selectedTerm = terms.find((item) => item.key === termKey);
    const rows = students.map((student) => [
      drafts[student.id] || "",
      student.rollNumber || "",
      student.grNumber || "",
      studentListName(student),
    ]);
    const csv = [
      ["Seat Number", "Roll Number", "GR Number", "Student Name"],
      ...rows,
    ]
      .map((row) =>
        row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","),
      )
      .join("\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob([`\ufeff${csv}`], { type: "text/csv;charset=utf-8" }),
    );
    link.download = `${selectedTerm?.labelEn || "exam"}-${selectedClass?.name || "class"}-seat-numbers.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  };

  if (loading) return <PageLoader />;

  const selectedClass = classes.find((item) => item.id === classId);
  const selectedTerm = terms.find((item) => item.key === termKey);
  const examLabel = selectedTerm
    ? locale === "gu"
      ? selectedTerm.labelGu || selectedTerm.labelEn
      : selectedTerm.labelEn || selectedTerm.labelGu
    : "";
  const schoolName = (letterhead?.name || "").trim();
  const schoolLine = [
    letterhead?.address,
    letterhead?.city,
    letterhead?.taluka,
    letterhead?.district,
    letterhead?.pincode,
  ]
    .map((part) => (part || "").trim())
    .filter(Boolean)
    .join(", ");
  const schoolMeta = [
    letterhead?.phone ? `ફોન: ${letterhead.phone}` : "",
    letterhead?.udiseCode || letterhead?.code
      ? `ડાયસ: ${letterhead.udiseCode || letterhead.code}`
      : "",
  ]
    .map((part) => part.trim())
    .filter(Boolean)
    .join("   ·   ");
  const isBoardClass =
    selectedClass?.standard === "10" || selectedClass?.standard === "12";
  const boardEntryHref = teacher
    ? `/teacher/board-records?view=entry&std=${selectedClass?.standard || "10"}&classId=${classId}`
    : `/students/board-records?view=entry&std=${selectedClass?.standard || "10"}&classId=${classId}`;

  return (
    <PageShell
      title={t("examSeats.title")}
      subtitle={
        teacher
          ? t("examSeats.teacherSubtitle")
          : t("examSeats.adminSubtitle")
      }
      icon={<Armchair className="h-5 w-5" />}
      breadcrumbs={[
        {
          label: t("nav.dashboard"),
          href: teacher ? "/teacher" : "/dashboard",
        },
        { label: t("examSeats.title") },
      ]}
      actions={
        <div className="grid w-full grid-cols-2 gap-2 lg:flex lg:w-auto lg:flex-wrap">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!students.length}
            onClick={() => setDeskPreviewOpen(true)}
            className="w-full lg:w-auto"
          >
            <Grid2x2 className="h-3.5 w-3.5" />
            બેઠક નકશો
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!students.length}
            onClick={() => {
              document.body.classList.add("printing-exam-seats");
              window.print();
            }}
            className="w-full lg:w-auto"
          >
            <Printer className="h-3.5 w-3.5" />
            {t("examSeats.print")}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!students.length}
            onClick={exportCsv}
            className="w-full lg:w-auto"
          >
            <Download className="h-3.5 w-3.5" />
            {t("examSeats.export")}
          </Button>
          {isPublished ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!assignedCount || publishing || saving}
              onClick={() => void setPublishState(false)}
              className="w-full lg:w-auto"
            >
              {publishing ? <Spinner size="sm" /> : <EyeOff className="h-3.5 w-3.5" />}
              {t("examSeats.unpublish")}
            </Button>
          ) : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!assignedCount || publishing || saving}
              onClick={() => void setPublishState(true)}
              className="w-full lg:w-auto"
            >
              {publishing ? <Spinner size="sm" /> : <Eye className="h-3.5 w-3.5" />}
              {t("examSeats.publish")}
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            disabled={!students.length || saving || publishing || issueIds.size > 0}
            onClick={() => void save()}
            className="col-span-2 w-full lg:w-auto"
          >
            {saving ? <Spinner size="sm" /> : <Save className="h-3.5 w-3.5" />}
            {t("common.save")}
          </Button>
        </div>
      }
    >
      <div className="space-y-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        {/* Royal Navy Command Hero */}
        <section
          className="relative overflow-hidden rounded-2xl border border-[#0f294a]/20 p-4 sm:p-5 text-slate-50 shadow-lg"
          style={{
            background:
              "radial-gradient(ellipse 65% 90% at 100% 0%, rgb(20 184 166 / 0.24), transparent 55%), radial-gradient(ellipse 55% 75% at 0% 100%, rgb(245 158 11 / 0.14), transparent 55%), linear-gradient(135deg, #08172b 0%, #0f294a 58%, #0d4a5a 100%)",
          }}
        >
          <div className="grid gap-4 lg:grid-cols-12 items-center">
            <div className="lg:col-span-7 space-y-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-300">
                <Armchair className="h-3.5 w-3.5" />
                {selectedClass
                  ? `${selectedClass.name} · ${selectedClass.academicYear}`
                  : "શાળા પરીક્ષા બેઠક નંબર વ્યવસ્થાપન"}
              </span>
              <h2 className="text-lg sm:text-xl font-black tracking-tight text-white">
                {selectedTerm ? `${examLabel} — બેઠક નંબર` : t("examSeats.assignTitle")}
              </h2>
              <p className="text-xs text-slate-300 leading-relaxed max-w-2xl">
                દરેક વર્ગ અને પરીક્ષા માટે અનન્ય બેઠક નંબર બનાવો, A4 પત્રક પ્રિન્ટ કરો, વર્ગખંડ નકશો જુઓ અને વિદ્યાર્થીઓને જાહેર (Publish) કરો.
              </p>
              {selectedTerm && (
                <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] font-bold">
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 border",
                      isPublished
                        ? "border-emerald-400/40 bg-emerald-500/20 text-emerald-200"
                        : "border-amber-400/40 bg-amber-500/20 text-amber-200",
                    )}
                  >
                    <CheckCircle2 className="h-3 w-3" />
                    {isPublished ? "વિદ્યાર્થીઓને જાહેર (Published)" : "ડ્રાફ્ટ મોડ (Unpublished)"}
                  </span>
                  {selectedTerm.examDate && (
                    <span className="rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-sky-100">
                      તારીખ: {formatSheetDate(selectedTerm.examDate)}
                    </span>
                  )}
                </div>
              )}
            </div>

            <div className="lg:col-span-5 grid grid-cols-2 gap-2.5 tabular-nums">
              <div className="rounded-xl border border-white/15 bg-white/10 p-3 backdrop-blur-xs">
                <span className="block text-[10px] font-bold text-slate-300">
                  સોંપેલ બેઠકો
                </span>
                <strong className="mt-0.5 block text-lg font-black text-white">
                  {students.length ? `${assignedDraftCount} / ${students.length}` : "—"}
                </strong>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-sky-400 to-emerald-400 transition-all"
                    style={{ width: `${coveragePct}%` }}
                  />
                </div>
              </div>
              <div className="rounded-xl border border-white/15 bg-white/10 p-3 backdrop-blur-xs">
                <span className="block text-[10px] font-bold text-slate-300">
                  નંબર રેન્જ (Range)
                </span>
                <strong className="mt-0.5 block truncate font-mono text-sm sm:text-base font-black text-amber-300">
                  {seatRangeText}
                </strong>
                <span className="mt-1 block text-[10px] text-sky-200">
                  {issueIds.size > 0
                    ? `${issueIds.size} ભૂલ સુધારો`
                    : hasUnsavedChanges
                      ? `${changedIds.size} બદલાવ સેવ બાકી`
                      : "બધા નંબર અનન્ય છે"}
                </span>
              </div>
            </div>
          </div>
        </section>

        <SeatNumbersGuide teacher={teacher} highlight="exam" />

        {/* Class & Exam Selector Panel */}
        <section className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm sm:p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-black text-slate-900">
                {t("examSeats.assignTitle")}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {t("examSeats.assignHint")}
              </p>
            </div>
            {!teacher && (
              <Link
                href="/exams"
                className="text-xs font-bold text-teal-700 hover:underline"
              >
                પરીક્ષાઓ મેનેજ કરો →
              </Link>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select
              label={t("examSeats.selectClass")}
              value={classId}
              onChange={(event) => setClassId(event.target.value)}
              options={classes.map((item) => ({
                value: item.id,
                label: `${item.name} · ${item.academicYear} · ${item._count.students} ${t("examSeats.students")}`,
              }))}
              emptyLabel={t("examSeats.chooseClass")}
            />
            <Select
              label={t("examSeats.selectExam")}
              value={termKey}
              onChange={(event) => setTermKey(event.target.value)}
              options={terms.map((term) => ({
                value: term.key,
                label:
                  locale === "gu"
                    ? term.labelGu || term.labelEn
                    : term.labelEn || term.labelGu,
              }))}
              emptyLabel={
                classId && !terms.length
                  ? t("examSeats.noExamsConfigured")
                  : t("examSeats.chooseExam")
              }
            />
          </div>

          {/* Quick Exam Term Switcher Chips */}
          {terms.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-[11px] font-extrabold text-slate-500 mr-1">
                પરીક્ષા પસંદ:
              </span>
              {terms.map((term) => {
                const active = term.key === termKey;
                return (
                  <button
                    key={term.key}
                    type="button"
                    onClick={() => setTermKey(term.key)}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold transition",
                      active
                        ? "border-transparent bg-gradient-to-r from-[#0f294a] to-[#0d7377] text-white shadow-xs"
                        : "border-slate-200 bg-slate-50 text-slate-700 hover:border-teal-300 hover:bg-teal-50",
                    )}
                  >
                    <span
                      className={cn(
                        "h-2 w-2 rounded-full",
                        term.published ? "bg-emerald-400" : "bg-amber-400",
                      )}
                    />
                    {locale === "gu"
                      ? term.labelGu || term.labelEn
                      : term.labelEn || term.labelGu}
                  </button>
                );
              })}
            </div>
          )}

          {classId && !terms.length && !rowsLoading ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900">
              <span>{t("examSeats.noExamsHint")}</span>
              {!teacher && (
                <Link href="/exams">
                  <Button type="button" size="sm" variant="outline">
                    પરીક્ષા ઉમેરો (/exams)
                  </Button>
                </Link>
              )}
            </div>
          ) : null}

          {isBoardClass && classId ? (
            <div className="flex flex-col gap-2 rounded-xl border border-violet-200 bg-violet-50/80 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
              <p className="flex items-start gap-2 text-xs text-violet-900">
                <GraduationCap className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{t("examSeats.boardClassNote")}</span>
              </p>
              <Link href={boardEntryHref} className="shrink-0">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-full border-violet-300 bg-white sm:w-auto"
                >
                  {t("examSeats.openBoardSeats")}
                </Button>
              </Link>
            </div>
          ) : null}
        </section>

        {/* Smart Generator & Tools Studio */}
        {students.length > 0 && (
          <section className="rounded-2xl border border-teal-200/80 bg-gradient-to-br from-teal-50/70 via-white to-sky-50/60 p-3.5 shadow-xs sm:p-4 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#0f294a] text-amber-300">
                  <Sparkles className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <h2 className="text-sm font-black text-slate-900 sm:text-base">
                    {t("examSeats.generatorTitle")}
                  </h2>
                  <p className="mt-0.5 text-xs leading-snug text-slate-600">
                    {t("examSeats.generatorDesc")}
                  </p>
                  <p className="mt-1 text-xs font-bold text-teal-800">
                    {seatSeries && seatSeries.priorStudents > 0
                      ? t("examSeats.seriesContinue", {
                          prior: seatSeries.priorStudents,
                          seat: formatExamSeat(
                            seatSeries.offset + 1,
                            seatSeries.section,
                          ),
                        })
                      : t("examSeats.seriesFirst", {
                          section: seatSeries?.section || "A",
                        })}
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                onClick={autoGenerate}
                className="bg-[#0d7377] hover:bg-[#0f5c60] text-white"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {t("examSeats.generate")}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setGeneratorOpen(true)}
                className="border-indigo-200 bg-white text-indigo-900 hover:bg-indigo-50"
              >
                <Wand2 className="h-3.5 w-3.5 text-indigo-600" />
                કસ્ટમ સિરીઝ / પ્રિફિક્સ
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setDeskPreviewOpen(true)}
                className="border-sky-200 bg-white text-sky-900 hover:bg-sky-50"
              >
                <Grid2x2 className="h-3.5 w-3.5 text-sky-600" />
                વર્ગખંડ નકશો જુઓ
              </Button>
              {hasUnsavedChanges && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={resetToSaved}
                  className="border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  બદલાવ રીસેટ
                </Button>
              )}
              {assignedDraftCount > 0 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={clearAllSeats}
                  className="text-rose-700 hover:bg-rose-50 ml-auto"
                >
                  <Eraser className="h-3.5 w-3.5" />
                  બધા ખાલી કરો
                </Button>
              )}
            </div>
          </section>
        )}

        {duplicateIds.size > 0 && (
          <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-xs sm:text-sm font-bold text-red-700">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{t("examSeats.duplicateError")}</span>
          </div>
        )}

        {invalidIds.size > 0 && (
          <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs sm:text-sm font-bold text-rose-700">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>
              બેઠક નંબરમાં ફક્ત A-Z, 0-9, -, /, _ જ વાપરી શકાય (શરૂઆત અક્ષર કે અંકથી જ હોવી જોઈએ).
            </span>
          </div>
        )}

        {!classId || !termKey ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-4 py-12 text-center text-sm text-slate-500 sm:py-16">
            <Armchair className="mx-auto mb-3 h-11 w-11 text-slate-300" />
            <p className="mx-auto max-w-sm break-words">
              {t("examSeats.chooseHint")}
            </p>
          </div>
        ) : rowsLoading ? (
          <PageLoader card />
        ) : !students.length ? (
          <div className="rounded-2xl border border-slate-200 bg-white px-4 py-12 text-center text-sm text-slate-500 sm:py-16">
            <Users className="mx-auto mb-3 h-10 w-10 text-slate-300" />
            <p className="break-words">{t("examSeats.noStudents")}</p>
          </div>
        ) : (
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            {/* Table Toolbar */}
            <div className="flex flex-col gap-3 border-b bg-slate-50/80 px-3 py-3 sm:px-4">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="text-sm font-black text-slate-800 tabular-nums">
                    {assignedDraftCount} / {students.length} {t("examSeats.assigned")}
                  </p>
                  <p
                    className={cn(
                      "mt-0.5 text-xs font-semibold",
                      isPublished ? "text-emerald-700" : "text-amber-700",
                    )}
                  >
                    {isPublished
                      ? t("examSeats.publishedHint")
                      : t("examSeats.draftHint")}
                  </p>
                </div>
                <div className="flex h-10 w-full min-w-0 items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 sm:max-w-xs sm:w-auto">
                  <Search className="h-4 w-4 shrink-0 text-slate-400" />
                  <input
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder={t("examSeats.search")}
                    className="min-w-0 flex-1 bg-transparent text-sm outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: "all" as const, label: `બધા (${students.length})` },
                    {
                      id: "assigned" as const,
                      label: `સોંપેલ (${assignedDraftCount})`,
                    },
                    {
                      id: "missing" as const,
                      label: `બાકી (${missingDraftCount})`,
                    },
                    ...(issueIds.size > 0
                      ? [
                          {
                            id: "issues" as const,
                            label: `ભૂલ (${issueIds.size})`,
                          },
                        ]
                      : []),
                  ] as const
                ).map((pill) => (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setSeatFilter(pill.id)}
                    className={cn(
                      "rounded-full border px-3 py-1 text-[11px] font-bold transition",
                      seatFilter === pill.id
                        ? "border-transparent bg-[#0f294a] text-white"
                        : "border-slate-200 bg-white text-slate-600 hover:border-teal-300",
                    )}
                  >
                    {pill.label}
                  </button>
                ))}
              </div>
            </div>

            {!filtered.length ? (
              <div className="px-4 py-10 text-center text-sm text-slate-500">
                {t("common.noData")}
              </div>
            ) : (
              <>
                <div className="hidden overflow-x-auto lg:block">
                  <table className="w-full min-w-[680px] text-sm">
                    <thead className="bg-slate-100 text-left text-xs font-extrabold text-slate-600 uppercase">
                      <tr>
                        <th className="w-14 px-4 py-3">#</th>
                        <th className="px-4 py-3">{t("common.name")}</th>
                        <th className="px-4 py-3">{t("fields.grNumber")}</th>
                        <th className="px-4 py-3">{t("fields.roll")}</th>
                        <th className="min-w-[14rem] px-4 py-3">
                          {t("examSeats.seatNumber")}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filtered.map((student, index) => {
                        const isIssue = issueIds.has(student.id);
                        const isChanged = changedIds.has(student.id);
                        return (
                          <tr
                            key={student.id}
                            className={cn(
                              "transition hover:bg-slate-50/80",
                              isIssue && "bg-rose-50/60",
                            )}
                          >
                            <td className="px-4 py-3 font-mono text-xs text-slate-400">
                              {index + 1}
                            </td>
                            <td className="max-w-[18rem] break-words px-4 py-3 font-bold text-slate-900">
                              <div className="flex items-center gap-2">
                                <span>{studentListName(student)}</span>
                                {isChanged && (
                                  <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-800">
                                    ફેરફાર
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-slate-700">
                              {student.grNumber || "—"}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-bold text-slate-800">
                              {student.rollNumber || "—"}
                            </td>
                            <td className="px-4 py-2">
                              <input
                                value={drafts[student.id] || ""}
                                maxLength={40}
                                onChange={(event) =>
                                  setDrafts((current) => ({
                                    ...current,
                                    [student.id]: event.target.value.toUpperCase(),
                                  }))
                                }
                                placeholder={t("examSeats.seatPlaceholder")}
                                className={cn(
                                  "h-10 w-full min-w-0 rounded-xl border px-3 font-mono text-sm font-black uppercase outline-none focus:ring-2",
                                  isIssue
                                    ? "border-red-400 bg-red-50 text-red-900 focus:ring-red-200"
                                    : isChanged
                                      ? "border-amber-400 bg-amber-50/50 text-slate-900 focus:ring-amber-200"
                                      : "border-slate-300 focus:border-teal-600 focus:ring-teal-100",
                                )}
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="divide-y divide-slate-100 lg:hidden">
                  {filtered.map((student, index) => {
                    const fullName = studentListName(student);
                    const isIssue = issueIds.has(student.id);
                    const isChanged = changedIds.has(student.id);
                    return (
                      <article
                        key={student.id}
                        className={cn(
                          "space-y-2.5 p-3 sm:p-3.5",
                          isIssue && "bg-rose-50/50",
                        )}
                      >
                        <div className="flex min-w-0 items-start gap-2.5">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0f294a] text-xs font-black text-amber-300">
                            {index + 1}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="break-words text-sm font-bold leading-snug text-slate-900">
                                {fullName}
                              </p>
                              {isChanged && (
                                <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-800">
                                  ફેરફાર
                                </span>
                              )}
                            </div>
                            <div className="mt-1 grid grid-cols-2 gap-1.5 text-xs text-slate-500">
                              <span className="min-w-0 truncate">
                                {t("fields.grNumber")}:{" "}
                                <span className="font-mono font-bold text-slate-700">
                                  {student.grNumber || "—"}
                                </span>
                              </span>
                              <span className="min-w-0 truncate">
                                {t("fields.roll")}:{" "}
                                <span className="font-mono font-bold text-slate-700">
                                  {student.rollNumber || "—"}
                                </span>
                              </span>
                            </div>
                          </div>
                        </div>
                        <label className="block">
                          <span className="mb-1 block text-xs font-bold text-slate-600">
                            {t("examSeats.seatNumber")}
                          </span>
                          <input
                            value={drafts[student.id] || ""}
                            maxLength={40}
                            onChange={(event) =>
                              setDrafts((current) => ({
                                ...current,
                                [student.id]: event.target.value.toUpperCase(),
                              }))
                            }
                            placeholder={t("examSeats.seatPlaceholder")}
                            className={cn(
                              "h-11 w-full rounded-xl border px-3 font-mono text-base font-black uppercase outline-none focus:ring-2",
                              isIssue
                                ? "border-red-400 bg-red-50 text-red-900 focus:ring-red-200"
                                : isChanged
                                  ? "border-amber-400 bg-amber-50/50 text-slate-900 focus:ring-amber-200"
                                  : "border-slate-300 focus:border-teal-600 focus:ring-teal-100",
                            )}
                          />
                        </label>
                      </article>
                    );
                  })}
                </div>
              </>
            )}
          </section>
        )}

        {/* Sticky Unsaved Changes Dock */}
        {hasUnsavedChanges && students.length > 0 && (
          <div className="sticky bottom-2 z-30 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sky-400/30 bg-[#08172b]/95 px-4 py-3 text-white shadow-xl backdrop-blur-md">
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-extrabold">
                {changedIds.size} વિદ્યાર્થીઓના બેઠક નંબરમાં ફેરફાર થયો છે
              </p>
              <p className="text-[11px] text-slate-300">
                {issueIds.size > 0
                  ? "પહેલાં લાલ બોક્સની ભૂલ સુધારો."
                  : "ડેટાબેઝમાં કાયમી સેવ કરવા 'સાચવો' દબાવો."}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="!bg-white/10 !text-white !border-white/25 hover:!bg-white/20"
                onClick={resetToSaved}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                રદ કરો
              </Button>
              <Button
                type="button"
                size="sm"
                className="!bg-teal-500 hover:!bg-teal-400 !text-white font-bold"
                disabled={saving || issueIds.size > 0}
                onClick={() => void save()}
              >
                {saving ? <Spinner size="sm" /> : <Save className="h-3.5 w-3.5" />}
                {t("common.save")}
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Custom Seat Generator Modal */}
      <CustomSeatGeneratorModal
        isOpen={generatorOpen}
        onClose={() => setGeneratorOpen(false)}
        students={students}
        existingDrafts={drafts}
        defaultSection={selectedClass?.section || seatSeries?.section || "A"}
        onApplyDrafts={(next, description) => {
          setDrafts(next);
          toast.push({
            title: description,
            description: "કાયમી સેવ કરવા માટે 'સાચવો' બટન દબાવો.",
            variant: "info",
            duration: 2400,
          });
        }}
      />

      {/* Classroom Desk Grid Preview Modal */}
      <ClassroomDeskPreviewModal
        isOpen={deskPreviewOpen}
        onClose={() => setDeskPreviewOpen(false)}
        classNameTitle={selectedClass?.name || "Class"}
        examLabel={examLabel}
        students={students}
        drafts={drafts}
        onPrintSheet={() => {
          setDeskPreviewOpen(false);
          window.setTimeout(() => {
            document.body.classList.add("printing-exam-seats");
            window.print();
          }, 150);
        }}
      />

      {printRoot && students.length
        ? createPortal(
            <div className="exam-seat-print" aria-hidden>
              <div className="exam-seat-sheet">
                <table className="exam-seat-table">
                  <colgroup>
                    <col className="exam-seat-col-sr" />
                    <col className="exam-seat-col-roll" />
                    <col className="exam-seat-col-gr" />
                    <col className="exam-seat-col-name" />
                    <col className="exam-seat-col-seat" />
                    <col className="exam-seat-col-order" />
                    <col className="exam-seat-col-remarks" />
                  </colgroup>
                  <thead>
                    <tr>
                      <th className="exam-seat-banner" colSpan={7}>
                        {schoolName ? <p className="exam-seat-school">{schoolName}</p> : null}
                        {schoolLine ? (
                          <p className="exam-seat-school-line">{schoolLine}</p>
                        ) : null}
                        {schoolMeta ? (
                          <p className="exam-seat-school-meta">{schoolMeta}</p>
                        ) : null}
                        <hr className="exam-seat-rule" />
                        <p className="exam-seat-doc-title">{t("examSeats.printTitle")}</p>
                        <div className="exam-seat-meta">
                          <span>
                            {t("examSeats.printClass")}: {selectedClass?.name || "—"}
                          </span>
                          <span>
                            {t("examSeats.printExam")}: {examLabel || "—"}
                          </span>
                          <span>
                            {t("examSeats.printYear")}:{" "}
                            {selectedClass?.academicYear || "—"}
                          </span>
                          {formatSheetDate(selectedTerm?.examDate) ? (
                            <span>
                              {t("examSeats.printDate")}:{" "}
                              {formatSheetDate(selectedTerm?.examDate)}
                            </span>
                          ) : null}
                          <span>
                            {t("examSeats.printTotal")}: {students.length}
                          </span>
                        </div>
                      </th>
                    </tr>
                    <tr>
                      <th className="exam-seat-col exam-seat-col-sr">
                        {t("examSeats.printSr")}
                      </th>
                      <th className="exam-seat-col exam-seat-col-roll">
                        {t("examSeats.printRoll")}
                      </th>
                      <th className="exam-seat-col exam-seat-col-gr">
                        {t("examSeats.printGr")}
                      </th>
                      <th className="exam-seat-col exam-seat-col-name">
                        {t("examSeats.printName")}
                      </th>
                      <th className="exam-seat-col exam-seat-col-seat">
                        {t("examSeats.printSeat")}
                      </th>
                      <th className="exam-seat-col exam-seat-col-order">
                        <span className="exam-seat-order-label">
                          {t("examSeats.printOrder")}
                        </span>
                      </th>
                      <th className="exam-seat-col exam-seat-col-remarks">
                        {t("examSeats.printRemarks")}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {students.map((student, index) => (
                      <tr key={student.id}>
                        <td className="exam-seat-sr">{index + 1}</td>
                        <td className="exam-seat-roll">{student.rollNumber || "—"}</td>
                        <td className="exam-seat-gr">{student.grNumber || "—"}</td>
                        <td className="exam-seat-name">{studentListName(student)}</td>
                        <td className="exam-seat-seat">
                          {(drafts[student.id] || "").trim() || "—"}
                        </td>
                        <td className="exam-seat-order">&nbsp;</td>
                        <td className="exam-seat-remarks">&nbsp;</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="exam-seat-signs">
                  <div className="exam-seat-sign">
                    <div className="exam-seat-sign-line" />
                    <p>{t("examSeats.printTeacher")}</p>
                  </div>
                  <div className="exam-seat-sign">
                    <div className="exam-seat-sign-line" />
                    <p>{t("examSeats.printPrincipal")}</p>
                  </div>
                </div>
              </div>
            </div>,
            printRoot,
          )
        : null}
    </PageShell>
  );
}
