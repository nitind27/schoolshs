"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Download,
  GraduationCap,
  KeyRound,
  Layers,
  PenLine,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { PageShell } from "@/components/layout/page-shell";
import { ClickableStaffPhoto } from "@/components/staff/staff-photo-lightbox";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Spinner } from "@/components/ui/loader";
import { Select } from "@/components/ui/select";
import { toast } from "@/components/ui/toast";
import { useConfirm } from "@/hooks/use-confirm";
import { useT } from "@/i18n/locale-provider";
import { staffPhotoPublicUrl } from "@/lib/staff-photo";
import { cn } from "@/lib/utils";

type StaffOption = {
  id: string;
  name: string;
  nameEn?: string;
  nameGu?: string;
  photoPath?: string | null;
  mobileNumber?: string | null;
  designation: string;
  employeeId: string | null;
  userRole?: string | null;
  loginEmail?: string | null;
  hasTeacherLogin: boolean;
  classTeacherOf: string[];
  classTeacherIds?: string[];
};

type SubjectItem = { code: string; name: string; type: string };

type ClassOption = {
  id: string;
  name: string;
  standard?: string;
  section?: string;
  stream?: string;
  academicYear: string;
  classTeacherId?: string | null;
  classTeacherName?: string | null;
  subjects: SubjectItem[];
};

type Grant = { id: string; staffId: string; classId: string; subjectCode: string };

type WorkspaceTab = "assign" | "by-class" | "by-staff";
type StaffFilter = "all" | "with-grants" | "no-login";

function staffInitial(s: StaffOption): string {
  return (s.nameEn || s.name || "S").charAt(0).toUpperCase();
}

function sameStringSet(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const setB = new Set(b.map((x) => x.toUpperCase()));
  return a.every((x) => setB.has(x.toUpperCase()));
}

export function MarksAccessManager() {
  const t = useT();
  const { confirm, ConfirmDialog } = useConfirm();

  const [staff, setStaff] = useState<StaffOption[]>([]);
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [grants, setGrants] = useState<Grant[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [subjectsLoading, setSubjectsLoading] = useState(false);

  const [activeTab, setActiveTab] = useState<WorkspaceTab>("assign");
  const [staffId, setStaffId] = useState("");
  const [classId, setClassId] = useState("");
  const [picked, setPicked] = useState<string[]>([]);

  const [staffSearch, setStaffSearch] = useState("");
  const [staffFilter, setStaffFilter] = useState<StaffFilter>("all");
  const [matrixSearch, setMatrixSearch] = useState("");
  const [onlyGrantedClasses, setOnlyGrantedClasses] = useState(false);
  const [onlyGrantedStaff, setOnlyGrantedStaff] = useState(true);

  const load = useCallback(async () => {
    const res = await fetch("/api/results/marks-access", { cache: "no-store" });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || t("marksAccess.loadFailed"));
    setStaff(json.staff || []);
    setClasses(json.classes || []);
    setGrants(json.grants || []);
  }, [t]);

  useEffect(() => {
    let cancelled = false;
    const tmr = window.setTimeout(() => {
      void load()
        .catch((cause) => {
          if (!cancelled) {
            toast.error(cause instanceof Error ? cause.message : t("marksAccess.loadFailed"));
          }
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(tmr);
    };
  }, [load, t]);

  const grantsByStaff = useMemo(() => {
    const map = new Map<string, Grant[]>();
    for (const g of grants) {
      const arr = map.get(g.staffId) || [];
      arr.push(g);
      map.set(g.staffId, arr);
    }
    return map;
  }, [grants]);

  const grantsByClass = useMemo(() => {
    const map = new Map<string, Grant[]>();
    for (const g of grants) {
      const arr = map.get(g.classId) || [];
      arr.push(g);
      map.set(g.classId, arr);
    }
    return map;
  }, [grants]);

  const selectedStaff = useMemo(
    () => staff.find((item) => item.id === staffId) || null,
    [staff, staffId],
  );
  const selectedClass = useMemo(
    () => classes.find((item) => item.id === classId) || null,
    [classes, classId],
  );

  const staffGrants = useMemo(
    () => grantsByStaff.get(staffId) || [],
    [grantsByStaff, staffId],
  );

  const savedCodesForSelected = useMemo(
    () =>
      staffGrants
        .filter((item) => item.classId === classId)
        .map((item) => item.subjectCode),
    [staffGrants, classId],
  );

  const hasUnsavedChanges = useMemo(
    () => Boolean(staffId && classId && !sameStringSet(picked, savedCodesForSelected)),
    [staffId, classId, picked, savedCodesForSelected],
  );

  const groupedSelectedStaffGrants = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const grant of staffGrants) {
      const list = map.get(grant.classId) || [];
      list.push(grant.subjectCode);
      map.set(grant.classId, list);
    }
    return [...map.entries()].map(([id, codes]) => {
      const cls = classes.find((item) => item.id === id);
      return {
        classId: id,
        className: cls?.name || id,
        academicYear: cls?.academicYear || "",
        codes,
      };
    });
  }, [staffGrants, classes]);

  const summary = useMemo(() => {
    const uniqueStaff = new Set(grants.map((g) => g.staffId)).size;
    const uniqueClasses = new Set(grants.map((g) => g.classId)).size;
    const teacherReady = staff.filter((s) => s.hasTeacherLogin).length;
    return {
      totalGrants: grants.length,
      staffWithGrants: uniqueStaff,
      classesCovered: uniqueClasses,
      teacherReady,
    };
  }, [grants, staff]);

  const filteredStaffList = useMemo(() => {
    const q = staffSearch.trim().toLowerCase();
    return staff.filter((person) => {
      if (staffFilter === "with-grants" && !(grantsByStaff.get(person.id)?.length)) {
        return false;
      }
      if (staffFilter === "no-login" && person.hasTeacherLogin) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        person.name,
        person.nameEn,
        person.nameGu,
        person.designation,
        person.employeeId,
        person.classTeacherOf.join(" "),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [staff, staffSearch, staffFilter, grantsByStaff]);

  const ensureSubjects = useCallback(async (item: ClassOption) => {
    if (item.subjects.length) return item.subjects;
    setSubjectsLoading(true);
    try {
      const res = await fetch(`/api/classes/${item.id}/subjects`);
      const json = await res.json();
      const subjects = (json.subjects || []).filter(
        (subject: { isActive?: boolean }) => subject.isActive !== false,
      );
      setClasses((prev) =>
        prev.map((row) => (row.id === item.id ? { ...row, subjects } : row)),
      );
      return subjects as SubjectItem[];
    } finally {
      setSubjectsLoading(false);
    }
  }, []);

  const selectStaff = (nextStaffId: string) => {
    setStaffId(nextStaffId);
    if (!nextStaffId) {
      setClassId("");
      setPicked([]);
      return;
    }
    const existingGrants = grants.filter((g) => g.staffId === nextStaffId);
    const keepClass =
      classId || existingGrants[0]?.classId || "";
    setClassId(keepClass);
    if (keepClass) {
      setPicked(
        existingGrants
          .filter((g) => g.classId === keepClass)
          .map((g) => g.subjectCode),
      );
    } else {
      setPicked([]);
    }
  };

  const selectClass = async (nextClassId: string, overrideStaffId?: string) => {
    const activeStaff = overrideStaffId ?? staffId;
    setClassId(nextClassId);
    if (!nextClassId) {
      setPicked([]);
      return;
    }
    const existing = grants
      .filter((g) => g.staffId === activeStaff && g.classId === nextClassId)
      .map((g) => g.subjectCode);
    setPicked(existing);

    const cls = classes.find((row) => row.id === nextClassId);
    if (cls && !cls.subjects.length) {
      await ensureSubjects(cls).catch(() => undefined);
    }
  };

  const jumpToAssign = async (targetStaffId: string, targetClassId: string) => {
    setActiveTab("assign");
    if (targetStaffId) {
      setStaffId(targetStaffId);
      setClassId(targetClassId);
      const existing = grants
        .filter((g) => g.staffId === targetStaffId && g.classId === targetClassId)
        .map((g) => g.subjectCode);
      setPicked(existing);
    } else {
      setStaffId("");
      setClassId(targetClassId);
      setPicked([]);
    }
    const cls = classes.find((c) => c.id === targetClassId);
    if (cls && !cls.subjects.length) {
      await ensureSubjects(cls).catch(() => undefined);
    }
  };

  const toggleSubject = (code: string) => {
    setPicked((prev) =>
      prev.includes(code) ? prev.filter((item) => item !== code) : [...prev, code],
    );
  };

  const copyCandidatesForClass = useMemo(() => {
    if (!classId) return [];
    const seen = new Map<string, string[]>();
    for (const g of grants) {
      if (g.classId !== classId || g.staffId === staffId) continue;
      const arr = seen.get(g.staffId) || [];
      arr.push(g.subjectCode);
      seen.set(g.staffId, arr);
    }
    return [...seen.entries()]
      .map(([sid, codes]) => ({
        staff: staff.find((s) => s.id === sid),
        codes,
      }))
      .filter((item): item is { staff: StaffOption; codes: string[] } => Boolean(item.staff));
  }, [classId, staffId, grants, staff]);

  const save = async () => {
    if (!staffId || !classId) return;
    if (!picked.length) {
      toast.error(t("marksAccess.needSubjects"));
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/results/marks-access", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ staffId, classId, subjectCodes: picked }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || t("marksAccess.saveFailed"));
      await load();
      toast.success(t("marksAccess.saved"), `${picked.length} વિષય અપડેટ થયા.`);
    } catch (cause) {
      toast.error(
        cause instanceof Error ? cause.message : t("marksAccess.saveFailed"),
      );
    } finally {
      setSaving(false);
    }
  };

  const removeSingleSubject = async (targetClassId: string, code: string) => {
    if (!staffId) return;
    const remaining = staffGrants
      .filter((g) => g.classId === targetClassId && g.subjectCode !== code)
      .map((g) => g.subjectCode);
    setSaving(true);
    try {
      const res = await fetch("/api/results/marks-access", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          staffId,
          classId: targetClassId,
          subjectCodes: remaining,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || t("marksAccess.saveFailed"));
      if (classId === targetClassId) setPicked(remaining);
      await load();
      toast.success("વિષય અધિકાર કાઢ્યો");
    } catch (cause) {
      toast.error(
        cause instanceof Error ? cause.message : t("marksAccess.saveFailed"),
      );
    } finally {
      setSaving(false);
    }
  };

  const removeClass = async (removeClassId: string, label: string) => {
    if (!staffId) return;
    const ok = await confirm({
      title: "વર્ગનો અધિકાર કાઢવો?",
      message: `${selectedStaff?.name || "સ્ટાફ"} ના ${label} ના બધા વિષય માર્ક્સ અધિકાર હટી જશે.`,
      confirmLabel: "હા, કાઢો",
      variant: "destructive",
    });
    if (!ok) return;

    setSaving(true);
    try {
      const res = await fetch("/api/results/marks-access", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ staffId, classId: removeClassId, subjectCodes: [] }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || t("marksAccess.saveFailed"));
      if (classId === removeClassId) setPicked([]);
      await load();
      toast.success(t("marksAccess.removed"));
    } catch (cause) {
      toast.error(
        cause instanceof Error ? cause.message : t("marksAccess.saveFailed"),
      );
    } finally {
      setSaving(false);
    }
  };

  const revokeAllForStaff = async (targetStaff: StaffOption) => {
    const count = grantsByStaff.get(targetStaff.id)?.length || 0;
    if (!count) return;
    const ok = await confirm({
      title: "બધા માર્ક્સ અધિકાર રદ કરવા?",
      message: `${targetStaff.name} ના કુલ ${count} વિષય-વર્ગ અધિકારો રદ થઈ જશે.`,
      confirmLabel: "બધા રદ કરો",
      variant: "destructive",
    });
    if (!ok) return;

    setSaving(true);
    try {
      const res = await fetch("/api/results/marks-access", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ staffId: targetStaff.id }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to revoke");
      if (staffId === targetStaff.id) setPicked([]);
      await load();
      toast.success("બધા માર્ક્સ અધિકાર રદ થયા");
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Failed to revoke");
    } finally {
      setSaving(false);
    }
  };

  const subjectName = useCallback(
    (ownerClassId: string, code: string) =>
      classes
        .find((item) => item.id === ownerClassId)
        ?.subjects.find((subject) => subject.code === code)?.name || code,
    [classes],
  );

  const exportCsv = () => {
    if (!grants.length) {
      toast.info("એક્સપોર્ટ માટે હજુ કોઈ અધિકાર નોંધાયેલ નથી");
      return;
    }
    const staffMap = new Map(staff.map((s) => [s.id, s]));
    const classMap = new Map(classes.map((c) => [c.id, c]));
    const rows = [
      ["Staff Name", "Code", "Designation", "Teacher Login", "Class", "Academic Year", "Subject Code", "Subject Name"],
      ...grants.map((g) => {
        const person = staffMap.get(g.staffId);
        const cls = classMap.get(g.classId);
        return [
          person?.name || g.staffId,
          person?.employeeId || "",
          person?.designation || "",
          person?.hasTeacherLogin ? "Yes" : "No",
          cls?.name || g.classId,
          cls?.academicYear || "",
          g.subjectCode,
          subjectName(g.classId, g.subjectCode),
        ];
      }),
    ];
    const csv = rows
      .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob([`\ufeff${csv}`], { type: "text/csv;charset=utf-8" }),
    );
    link.download = "subject-marks-access.csv";
    link.click();
    URL.revokeObjectURL(link.href);
  };

  const filteredClassesMatrix = useMemo(() => {
    const q = matrixSearch.trim().toLowerCase();
    const staffMap = new Map(staff.map((s) => [s.id, s]));
    return classes.filter((cls) => {
      const clsGrants = grantsByClass.get(cls.id) || [];
      if (onlyGrantedClasses && clsGrants.length === 0) return false;
      if (!q) return true;
      const teacherNames = clsGrants
        .map((g) => staffMap.get(g.staffId)?.name || "")
        .join(" ");
      const subjNames = cls.subjects.map((sub) => `${sub.name} ${sub.code}`).join(" ");
      const haystack = `${cls.name} ${cls.academicYear} ${cls.classTeacherName || ""} ${teacherNames} ${subjNames}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [classes, grantsByClass, onlyGrantedClasses, matrixSearch, staff]);

  const filteredStaffMatrix = useMemo(() => {
    const q = matrixSearch.trim().toLowerCase();
    return staff.filter((person) => {
      const personGrants = grantsByStaff.get(person.id) || [];
      if (onlyGrantedStaff && personGrants.length === 0) return false;
      if (!q) return true;
      const haystack = [
        person.name,
        person.nameEn,
        person.nameGu,
        person.employeeId,
        person.designation,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [staff, grantsByStaff, onlyGrantedStaff, matrixSearch]);

  const staffById = useMemo(() => new Map(staff.map((s) => [s.id, s])), [staff]);

  return (
    <PageShell
      title={t("marksAccess.title")}
      subtitle={t("marksAccess.subtitle")}
      icon={<PenLine className="h-5 w-5" />}
      breadcrumbs={[
        { label: t("nav.dashboard"), href: "/dashboard" },
        { label: t("nav.results"), href: "/results" },
        { label: t("marksAccess.title") },
      ]}
      actions={
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap">
          <Link href="/results" className="w-full sm:w-auto">
            <Button variant="outline" size="sm" className="w-full sm:w-auto">
              <ArrowLeft className="h-3.5 w-3.5" />
              પરિણામ હબ
            </Button>
          </Link>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!grants.length}
            onClick={exportCsv}
            className="w-full sm:w-auto"
          >
            <Download className="h-3.5 w-3.5" />
            CSV એક્સપોર્ટ
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void load().then(() => toast.info("માહિતી તાજી થઈ"))}
            className="col-span-2 w-full sm:w-auto"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
            રિફ્રેશ
          </Button>
        </div>
      }
    >
      <div className="space-y-4 pb-24 sm:pb-10">
        {/* Royal Navy Academic Access Hero + Live KPIs */}
        <section
          className="relative overflow-hidden rounded-2xl border border-[#0f294a]/25 p-4 sm:p-5 text-white shadow-lg"
          style={{
            background:
              "radial-gradient(ellipse 65% 90% at 100% 0%, rgb(20 184 166 / 0.25), transparent 55%), radial-gradient(ellipse 55% 75% at 0% 100%, rgb(245 158 11 / 0.14), transparent 55%), linear-gradient(135deg, #08172b 0%, #0f294a 58%, #0d4a5a 100%)",
          }}
        >
          <div className="grid gap-4 lg:grid-cols-12 items-center">
            <div className="lg:col-span-6 space-y-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-300">
                <ShieldCheck className="h-3.5 w-3.5" />
                વિષયવાર માર્ક્સ એન્ટ્રી અધિકાર નિયંત્રણ
              </span>
              <h2 className="text-lg sm:text-xl font-black tracking-tight text-white">
                શિક્ષક &amp; વિષય માર્ક્સ પરવાનગી કેન્દ્ર
              </h2>
              <p className="text-xs text-slate-300 leading-relaxed max-w-xl">
                વર્ગ શિક્ષક સિવાયના અન્ય વિષય શિક્ષકોને ચોક્કસ વર્ગ અને વિષયના માર્ક્સ એન્ટ્રી હક્ક આપો — ટીચર એપમાં ફક્ત તે જ વિષય ખૂલશે.
              </p>
            </div>

            <div className="lg:col-span-6 grid grid-cols-2 sm:grid-cols-4 gap-2.5 tabular-nums">
              <div className="rounded-xl border border-white/15 bg-white/10 p-3 backdrop-blur-xs">
                <span className="block text-[10px] font-bold text-slate-300">
                  કુલ અધિકારો
                </span>
                <strong className="mt-0.5 block text-lg font-black text-amber-300">
                  {summary.totalGrants}
                </strong>
                <span className="block text-[10px] text-sky-200">વિષય-વર્ગ</span>
              </div>

              <div className="rounded-xl border border-white/15 bg-white/10 p-3 backdrop-blur-xs">
                <span className="block text-[10px] font-bold text-slate-300">
                  અધિકાર ધરાવતો સ્ટાફ
                </span>
                <strong className="mt-0.5 block text-lg font-black text-white">
                  {summary.staffWithGrants} / {staff.length}
                </strong>
                <span className="block text-[10px] text-emerald-200">સક્રિય સ્ટાફ</span>
              </div>

              <div className="rounded-xl border border-white/15 bg-white/10 p-3 backdrop-blur-xs">
                <span className="block text-[10px] font-bold text-slate-300">
                  આવરેલા વર્ગો
                </span>
                <strong className="mt-0.5 block text-lg font-black text-white">
                  {summary.classesCovered} / {classes.length}
                </strong>
                <span className="block text-[10px] text-sky-200">કુલ વર્ગો</span>
              </div>

              <div className="rounded-xl border border-white/15 bg-white/10 p-3 backdrop-blur-xs">
                <span className="block text-[10px] font-bold text-slate-300">
                  ટીચર લોગિન તૈયાર
                </span>
                <strong className="mt-0.5 block text-lg font-black text-emerald-300">
                  {summary.teacherReady} / {staff.length}
                </strong>
                <span className="block text-[10px] text-amber-200">
                  {Math.max(staff.length - summary.teacherReady, 0)} બાકી
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Workspace Switcher Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-xs">
          <div className="grid w-full grid-cols-3 gap-1.5 sm:flex sm:w-auto">
            {(
              [
                { id: "assign" as const, icon: PenLine, label: "અધિકાર આપો" },
                { id: "by-class" as const, icon: GraduationCap, label: "વર્ગવાર ચાર્ટ" },
                { id: "by-staff" as const, icon: Users, label: "સ્ટાફવાર યાદી" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs sm:text-sm font-extrabold transition",
                  activeTab === tab.id
                    ? "bg-[#0f294a] text-white shadow-xs"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
                )}
              >
                <tab.icon className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{tab.label}</span>
              </button>
            ))}
          </div>

          <Link
            href="/staff"
            className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
          >
            <KeyRound className="h-3.5 w-3.5 text-teal-700" />
            સ્ટાફ લોગિન મેનેજ કરો
          </Link>
        </div>

        {loading ? (
          <Card className="flex h-64 items-center justify-center rounded-2xl">
            <Spinner size="lg" />
          </Card>
        ) : activeTab === "assign" ? (
          /* TAB 1: ASSIGN & EDIT STUDIO */
          <div className="grid gap-4 lg:grid-cols-12 items-start">
            {/* Left Column: Searchable Staff Directory Picker */}
            <Card className="lg:col-span-5 overflow-hidden rounded-2xl border-slate-200/90 shadow-sm">
              <div className="border-b border-slate-100 bg-slate-50/70 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="flex items-center gap-1.5 text-sm font-black text-slate-900">
                    <Users className="h-4 w-4 text-[#0f294a]" />
                    ૧. સ્ટાફ પસંદ કરો ({filteredStaffList.length})
                  </h3>
                  {staffId && (
                    <button
                      type="button"
                      onClick={() => selectStaff("")}
                      className="text-[11px] font-bold text-slate-500 hover:text-slate-800"
                    >
                      પસંદગી સાફ
                    </button>
                  )}
                </div>

                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                  <input
                    value={staffSearch}
                    onChange={(e) => setStaffSearch(e.target.value)}
                    placeholder="નામ, કોડ કે હોદ્દો શોધો..."
                    className="w-full h-9 pl-8 pr-8 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none"
                  />
                  {staffSearch && (
                    <button
                      type="button"
                      onClick={() => setStaffSearch("")}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { id: "all" as const, label: "બધા" },
                      { id: "with-grants" as const, label: "અધિકાર ધરાવતા" },
                      { id: "no-login" as const, label: "લોગિન બાકી" },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setStaffFilter(f.id)}
                      className={cn(
                        "rounded-full border px-2.5 py-0.5 text-[11px] font-bold transition",
                        staffFilter === f.id
                          ? "border-transparent bg-[#0f294a] text-white"
                          : "border-slate-200 bg-white text-slate-600 hover:border-slate-300",
                      )}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="max-h-[26rem] lg:max-h-[38rem] overflow-y-auto divide-y divide-slate-100">
                {!filteredStaffList.length ? (
                  <p className="py-10 text-center text-xs font-semibold text-slate-500">
                    કોઈ સ્ટાફ મળ્યો નથી
                  </p>
                ) : (
                  filteredStaffList.map((person) => {
                    const isSelected = person.id === staffId;
                    const count = grantsByStaff.get(person.id)?.length || 0;
                    const photoSrc = staffPhotoPublicUrl(person.photoPath);
                    return (
                      <button
                        key={person.id}
                        type="button"
                        onClick={() => selectStaff(person.id)}
                        className={cn(
                          "w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-2.5 transition",
                          isSelected
                            ? "bg-teal-50/90 border-l-4 border-l-teal-600"
                            : "hover:bg-slate-50",
                        )}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-xs font-black text-[#0f294a] overflow-hidden border border-slate-200">
                            {photoSrc ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={photoSrc}
                                alt={person.name}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              staffInitial(person)
                            )}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-xs sm:text-sm font-bold text-slate-900">
                              {person.name}
                            </p>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1">
                              <span className="text-[10px] font-semibold text-slate-500">
                                {person.designation}
                                {person.employeeId ? ` · ${person.employeeId}` : ""}
                              </span>
                              {person.hasTeacherLogin ? (
                                <span className="inline-flex items-center gap-0.5 rounded bg-emerald-100 px-1.5 py-0.2 text-[9px] font-extrabold text-emerald-800">
                                  <Check className="h-2.5 w-2.5" />
                                  Teacher
                                </span>
                              ) : (
                                <span className="rounded bg-amber-100 px-1.5 py-0.2 text-[9px] font-extrabold text-amber-800">
                                  No Login
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="shrink-0 text-right">
                          {count > 0 ? (
                            <span className="inline-flex rounded-full bg-[#0f294a] px-2 py-0.5 text-[10px] font-extrabold text-white tabular-nums">
                              {count} વિષય
                            </span>
                          ) : (
                            <span className="text-[10px] text-slate-400">—</span>
                          )}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </Card>

            {/* Right Column: Class + Subject Access Studio & Current Grants */}
            <div className="lg:col-span-7 space-y-4">
              {!selectedStaff ? (
                <Card className="rounded-2xl border-dashed border-2 border-slate-300 bg-slate-50/60 p-8 sm:p-12 text-center space-y-2.5">
                  <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0f294a]/10 text-[#0f294a]">
                    <UserCheck className="h-6 w-6" />
                  </span>
                  <h3 className="text-base font-black text-slate-900">
                    શરૂ કરવા માટે સ્ટાફ પસંદ કરો
                  </h3>
                  <p className="mx-auto max-w-md text-xs sm:text-sm text-slate-500">
                    ડાબી યાદીમાંથી કોઈપણ શિક્ષક અથવા સ્ટાફ સભ્ય પર ક્લિક કરો, ત્યારબાદ તેમના માટે વર્ગ અને વિષય પસંદ કરી શકશો.
                  </p>
                </Card>
              ) : (
                <>
                  {/* Selected Staff Status Banner */}
                  <Card className="overflow-hidden rounded-2xl border-slate-200 shadow-sm">
                    <div className="bg-gradient-to-r from-[#08172b] via-[#0f294a] to-[#0d4a5a] p-4 text-white">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <ClickableStaffPhoto
                            src={staffPhotoPublicUrl(selectedStaff.photoPath)}
                            name={selectedStaff.name}
                            subtitle={[selectedStaff.designation, selectedStaff.employeeId]
                              .filter(Boolean)
                              .join(" · ")}
                            initial={staffInitial(selectedStaff)}
                          />
                          <div className="min-w-0">
                            <p className="truncate text-base font-black text-white">
                              {selectedStaff.name}
                            </p>
                            {selectedStaff.nameGu && selectedStaff.nameEn && (
                              <p className="truncate text-xs text-sky-200">
                                {selectedStaff.nameEn}
                              </p>
                            )}
                            <div className="mt-1 flex flex-wrap items-center gap-1.5">
                              <span className="rounded-md bg-white/15 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                                {selectedStaff.designation}
                              </span>
                              {selectedStaff.classTeacherOf.length > 0 && (
                                <span className="rounded-md bg-teal-500/25 border border-teal-300/30 px-2 py-0.5 text-[10px] font-bold text-teal-100">
                                  વર્ગ શિક્ષક: {selectedStaff.classTeacherOf.join(", ")}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {groupedSelectedStaffGrants.length > 0 && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={saving}
                            onClick={() => void revokeAllForStaff(selectedStaff)}
                            className="border-rose-300/40 bg-rose-500/20 text-rose-100 hover:bg-rose-500/35 hover:text-white"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            બધા રદ કરો
                          </Button>
                        )}
                      </div>
                    </div>

                    {/* Teacher Login Readiness Strip */}
                    <div
                      className={cn(
                        "flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs",
                        selectedStaff.hasTeacherLogin
                          ? "bg-emerald-50 text-emerald-900 border-t border-emerald-100"
                          : "bg-amber-50 text-amber-950 border-t border-amber-200",
                      )}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {selectedStaff.hasTeacherLogin ? (
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                        ) : (
                          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                        )}
                        <span className="font-semibold">
                          {selectedStaff.hasTeacherLogin
                            ? `${t("marksAccess.teacherLogin")}${selectedStaff.loginEmail ? ` (${selectedStaff.loginEmail})` : ""}`
                            : t("marksAccess.noTeacherLogin")}
                        </span>
                      </div>

                      <Link
                        href={`/staff/${selectedStaff.id}/account`}
                        className={cn(
                          "inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-extrabold shrink-0 transition",
                          selectedStaff.hasTeacherLogin
                            ? "bg-white text-emerald-800 border border-emerald-200 hover:bg-emerald-100"
                            : "bg-amber-600 text-white hover:bg-amber-700 shadow-2xs",
                        )}
                      >
                        <KeyRound className="h-3 w-3" />
                        {selectedStaff.hasTeacherLogin ? "લોગિન જુઓ" : "લોગિન સેટ કરો"}
                      </Link>
                    </div>
                  </Card>

                  {/* Step 2 & 3: Class Picker + Subject Grid */}
                  <Card className="rounded-2xl border-slate-200/90 p-4 sm:p-5 shadow-sm space-y-4">
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="flex items-center gap-1.5 text-sm font-black text-slate-900">
                          <GraduationCap className="h-4 w-4 text-teal-700" />
                          ૨. વર્ગ અને વિષય પસંદ કરો
                        </label>
                        <span className="text-[11px] font-semibold text-slate-500">
                          {classes.length} કુલ વર્ગો
                        </span>
                      </div>

                      {/* Quick Class Chips */}
                      <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto p-0.5">
                        {classes.map((cls) => {
                          const existingCount = staffGrants.filter(
                            (g) => g.classId === cls.id,
                          ).length;
                          const isCt = selectedStaff.classTeacherIds?.includes(cls.id);
                          const active = classId === cls.id;
                          return (
                            <button
                              key={cls.id}
                              type="button"
                              onClick={() => void selectClass(cls.id)}
                              className={cn(
                                "inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-bold transition",
                                active
                                  ? "border-transparent bg-[#0f294a] text-white shadow-xs"
                                  : existingCount > 0
                                    ? "border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100"
                                    : "border-slate-200 bg-white text-slate-700 hover:border-teal-300",
                              )}
                            >
                              <span>{cls.name}</span>
                              {isCt && (
                                <span
                                  className={cn(
                                    "rounded px-1 text-[9px] font-black",
                                    active
                                      ? "bg-white/20 text-amber-200"
                                      : "bg-indigo-100 text-indigo-800",
                                  )}
                                  title="પહેલેથી વર્ગ શિક્ષક"
                                >
                                  CT
                                </span>
                              )}
                              {existingCount > 0 && (
                                <span
                                  className={cn(
                                    "inline-flex h-4 min-w-[1rem] items-center justify-center rounded-full px-1 text-[10px] font-black",
                                    active
                                      ? "bg-amber-400 text-slate-950"
                                      : "bg-emerald-600 text-white",
                                  )}
                                >
                                  {existingCount}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>

                      {/* Accessible Select fallback for large class lists */}
                      <Select
                        value={classId}
                        emptyLabel={t("marksAccess.chooseClass")}
                        options={classes.map((item) => ({
                          value: item.id,
                          label: `${item.name} · ${item.academicYear}${item.classTeacherName ? ` (CT: ${item.classTeacherName})` : ""}`,
                        }))}
                        onChange={(event) => void selectClass(event.target.value)}
                      />
                    </div>

                    {selectedClass && (
                      <div className="space-y-3 pt-2 border-t border-slate-100">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-sm font-black text-slate-900">
                              {selectedClass.name} — {t("marksAccess.subjects")}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              પસંદ કરેલ: <strong>{picked.length}</strong> /{" "}
                              {selectedClass.subjects.length} વિષય
                              {selectedClass.classTeacherName && (
                                <span> · વર્ગ શિક્ષક: {selectedClass.classTeacherName}</span>
                              )}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setPicked(selectedClass.subjects.map((s) => s.code))
                              }
                              className="rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1 text-[11px] font-extrabold text-teal-800 hover:bg-teal-100"
                            >
                              {t("marksAccess.allSubjects")}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const core = selectedClass.subjects
                                  .filter((s) => s.type.toLowerCase() === "core")
                                  .map((s) => s.code);
                                setPicked(
                                  core.length
                                    ? core
                                    : selectedClass.subjects.map((s) => s.code),
                                );
                              }}
                              className="rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-[11px] font-extrabold text-sky-800 hover:bg-sky-100"
                            >
                              ફક્ત મુખ્ય
                            </button>
                            <button
                              type="button"
                              onClick={() => setPicked([])}
                              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-600 hover:bg-slate-100"
                            >
                              સાફ કરો
                            </button>
                          </div>
                        </div>

                        {/* Quick Copy from another teacher in the same class */}
                        {copyCandidatesForClass.length > 0 && (
                          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-indigo-100 bg-indigo-50/70 px-3 py-2 text-xs">
                            <span className="flex items-center gap-1 font-bold text-indigo-900">
                              <Copy className="h-3.5 w-3.5" />
                              આ વર્ગના અન્ય શિક્ષકમાંથી કોપી કરો:
                            </span>
                            <div className="flex flex-wrap gap-1.5">
                              {copyCandidatesForClass.map((cand) => (
                                <button
                                  key={cand.staff.id}
                                  type="button"
                                  onClick={() => {
                                    setPicked(cand.codes);
                                    toast.info(`${cand.staff.name} ના વિષયો કોપી થયા`);
                                  }}
                                  className="rounded-lg border border-indigo-200 bg-white px-2 py-0.5 text-[11px] font-bold text-indigo-900 hover:bg-indigo-100"
                                >
                                  {cand.staff.name} ({cand.codes.length})
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {subjectsLoading ? (
                          <div className="flex items-center justify-center gap-2 py-8 text-xs font-semibold text-slate-500">
                            <Spinner size="sm" />
                            વિષયો લોડ થઈ રહ્યા છે...
                          </div>
                        ) : !selectedClass.subjects.length ? (
                          <p className="rounded-xl bg-slate-50 p-4 text-center text-sm text-slate-500">
                            {t("common.noData")}
                          </p>
                        ) : (
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                            {selectedClass.subjects.map((subject) => {
                              const checked = picked.includes(subject.code);
                              return (
                                <label
                                  key={subject.code}
                                  className={cn(
                                    "flex min-h-[3.25rem] cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2 text-sm transition active:scale-[0.99]",
                                    checked
                                      ? "border-teal-500 bg-teal-50/80 shadow-2xs"
                                      : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60",
                                  )}
                                >
                                  <span className="flex items-center gap-2.5 min-w-0">
                                    <input
                                      type="checkbox"
                                      className="h-4 w-4 rounded border-slate-300 accent-teal-700"
                                      checked={checked}
                                      onChange={() => toggleSubject(subject.code)}
                                    />
                                    <span className="min-w-0">
                                      <span className="block font-bold text-slate-900 truncate">
                                        {subject.name}
                                      </span>
                                      <span className="text-[11px] font-mono text-slate-500">
                                        {subject.code}
                                      </span>
                                    </span>
                                  </span>
                                  <span
                                    className={cn(
                                      "shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase",
                                      subject.type.toLowerCase() === "core"
                                        ? "bg-slate-100 text-slate-600"
                                        : "bg-amber-100 text-amber-800",
                                    )}
                                  >
                                    {subject.type}
                                  </span>
                                </label>
                              );
                            })}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                          <div className="text-xs font-semibold">
                            {hasUnsavedChanges ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-amber-900 font-bold">
                                <Sparkles className="h-3 w-3" />
                                બદલાવ સાચવવાના બાકી છે
                              </span>
                            ) : savedCodesForSelected.length > 0 ? (
                              <span className="inline-flex items-center gap-1 text-emerald-700">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                સાચવેલ છે
                              </span>
                            ) : null}
                          </div>

                          <Button
                            type="button"
                            onClick={() => void save()}
                            loading={saving}
                            disabled={!picked.length}
                            className="bg-teal-700 hover:bg-teal-800"
                          >
                            {saving ? t("marksAccess.saving") : t("marksAccess.save")}
                          </Button>
                        </div>
                      </div>
                    )}
                  </Card>

                  {/* Selected Staff's Current Grants */}
                  <Card className="rounded-2xl border-slate-200/90 p-4 sm:p-5 shadow-sm">
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <h3 className="flex items-center gap-1.5 text-sm font-black text-slate-900">
                        <BookOpen className="h-4 w-4 text-teal-700" />
                        {selectedStaff.name} — {t("marksAccess.current")} (
                        {groupedSelectedStaffGrants.length} વર્ગ)
                      </h3>
                    </div>

                    {!groupedSelectedStaffGrants.length ? (
                      <p className="rounded-xl border border-dashed border-slate-200 py-6 text-center text-xs sm:text-sm text-slate-500">
                        {t("marksAccess.empty")}
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {groupedSelectedStaffGrants.map((group) => (
                          <article
                            key={group.classId}
                            className={cn(
                              "rounded-xl border p-3 transition",
                              classId === group.classId
                                ? "border-teal-300 bg-teal-50/35"
                                : "border-slate-200 bg-white",
                            )}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <p className="font-black text-slate-900 text-sm">
                                  {group.className}
                                </p>
                                {group.academicYear && (
                                  <span className="text-[11px] font-semibold text-slate-500">
                                    {group.academicYear} · {group.codes.length} વિષય
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="h-8 text-xs"
                                  onClick={() => void selectClass(group.classId)}
                                >
                                  સુધારો
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="h-8 text-xs text-rose-700 border-rose-200 hover:bg-rose-50"
                                  disabled={saving}
                                  onClick={() =>
                                    void removeClass(group.classId, group.className)
                                  }
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  {t("marksAccess.remove")}
                                </Button>
                              </div>
                            </div>

                            <div className="mt-2.5 flex flex-wrap gap-1.5">
                              {group.codes.map((code) => (
                                <span
                                  key={code}
                                  className="inline-flex items-center gap-1 rounded-full border border-teal-200 bg-teal-50 pl-2.5 pr-1.5 py-1 text-xs font-bold text-teal-900"
                                >
                                  <span>{subjectName(group.classId, code)}</span>
                                  <button
                                    type="button"
                                    disabled={saving}
                                    onClick={() =>
                                      void removeSingleSubject(group.classId, code)
                                    }
                                    className="inline-flex h-4 w-4 items-center justify-center rounded-full text-teal-700 hover:bg-teal-200 hover:text-teal-950"
                                    title="આ વિષય હટાવો"
                                  >
                                    <X className="h-3 w-3" />
                                  </button>
                                </span>
                              ))}
                            </div>
                          </article>
                        ))}
                      </div>
                    )}
                  </Card>
                </>
              )}
            </div>
          </div>
        ) : activeTab === "by-class" ? (
          /* TAB 2: SCHOOL-WIDE CLASS MATRIX */
          <div className="space-y-4">
            <Card className="rounded-2xl border-slate-200 p-3 sm:p-4 shadow-sm">
              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                  <input
                    value={matrixSearch}
                    onChange={(e) => setMatrixSearch(e.target.value)}
                    placeholder="વર્ગ, વિષય અથવા શિક્ષકનું નામ શોધો..."
                    className="w-full h-10 pl-9 pr-9 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                  {matrixSearch && (
                    <button
                      type="button"
                      onClick={() => setMatrixSearch("")}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>

                <label className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 h-10 text-xs font-bold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-[#0f294a]"
                    checked={onlyGrantedClasses}
                    onChange={(e) => setOnlyGrantedClasses(e.target.checked)}
                  />
                  માત્ર વધારાના અધિકારવાળા વર્ગો ({summary.classesCovered})
                </label>
              </div>
            </Card>

            {!filteredClassesMatrix.length ? (
              <Card className="rounded-2xl p-10 text-center text-sm text-slate-500">
                ફિલ્ટર પ્રમાણે કોઈ વર્ગ મળ્યો નથી
              </Card>
            ) : (
              <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
                {filteredClassesMatrix.map((cls) => {
                  const clsGrants = grantsByClass.get(cls.id) || [];
                  const bySubject = new Map<string, StaffOption[]>();
                  for (const g of clsGrants) {
                    const person = staffById.get(g.staffId);
                    if (!person) continue;
                    const arr = bySubject.get(g.subjectCode) || [];
                    arr.push(person);
                    bySubject.set(g.subjectCode, arr);
                  }
                  return (
                    <Card
                      key={cls.id}
                      className="overflow-hidden rounded-2xl border-slate-200/90 shadow-sm flex flex-col"
                    >
                      <div className="border-b border-slate-100 bg-gradient-to-r from-slate-50 via-white to-sky-50/40 px-4 py-3 flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="text-base font-black text-[#0f294a]">
                              {cls.name}
                            </h3>
                            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                              {cls.academicYear}
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs text-slate-500">
                            વર્ગ શિક્ષક:{" "}
                            <strong className="text-slate-800">
                              {cls.classTeacherName || "સોંપેલ નથી"}
                            </strong>
                          </p>
                        </div>

                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-8 text-xs shrink-0"
                          onClick={() => void jumpToAssign("", cls.id)}
                        >
                          <Plus className="h-3.5 w-3.5" />
                          આપો
                        </Button>
                      </div>

                      <div className="p-3.5 space-y-2 flex-1">
                        {!cls.subjects.length ? (
                          <p className="text-xs text-slate-400">
                            વિષય યાદી ઉપલબ્ધ નથી
                          </p>
                        ) : (
                          cls.subjects.map((sub) => {
                            const assignees = bySubject.get(sub.code) || [];
                            return (
                              <div
                                key={sub.code}
                                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/60 px-2.5 py-2 text-xs"
                              >
                                <div className="min-w-0">
                                  <span className="font-bold text-slate-900">
                                    {sub.name}
                                  </span>
                                  <span className="ml-1.5 font-mono text-[10px] text-slate-400">
                                    {sub.code}
                                  </span>
                                </div>
                                <div className="flex flex-wrap items-center gap-1">
                                  {!assignees.length ? (
                                    <span className="text-[10px] font-semibold text-slate-400">
                                      ફક્ત વર્ગ શિક્ષક
                                    </span>
                                  ) : (
                                    assignees.map((person) => (
                                      <button
                                        key={person.id}
                                        type="button"
                                        onClick={() =>
                                          void jumpToAssign(person.id, cls.id)
                                        }
                                        className={cn(
                                          "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold transition hover:shadow-2xs",
                                          person.hasTeacherLogin
                                            ? "border-teal-200 bg-teal-50 text-teal-900 hover:bg-teal-100"
                                            : "border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100",
                                        )}
                                        title="સુધારવા ક્લિક કરો"
                                      >
                                        {person.name}
                                      </button>
                                    ))
                                  )}
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          /* TAB 3: STAFF-WISE DIRECTORY OF GRANTS */
          <div className="space-y-4">
            <Card className="rounded-2xl border-slate-200 p-3 sm:p-4 shadow-sm">
              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                  <input
                    value={matrixSearch}
                    onChange={(e) => setMatrixSearch(e.target.value)}
                    placeholder="શિક્ષકનું નામ, કોડ કે હોદ્દો શોધો..."
                    className="w-full h-10 pl-9 pr-9 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>

                <label className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 h-10 text-xs font-bold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-[#0f294a]"
                    checked={onlyGrantedStaff}
                    onChange={(e) => setOnlyGrantedStaff(e.target.checked)}
                  />
                  માત્ર અધિકાર ધરાવતા સ્ટાફ ({summary.staffWithGrants})
                </label>
              </div>
            </Card>

            {!filteredStaffMatrix.length ? (
              <Card className="rounded-2xl p-10 text-center text-sm text-slate-500">
                ફિલ્ટર પ્રમાણે કોઈ સ્ટાફ મળ્યો નથી
              </Card>
            ) : (
              <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-3">
                {filteredStaffMatrix.map((person) => {
                  const personGrants = grantsByStaff.get(person.id) || [];
                  const byClass = new Map<string, string[]>();
                  for (const g of personGrants) {
                    const arr = byClass.get(g.classId) || [];
                    arr.push(g.subjectCode);
                    byClass.set(g.classId, arr);
                  }
                  const firstClass = [...byClass.keys()][0] || "";
                  return (
                    <Card
                      key={person.id}
                      className="rounded-2xl border-slate-200/90 p-4 shadow-sm flex flex-col gap-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <ClickableStaffPhoto
                            src={staffPhotoPublicUrl(person.photoPath)}
                            name={person.name}
                            subtitle={person.designation}
                            initial={staffInitial(person)}
                          />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-black text-slate-900">
                              {person.name}
                            </p>
                            <p className="truncate text-[11px] font-semibold text-slate-500">
                              {person.designation}
                              {person.employeeId ? ` · ${person.employeeId}` : ""}
                            </p>
                          </div>
                        </div>

                        <span
                          className={cn(
                            "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-extrabold",
                            person.hasTeacherLogin
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-amber-100 text-amber-900",
                          )}
                        >
                          {person.hasTeacherLogin ? "Teacher Ready" : "No Login"}
                        </span>
                      </div>

                      {person.classTeacherOf.length > 0 && (
                        <p className="rounded-lg bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-900">
                          <Layers className="inline h-3 w-3 mr-1" />
                          વર્ગ શિક્ષક: {person.classTeacherOf.join(", ")}
                        </p>
                      )}

                      <div className="space-y-2 flex-1">
                        {!byClass.size ? (
                          <p className="text-xs text-slate-400">
                            હજુ વધારાના વિષય અધિકાર નથી
                          </p>
                        ) : (
                          [...byClass.entries()].map(([cid, codes]) => {
                            const clsName =
                              classes.find((c) => c.id === cid)?.name || cid;
                            return (
                              <div
                                key={cid}
                                className="rounded-xl border border-slate-100 bg-slate-50/80 p-2.5"
                              >
                                <div className="flex items-center justify-between gap-2 mb-1">
                                  <span className="text-xs font-black text-[#0f294a]">
                                    {clsName}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => void jumpToAssign(person.id, cid)}
                                    className="text-[10px] font-extrabold text-teal-700 hover:underline"
                                  >
                                    સુધારો →
                                  </button>
                                </div>
                                <div className="flex flex-wrap gap-1">
                                  {codes.map((c) => (
                                    <span
                                      key={c}
                                      className="rounded-md bg-white border border-teal-200 px-1.5 py-0.5 text-[10px] font-bold text-teal-900"
                                    >
                                      {subjectName(cid, c)}
                                    </span>
                                  ))}
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-8 flex-1 text-xs"
                          onClick={() => void jumpToAssign(person.id, firstClass)}
                        >
                          <PenLine className="h-3 w-3" />
                          અધિકાર સુધારો
                        </Button>
                        {!person.hasTeacherLogin && (
                          <Link href={`/staff/${person.id}/account`}>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-8 text-xs border-amber-300 bg-amber-50 text-amber-900"
                            >
                              <KeyRound className="h-3 w-3" />
                              લોગિન
                            </Button>
                          </Link>
                        )}
                        {personGrants.length > 0 && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-8 px-2 text-rose-700 border-rose-200 hover:bg-rose-50"
                            onClick={() => void revokeAllForStaff(person)}
                            title="બધા અધિકાર રદ કરો"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Mobile Sticky Unsaved Save Bar */}
      {hasUnsavedChanges && activeTab === "assign" && (
        <div className="fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-1/2 z-30 -translate-x-1/2 sm:hidden">
          <Button
            type="button"
            onClick={() => void save()}
            loading={saving}
            disabled={!picked.length}
            className="rounded-full bg-gradient-to-r from-[#0f294a] to-teal-700 px-5 py-2.5 text-xs font-black text-white shadow-xl border border-white/20"
          >
            <CheckCircle2 className="h-4 w-4 text-emerald-300" />
            {selectedClass?.name} ({picked.length}) — {t("marksAccess.save")}
          </Button>
        </div>
      )}

      <ConfirmDialog />
    </PageShell>
  );
}
