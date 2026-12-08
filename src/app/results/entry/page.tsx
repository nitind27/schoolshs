"use client";

import { useEffect, useMemo, useState, Suspense, Fragment } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DateField } from "@/components/ui/date-field";
import { Select } from "@/components/ui/select";
import { ArrowLeft, Save, Send, Printer, Trophy, Search, X } from "lucide-react";
import { SCHOOL_STANDARDS, FINANCIAL_YEARS, DEFAULT_ACADEMIC_YEAR } from "@/lib/constants";
import { ANNUAL_RESULT_SUBJECTS } from "@/lib/results/config";
import { useT } from "@/i18n/locale-provider";
import { compareRollNumbers } from "@/lib/attendance";
import { studentFullNameGu } from "@/lib/student-names";

type Subject = { id: string; name: string; maxMarks: number };
type Student = {
  id: string;
  rollNumber?: string | null;
  firstName: string;
  middleName?: string | null;
  surname: string;
  firstNameGu?: string | null;
  middleNameGu?: string | null;
  surnameGu?: string | null;
  fatherName?: string | null;
  fatherNameGu?: string | null;
  section?: string;
};
type MarkKey = string;

function ResultsEntryInner() {
  const t = useT();
  const params = useSearchParams();
  const examId = params.get("examId");
  const [exam, setExam] = useState<Record<string, unknown> | null>(null);
  const [students, setStudents] = useState<Student[]>([]);
  const [marks, setMarks] = useState<Record<MarkKey, number>>({});
  const [absent, setAbsent] = useState<Record<MarkKey, boolean>>({});
  const [achievement, setAchievement] = useState<Record<MarkKey, number>>({});
  const [grace, setGrace] = useState<Record<MarkKey, number>>({});
  const [meta, setMeta] = useState<Record<string, { passNumber?: string; attendancePresent?: number; attendanceTotal?: number }>>({});
  const [reportCards, setReportCards] = useState<Record<string, unknown>[]>([]);
  const [form, setForm] = useState({
    academicYear: DEFAULT_ACADEMIC_YEAR,
    standard: "10",
    section: "",
    reopeningDate: "",
  });
  /** Grid filter (display only — save hamesha badha students par j thay chhe) */
  const [studentQuery, setStudentQuery] = useState("");
  const [rowFilter, setRowFilter] = useState<
    "all" | "pending" | "complete" | "absent"
  >("all");

  useEffect(() => {
    if (!examId) return;
    fetch(`/api/results?examId=${examId}`)
      .then((r) => r.json())
      .then((d) => {
        setExam(d.exam);
        const list = (d.students || []) as Student[];
        setStudents(
          [...list].sort(
            (a, b) =>
              compareRollNumbers(a.rollNumber, b.rollNumber) ||
              a.surname.localeCompare(b.surname) ||
              a.firstName.localeCompare(b.firstName),
          ),
        );
        setReportCards(d.reportCards || []);
        if (d.exam?.reopeningDate) setForm((f) => ({ ...f, reopeningDate: d.exam.reopeningDate as string }));
        const m: Record<MarkKey, number> = {};
        const a: Record<MarkKey, number> = {};
        const g: Record<MarkKey, number> = {};
        const ab: Record<MarkKey, boolean> = {};
        for (const r of d.exam?.results || []) {
          const key = `${r.studentId}-${r.subjectId}`;
          m[key] = r.storedMarksObtained ?? r.marksObtained;
          a[key] = r.achievementMarks || 0;
          g[key] = r.graceMarks || 0;
          if (r.isAbsent) ab[key] = true;
        }
        setMarks(m);
        setAchievement(a);
        setGrace(g);
        setAbsent(ab);
        const metaMap: typeof meta = {};
        for (const rc of d.reportCards || []) {
          metaMap[rc.studentId as string] = {
            passNumber: rc.passNumber as string,
            attendancePresent: rc.attendancePresent as number,
            attendanceTotal: rc.attendanceTotal as number,
          };
        }
        setMeta(metaMap);
      });
  }, [examId]);

  const createSession = async () => {
    const res = await fetch("/api/results", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "create_session", ...form }),
    });
    const data = await res.json();
    if (res.ok) window.location.href = `/results/entry?examId=${data.id}`;
    else alert(data.error || "Failed");
  };

  const saveAll = async () => {
    if (!exam) return;
    const subjects = (exam.subjects as Subject[]) || [];
    const payload = [];
    for (const st of students) {
      for (const sub of subjects) {
        const key = `${st.id}-${sub.id}`;
        if (marks[key] !== undefined || achievement[key] || grace[key] || absent[key]) {
          payload.push({
            studentId: st.id,
            subjectId: sub.id,
            marksObtained: absent[key] ? 0 : marks[key] ?? 0,
            achievementMarks: absent[key] ? 0 : achievement[key] ?? 0,
            graceMarks: absent[key] ? 0 : grace[key] ?? 0,
            maxMarks: sub.maxMarks,
            isAbsent: Boolean(absent[key]),
          });
        }
      }
    }
    await fetch("/api/results", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "save_marks", examId: exam.id, marks: payload }),
    });
    await fetch("/api/results", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "save_meta",
        examId: exam.id,
        reopeningDate: form.reopeningDate,
        meta: students.map((st) => ({
          studentId: st.id,
          section: st.section,
          ...meta[st.id],
        })),
      }),
    });
    alert(t("results.marksSaved"));
    window.location.reload();
  };

  const publish = async () => {
    await saveAll();
    await fetch("/api/results", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "publish", examId: exam?.id }),
    });
    alert(t("results.publishedMsg"));
    window.location.reload();
  };

  if (!examId) {
    return (
      <div className="space-y-6 max-w-2xl">
        <Link href="/results"><Button variant="outline" size="sm"><ArrowLeft className="h-4 w-4" /></Button></Link>
        <Card>
          <CardHeader>
            <CardTitle>{t("results.createSession")}</CardTitle>
            <p className="text-sm text-slate-500">{t("results.formatNote")}</p>
          </CardHeader>
          <CardContent className="space-y-4">
            <Select
              value={form.academicYear}
              onChange={(e) => setForm({ ...form, academicYear: e.target.value })}
              options={FINANCIAL_YEARS.map((y) => ({ value: y, label: y }))}
              emptyLabel=""
            />
            <Select
              value={form.standard}
              onChange={(e) => setForm({ ...form, standard: e.target.value })}
              options={SCHOOL_STANDARDS.map((s) => ({ value: s, label: t("results.classLabel", { standard: s }) }))}
              emptyLabel=""
            />
            <Input placeholder={t("results.section")} value={form.section} onChange={(e) => setForm({ ...form, section: e.target.value })} />
            <DateField
              label={t("results.reopeningDate")}
              value={form.reopeningDate}
              onChange={(v) => setForm({ ...form, reopeningDate: v })}
              outputFormat="iso"
              showHint={false}
            />
            <div className="rounded-lg border bg-slate-50 p-3 text-sm">
              <p className="font-medium mb-2">{t("results.fixedSubjects")}</p>
              <ul className="grid grid-cols-2 gap-1 text-slate-600">
                {ANNUAL_RESULT_SUBJECTS.map((s) => (
                  <li key={s.nameEn}>{s.name} — {s.maxMarks}</li>
                ))}
              </ul>
            </div>
            <Button onClick={createSession} className="w-full">{t("results.startMarksEntry")}</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const subjects = (exam?.subjects as Subject[]) || [];

  /** Per-student bharaayela marks ni sthiti (filter mate) */
  const studentEntryStatus = (st: Student) => {
    let filled = 0;
    let hasAbsent = false;
    for (const sub of subjects) {
      const key = `${st.id}-${sub.id}`;
      if (absent[key]) {
        hasAbsent = true;
        filled += 1;
      } else if (marks[key] !== undefined) {
        filled += 1;
      }
    }
    return {
      filled,
      total: subjects.length,
      hasAbsent,
      complete: subjects.length > 0 && filled >= subjects.length,
    };
  };

  const entryStats = useMemo(() => {
    let complete = 0;
    let absentStudents = 0;
    for (const st of students) {
      const s = studentEntryStatus(st);
      if (s.complete) complete += 1;
      if (s.hasAbsent) absentStudents += 1;
    }
    return {
      total: students.length,
      complete,
      pending: students.length - complete,
      absentStudents,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [students, marks, absent, subjects.length]);

  const filteredStudents = useMemo(() => {
    const q = studentQuery.trim().toLowerCase();
    return students.filter((st) => {
      const s = studentEntryStatus(st);
      if (rowFilter === "pending" && s.complete) return false;
      if (rowFilter === "complete" && !s.complete) return false;
      if (rowFilter === "absent" && !s.hasAbsent) return false;
      if (!q) return true;
      const gu = studentFullNameGu(st).toLowerCase();
      const en =
        `${st.surname || ""} ${st.firstName || ""} ${st.middleName || ""}`.toLowerCase();
      return (
        gu.includes(q) ||
        en.includes(q) ||
        String(st.rollNumber || "").includes(q)
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [students, studentQuery, rowFilter, marks, absent, subjects.length]);

  const filteredReportCards = useMemo(() => {
    const q = studentQuery.trim().toLowerCase();
    if (!q) return reportCards;
    return reportCards.filter((rc) => {
      const st = rc.student as Student | undefined;
      if (!st) return false;
      const gu = studentFullNameGu(st).toLowerCase();
      const en =
        `${st.surname || ""} ${st.firstName || ""}`.toLowerCase();
      return gu.includes(q) || en.includes(q);
    });
  }, [reportCards, studentQuery]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-between items-start gap-4">
        <div className="flex items-center gap-4">
          <Link href="/results"><Button variant="outline" size="sm"><ArrowLeft className="h-4 w-4" /></Button></Link>
          <div>
            <h1 className="text-2xl font-bold">{exam?.name as string}</h1>
            <p className="text-slate-500">{t("results.marksEntry")} — {t("results.classLabel", { standard: exam?.standard as string })}{exam?.section ? ` (${exam.section})` : ""}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <DateField
            className="w-40"
            value={form.reopeningDate}
            onChange={(v) => setForm({ ...form, reopeningDate: v })}
            outputFormat="iso"
            showHint={false}
            placeholder={t("results.reopeningDate")}
          />
          <Button variant="outline" onClick={saveAll}><Save className="h-4 w-4" /> {t("results.save")}</Button>
          <Button onClick={publish}><Send className="h-4 w-4" /> {t("results.publish")}</Button>
          {Boolean(exam?.isPublished) && (
            <Link href={`/results/print?examId=${exam?.id}`}><Button variant="outline"><Printer className="h-4 w-4" /> {t("results.print")}</Button></Link>
          )}
        </div>
      </div>

      {reportCards.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base"><Trophy className="h-5 w-5 text-amber-500" />{t("results.meritList")}</CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto p-0">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b text-left">
                  <th className="p-3">{t("results.rank")}</th>
                  <th className="p-3">{t("results.student")}</th>
                  <th className="p-3 text-right">{t("results.total")}</th>
                  <th className="p-3 text-right">%</th>
                  <th className="p-3">{t("results.grade")}</th>
                  <th className="p-3">{t("results.resultStatus")}</th>
                </tr>
              </thead>
              <tbody>
                {[...filteredReportCards].sort((a, b) => ((a.rank as number) || 999) - ((b.rank as number) || 999)).map((rc) => {
                  const st = rc.student as Student;
                  const resStr = String(rc.result || "");
                  const isFail = resStr.includes("નાપાસ") || /\bfail\b/i.test(resStr);
                  const validRank = !isFail && rc.rank != null && Number(rc.rank) > 0 ? Number(rc.rank) : null;
                  return (
                    <tr key={rc.id as string} className="border-b">
                      <td className="p-3 font-bold text-amber-600">{validRank ? `#${validRank}` : "—"}</td>
                      <td className="p-3 font-gujarati">
                        {st ? studentFullNameGu(st) : "—"}
                      </td>
                      <td className="p-3 text-right font-semibold">{rc.totalMarks as number}</td>
                      <td className="p-3 text-right">{(rc.percentage as number)?.toFixed(1)}%</td>
                      <td className="p-3">{rc.grade as string}</td>
                      <td className="p-3 text-sm">{rc.result as string}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      {/* ── Filter toolbar (display only) ── */}
      <div className="rounded-2xl border border-slate-200 bg-gradient-to-r from-slate-50 to-blue-50/60 p-3 shadow-sm sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-bold text-[#16264a]">
            માર્ક્સ એન્ટ્રી ગ્રીડ
          </p>
          <span className="rounded-full bg-[#16264a] px-2.5 py-0.5 text-[11px] font-bold text-white">
            {filteredStudents.length}/{students.length} વિદ્યાર્થી દેખાય છે
          </span>
        </div>
        <div className="mt-2">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
            <span>
              પૂર્ણ {entryStats.complete}/{entryStats.total} · બાકી{" "}
              {entryStats.pending}
            </span>
            <span>
              {entryStats.total > 0
                ? Math.round((entryStats.complete / entryStats.total) * 100)
                : 0}
              %
            </span>
          </div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-200">
            <div
              className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 transition-all duration-500"
              style={{
                width: `${
                  entryStats.total > 0
                    ? (entryStats.complete / entryStats.total) * 100
                    : 0
                }%`,
              }}
            />
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={studentQuery}
              onChange={(e) => setStudentQuery(e.target.value)}
              placeholder="નામ / રોલ નંબર શોધો…"
              className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-8 text-sm outline-none transition focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
            />
            {studentQuery && (
              <button
                type="button"
                onClick={() => setStudentQuery("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                aria-label="Clear search"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1">
            {(
              [
                { id: "all", label: "બધા", count: entryStats.total },
                { id: "pending", label: "બાકી છે", count: entryStats.pending },
                { id: "complete", label: "પૂર્ણ", count: entryStats.complete },
                { id: "absent", label: "AB વાળા", count: entryStats.absentStudents },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setRowFilter(f.id)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                  rowFilter === f.id
                    ? "bg-[#16264a] text-white shadow"
                    : "border border-slate-200 bg-white text-slate-600 hover:border-blue-300 hover:text-blue-700"
                }`}
              >
                {f.label}
                <span
                  className={`rounded-full px-1.5 text-[10px] font-black tabular-nums ${
                    rowFilter === f.id
                      ? "bg-white/20 text-white"
                      : "bg-slate-100 text-slate-700"
                  }`}
                >
                  {f.count}
                </span>
              </button>
            ))}
          </div>
        </div>
        <p className="mt-2 text-[11px] text-slate-500">
          ફિલ્ટર ફક્ત જોવા માટે છે — સેવ કરશો ત્યારે બધા જ વિદ્યાર્થીઓના માર્ક્સ સેવ થશે.
        </p>
      </div>

      <Card>
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full text-sm min-w-[1200px]">
            <thead>
              <tr className="bg-slate-50 border-b">
                <th className="p-2 text-left sticky left-0 bg-slate-50 z-10">{t("results.roll")}</th>
                <th className="p-2 text-left sticky left-10 bg-slate-50 z-10 min-w-[120px]">{t("results.student")}</th>
                {subjects.map((s) => (
                  <th key={s.id} colSpan={3} className="p-2 text-center border-l min-w-[180px]">{s.name}</th>
                ))}
                <th className="p-2 text-center border-l" colSpan={3}>{t("results.attendance")}</th>
              </tr>
              <tr className="bg-slate-50 border-b text-xs text-slate-500">
                <th className="sticky left-0 bg-slate-50" colSpan={2} />
                {subjects.map((s) => (
                  <Fragment key={s.id}>
                    <th className="p-1 border-l">{t("results.obtained")}</th>
                    <th className="p-1">{t("results.achievement")}</th>
                    <th className="p-1">{t("results.grace")}</th>
                  </Fragment>
                ))}
                <th className="p-1 border-l">{t("results.present")}</th>
                <th className="p-1">{t("results.totalDays")}</th>
                <th className="p-1">{t("results.passNo")}</th>
              </tr>
            </thead>
            <tbody>
              {filteredStudents.length === 0 && (
                <tr>
                  <td
                    colSpan={2 + subjects.length * 3 + 3}
                    className="p-10 text-center text-sm text-slate-500"
                  >
                    <p className="font-semibold text-slate-700">
                      કોઈ વિદ્યાર્થી મળ્યો નહીં
                    </p>
                    <p className="mt-1 text-xs">
                      શોધ અથવા ફિલ્ટર બદલીને ફરી પ્રયત્ન કરો.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setStudentQuery("");
                        setRowFilter("all");
                      }}
                      className="mt-3 rounded-full bg-[#16264a] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#22365f]"
                    >
                      ફિલ્ટર સાફ કરો
                    </button>
                  </td>
                </tr>
              )}
              {filteredStudents.map((st) => (
                <tr key={st.id} className="border-b hover:bg-slate-50/50">
                  <td className="p-2 sticky left-0 bg-white">{st.rollNumber || "—"}</td>
                  <td className="p-2 sticky left-10 bg-white font-medium whitespace-nowrap font-gujarati">
                    {studentFullNameGu(st)}
                  </td>
                  {subjects.map((sub) => (
                    <Fragment key={sub.id}>
                      <td className="p-1 border-l">
                        <Input
                          type="number"
                          min={0}
                          max={sub.maxMarks}
                          disabled={Boolean(absent[`${st.id}-${sub.id}`])}
                          placeholder={absent[`${st.id}-${sub.id}`] ? "AB" : undefined}
                          className="w-14 text-center h-8 text-xs"
                          value={absent[`${st.id}-${sub.id}`] ? "" : marks[`${st.id}-${sub.id}`] ?? ""}
                          onChange={(e) => {
                            const key = `${st.id}-${sub.id}`;
                            setAbsent((prev) => ({ ...prev, [key]: false }));
                            setMarks({ ...marks, [key]: Number(e.target.value) });
                          }}
                        />
                        <label className="mt-1 flex items-center justify-center gap-1 text-[10px] font-bold text-amber-700">
                          <input
                            type="checkbox"
                            className="h-3.5 w-3.5 accent-amber-600"
                            checked={Boolean(absent[`${st.id}-${sub.id}`])}
                            onChange={(e) => {
                              const key = `${st.id}-${sub.id}`;
                              const checked = e.target.checked;
                              setAbsent((prev) => ({ ...prev, [key]: checked }));
                              if (checked) {
                                setMarks((prev) => ({ ...prev, [key]: 0 }));
                                setAchievement((prev) => ({ ...prev, [key]: 0 }));
                                setGrace((prev) => ({ ...prev, [key]: 0 }));
                              }
                            }}
                          />
                          AB
                        </label>
                      </td>
                      <td className="p-1">
                        <Input type="number" min={0} className="w-12 text-center h-8 text-xs" value={achievement[`${st.id}-${sub.id}`] ?? ""} onChange={(e) => setAchievement({ ...achievement, [`${st.id}-${sub.id}`]: Number(e.target.value) })} />
                      </td>
                      <td className="p-1">
                        <Input type="number" min={0} className="w-12 text-center h-8 text-xs" value={grace[`${st.id}-${sub.id}`] ?? ""} onChange={(e) => setGrace({ ...grace, [`${st.id}-${sub.id}`]: Number(e.target.value) })} />
                      </td>
                    </Fragment>
                  ))}
                  <td className="p-1 border-l">
                    <Input type="number" className="w-14 text-center h-8 text-xs" value={meta[st.id]?.attendancePresent ?? ""} onChange={(e) => setMeta({ ...meta, [st.id]: { ...meta[st.id], attendancePresent: Number(e.target.value) } })} />
                  </td>
                  <td className="p-1">
                    <Input type="number" className="w-14 text-center h-8 text-xs" value={meta[st.id]?.attendanceTotal ?? ""} onChange={(e) => setMeta({ ...meta, [st.id]: { ...meta[st.id], attendanceTotal: Number(e.target.value) } })} />
                  </td>
                  <td className="p-1">
                    <Input className="w-16 text-center h-8 text-xs" value={meta[st.id]?.passNumber ?? ""} onChange={(e) => setMeta({ ...meta, [st.id]: { ...meta[st.id], passNumber: e.target.value } })} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}

export default function ResultsEntryPage() {
  const t = useT();
  return (
    <Suspense fallback={<div>{t("common.loading")}</div>}>
      <ResultsEntryInner />
    </Suspense>
  );
}
