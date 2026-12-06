"use client";

import { useEffect, useRef, useState } from "react";
import { Select } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { FINANCIAL_YEARS } from "@/lib/constants";
import { ENGLISH_MONTHS } from "@/lib/certificates/types";
import { useT } from "@/i18n/locale-provider";
import { Lock, RefreshCw, Search, UserRound } from "lucide-react";
import type { SchoolClass } from "@/generated/prisma/client";
import { studentListName } from "@/lib/student-names";

export interface CertFilters {
  classId: string;
  standard: string;
  section: string;
  academicYear: string;
  studentId: string;
  month: string;
  year: string;
}

type StudentOption = {
  id: string;
  firstName: string;
  surname: string;
  firstNameGu?: string | null;
  surnameGu?: string | null;
  grNumber?: string | null;
};

export function CertificateFilters({
  value,
  onChange,
  onLoad,
  showStudent = false,
  showMonth = false,
  students = [],
  lockedStudentId,
  lockedStudentLabel,
}: {
  value: CertFilters;
  onChange: (v: CertFilters) => void;
  onLoad: () => void;
  showStudent?: boolean;
  showMonth?: boolean;
  students?: StudentOption[];
  /** When set, class/student pickers are hidden — only this student is used */
  lockedStudentId?: string;
  lockedStudentLabel?: string;
}) {
  const t = useT();
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [fetchedStudents, setFetchedStudents] = useState<StudentOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingStudents, setLoadingStudents] = useState(false);
  const locked = Boolean(lockedStudentId);
  const onLoadRef = useRef(onLoad);
  onLoadRef.current = onLoad;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const valueRef = useRef(value);
  valueRef.current = value;
  const autoLoadKeyRef = useRef("");

  const studentOptions =
    fetchedStudents.length > 0 ? fetchedStudents : students;

  useEffect(() => {
    if (locked) return;
    let cancelled = false;
    const year = value.academicYear;
    // All school codes (403/404/405…): try year filter, then fall back to all classes.
    void (async () => {
      try {
        const primary = await fetch(
          `/api/classes?academicYear=${encodeURIComponent(year)}`,
        ).then((r) => r.json());
        let list: SchoolClass[] = primary.classes || [];
        if (!list.length) {
          const all = await fetch("/api/classes").then((r) => r.json());
          list = all.classes || [];
        }
        if (!cancelled) setClasses(list);
      } catch {
        if (!cancelled) setClasses([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [value.academicYear, locked]);

  const set = (patch: Partial<CertFilters>) =>
    onChange({ ...value, ...patch });

  const handleClassChange = (classId: string) => {
    const cls = classes.find((c) => c.id === classId);
    if (classId && cls) {
      set({
        classId,
        standard: cls.standard || "",
        section: cls.section || "",
        studentId: "",
      });
    } else {
      set({ classId: "", standard: "", section: "", studentId: "" });
      setFetchedStudents([]);
    }
  };

  const handleLoad = async () => {
    setLoading(true);
    try {
      await Promise.resolve(onLoadRef.current());
    } finally {
      setLoading(false);
    }
  };

  // Class select → students appear immediately (403 / 404 / 405 / all schools).
  useEffect(() => {
    if (locked || !showStudent) return;
    if (!value.classId) {
      setFetchedStudents([]);
      return;
    }
    let cancelled = false;
    setLoadingStudents(true);
    void fetch(
      `/api/certificates?type=students&classId=${encodeURIComponent(value.classId)}`,
    )
      .then((r) => r.json())
      .then((d) => {
        if (cancelled) return;
        const list: StudentOption[] = d.students || [];
        setFetchedStudents(list);
        // Auto-pick first student so certificate data can load without extra click.
        const current = valueRef.current;
        if (!current.studentId && list[0]?.id) {
          onChangeRef.current({ ...current, studentId: list[0].id });
        } else if (
          current.studentId &&
          list.length > 0 &&
          !list.some((s) => s.id === current.studentId)
        ) {
          onChangeRef.current({ ...current, studentId: list[0]!.id });
        }
      })
      .catch(() => {
        if (!cancelled) setFetchedStudents([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingStudents(false);
      });
    return () => {
      cancelled = true;
    };
  }, [locked, showStudent, value.classId]);

  // Auto-load certificate / register data when class (or student / month) changes.
  useEffect(() => {
    if (locked) return;
    if (!value.classId) return;
    const key = [
      value.classId,
      showStudent ? value.studentId : "",
      showMonth ? `${value.month}-${value.year}` : "",
    ].join("|");
    // Wait for student pick when student dropdown is shown.
    if (showStudent && !value.studentId) return;
    if (autoLoadKeyRef.current === key) return;
    autoLoadKeyRef.current = key;

    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        await Promise.resolve(onLoadRef.current());
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 60);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    locked,
    showStudent,
    showMonth,
    value.classId,
    value.studentId,
    value.month,
    value.year,
  ]);

  return (
    <div className="no-print mb-6">
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="flex items-center gap-2 px-4 py-3 border-b border-slate-100 bg-slate-50">
          <div className="w-6 h-6 rounded-lg bg-blue-100 flex items-center justify-center">
            {locked ? (
              <Lock className="h-3.5 w-3.5 text-teal-700" />
            ) : (
              <Search className="h-3.5 w-3.5 text-blue-600" />
            )}
          </div>
          <p className="text-sm font-semibold text-slate-700">
            {locked
              ? t("certificates.lockedStudentTitle")
              : showStudent
                ? t("certificates.selectClassPlaceholder")
                : t("certificates.selectClassLoad")}
          </p>
          {(loading || loadingStudents) && (
            <span className="ml-auto inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
              <RefreshCw className="h-3 w-3 animate-spin" />
              Loading…
            </span>
          )}
        </div>

        {locked ? (
          <div className="p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-teal-200 bg-teal-50/70 px-3.5 py-3">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-teal-700 text-white">
                <UserRound className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-bold uppercase tracking-wider text-teal-800">
                  {t("certificates.lockedStudentBadge")}
                </p>
                <p className="truncate text-sm font-semibold text-slate-900">
                  {lockedStudentLabel || t("certificates.lockedStudentFallback")}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-4">
              {showMonth && (
                <>
                  <Select
                    label={t("certificates.month")}
                    options={ENGLISH_MONTHS.map((m, i) => ({
                      value: String(i + 1),
                      label: m,
                    }))}
                    value={value.month}
                    onChange={(e) => set({ month: e.target.value })}
                  />
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1.5">
                      {t("certificates.year")}
                    </label>
                    <Input
                      value={value.year}
                      onChange={(e) => set({ year: e.target.value })}
                      placeholder="2026"
                    />
                  </div>
                </>
              )}
              <div className="flex items-end">
                <Button
                  type="button"
                  onClick={handleLoad}
                  disabled={loading}
                  className="w-full gap-1.5"
                >
                  {loading ? (
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Search className="h-3.5 w-3.5" />
                  )}
                  {t("certificates.loadData")}
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            <Select
              label={t("certificates.academicYear")}
              options={FINANCIAL_YEARS.map((y) => ({ value: y, label: y }))}
              value={value.academicYear}
              onChange={(e) =>
                set({
                  academicYear: e.target.value,
                  classId: "",
                  standard: "",
                  section: "",
                  studentId: "",
                })
              }
            />

            <Select
              label={t("certificates.class")}
              emptyLabel={t("certificates.selectClassPlaceholder")}
              options={classes.map((c) => ({
                value: c.id,
                label: c.name,
              }))}
              value={value.classId}
              onChange={(e) => handleClassChange(e.target.value)}
            />

            {showMonth && (
              <>
                <Select
                  label={t("certificates.month")}
                  options={ENGLISH_MONTHS.map((m, i) => ({
                    value: String(i + 1),
                    label: m,
                  }))}
                  value={value.month}
                  onChange={(e) => set({ month: e.target.value })}
                />
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    {t("certificates.year")}
                  </label>
                  <Input
                    value={value.year}
                    onChange={(e) => set({ year: e.target.value })}
                    placeholder="2026"
                  />
                </div>
              </>
            )}

            {showStudent && (
              <Select
                label={t("certificates.selectStudent")}
                emptyLabel={
                  loadingStudents
                    ? "Loading students…"
                    : value.classId
                      ? t("certificates.chooseStudent")
                      : t("certificates.selectClassPlaceholder")
                }
                options={studentOptions.map((s) => ({
                  value: s.id,
                  label: `${s.grNumber ? `[${s.grNumber}] ` : ""}${studentListName(s)}`,
                }))}
                value={value.studentId}
                onChange={(e) => set({ studentId: e.target.value })}
                disabled={!value.classId || loadingStudents}
              />
            )}

            <div className="flex items-end">
              <Button
                type="button"
                onClick={handleLoad}
                disabled={loading || !value.classId}
                className="w-full gap-1.5"
              >
                {loading ? (
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Search className="h-3.5 w-3.5" />
                )}
                {t("certificates.loadData")}
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
