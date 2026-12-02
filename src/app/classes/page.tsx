"use client";

import { PageLoader, Spinner } from "@/components/ui/loader";
import { useEffect, useState, useCallback, useMemo } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { InfoModal } from "@/components/ui/info-modal";
import { ClassForm } from "@/components/forms/class-form";
import { classGroupKey, classGroupLabel } from "@/lib/class-structure";
import { canManageClasses } from "@/lib/roles";
import {
  CLASS_TEACHER_STAFF_QUERY,
  buildTeacherClassMap,
  formatClassTeacherOptionLabel,
  getTeacherBusyClass,
  pickClassTeacherOptions,
  sortClassTeacherOptionsForClass,
  type TeacherClassAssignment,
} from "@/lib/class-teacher-staff";
import {
  Award,
  BookOpen,
  CalendarDays,
  ChevronRight,
  Hash,
  Pencil,
  Plus,
  School,
  Search,
  Trash2,
  UserCheck,
  UserCog,
  Users,
  UserX,
  X,
} from "lucide-react";
import type { SchoolClass, Staff } from "@/generated/prisma/client";
import { useT } from "@/i18n/locale-provider";
import { PageShell } from "@/components/layout/page-shell";
import { useConfirm } from "@/hooks/use-confirm";

type ClassWithMeta = SchoolClass & {
  classTeacher?: { id: string; firstName: string; lastName: string } | null;
  _count?: { students: number };
};

type TeacherStatusFilter = "all" | "assigned" | "unassigned";

function stdOrder(std: string): number {
  const s = String(std || "").trim();
  if (/bal|બાળ|બાલ/i.test(s)) return 0;
  const n = parseInt(s, 10);
  return Number.isFinite(n) ? n : 99;
}

function ClassCard({
  c,
  teachers,
  teacherAssignments,
  canManage,
  savingTeacher,
  onTeacherChange,
  onDelete,
}: {
  c: ClassWithMeta;
  teachers: Staff[];
  teacherAssignments: Map<string, TeacherClassAssignment>;
  canManage: boolean;
  savingTeacher: boolean;
  onTeacherChange: (classId: string, teacherId: string) => void;
  onDelete: (c: ClassWithMeta) => void;
}) {
  const t = useT();
  const studentCount = c._count?.students ?? 0;
  const hasTeacher = Boolean(c.classTeacher?.id || c.classTeacherId);
  const teacherOptions = sortClassTeacherOptionsForClass(
    teachers,
    c.id,
    teacherAssignments,
  );

  return (
    <article className="group relative overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs hover:border-blue-300 hover:shadow-md transition-all flex flex-col justify-between">
      <div
        className={`h-1.5 w-full ${
          hasTeacher
            ? "bg-gradient-to-r from-emerald-500 to-teal-500"
            : "bg-gradient-to-r from-amber-500 to-orange-500"
        }`}
      />

      <div className="p-4 space-y-3 flex-1 min-w-0">
        <Link href={`/classes/${c.id}`} className="flex items-start justify-between gap-2 min-w-0">
          <div className="min-w-0 flex-1">
            <h3 className="line-clamp-2 break-words text-base font-black text-slate-900 group-hover:text-[#0f294a] transition-colors">
              {c.name}
            </h3>
            <p className="text-xs font-semibold text-slate-500 mt-0.5">
              Div {c.section}
              {c.stream ? ` · ${c.stream}` : ""}
              {c.academicYear ? ` · ${c.academicYear}` : ""}
            </p>
          </div>
          <span
            className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold border ${
              hasTeacher
                ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                : "bg-amber-50 text-amber-800 border-amber-200"
            }`}
          >
            {hasTeacher ? "શિક્ષક નિયુક્ત" : "શિક્ષક બાકી"}
          </span>
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-blue-50 border border-blue-200/70 px-2.5 py-1 text-xs font-bold text-blue-800 tabular-nums">
            <Users className="h-3.5 w-3.5" />
            {t("classes.studentsCount", { count: studentCount })}
          </span>
          {!canManage && (
            <span className="inline-flex items-center gap-1 rounded-lg bg-slate-50 border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 truncate max-w-[200px]">
              <UserCog className="h-3.5 w-3.5 text-slate-400 shrink-0" />
              {c.classTeacher
                ? `${c.classTeacher.firstName} ${c.classTeacher.lastName}`
                : t("classes.noClassTeacher")}
            </span>
          )}
        </div>

        {canManage && (
          <div className="pt-2 border-t border-slate-100 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wide flex items-center gap-1">
                <UserCog className="h-3 w-3" /> {t("classes.classTeacher")}
              </label>
              {savingTeacher && <Spinner size="sm" />}
            </div>
            <select
              value={c.classTeacher?.id || c.classTeacherId || ""}
              disabled={savingTeacher}
              onChange={(e) => onTeacherChange(c.id, e.target.value)}
              className="w-full h-9 rounded-xl border border-slate-300 text-xs font-semibold px-2.5 bg-slate-50/70 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0f294a]"
            >
              <option value="">{t("classes.noClassTeacher")}</option>
              {teacherOptions.map((s) => {
                const busy = getTeacherBusyClass(s.id, c.id, teacherAssignments);
                return (
                  <option key={s.id} value={s.id} disabled={Boolean(busy)}>
                    {formatClassTeacherOptionLabel({
                      firstName: s.firstName,
                      lastName: s.lastName,
                      designation: s.designation,
                      busyClassName: busy?.className,
                    })}
                  </option>
                );
              })}
            </select>
          </div>
        )}
      </div>

      {/* Footer Quick Actions */}
      <div className="px-3.5 py-2.5 bg-slate-50/90 border-t border-slate-100 flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <Link
            href={`/classes/${c.id}`}
            className="inline-flex items-center gap-1 rounded-lg bg-[#0f294a] hover:bg-slate-800 px-2.5 py-1.5 text-[11px] font-bold text-white transition-colors"
          >
            {t("classes.viewClass")}
            <ChevronRight className="h-3 w-3" />
          </Link>
          <Link
            href={`/attendance?classId=${c.id}`}
            className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 px-2.5 py-1.5 text-[11px] font-bold text-emerald-800 transition-colors"
          >
            <CalendarDays className="h-3 w-3" />
            હાજરી
          </Link>
          <Link
            href={`/results/class/${c.id}`}
            className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 px-2.5 py-1.5 text-[11px] font-bold text-indigo-800 transition-colors"
          >
            <Award className="h-3 w-3" />
            પરિણામ
          </Link>
        </div>

        {canManage && (
          <div className="flex items-center gap-1">
            <Link
              href={`/classes/${c.id}/edit`}
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 transition-colors"
              title={t("classes.editClass")}
            >
              <Pencil className="h-3.5 w-3.5" />
            </Link>
            <button
              type="button"
              onClick={() => onDelete(c)}
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-600 transition-colors"
              title={t("classes.deleteClass")}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    </article>
  );
}

export default function ClassesPage() {
  const t = useT();
  const { confirm, ConfirmDialog } = useConfirm();
  const [classes, setClasses] = useState<ClassWithMeta[]>([]);
  const [teachers, setTeachers] = useState<Staff[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [homeHref, setHomeHref] = useState("/dashboard");
  const [loading, setLoading] = useState(true);
  const [savingClassId, setSavingClassId] = useState<string | null>(null);
  const [standard, setStandard] = useState("");
  const [teacherStatus, setTeacherStatus] = useState<TeacherStatusFilter>("all");
  const [search, setSearch] = useState("");
  const [showNewModal, setShowNewModal] = useState(false);

  const reloadClasses = useCallback(async () => {
    try {
      const res = await fetch("/api/classes", { cache: "no-store" });
      const data = await res.json();
      setClasses(Array.isArray(data?.classes) ? data.classes : []);
    } catch {
      setClasses([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((d) => {
        if (cancelled) return;
        const role = d.user?.role as string | undefined;
        setCanManage(Boolean(role) && canManageClasses(role!));
        setHomeHref(role === "clerk" ? "/clerk" : "/dashboard");
      })
      .catch(() => {});

    fetch(`/api/staff?${CLASS_TEACHER_STAFF_QUERY}`)
      .then((r) => r.json())
      .then((d) => {
        if (!cancelled) {
          setTeachers(pickClassTeacherOptions((d.staff || []) as Staff[]));
        }
      })
      .catch(() => {});

    fetch("/api/classes", { cache: "no-store" })
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled) {
          setClasses(Array.isArray(data?.classes) ? data.classes : []);
        }
      })
      .catch(() => {
        if (!cancelled) setClasses([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const assignTeacher = async (classId: string, teacherId: string) => {
    setSavingClassId(classId);
    try {
      const res = await fetch(`/api/classes/${classId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ classTeacherId: teacherId || null }),
      });
      if (res.ok) await reloadClasses();
      else {
        const d = await res.json();
        alert(d.error || "Failed");
      }
    } finally {
      setSavingClassId(null);
    }
  };

  const handleCreate = async (data: Partial<SchoolClass>) => {
    const res = await fetch("/api/classes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    const result = await res.json();
    if (!res.ok) {
      alert(result.error || t("classes.saveClassFailed"));
      return;
    }
    setShowNewModal(false);
    await reloadClasses();
  };

  const handleDelete = async (c: ClassWithMeta) => {
    const studentCount = c._count?.students ?? 0;
    if (studentCount > 0) {
      alert(t("classes.deleteBlockedStudents"));
      return;
    }
    const ok = await confirm({
      title: t("classes.deleteClass"),
      message: t("classes.deleteClassConfirm", { name: c.name }),
      confirmLabel: t("classes.deleteClass"),
      variant: "destructive",
    });
    if (!ok) return;
    const res = await fetch(`/api/classes/${c.id}`, { method: "DELETE" });
    if (res.ok) await reloadClasses();
    else {
      const d = await res.json();
      alert(d.error || t("classes.deleteClassFailed"));
    }
  };

  const standardOptions = useMemo(() => {
    return [...new Set(classes.map((c) => c.standard).filter(Boolean))].sort(
      (a, b) => stdOrder(a) - stdOrder(b),
    );
  }, [classes]);

  const stats = useMemo(() => {
    const totalStudents = classes.reduce(
      (sum, c) => sum + (c._count?.students ?? 0),
      0,
    );
    const withTeacher = classes.filter(
      (c) => c.classTeacherId || c.classTeacher?.id,
    ).length;
    return {
      total: classes.length,
      totalStudents,
      withTeacher,
      withoutTeacher: classes.length - withTeacher,
    };
  }, [classes]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return classes.filter((c) => {
      if (standard && c.standard !== standard) return false;
      const hasTeacher = Boolean(c.classTeacher?.id || c.classTeacherId);
      if (teacherStatus === "assigned" && !hasTeacher) return false;
      if (teacherStatus === "unassigned" && hasTeacher) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.standard.toLowerCase().includes(q) ||
        c.section.toLowerCase().includes(q) ||
        (c.stream || "").toLowerCase().includes(q) ||
        `${c.classTeacher?.firstName || ""} ${c.classTeacher?.lastName || ""}`
          .toLowerCase()
          .includes(q)
      );
    });
  }, [classes, standard, teacherStatus, search]);

  const teacherAssignments = useMemo(
    () => buildTeacherClassMap(classes),
    [classes],
  );

  const grouped = useMemo(() => {
    const map = new Map<string, { label: string; classes: ClassWithMeta[] }>();
    for (const c of filtered) {
      const key = classGroupKey(c.standard, c.stream);
      if (!map.has(key)) {
        map.set(key, {
          label: classGroupLabel(c.standard, c.stream),
          classes: [],
        });
      }
      map.get(key)!.classes.push(c);
    }
    for (const g of map.values()) {
      g.classes.sort((a, b) => a.section.localeCompare(b.section));
    }
    return [...map.entries()].sort(([a], [b]) => {
      const [sa, sta] = a.split("-");
      const [sb, stb] = b.split("-");
      const na = stdOrder(sa);
      const nb = stdOrder(sb);
      if (na !== nb) return na - nb;
      return (sta || "").localeCompare(stb || "");
    });
  }, [filtered]);

  return (
    <PageShell
      title={t("classes.title")}
      subtitle={t("classes.subtitle")}
      breadcrumbs={[
        { label: t("nav.dashboard"), href: homeHref },
        { label: t("nav.classes") },
      ]}
      actions={
        canManage ? (
          <div className="grid w-full grid-cols-1 gap-2 sm:flex sm:w-auto sm:flex-wrap">
            <Link href="/students/roll-numbers" className="w-full sm:w-auto">
              <Button variant="outline" className="w-full sm:w-auto">
                <Hash className="h-4 w-4" /> {t("rollNumbers.title")}
              </Button>
            </Link>
            <Link href="/classes/class-teachers" className="w-full sm:w-auto">
              <Button variant="outline" className="w-full sm:w-auto">
                <UserCog className="h-4 w-4" />{" "}
                {t("classes.assignClassTeachers")}
              </Button>
            </Link>
            <Button
              className="w-full bg-[#0f294a] hover:bg-slate-800 sm:w-auto"
              onClick={() => setShowNewModal(true)}
            >
              <Plus className="h-4 w-4" /> {t("classes.addClass")}
            </Button>
          </div>
        ) : undefined
      }
    >
      <ConfirmDialog />

      <InfoModal
        isOpen={showNewModal}
        onClose={() => setShowNewModal(false)}
        title={t("classes.addClass")}
      >
        <p className="mb-4 text-sm text-slate-500">
          {t("classes.newClassSubtitle")}
        </p>
        <ClassForm
          onSubmit={handleCreate}
          onCancel={() => setShowNewModal(false)}
        />
      </InfoModal>

      <div className="space-y-4">
        {/* Clickable Executive KPI Cards */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => setTeacherStatus("all")}
            className={`rounded-2xl border p-4 text-left shadow-xs hover:shadow-md hover:-translate-y-0.5 transition-all ${
              teacherStatus === "all"
                ? "border-blue-300 bg-gradient-to-br from-blue-50/90 via-white to-white ring-1 ring-blue-200"
                : "border-slate-200 bg-white"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="h-9 w-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
                <School className="h-4 w-4" />
              </span>
              <span className="text-2xl font-black text-slate-900 tabular-nums">
                {stats.total}
              </span>
            </div>
            <p className="mt-2.5 text-xs font-extrabold text-slate-700 truncate">
              {t("classes.totalClasses")}
            </p>
          </button>

          <Link
            href="/students"
            className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50/90 via-white to-white p-4 text-left shadow-xs hover:shadow-md hover:-translate-y-0.5 transition-all"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="h-9 w-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                <Users className="h-4 w-4" />
              </span>
              <span className="text-2xl font-black text-slate-900 tabular-nums">
                {stats.totalStudents.toLocaleString("en-IN")}
              </span>
            </div>
            <p className="mt-2.5 text-xs font-extrabold text-emerald-950 truncate">
              {t("classes.totalStudents")}
            </p>
          </Link>

          <button
            type="button"
            onClick={() =>
              setTeacherStatus((prev) => (prev === "assigned" ? "all" : "assigned"))
            }
            className={`rounded-2xl border p-4 text-left shadow-xs hover:shadow-md hover:-translate-y-0.5 transition-all ${
              teacherStatus === "assigned"
                ? "border-teal-400 bg-gradient-to-br from-teal-50 via-white to-white ring-1 ring-teal-300"
                : "border-teal-200 bg-gradient-to-br from-teal-50/70 via-white to-white"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="h-9 w-9 rounded-xl bg-teal-600 text-white flex items-center justify-center shrink-0">
                <UserCheck className="h-4 w-4" />
              </span>
              <span className="text-2xl font-black text-slate-900 tabular-nums">
                {stats.withTeacher}
              </span>
            </div>
            <p className="mt-2.5 text-xs font-extrabold text-teal-950 truncate">
              {t("classes.withTeacher")}
            </p>
          </button>

          <button
            type="button"
            onClick={() =>
              setTeacherStatus((prev) => (prev === "unassigned" ? "all" : "unassigned"))
            }
            className={`rounded-2xl border p-4 text-left shadow-xs hover:shadow-md hover:-translate-y-0.5 transition-all ${
              teacherStatus === "unassigned"
                ? "border-amber-400 bg-gradient-to-br from-amber-50 via-white to-white ring-1 ring-amber-300"
                : "border-amber-200 bg-gradient-to-br from-amber-50/70 via-white to-white"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="h-9 w-9 rounded-xl bg-amber-600 text-white flex items-center justify-center shrink-0">
                <UserX className="h-4 w-4" />
              </span>
              <span className="text-2xl font-black text-slate-900 tabular-nums">
                {stats.withoutTeacher}
              </span>
            </div>
            <p className="mt-2.5 text-xs font-extrabold text-amber-950 truncate">
              {t("classes.withoutTeacher")}
            </p>
          </button>
        </section>

        {/* Class Teacher Assignment Strip */}
        {canManage && (
          <div className="flex flex-col gap-3 rounded-2xl border border-[#0f294a]/20 bg-gradient-to-r from-[#091d3a] via-[#0f294a] to-[#0e4a5c] px-4 py-3.5 text-white shadow-sm sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <span className="h-9 w-9 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
                <UserCog className="h-4 w-4 text-amber-300" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-extrabold text-white">
                  {t("classes.classTeachersTitle")}
                </p>
                <p className="mt-0.5 text-xs text-slate-200">
                  {t("classes.teacherAssignHint")}
                </p>
              </div>
            </div>
            <Link href="/classes/class-teachers" className="w-full sm:w-auto sm:shrink-0">
              <Button
                variant="outline"
                className="w-full border-white/30 bg-white text-[#0f294a] font-bold hover:bg-slate-100 sm:w-auto"
              >
                {t("classes.assignClassTeachers")}
                <ChevronRight className="h-4 w-4" />
              </Button>
            </Link>
          </div>
        )}

        {/* Filter Bar: Search + Teacher Status Pills + Instant Standard Chips */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
              <input
                placeholder={t("classes.searchPlaceholder")}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="flex h-10 w-full rounded-xl border border-slate-300 bg-slate-50/70 focus:bg-white pl-10 pr-9 py-2 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#0f294a] focus:outline-none focus:ring-2 focus:ring-[#0f294a]/20"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  aria-label="Clear search"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { key: "all", label: "બધા", count: stats.total },
                  { key: "assigned", label: "શિક્ષક નિયુક્ત", count: stats.withTeacher },
                  { key: "unassigned", label: "શિક્ષક બાકી", count: stats.withoutTeacher },
                ] as { key: TeacherStatusFilter; label: string; count: number }[]
              ).map((tab) => {
                const active = teacherStatus === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setTeacherStatus(tab.key)}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold border transition-all ${
                      active
                        ? "bg-[#0f294a] text-white border-[#0f294a] shadow-xs"
                        : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.2 text-[10px] font-black tabular-nums ${
                        active
                          ? "bg-white/20 text-white"
                          : "bg-white text-slate-800 border border-slate-200"
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {standardOptions.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
              <span className="text-[11px] font-bold text-slate-500 mr-1">ધોરણ:</span>
              <button
                type="button"
                onClick={() => setStandard("")}
                className={`rounded-lg px-2.5 py-1 text-xs font-bold border transition-colors ${
                  standard === ""
                    ? "bg-teal-600 text-white border-teal-600"
                    : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                }`}
              >
                {t("common.all")}
              </button>
              {standardOptions.map((std) => (
                <button
                  key={std}
                  type="button"
                  onClick={() => setStandard(std)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-bold border transition-colors ${
                    standard === std
                      ? "bg-teal-600 text-white border-teal-600"
                      : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  ધો. {std}
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Class Cards Grid */}
        {loading ? (
          <PageLoader />
        ) : filtered.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white py-14 px-4 text-center text-slate-500 shadow-xs space-y-3">
            <BookOpen className="h-12 w-12 mx-auto opacity-30" />
            <p className="text-sm font-semibold">{t("classes.noClassesHint")}</p>
            <div className="flex flex-wrap justify-center gap-2">
              {(standard || search || teacherStatus !== "all") && (
                <Button
                  variant="outline"
                  onClick={() => {
                    setStandard("");
                    setSearch("");
                    setTeacherStatus("all");
                  }}
                >
                  ફિલ્ટર સાફ કરો
                </Button>
              )}
              {canManage && classes.length === 0 && (
                <Button onClick={() => setShowNewModal(true)}>
                  <Plus className="h-4 w-4" /> {t("classes.emptyCta")}
                </Button>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            {grouped.map(([key, group]) => (
              <section key={key} className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="flex flex-wrap items-center gap-2 text-base font-black text-slate-900">
                    <span className="min-w-[2.2rem] h-8 px-2.5 rounded-xl bg-[#0f294a] text-white flex items-center justify-center text-xs font-extrabold">
                      {group.label.replace("Std ", "")}
                    </span>
                    <span>{group.label}</span>
                    <span className="rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-xs font-bold text-slate-600">
                      {group.classes.length} {t("classes.divisions")}
                    </span>
                  </h2>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {group.classes.map((c) => (
                    <ClassCard
                      key={c.id}
                      c={c}
                      teachers={teachers}
                      teacherAssignments={teacherAssignments}
                      canManage={canManage}
                      savingTeacher={savingClassId === c.id}
                      onTeacherChange={assignTeacher}
                      onDelete={handleDelete}
                    />
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>
    </PageShell>
  );
}
