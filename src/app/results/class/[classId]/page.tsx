"use client";

import { PageLoader } from "@/components/ui/loader";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ArrowLeft, Award, Printer, Send, Users, CheckCircle2, Clock, AlertCircle, FileSpreadsheet, Search, X } from "lucide-react";
import { useT } from "@/i18n/locale-provider";
import { useConfirm } from "@/hooks/use-confirm";
import { ExamTermDashboard, type TermStat } from "@/components/results/exam-term-dashboard";
import type { ExamTermKey } from "@/lib/results/exam-terms";
import { TablePagination } from "@/components/ui/table-pagination";
import { PAGE_SIZE, paginateSlice } from "@/lib/pagination";
import { useSchoolFeatures } from "@/components/school/use-school-features";
import { shouldUsePrimaryExamReport } from "@/lib/results/songadh-exam-report";
import { ReleaseResultLinkButton } from "@/components/results/release-result-link-button";
import { compareRollNumbers } from "@/lib/attendance";
import { studentFullNameGu } from "@/lib/student-names";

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
  nameGu?: string | null;
  rollNumber?: string | null;
  marksStatus: "pending" | "partial" | "complete";
  marksFilled: number;
  totalSubjects: number;
  totalMarks?: number | null;
  percentage?: number | null;
  grade?: string | null;
  rank?: number | null;
  result?: string | null;
};

function StatusIcon({ status }: { status: StudentRow["marksStatus"] }) {
  if (status === "complete") return <CheckCircle2 className="h-5 w-5 text-emerald-600" />;
  if (status === "partial") return <Clock className="h-5 w-5 text-amber-500" />;
  return <AlertCircle className="h-5 w-5 text-slate-400" />;
}

export default function ResultsClassPage() {
  const t = useT();
  const { confirm, ConfirmDialog } = useConfirm();
  const { letterhead } = useSchoolFeatures();
  const params = useParams();
  const classId = params.classId as string;
  const [data, setData] = useState<{
    class: { id: string; name: string; standard: string; section: string; academicYear: string; studentCount: number };
    exam: { id: string; isPublished: boolean } | null;
    students: StudentRow[];
    stats: { total: number; complete: number; partial: number; pending: number; published: boolean };
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [publishing, setPublishing] = useState(false);
  const [unpublishing, setUnpublishing] = useState(false);
  const [termStats, setTermStats] = useState<TermStat[]>([]);
  const [midExamCount, setMidExamCount] = useState<1 | 2 | 3>(2);
  const [busyTerm, setBusyTerm] = useState<ExamTermKey | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"" | StudentRow["marksStatus"]>("");
  const [page, setPage] = useState(1);

  const load = () => {
    setLoading(true);
    fetch(`/api/results/class-overview?classId=${classId}`)
      .then((r) => r.json())
      .then(setData)
      .finally(() => setLoading(false));

    fetch(`/api/results/term-marks?classId=${classId}`)
      .then((r) => r.json())
      .then((d) => {
        if (d.termStats) setTermStats(d.termStats);
        if (d.termMeta) setMidExamCount(d.termMeta.midExamCount);
      })
      .catch(() => {});

    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((d) => setIsAdmin(["school_admin", "clerk"].includes(d.user?.role)))
      .catch(() => {});
  };

  useEffect(() => {
    fetch("/api/results/class-overview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "ensure_session", classId }),
    })
      .then(() => load())
      .catch(() => load());
  }, [classId]);

  const publish = async () => {
    if (!data?.exam?.id) return;
    await confirm({
      title: t("common.confirm"),
      message: t("results.publishConfirm"),
      confirmLabel: t("common.confirm"),
      variant: "warning",
      onConfirm: async () => {
        setPublishing(true);
        const res = await fetch("/api/results", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "publish", examId: data.exam!.id }),
        });
        const payload = await res.json();
        setPublishing(false);
        if (!res.ok) {
          alert(payload.error || t("results.publishFailed"));
          return;
        }
        alert(t("results.publishedMsg"));
        load();
      },
    });
  };

  const unpublish = async () => {
    if (!data?.exam?.id) return;
    await confirm({
      title: t("common.confirm"),
      message: t("results.unpublishConfirm"),
      confirmLabel: t("common.confirm"),
      variant: "warning",
      onConfirm: async () => {
        setUnpublishing(true);
        await fetch("/api/results", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "unpublish", examId: data.exam!.id }),
        });
        setUnpublishing(false);
        load();
      },
    });
  };

  const publishTerm = async (term: ExamTermKey) => {
    if (!data?.exam?.id) return;
    await confirm({
      title: t("common.confirm"),
      message: t("examTerms.publishConfirm", { term: t(`examTerms.${term}`) }),
      confirmLabel: t("common.confirm"),
      variant: "warning",
      onConfirm: async () => {
        setBusyTerm(term);
        await fetch("/api/results/term-marks", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "publish_term", examId: data.exam!.id, classId, term }),
        });
        setBusyTerm(null);
        load();
      },
    });
  };

  /** Juni alag Computer pariksha aa class na exam mathi kadho */
  const removeTerm = async (ts: TermStat) => {
    if (!data?.exam?.id) return;
    await confirm({
      title: "કોમ્પ્યુટર પરીક્ષા કાઢો?",
      message: `"${ts.labelGu || ts.labelEn}" આ વર્ગની પરીક્ષા યાદીમાંથી નીકળી જશે. એમાં નાખેલા ગુણ ડેટામાં સુરક્ષિત રહેશે (ડિલીટ થશે નહીં), ફક્ત પરીક્ષા હવે દેખાશે નહીં. કોમ્પ્યુટર વિષય મુખ્ય પરીક્ષાઓમાં ચાલુ રહેશે.`,
      confirmLabel: "કાઢો",
      variant: "destructive",
      onConfirm: async () => {
        setBusyTerm(ts.key);
        try {
          const res = await fetch("/api/exams", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "remove_term",
              examId: data.exam!.id,
              termKey: ts.key,
            }),
          });
          const payload = await res.json().catch(() => ({}));
          if (!res.ok) {
            alert(payload.error || "પરીક્ષા કાઢી શકાઈ નહીં");
            return;
          }
        } finally {
          setBusyTerm(null);
        }
        load();
      },
    });
  };

  const unpublishTerm = async (term: ExamTermKey) => {
    if (!data?.exam?.id) return;
    setBusyTerm(term);
    await fetch("/api/results/term-marks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "unpublish_term", examId: data.exam!.id, classId, term }),
    });
    setBusyTerm(null);
    load();
  };

  const students = useMemo(() => {
    const list = data?.students ?? [];
    return [...list].sort(
      (a, b) =>
        compareRollNumbers(a.rollNumber, b.rollNumber) ||
        a.surname.localeCompare(b.surname) ||
        a.firstName.localeCompare(b.firstName),
    );
  }, [data?.students]);

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((st) => {
      if (status && st.marksStatus !== status) return false;
      if (!q) return true;
      const gu = (st.nameGu || studentFullNameGu(st)).toLowerCase();
      return (
        st.firstName.toLowerCase().includes(q) ||
        st.surname.toLowerCase().includes(q) ||
        gu.includes(q) ||
        (st.rollNumber || "").toLowerCase().includes(q)
      );
    });
  }, [students, search, status]);

  useEffect(() => {
    setPage(1);
  }, [search, status]);

  const pagedStudents = useMemo(
    () => paginateSlice(filteredStudents, page, PAGE_SIZE),
    [filteredStudents, page],
  );

  if (loading) {
    return <PageLoader />;
  }

  if (!data?.class) {
    return <div className="p-8 text-center text-slate-500">{t("results.classNotFound")}</div>;
  }

  const { class: cls, exam, stats } = data;

  const showExamReport = shouldUsePrimaryExamReport(
    letterhead?.code,
    letterhead?.udiseCode,
    cls.standard,
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-4">
          <Link href="/results"><Button variant="outline" size="sm"><ArrowLeft className="h-4 w-4" /></Button></Link>
          <div>
            <h1 className="text-2xl font-bold">{cls.name}</h1>
            <p className="text-slate-500">
              {t("results.classLabel", { standard: cls.standard })} • {t("results.sectionLabel", { section: cls.section })} • {cls.academicYear}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {exam && (
            <>
              <Link href={`/results/entry?examId=${exam.id}`}>
                <Button variant="outline" size="sm"><FileSpreadsheet className="h-4 w-4" /> {t("results.bulkEntry")}</Button>
              </Link>
              <Link href={`/results/marks-sheet?classId=${classId}`}>
                <Button variant="outline" size="sm"><FileSpreadsheet className="h-4 w-4" /> {t("results.marksSheet")}</Button>
              </Link>
              <Link href={`/results/gun-patrak?classId=${classId}`}>
                <Button variant="outline" size="sm">
                  <Printer className="h-4 w-4" />
                  {t("results.gunPatrakTitle")}
                </Button>
              </Link>
              <Link href={`/results/print?examId=${exam.id}&classId=${classId}&mode=all`}>
                <Button size="sm" className="bg-pink-600 hover:bg-pink-700">
                  <Printer className="h-4 w-4" />
                  {showExamReport ? "પ્રગતિપત્રક" : t("results.printAllCount", { count: students.length })}
                </Button>
              </Link>
              {showExamReport && (
                <Link href={`/results/exam-report/print?examId=${exam.id}&classId=${classId}&mode=all`}>
                  <Button size="sm" variant="outline" className="border-emerald-600 text-emerald-800 hover:bg-emerald-50">
                    <FileSpreadsheet className="h-4 w-4" />
                    પરીક્ષા અહેવાલ (બધા)
                  </Button>
                </Link>
              )}
              <ReleaseResultLinkButton
                examId={exam.id}
                classId={classId}
                standard={cls.standard}
                terms={termStats.map((t) => ({
                  key: t.key,
                  labelGu: t.labelGu,
                  labelEn: t.labelEn,
                }))}
              />
            </>
          )}
          {exam && !stats.published && (
            <Button size="sm" variant="outline" onClick={publish} disabled={publishing}>
              <Send className="h-4 w-4" /> {t("results.publish")}
            </Button>
          )}
          {exam && stats.published && (
            <Button size="sm" variant="outline" onClick={unpublish} disabled={unpublishing}>
              {t("results.unpublish")}
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Card><CardContent className="p-4"><p className="text-xs text-slate-500">{t("results.students")}</p><p className="text-2xl font-bold">{stats.total}</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs text-emerald-600">{t("results.complete")}</p><p className="text-2xl font-bold text-emerald-700">{stats.complete}</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs text-amber-600">{t("results.partial")}</p><p className="text-2xl font-bold text-amber-700">{stats.partial}</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs text-slate-500">{t("results.pending")}</p><p className="text-2xl font-bold">{stats.pending}</p></CardContent></Card>
      </div>

      {exam && termStats.length > 0 && (
        <ExamTermDashboard
          classId={classId}
          examId={exam.id}
          standard={cls.standard}
          termStats={termStats}
          midExamCount={midExamCount}
          isAdmin={isAdmin}
          onPublish={publishTerm}
          onUnpublish={unpublishTerm}
          onRemoveTerm={removeTerm}
          busyTerm={busyTerm}
        />
      )}

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <Users className="h-5 w-5" />
            {t("results.studentList")}
          </CardTitle>
          <p className="text-sm text-slate-500">{t("results.clickResultIcon")}</p>
        </CardHeader>
        <CardContent className="p-0">
          <div className="border-b bg-gradient-to-r from-slate-50 to-blue-50/60 px-4 pb-3 pt-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[220px] flex-1 sm:max-w-sm">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={`${t("results.student")} / ${t("results.roll")} શોધો…`}
                  className="h-10 w-full rounded-xl border border-slate-300 bg-white pl-9 pr-9 text-sm shadow-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch("")}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    aria-label="Clear search"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: "", label: t("common.all"), count: stats.total },
                    {
                      id: "complete",
                      label: t("results.statusComplete"),
                      count: stats.complete,
                    },
                    {
                      id: "partial",
                      label: t("results.partial"),
                      count: stats.partial,
                    },
                    {
                      id: "pending",
                      label: t("results.statusPending"),
                      count: stats.pending,
                    },
                  ] as const
                ).map((chip) => {
                  const active = status === chip.id;
                  return (
                    <button
                      key={chip.id || "all"}
                      type="button"
                      onClick={() => setStatus(chip.id as typeof status)}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-bold transition ${
                        active
                          ? "bg-[#16264a] text-white shadow"
                          : "border border-slate-200 bg-white text-slate-600 hover:border-blue-300 hover:text-blue-700"
                      }`}
                    >
                      {chip.label}
                      <span
                        className={`rounded-full px-1.5 py-px text-[10px] font-black tabular-nums ${
                          active
                            ? "bg-white/20 text-white"
                            : "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {chip.count ?? 0}
                      </span>
                    </button>
                  );
                })}
              </div>
              <span className="ml-auto hidden rounded-full bg-white px-2.5 py-1 text-[11px] font-bold text-slate-500 ring-1 ring-slate-200 lg:inline-block">
                {filteredStudents.length}/{students.length} દેખાય છે
              </span>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b text-left text-slate-500">
                  <th className="p-3 w-12">#</th>
                  <th className="p-3">{t("results.roll")}</th>
                  <th className="p-3">{t("results.student")}</th>
                  <th className="p-3">{t("results.marksStatus")}</th>
                  <th className="p-3 text-right">{t("results.total")}</th>
                  <th className="p-3 text-right">%</th>
                  <th className="p-3">{t("results.rank")}</th>
                  <th className="p-3 text-center min-w-[200px]">{t("results.actions")}</th>
                </tr>
              </thead>
              <tbody>
                {pagedStudents.map((st, i) => (
                  <tr key={st.id} className="border-b hover:bg-blue-50/40 transition-colors">
                    <td className="p-3 text-slate-400">{(page - 1) * PAGE_SIZE + i + 1}</td>
                    <td className="p-3 font-mono">{st.rollNumber || "—"}</td>
                    <td className="p-3 font-medium font-gujarati">
                      {st.nameGu || studentFullNameGu(st)}
                    </td>
                    <td className="p-3">
                      <div className="flex items-center gap-2">
                        <StatusIcon status={st.marksStatus} />
                        <span className="text-xs">
                          {st.marksStatus === "complete" && t("results.statusComplete")}
                          {st.marksStatus === "partial" && t("results.statusPartial", { filled: st.marksFilled, total: st.totalSubjects })}
                          {st.marksStatus === "pending" && t("results.statusPending")}
                        </span>
                      </div>
                    </td>
                    <td className="p-3 text-right font-semibold">{st.totalMarks != null ? st.totalMarks : "—"}</td>
                    <td className="p-3 text-right">{st.percentage != null ? `${st.percentage.toFixed(1)}%` : "—"}</td>
                    <td className="p-3">
                      {st.rank ? <span className="font-bold text-amber-600">#{st.rank}</span> : "—"}
                    </td>
                    <td className="p-3">
                      <div className="flex items-center justify-center gap-2 flex-wrap">
                        <Link href={`/results/student?classId=${classId}&studentId=${st.id}`}>
                          <Button
                            size="sm"
                            variant={st.marksStatus === "complete" ? "outline" : "default"}
                            className="gap-1 h-8 text-xs"
                            title={t("results.enterMarks")}
                          >
                            <Award className="h-3.5 w-3.5" />
                            {t("results.marks")}
                          </Button>
                        </Link>
                        {exam ? (
                          <Link href={`/results/print?examId=${exam.id}&classId=${classId}&studentId=${st.id}&mode=particular`}>
                            <Button
                              size="sm"
                              variant="outline"
                              className="gap-1 h-8 text-xs border-pink-300 text-pink-700 hover:bg-pink-50"
                              title={showExamReport ? "પ્રગતિપત્રક" : t("results.printParticular")}
                            >
                              <Printer className="h-3.5 w-3.5" />
                              {showExamReport ? "પ્રગતિપત્રક" : t("results.printParticular")}
                            </Button>
                          </Link>
                        ) : (
                          <Button size="sm" variant="outline" disabled className="gap-1 h-8 text-xs opacity-50">
                            <Printer className="h-3.5 w-3.5" />
                            {t("results.printParticular")}
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {filteredStudents.length === 0 && (
                  <tr><td colSpan={8} className="p-12 text-center text-slate-500">{t("results.noStudentsInClass")}</td></tr>
                )}
              </tbody>
            </table>
          </div>
          <TablePagination page={page} total={filteredStudents.length} onPageChange={setPage} />
        </CardContent>
      </Card>
      <ConfirmDialog />
    </div>
  );
}
