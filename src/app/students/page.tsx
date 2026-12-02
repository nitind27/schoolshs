"use client";

import { useCallback, useEffect, useMemo, useRef, useState, Suspense } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";
import type { SchoolClass, Student } from "@/generated/prisma/client";
import {
  Ban,
  BarChart3,
  BookOpenCheck,
  Calendar,
  CheckSquare,
  CreditCard,
  Download,
  Edit,
  Eye,
  FileSpreadsheet,
  FileWarning,
  Filter,
  Hash,
  Layers,
  LayoutGrid,
  Link2,
  ListOrdered,
  MoreHorizontal,
  Phone,
  Play,
  Plus,
  RefreshCw,
  School,
  Search,
  Sparkles,
  Square,
  Table2,
  Trash2,
  UserX,
  Users,
  X,
} from "lucide-react";
import { PageShell } from "@/components/layout/page-shell";
import { Badge, CategoryBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { GlobalDataTable } from "@/components/ui/global-data-table";
import { InfoModal } from "@/components/ui/info-modal";
import { Spinner } from "@/components/ui/loader";
import { Select } from "@/components/ui/select";
import { toast } from "@/components/ui/toast";
import { useSchoolFeatures } from "@/components/school/use-school-features";
import { DeactivateStudentDialog } from "@/components/students/deactivate-student-dialog";
import { DuplicateGrFinder, type DuplicateGrGroup } from "@/components/students/duplicate-gr-finder";
import { StudentQuickPreviewModal } from "@/components/students/student-quick-modal";
import { StudentsPaginationBar } from "@/components/students/students-pagination";
import { useConfirm } from "@/hooks/use-confirm";
import { useT } from "@/i18n/locale-provider";
import { classGroupKey, classGroupLabel, sortStandards } from "@/lib/class-structure";
import { CATEGORIES, GENDERS, STUDENT_STATUSES } from "@/lib/constants";
import { genderShort, normalizeGender } from "@/lib/gender-utils";
import { studentPendingReasons, type PendingReason } from "@/lib/student-list-filters";
import { studentDisplayFatherName, studentListName } from "@/lib/student-names";
import { cn } from "@/lib/utils";

type DisplayMode = "table" | "cards";

type StudentRow = Student & {
  schoolClass?: Pick<
    SchoolClass,
    "id" | "name" | "standard" | "section" | "stream" | "academicYear"
  > | null;
};

type ClassMeta = SchoolClass & { _count?: { students: number } };

type Summary = {
  total: number;
  male: number;
  female: number;
  other: number;
  noClass: number;
  draftCount?: number;
  pendingCount?: number;
  standards?: string[];
  byStandard?: Record<string, { total: number; pendingDivision: number }>;
  duplicateGrGroups?: number;
  duplicateGrStudents?: number;
  duplicateGrNumbers?: string[];
};

function studentInitial(name: string) {
  const ch = name.trim().charAt(0);
  return ch || "?";
}

function genderTone(gender?: string | null) {
  const g = String(gender || "").toLowerCase();
  if (g.includes("female") || g === "f") return "bg-rose-50 text-rose-700 border-rose-200";
  if (g.includes("male") || g === "m") return "bg-sky-50 text-sky-700 border-sky-200";
  return "bg-slate-100 text-slate-700 border-slate-200";
}

function classLabel(
  student: StudentRow,
  t: (k: string, p?: Record<string, string>) => string,
) {
  if (student.schoolClass?.name) return student.schoolClass.name;
  if (student.standard && student.section) {
    return t("students.classLabel", {
      standard: student.standard,
      section: student.section || "",
    });
  }
  if (student.standard) {
    return t("students.stdPendingDivision", { standard: student.standard });
  }
  return student.courseName || "—";
}

function maskAadhaar(value?: string | null) {
  const digits = String(value || "").replace(/\D/g, "");
  if (digits.length < 4) return value || "—";
  return `XXXX-XXXX-${digits.slice(-4)}`;
}

const PENDING_PILL: Record<PendingReason, { key: string; className: string }> = {
  documents: {
    key: "students.pendingReasonDocuments",
    className: "border-rose-200 bg-rose-50 text-rose-800",
  },
  profile: {
    key: "students.pendingReasonProfile",
    className: "border-violet-200 bg-violet-50 text-violet-800",
  },
  division: {
    key: "students.pendingReasonDivision",
    className: "border-amber-200 bg-amber-50 text-amber-800",
  },
};

function StudentRowActions({
  studentId,
  onQuickPreview,
  onDeactivate,
  onDelete,
  onAssignClass,
  compact = false,
  showAutoApply = true,
}: {
  studentId: string;
  onQuickPreview: () => void;
  onDeactivate: () => void;
  onDelete: () => void;
  onAssignClass?: () => void;
  compact?: boolean;
  showAutoApply?: boolean;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const menuBtnRef = useRef<HTMLButtonElement>(null);

  const placeMenu = useCallback(() => {
    const btn = menuBtnRef.current;
    if (!btn) return;
    const r = btn.getBoundingClientRect();
    const menuW = 192;
    const left = Math.min(
      Math.max(8, compact ? r.left : r.right - menuW),
      window.innerWidth - menuW - 8,
    );
    const below = r.bottom + 6;
    const estimatedH = 220;
    const top =
      below + estimatedH > window.innerHeight - 8
        ? Math.max(8, r.top - estimatedH - 6)
        : below;
    setMenuPos({ top, left });
  }, [compact]);

  useEffect(() => {
    if (!open) return;
    const tmr = window.setTimeout(placeMenu, 0);
    const onPointer = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("resize", placeMenu);
    window.addEventListener("scroll", placeMenu, true);
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(tmr);
      window.removeEventListener("resize", placeMenu);
      window.removeEventListener("scroll", placeMenu, true);
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, placeMenu]);

  return (
    <div
      ref={rootRef}
      className={cn(
        "relative flex items-center gap-1.5",
        compact ? "flex-wrap" : "justify-end",
      )}
    >
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="h-8 gap-1 px-2 text-xs border-sky-200 bg-sky-50/70 text-sky-900 hover:bg-sky-100"
        onClick={onQuickPreview}
        title="ઝલક જુઓ"
      >
        <Sparkles className="h-3 w-3 text-sky-600" />
        ઝલક
      </Button>
      <Link href={`/students/${studentId}`}>
        <Button variant="outline" size="sm" className="h-8 gap-1 px-2 text-xs">
          <Eye className="h-3.5 w-3.5" />
          {t("common.view")}
        </Button>
      </Link>
      <Link href={`/students/${studentId}/edit`}>
        <Button variant="secondary" size="sm" className="h-8 gap-1 px-2 text-xs">
          <Edit className="h-3.5 w-3.5" />
          {t("common.edit")}
        </Button>
      </Link>
      <Button
        ref={menuBtnRef}
        type="button"
        variant="outline"
        size="sm"
        className="h-8 px-2"
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={t("common.more")}
        onClick={() => {
          if (open) {
            setOpen(false);
            return;
          }
          placeMenu();
          setOpen(true);
        }}
      >
        <MoreHorizontal className="h-3.5 w-3.5" />
      </Button>

      {open && menuPos ? (
        <div
          role="menu"
          style={{ top: menuPos.top, left: menuPos.left }}
          className="fixed z-50 min-w-[12rem] overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-xl"
        >
          {onAssignClass ? (
            <button
              type="button"
              role="menuitem"
              className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs font-semibold text-teal-800 hover:bg-teal-50"
              onClick={() => {
                setOpen(false);
                onAssignClass();
              }}
            >
              <Layers className="h-4 w-4 text-teal-600" />
              {t("students.assignDivision")}
            </button>
          ) : null}
          <Link
            href={`/students/${studentId}/analysis`}
            role="menuitem"
            className="flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-indigo-800 hover:bg-indigo-50"
            onClick={() => setOpen(false)}
          >
            <BarChart3 className="h-4 w-4 text-indigo-600" />
            વિદ્યાર્થી વિશ્લેષણ
          </Link>
          <Link
            href={`/id-cards?studentId=${studentId}`}
            role="menuitem"
            className="flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            onClick={() => setOpen(false)}
          >
            <CreditCard className="h-4 w-4 text-pink-600" />
            {t("students.idCard")}
          </Link>
          {showAutoApply ? (
            <Link
              href={`/auto-apply?ids=${studentId}`}
              role="menuitem"
              className="flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              onClick={() => setOpen(false)}
            >
              <Play className="h-4 w-4 text-emerald-600" />
              {t("students.autoFill")}
            </Link>
          ) : null}
          <button
            type="button"
            role="menuitem"
            className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs font-semibold text-amber-800 hover:bg-amber-50"
            onClick={() => {
              setOpen(false);
              onDeactivate();
            }}
          >
            <Ban className="h-4 w-4 text-amber-600" />
            {t("students.deactivate")}
          </button>
          <button
            type="button"
            role="menuitem"
            className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs font-semibold text-red-700 hover:bg-red-50"
            onClick={() => {
              setOpen(false);
              onDelete();
            }}
          >
            <Trash2 className="h-4 w-4 text-red-500" />
            {t("common.delete")}
          </button>
        </div>
      ) : null}
    </div>
  );
}

function ClassAssignControl({
  student,
  t,
  onAssign,
}: {
  student: StudentRow;
  t: (key: string, params?: Record<string, string>) => string;
  onAssign: () => void;
}) {
  const missing = !student.classId;
  const label = classLabel(student, t);
  if (!missing) {
    return (
      <button
        type="button"
        onClick={onAssign}
        className="inline-flex rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-bold text-sky-900 hover:border-sky-400 transition"
        title={t("students.assignDivision")}
      >
        {label}
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={onAssign}
      className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-900 hover:bg-amber-100 transition"
    >
      {label}
      <span className="underline decoration-amber-700/60 underline-offset-2">
        {t("students.setClass")}
      </span>
    </button>
  );
}

function PendingReasonPills({
  student,
  t,
}: {
  student: StudentRow;
  t: (k: string) => string;
}) {
  const reasons = studentPendingReasons(student);
  if (!reasons.length) return null;
  return (
    <div className="mt-1.5 flex flex-wrap gap-1">
      {reasons.map((reason) => (
        <span
          key={reason}
          className={cn(
            "inline-flex rounded-md border px-1.5 py-0.5 text-[10px] font-bold",
            PENDING_PILL[reason].className,
          )}
        >
          {t(PENDING_PILL[reason].key)}
        </span>
      ))}
    </div>
  );
}

export default function StudentsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-32 items-center justify-center">
          <Spinner size="md" />
        </div>
      }
    >
      <StudentsContent />
    </Suspense>
  );
}

function StudentsContent() {
  const t = useT();
  const router = useRouter();
  const pathname = usePathname();
  const { confirm, ConfirmDialog } = useConfirm();
  const [deactivateTarget, setDeactivateTarget] = useState<StudentRow | null>(null);
  const [quickPreviewStudent, setQuickPreviewStudent] = useState<StudentRow | null>(null);
  const { has } = useSchoolFeatures();
  const canAutoApply = has("scholarship_auto_apply");
  const searchParams = useSearchParams();

  const viewMode =
    searchParams.get("duplicateGr") === "1"
      ? "duplicates"
      : searchParams.get("pending") === "1" || searchParams.get("status") === "draft"
        ? "pending"
        : "all";
  const isPendingView = viewMode === "pending";
  const isDuplicateView = viewMode === "duplicates";

  const [displayMode, setDisplayMode] = useState<DisplayMode>("table");
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const [students, setStudents] = useState<StudentRow[]>([]);
  const [classes, setClasses] = useState<ClassMeta[]>([]);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState(() => {
    const st = searchParams.get("status");
    return st && st !== "draft" ? st : "";
  });
  const [categoryFilter, setCategoryFilter] = useState(
    () => searchParams.get("category") || "",
  );
  const [classFilter, setClassFilter] = useState(
    () => searchParams.get("classId") || "",
  );
  const [standardFilter, setStandardFilter] = useState(
    () => searchParams.get("standard") || "",
  );
  const [genderFilter, setGenderFilter] = useState(
    () => searchParams.get("gender") || "",
  );
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [noClassOnly, setNoClassOnly] = useState(false);
  const [pendingDivisionOnly, setPendingDivisionOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [userRole, setUserRole] = useState<string | null>(null);

  const [divisionModalOpen, setDivisionModalOpen] = useState(false);
  const [divisionIntent, setDivisionIntent] = useState<"assign" | "admit">("assign");
  const [assigningDivision, setAssigningDivision] = useState(false);
  const [pickClassId, setPickClassId] = useState("");
  const [duplicateGroups, setDuplicateGroups] = useState<DuplicateGrGroup[]>([]);
  const [duplicateLoading, setDuplicateLoading] = useState(false);

  // Sync URL query params cleanly if navigated from dashboard links
  const spKey = searchParams.toString();
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const sp = new URLSearchParams(spKey);
      const classId = sp.get("classId") || "";
      const cat = sp.get("category") || "";
      const std = sp.get("standard") || "";
      const g = sp.get("gender") || "";
      const st = sp.get("status");
      setClassFilter(classId);
      setCategoryFilter(cat);
      setStandardFilter(std);
      setGenderFilter(g);
      setStatusFilter(st && st !== "draft" ? st : "");
    }, 0);
    return () => window.clearTimeout(timer);
  }, [spKey]);

  const switchView = useCallback(
    (mode: "all" | "pending" | "duplicates") => {
      const params = new URLSearchParams(searchParams.toString());
      params.delete("status");
      params.delete("pending");
      params.delete("duplicateGr");
      if (mode === "pending") params.set("pending", "1");
      if (mode === "duplicates") params.set("duplicateGr", "1");
      setPage(1);
      setSelected(new Set());
      const q = params.toString();
      router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  useEffect(() => {
    fetch("/api/classes")
      .then((r) => r.json())
      .then((d) => setClasses(d.classes || []))
      .catch(() => setClasses([]));
  }, []);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((d) => setUserRole(d?.user?.role ?? null))
      .catch(() => setUserRole(null));
  }, []);

  const buildStudentsQuery = useCallback(() => {
    const params = new URLSearchParams({
      page: String(page),
      limit: String(pageSize),
    });
    params.set("summary", "1");
    if (search.trim()) params.set("search", search.trim());
    if (isPendingView) {
      params.set("pending", "1");
    } else if (statusFilter) {
      params.set("status", statusFilter);
    }
    if (categoryFilter) params.set("category", categoryFilter);
    if (classFilter) params.set("classId", classFilter);
    else if (standardFilter) params.set("standard", standardFilter);
    if (genderFilter) params.set("gender", genderFilter);
    if (noClassOnly) params.set("noClass", "1");
    if (pendingDivisionOnly) params.set("pendingDivision", "1");
    return params.toString();
  }, [
    page,
    pageSize,
    search,
    isPendingView,
    statusFilter,
    categoryFilter,
    classFilter,
    standardFilter,
    genderFilter,
    noClassOnly,
    pendingDivisionOnly,
  ]);

  const fetchStudents = useCallback(async () => {
    if (isDuplicateView) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`/api/students?${buildStudentsQuery()}`);
      const data = await res.json();
      if (!res.ok) {
        setStudents([]);
        setTotal(0);
      } else {
        setStudents(data.students ?? []);
        setTotal(data.total ?? 0);
        if (data.summary) setSummary(data.summary);
      }
    } catch {
      setStudents([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [buildStudentsQuery, isDuplicateView]);

  useEffect(() => {
    const timer = window.setTimeout(
      () => {
        void fetchStudents();
      },
      search ? 280 : 0,
    );
    return () => window.clearTimeout(timer);
  }, [fetchStudents, search]);

  useEffect(() => {
    if (!isDuplicateView) return;
    let cancelled = false;
    const tmr = window.setTimeout(() => setDuplicateLoading(true), 0);
    fetch("/api/students/duplicate-grs")
      .then((r) => r.json())
      .then((d) => {
        if (!cancelled) {
          setDuplicateGroups(Array.isArray(d.groups) ? d.groups : []);
        }
      })
      .catch(() => {
        if (!cancelled) setDuplicateGroups([]);
      })
      .finally(() => {
        if (!cancelled) setDuplicateLoading(false);
      });
    return () => {
      cancelled = true;
      window.clearTimeout(tmr);
    };
  }, [isDuplicateView]);

  const applyClassFilter = (id: string) => {
    setClassFilter(id);
    setNoClassOnly(false);
    if (id) {
      const cls = classes.find((c) => c.id === id);
      if (cls?.standard) setStandardFilter(cls.standard);
    }
    setPendingDivisionOnly(false);
    setPage(1);
    setSelected(new Set());
  };

  const activeFilters = [
    statusFilter,
    categoryFilter,
    classFilter,
    genderFilter,
    standardFilter && !classFilter ? standardFilter : "",
    noClassOnly ? "noClass" : "",
    pendingDivisionOnly ? "pendingDivision" : "",
  ].filter(Boolean).length;

  const selectedClass = classes.find((c) => c.id === classFilter);

  const duplicateGrSet = useMemo(
    () => new Set(summary?.duplicateGrNumbers ?? []),
    [summary?.duplicateGrNumbers],
  );

  const clearFilters = () => {
    setCategoryFilter("");
    setClassFilter("");
    setStandardFilter("");
    setGenderFilter("");
    setNoClassOnly(false);
    setPendingDivisionOnly(false);
    setSearch("");
    setStatusFilter("");
    setPage(1);
    setSelected(new Set());
    if (isPendingView) {
      router.replace(`${pathname}?pending=1`, { scroll: false });
    } else {
      router.replace(pathname, { scroll: false });
    }
  };

  const statusFilterOptions = useMemo(
    () =>
      STUDENT_STATUSES.filter((s) => s.value !== "draft").map((s) => ({
        value: s.value,
        label: t(`status.${s.value}`),
      })),
    [t],
  );

  const standardOptions = useMemo(() => {
    if (summary?.standards?.length) return summary.standards;
    return sortStandards(classes.map((c) => c.standard));
  }, [summary, classes]);

  const countForStandard = (std: string) => {
    const fromSummary = summary?.byStandard?.[std]?.total;
    if (typeof fromSummary === "number") return fromSummary;
    return classes
      .filter((c) => c.standard === std)
      .reduce((n, c) => n + (c._count?.students ?? 0), 0);
  };

  const classesForFilter = useMemo(() => {
    const list = standardFilter
      ? classes.filter((c) => c.standard === standardFilter)
      : classes;
    return [...list].sort((a, b) => {
      const na = Number(a.standard) - Number(b.standard);
      if (na !== 0) return na;
      return `${a.stream || ""}${a.section}`.localeCompare(
        `${b.stream || ""}${b.section}`,
      );
    });
  }, [classes, standardFilter]);

  const selectedRows = useMemo(
    () => students.filter((s) => selected.has(s.id)),
    [students, selected],
  );

  const selectedStandards = useMemo(() => {
    const set = new Set(
      selectedRows.map((s) => String(s.standard || "").trim()).filter(Boolean),
    );
    return [...set];
  }, [selectedRows]);

  const divisionClasses = useMemo(() => {
    let list = classes;
    if (selectedStandards.length === 1) {
      list = classes.filter((c) => c.standard === selectedStandards[0]);
      const streams = new Set(
        selectedRows
          .map((s) => String(s.courseType || "").trim())
          .filter((v) => ["Arts", "Commerce", "Science"].includes(v)),
      );
      if (["11", "12"].includes(selectedStandards[0]) && streams.size === 1) {
        const stream = [...streams][0];
        const filtered = list.filter((c) => (c.stream || "") === stream);
        if (filtered.length) list = filtered;
      }
    }
    return [...list].sort((a, b) => {
      const na = Number(a.standard) - Number(b.standard);
      if (na !== 0) return na;
      const streamCmp = `${a.stream || ""}`.localeCompare(`${b.stream || ""}`);
      if (streamCmp !== 0) return streamCmp;
      return a.section.localeCompare(b.section);
    });
  }, [classes, selectedStandards, selectedRows]);

  const divisionGroups = useMemo(() => {
    const map = new Map<string, { label: string; classes: ClassMeta[] }>();
    for (const c of divisionClasses) {
      const key = classGroupKey(c.standard, c.stream);
      if (!map.has(key)) {
        map.set(key, {
          label: classGroupLabel(c.standard, c.stream),
          classes: [],
        });
      }
      map.get(key)!.classes.push(c);
    }
    return [...map.values()];
  }, [divisionClasses]);

  const pickedDivision = divisionClasses.find((c) => c.id === pickClassId) || null;

  const openAssignFor = useCallback((ids: string[], intent: "assign" | "admit" = "assign") => {
    setSelected(new Set(ids));
    setDivisionIntent(intent);
    setPickClassId("");
    setDivisionModalOpen(true);
  }, []);

  const openDivisionModal = (intent: "assign" | "admit" = "assign") => {
    openAssignFor(Array.from(selected), intent);
  };

  const assignDivision = async () => {
    if (!pickedDivision || selected.size === 0) return;
    const admitDrafts = divisionIntent === "admit";
    setAssigningDivision(true);
    try {
      const res = await fetch("/api/students/assign-division", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentIds: Array.from(selected),
          classId: pickedDivision.id,
          admitDrafts,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(
          data.error ||
            (admitDrafts
              ? t("students.admitDraftsFailed")
              : t("students.assignDivisionFailed")),
        );
        return;
      }
      setDivisionModalOpen(false);
      setSelected(new Set());
      setPickClassId("");
      toast.success(
        t("students.assignDivisionSuccess", {
          count: String(data.updated ?? selected.size),
          name: pickedDivision.name,
        }),
      );
      await fetchStudents();
    } catch {
      toast.error(
        admitDrafts
          ? t("students.admitDraftsFailed")
          : t("students.assignDivisionFailed"),
      );
    } finally {
      setAssigningDivision(false);
    }
  };

  const toggleSelect = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAll = useCallback(() => {
    setSelected((prev) =>
      prev.size === students.length && students.length > 0
        ? new Set()
        : new Set(students.map((s) => s.id)),
    );
  }, [students]);

  const deleteStudent = useCallback(
    async (student: StudentRow) => {
      const name = studentListName(student);
      const gr = student.grNumber ? ` · GR ${student.grNumber}` : "";
      await confirm({
        title: t("students.deleteTitle"),
        message: t("students.confirmDeleteDetail", { name, gr }),
        confirmLabel: t("common.delete"),
        cancelLabel: t("common.cancel"),
        variant: "destructive",
        onConfirm: async () => {
          const res = await fetch(`/api/students/${student.id}`, {
            method: "DELETE",
          });
          if (!res.ok) {
            const data = await res.json().catch(() => ({}));
            throw new Error(
              typeof data.error === "string"
                ? data.error
                : t("students.deleteFailed"),
            );
          }
          setSelected((prev) => {
            const next = new Set(prev);
            next.delete(student.id);
            return next;
          });
          await fetchStudents();
        },
      });
    },
    [confirm, fetchStudents, t],
  );

  const finishDeactivate = async (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
    await fetchStudents();
  };

  const exportSelected = () => {
    const params = new URLSearchParams();
    if (selected.size > 0) {
      params.set("ids", Array.from(selected).join(","));
    } else {
      if (classFilter) params.set("classId", classFilter);
      else if (standardFilter) params.set("standard", standardFilter);
      if (noClassOnly) params.set("noClass", "1");
      if (pendingDivisionOnly) params.set("pendingDivision", "1");
      if (isPendingView) params.set("pending", "1");
    }
    const q = params.toString();
    window.open(`/api/students/export${q ? `?${q}` : ""}`, "_blank");
  };

  const columns = useMemo<ColumnDef<StudentRow>[]>(
    () => [
      {
        id: "select",
        enableSorting: false,
        size: 44,
        header: () => (
          <button
            type="button"
            onClick={toggleAll}
            className="p-0.5"
            aria-label="Select all"
          >
            {selected.size === students.length && students.length > 0 ? (
              <CheckSquare className="h-4 w-4 text-teal-600" />
            ) : (
              <Square className="h-4 w-4 text-slate-400" />
            )}
          </button>
        ),
        cell: ({ row }) => (
          <button
            type="button"
            onClick={() => toggleSelect(row.original.id)}
            className="p-0.5"
            aria-label="Select student"
          >
            {selected.has(row.original.id) ? (
              <CheckSquare className="h-4 w-4 text-teal-600" />
            ) : (
              <Square className="h-4 w-4 text-slate-400" />
            )}
          </button>
        ),
      },
      {
        id: "student",
        header: t("common.name"),
        accessorFn: (s) => studentListName(s),
        cell: ({ row }) => {
          const s = row.original;
          const name = studentListName(s);
          const father = studentDisplayFatherName(s);
          return (
            <div className="flex min-w-[14rem] max-w-sm items-start gap-3">
              <button
                type="button"
                onClick={() => setQuickPreviewStudent(s)}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0f294a] to-[#0d7377] text-sm font-black text-amber-300 shadow-xs hover:scale-105 transition"
                title="ઝલક જુઓ"
              >
                {studentInitial(name)}
              </button>
              <div className="min-w-0">
                <button
                  type="button"
                  onClick={() => setQuickPreviewStudent(s)}
                  className="text-left text-[15px] font-bold leading-snug text-slate-900 hover:text-teal-700 transition"
                >
                  {name}
                </button>
                {father ? (
                  <p className="mt-0.5 text-xs text-slate-500">
                    {t("fields.fatherName")}:{" "}
                    <span className="font-semibold text-slate-700">{father}</span>
                  </p>
                ) : null}
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <span
                    className={cn(
                      "inline-flex items-center rounded-md border px-1.5 py-0.5 font-mono text-[11px] font-semibold",
                      s.grNumber && duplicateGrSet.has(s.grNumber)
                        ? "border-amber-300 bg-amber-50 text-amber-900"
                        : "border-slate-200 bg-white text-slate-700",
                    )}
                  >
                    GR {s.grNumber || "—"}
                    {s.grNumber && duplicateGrSet.has(s.grNumber) ? (
                      <span className="ml-1 text-[9px] font-bold uppercase">2+</span>
                    ) : null}
                  </span>
                  <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[11px] text-slate-600">
                    Roll {s.rollNumber || "—"}
                  </span>
                </div>
                <PendingReasonPills student={s} t={t} />
              </div>
            </div>
          );
        },
      },
      {
        id: "class",
        header: t("fields.class"),
        accessorFn: (s) => classLabel(s, t),
        cell: ({ row }) => (
          <div className="space-y-1.5">
            <ClassAssignControl
              student={row.original}
              t={t}
              onAssign={() => openAssignFor([row.original.id])}
            />
            <div>
              <span
                className={cn(
                  "inline-flex h-6 min-w-[1.75rem] items-center justify-center rounded-md border px-1.5 text-[11px] font-bold",
                  genderTone(row.original.gender),
                )}
              >
                {genderShort(normalizeGender(row.original.gender))}
              </span>
            </div>
          </div>
        ),
      },
      {
        id: "details",
        header: t("common.details"),
        enableSorting: false,
        cell: ({ row }) => {
          const s = row.original;
          return (
            <div className="min-w-[11rem] space-y-1.5 text-xs">
              <div className="flex items-center gap-1.5 text-slate-700">
                <Phone className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                <span className="font-semibold tabular-nums">
                  {s.mobileNumber || "—"}
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-slate-600">
                <Calendar className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                <span>{s.dateOfBirth || "—"}</span>
              </div>
              <p className="font-mono text-[11px] tracking-wide text-slate-500">
                {maskAadhaar(s.aadhaarNumber)}
              </p>
              {s.category ? <CategoryBadge category={s.category} /> : null}
            </div>
          );
        },
      },
      {
        header: t("common.status"),
        accessorKey: "status",
        cell: ({ row }) => <Badge status={row.original.status} />,
      },
      {
        id: "actions",
        header: () => (
          <span className="block text-right">{t("common.actions")}</span>
        ),
        enableSorting: false,
        cell: ({ row }) => (
          <StudentRowActions
            studentId={row.original.id}
            showAutoApply={canAutoApply}
            onQuickPreview={() => setQuickPreviewStudent(row.original)}
            onDeactivate={() => setDeactivateTarget(row.original)}
            onDelete={() => void deleteStudent(row.original)}
            onAssignClass={() => openAssignFor([row.original.id])}
          />
        ),
      },
    ],
    [selected, students.length, t, canAutoApply, duplicateGrSet, toggleAll, deleteStudent, openAssignFor],
  );

  const malePct =
    summary && summary.total > 0
      ? Math.round((summary.male / summary.total) * 100)
      : 0;

  return (
    <PageShell
      title={t("students.title")}
      subtitle={
        isDuplicateView
          ? t("students.duplicateGrSubtitle")
          : isPendingView
            ? t("students.pendingWorkSubtitle")
            : t("students.subtitle")
      }
      breadcrumbs={[
        {
          label: t("nav.dashboard"),
          href: userRole === "clerk" ? "/clerk" : "/dashboard",
        },
        { label: t("nav.students") },
      ]}
      icon={<Users className="h-5 w-5" />}
      actions={
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap">
          <Link href="/students/inactive" className="w-full sm:w-auto">
            <Button
              variant="outline"
              size="sm"
              className="w-full whitespace-nowrap border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100 sm:w-auto"
            >
              <UserX className="h-3.5 w-3.5" />
              {t("students.inactiveStudents")}
            </Button>
          </Link>
          <Button
            variant="outline"
            size="sm"
            onClick={exportSelected}
            className="w-full whitespace-nowrap sm:w-auto"
          >
            <Download className="h-3.5 w-3.5" />
            {t("common.export")}
          </Button>
          <Link
            href={
              classFilter
                ? `/students/new?classId=${classFilter}`
                : standardFilter
                  ? `/students/new?standard=${encodeURIComponent(standardFilter)}`
                  : "/students/new"
            }
            className="col-span-2 w-full sm:w-auto"
          >
            <Button size="sm" className="w-full whitespace-nowrap sm:w-auto">
              <Plus className="h-4 w-4 shrink-0" />
              <span>{t("students.addStudent")}</span>
            </Button>
          </Link>
        </div>
      }
    >
      <div className="space-y-3.5 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        {/* Royal Navy Student Directory Command Hero */}
        <section
          className="relative overflow-hidden rounded-2xl border border-[#0f294a]/20 p-4 sm:p-5 text-slate-50 shadow-lg"
          style={{
            background:
              "radial-gradient(ellipse 65% 90% at 100% 0%, rgb(20 184 166 / 0.24), transparent 55%), radial-gradient(ellipse 55% 75% at 0% 100%, rgb(245 158 11 / 0.14), transparent 55%), linear-gradient(135deg, #08172b 0%, #0f294a 58%, #0d4a5a 100%)",
          }}
        >
          <div className="grid gap-4 lg:grid-cols-12 items-center">
            <div className="lg:col-span-7 space-y-2.5">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-300">
                <Users className="h-3.5 w-3.5" />
                વિદ્યાર્થી રજિસ્ટર અને સ્કોલરશીપ ડિરેક્ટરી
              </span>
              <h2 className="text-lg sm:text-xl font-black tracking-tight text-white">
                કુલ {(summary?.total ?? total).toLocaleString("en-IN")} સક્રિય વિદ્યાર્થીઓ · {classes.length} વર્ગ
              </h2>
              {/* Quick Student Module Tools Strip */}
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {[
                  {
                    href: "/students/roll-numbers",
                    icon: ListOrdered,
                    label: "રોલ નંબર",
                  },
                  {
                    href: "/id-cards",
                    icon: CreditCard,
                    label: "આઈડી કાર્ડ્સ",
                  },
                  {
                    href: "/students/caste",
                    icon: BookOpenCheck,
                    label: "જાતિ / કેટેગરી",
                  },
                  {
                    href: "/students/scholarship-gaps",
                    icon: FileSpreadsheet,
                    label: "સ્કોલરશીપ ગેપ્સ",
                  },
                  {
                    href: "/students/board-records",
                    icon: School,
                    label: "બોર્ડ રેકોર્ડ્સ",
                  },
                  {
                    href: "/students/edit-links",
                    icon: Link2,
                    label: "એડિટ લિંક્સ",
                  },
                ].map((tool) => (
                  <Link
                    key={tool.href}
                    href={tool.href}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-2.5 py-1.5 text-[11px] font-bold text-sky-100 hover:bg-white/20 hover:text-white transition"
                  >
                    <tool.icon className="h-3.5 w-3.5 text-amber-300" />
                    {tool.label}
                  </Link>
                ))}
              </div>
            </div>

            <div className="lg:col-span-5 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-2 tabular-nums">
              <div className="rounded-xl border border-white/15 bg-white/10 p-2.5 backdrop-blur-xs">
                <span className="block text-[10px] font-bold text-slate-300">
                  કુમાર / કન્યા
                </span>
                <strong className="mt-0.5 block text-sm sm:text-base font-black text-white">
                  {summary?.male ?? "—"} / {summary?.female ?? "—"}
                </strong>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-rose-400/50">
                  <div
                    className="h-full rounded-full bg-sky-400"
                    style={{ width: `${malePct}%` }}
                  />
                </div>
              </div>
              <div className="rounded-xl border border-white/15 bg-white/10 p-2.5 backdrop-blur-xs">
                <span className="block text-[10px] font-bold text-slate-300">
                  અધૂરી / વર્ગ વગર
                </span>
                <strong className="mt-0.5 block text-sm sm:text-base font-black text-amber-300">
                  {summary?.pendingCount ?? summary?.draftCount ?? 0} / {summary?.noClass ?? 0}
                </strong>
                <span className="mt-0.5 block text-[10px] text-sky-200">
                  ડુપ્લિકેટ GR: {summary?.duplicateGrGroups ?? 0}
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Primary Tabs + Display View Switcher Bar */}
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div
            role="tablist"
            aria-label={t("nav.students")}
            className="inline-flex w-full sm:w-auto overflow-x-auto rounded-2xl border border-slate-200 bg-white p-1 shadow-xs"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === "all"}
              onClick={() => switchView("all")}
              className={cn(
                "inline-flex min-h-9 shrink-0 items-center gap-2 rounded-xl px-3.5 py-1.5 text-xs sm:text-sm font-bold transition",
                viewMode === "all"
                  ? "bg-gradient-to-r from-[#0f294a] to-[#0d7377] text-white shadow-sm"
                  : "text-slate-600 hover:bg-slate-50",
              )}
            >
              {t("nav.studentsAll")}
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums",
                  viewMode === "all"
                    ? "bg-white/20 text-white"
                    : "bg-slate-100 text-slate-700",
                )}
              >
                {(summary?.total ?? total).toLocaleString("en-IN")}
              </span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={isPendingView}
              onClick={() => switchView("pending")}
              className={cn(
                "inline-flex min-h-9 shrink-0 items-center gap-2 rounded-xl px-3.5 py-1.5 text-xs sm:text-sm font-bold transition",
                isPendingView
                  ? "bg-gradient-to-r from-rose-600 to-orange-500 text-white shadow-sm"
                  : "text-slate-600 hover:bg-slate-50",
              )}
            >
              <FileWarning className="h-3.5 w-3.5" />
              {t("students.pendingWork")}
              {(summary?.pendingCount ?? summary?.draftCount ?? 0) > 0 ||
              (isPendingView && total > 0) ? (
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums",
                    isPendingView ? "bg-white/20" : "bg-rose-100 text-rose-700",
                  )}
                >
                  {(isPendingView
                    ? total
                    : summary?.pendingCount ?? summary?.draftCount ?? 0
                  ).toLocaleString("en-IN")}
                </span>
              ) : null}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={isDuplicateView}
              onClick={() => switchView("duplicates")}
              className={cn(
                "inline-flex min-h-9 shrink-0 items-center gap-2 rounded-xl px-3.5 py-1.5 text-xs sm:text-sm font-bold transition",
                isDuplicateView
                  ? "bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-sm"
                  : "text-slate-600 hover:bg-slate-50",
              )}
            >
              <Hash className="h-3.5 w-3.5" />
              {t("students.duplicateGrTab")}
              {(summary?.duplicateGrGroups ?? 0) > 0 ||
              (isDuplicateView && duplicateGroups.length > 0) ? (
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums",
                    isDuplicateView ? "bg-white/20" : "bg-amber-100 text-amber-800",
                  )}
                >
                  {(isDuplicateView
                    ? duplicateGroups.length
                    : summary?.duplicateGrGroups ?? 0
                  ).toLocaleString("en-IN")}
                </span>
              ) : null}
            </button>
          </div>

          {/* Display View Switcher (Table vs Cards) */}
          {!isDuplicateView && (
            <div className="flex items-center justify-between gap-2 sm:justify-end">
              <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-2xs">
                <button
                  type="button"
                  onClick={() => setDisplayMode("table")}
                  className={cn(
                    "inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-bold transition",
                    displayMode === "table"
                      ? "bg-[#0f294a] text-white"
                      : "text-slate-600 hover:bg-slate-50",
                  )}
                >
                  <Table2 className="h-3.5 w-3.5" />
                  ટેબલ વ્યૂ
                </button>
                <button
                  type="button"
                  onClick={() => setDisplayMode("cards")}
                  className={cn(
                    "inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-bold transition",
                    displayMode === "cards"
                      ? "bg-[#0f294a] text-white"
                      : "text-slate-600 hover:bg-slate-50",
                  )}
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                  કાર્ડ વ્યૂ
                </button>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9"
                onClick={() => void fetchStudents()}
              >
                <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
                <span className="hidden sm:inline">રિફ્રેશ</span>
              </Button>
            </div>
          )}
        </div>

        {isPendingView ? (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-900">
            {t("students.pendingWorkBanner")}
          </div>
        ) : null}
        {!isDuplicateView && (summary?.duplicateGrGroups ?? 0) > 0 ? (
          <button
            type="button"
            onClick={() => switchView("duplicates")}
            className="flex w-full items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-left text-xs text-amber-950 hover:bg-amber-100 transition"
          >
            <Hash className="h-3.5 w-3.5 shrink-0 text-amber-600" />
            <span className="min-w-0 truncate">
              <span className="font-bold">{t("students.duplicateGrBannerTitle")}</span>
              <span className="text-amber-800/80">
                {" — "}
                {t("students.duplicateGrBanner", {
                  students: String(summary?.duplicateGrStudents ?? 0),
                  groups: String(summary?.duplicateGrGroups ?? 0),
                })}
              </span>
            </span>
          </button>
        ) : null}

        {/* Filter Card (Non-blocking scrolling on mobile + collapsible advanced filters on <md) */}
        {!isDuplicateView ? (
          <Card className="overflow-hidden rounded-2xl border-slate-200/90 shadow-sm">
            {/* Quick Stat Pills */}
            <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-100 bg-slate-50/80 px-3 py-2">
              {[
                {
                  key: "total",
                  label: t("students.statTotal"),
                  value: summary?.total ?? total,
                  active:
                    !genderFilter &&
                    !noClassOnly &&
                    !pendingDivisionOnly &&
                    !classFilter &&
                    !standardFilter &&
                    !statusFilter &&
                    viewMode === "all",
                  onClick: () => {
                    if (isPendingView) switchView("all");
                    else clearFilters();
                  },
                  tone: "bg-indigo-50 text-indigo-800 border-indigo-200",
                  activeTone: "bg-[#0f294a] text-white border-[#0f294a]",
                },
                {
                  key: "boys",
                  label: t("students.statBoys"),
                  value: summary?.male ?? "—",
                  active: genderFilter === "Male",
                  onClick: () => {
                    setGenderFilter((g) => (g === "Male" ? "" : "Male"));
                    setNoClassOnly(false);
                    setPage(1);
                  },
                  tone: "bg-sky-50 text-sky-800 border-sky-200",
                  activeTone: "bg-sky-600 text-white border-sky-600",
                },
                {
                  key: "girls",
                  label: t("students.statGirls"),
                  value: summary?.female ?? "—",
                  active: genderFilter === "Female",
                  onClick: () => {
                    setGenderFilter((g) => (g === "Female" ? "" : "Female"));
                    setNoClassOnly(false);
                    setPage(1);
                  },
                  tone: "bg-rose-50 text-rose-800 border-rose-200",
                  activeTone: "bg-rose-600 text-white border-rose-600",
                },
                {
                  key: "noclass",
                  label: t("students.statNoClass"),
                  value: summary?.noClass ?? "—",
                  active: noClassOnly,
                  onClick: () => {
                    setNoClassOnly((v) => !v);
                    setClassFilter("");
                    setStandardFilter("");
                    setPendingDivisionOnly(false);
                    setPage(1);
                  },
                  tone: "bg-amber-50 text-amber-800 border-amber-200",
                  activeTone: "bg-amber-500 text-white border-amber-500",
                },
                {
                  key: "pending",
                  label: t("students.statPending"),
                  value: summary?.pendingCount ?? summary?.draftCount ?? 0,
                  active: isPendingView,
                  onClick: () => switchView("pending"),
                  tone: "bg-orange-50 text-orange-800 border-orange-200",
                  activeTone: "bg-orange-500 text-white border-orange-500",
                },
              ].map((s) => (
                <button
                  key={s.key}
                  type="button"
                  onClick={s.onClick}
                  className={cn(
                    "inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-bold transition",
                    s.active ? s.activeTone : s.tone,
                  )}
                >
                  <span className="opacity-85">{s.label}</span>
                  <span className="tabular-nums">
                    {typeof s.value === "number"
                      ? s.value.toLocaleString("en-IN")
                      : s.value}
                  </span>
                </button>
              ))}
              <span className="ml-auto hidden text-xs font-semibold text-slate-500 sm:inline">
                <span className="font-black tabular-nums text-slate-800">
                  {total.toLocaleString("en-IN")}
                </span>{" "}
                {t("students.statFiltered")}
              </span>
            </div>

            <div className="space-y-2.5 p-3">
              {/* Search + Mobile Filter Toggle */}
              <div className="flex gap-2">
                <div className="relative min-w-0 flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    placeholder={t("students.searchPlaceholder")}
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setPage(1);
                    }}
                    className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-500/15"
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setMobileFiltersOpen((v) => !v)}
                  className="h-10 md:hidden shrink-0 gap-1.5"
                >
                  <Filter className="h-3.5 w-3.5" />
                  ફિલ્ટર{activeFilters > 0 ? ` (${activeFilters})` : ""}
                </Button>
                {(activeFilters > 0 || search) && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-10 shrink-0 px-2.5 text-rose-600 hover:bg-rose-50"
                    onClick={clearFilters}
                  >
                    <X className="h-4 w-4" />
                    <span className="hidden sm:inline">{t("students.clear")}</span>
                  </Button>
                )}
              </div>

              {/* Standard + Filters (always visible on md+, toggled on mobile) */}
              <div
                className={cn(
                  "space-y-2.5",
                  mobileFiltersOpen ? "block" : "hidden md:block",
                )}
              >
                {standardOptions.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setStandardFilter("");
                        setClassFilter("");
                        setNoClassOnly(false);
                        setPendingDivisionOnly(false);
                        setPage(1);
                        setSelected(new Set());
                      }}
                      className={cn(
                        "inline-flex h-7 items-center rounded-lg px-2.5 text-[11px] font-bold transition",
                        !standardFilter && !noClassOnly
                          ? "bg-teal-600 text-white"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200",
                      )}
                    >
                      {t("students.allStandards")}
                      {summary?.total != null
                        ? ` · ${summary.total.toLocaleString("en-IN")}`
                        : ""}
                    </button>
                    {standardOptions.map((std) => {
                      const count = countForStandard(std);
                      const pending = summary?.byStandard?.[std]?.pendingDivision ?? 0;
                      const active = standardFilter === std && !noClassOnly;
                      return (
                        <div key={std} className="inline-flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => {
                              setStandardFilter(std);
                              setClassFilter("");
                              setNoClassOnly(false);
                              setPendingDivisionOnly(false);
                              setPage(1);
                              setSelected(new Set());
                            }}
                            className={cn(
                              "inline-flex h-7 items-center rounded-lg px-2 text-[11px] font-bold transition",
                              active && !pendingDivisionOnly
                                ? "bg-teal-600 text-white"
                                : "bg-teal-50 text-teal-800 hover:bg-teal-100",
                            )}
                          >
                            {t("students.stdShort", { standard: std })}
                            <span className="ml-1 tabular-nums opacity-90">
                              {count.toLocaleString("en-IN")}
                            </span>
                          </button>
                          {pending > 0 ? (
                            <button
                              type="button"
                              title={t("students.stdBoardPending", {
                                count: String(pending),
                              })}
                              onClick={() => {
                                setStandardFilter(std);
                                setClassFilter("");
                                setNoClassOnly(false);
                                setPendingDivisionOnly(true);
                                setPage(1);
                                setSelected(new Set());
                              }}
                              className={cn(
                                "inline-flex h-7 min-w-7 items-center justify-center rounded-lg px-1.5 text-[10px] font-bold transition",
                                standardFilter === std && pendingDivisionOnly
                                  ? "bg-amber-500 text-white"
                                  : "bg-amber-100 text-amber-800 hover:bg-amber-200",
                              )}
                            >
                              {pending}
                            </button>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                ) : null}

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-4">
                  <Select
                    label={t("students.filterByClass")}
                    emptyLabel={t("students.allClasses")}
                    options={classesForFilter.map((c) => ({
                      value: c.id,
                      label: `${c.name} (${c._count?.students ?? 0})`,
                    }))}
                    value={classFilter}
                    onChange={(e) => applyClassFilter(e.target.value)}
                    className="h-9 text-xs"
                  />
                  <Select
                    label={t("students.filterByGender")}
                    emptyLabel={t("students.allGenders")}
                    options={GENDERS.map((g) => ({
                      value: g,
                      label: t(`gender.${g}`),
                    }))}
                    value={genderFilter}
                    onChange={(e) => {
                      setGenderFilter(e.target.value);
                      setNoClassOnly(false);
                      setPage(1);
                    }}
                    className="h-9 text-xs"
                  />
                  <Select
                    label={t("students.filterByCategory")}
                    emptyLabel={t("students.allCategories")}
                    options={CATEGORIES.map((c) => ({
                      value: c,
                      label: t(`category.${c}`),
                    }))}
                    value={categoryFilter}
                    onChange={(e) => {
                      setCategoryFilter(e.target.value);
                      setPage(1);
                    }}
                    className="h-9 text-xs"
                  />
                  <Select
                    label={t("students.filterByStatus")}
                    emptyLabel={t("students.allStatuses")}
                    options={statusFilterOptions}
                    value={statusFilter}
                    disabled={isPendingView}
                    onChange={(e) => {
                      setStatusFilter(e.target.value);
                      setPage(1);
                    }}
                    className="h-9 text-xs"
                  />
                </div>
                {(activeFilters > 0 || search) && (
                  <p className="text-[11px] font-semibold text-slate-500 tabular-nums">
                    {t("students.showingRange", {
                      from: total === 0 ? 0 : (page - 1) * pageSize + 1,
                      to: Math.min(page * pageSize, total),
                      total,
                    })}
                    {selectedClass ? ` · ${selectedClass.name}` : ""}
                    {standardFilter && !selectedClass
                      ? ` · ${t("students.stdShort", { standard: standardFilter })}`
                      : ""}
                  </p>
                )}
              </div>
            </div>
          </Card>
        ) : null}

        {/* Data Area */}
        <Card className="overflow-hidden rounded-2xl border-slate-200/90 shadow-sm">
          {isDuplicateView ? (
            <div className="p-3 sm:p-4">
              <DuplicateGrFinder groups={duplicateGroups} loading={duplicateLoading} />
            </div>
          ) : loading && students.length === 0 ? (
            <div className="flex h-48 items-center justify-center">
              <Spinner size="md" />
            </div>
          ) : !loading && students.length === 0 ? (
            <div className="px-4 py-14 text-center">
              <Users className="mx-auto mb-2 h-10 w-10 text-slate-300" />
              <p className="text-sm font-semibold text-slate-500">
                {t("students.noStudents")}
              </p>
              {activeFilters > 0 || search ? (
                <Button variant="outline" size="sm" className="mt-3" onClick={clearFilters}>
                  {t("students.clearFilters")}
                </Button>
              ) : (
                <Link href="/students/new" className="mt-3 inline-block">
                  <Button size="sm">{t("students.addStudent")}</Button>
                </Link>
              )}
            </div>
          ) : (
            <>
              {/* Select-all strip in Card View */}
              {displayMode === "cards" && (
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-3.5 py-2.5">
                  <button
                    type="button"
                    onClick={toggleAll}
                    className="inline-flex items-center gap-2 text-xs font-extrabold text-slate-700 hover:text-teal-700"
                  >
                    {selected.size === students.length && students.length > 0 ? (
                      <CheckSquare className="h-4 w-4 text-teal-600" />
                    ) : (
                      <Square className="h-4 w-4 text-slate-400" />
                    )}
                    {selected.size === students.length && students.length > 0
                      ? "બધા અનસિલેક્ટ કરો"
                      : `આ પૃષ્ઠના બધા (${students.length}) પસંદ કરો`}
                  </button>
                  <span className="text-[11px] font-semibold text-slate-500">
                    કાર્ડ વ્યૂ · {students.length} વિદ્યાર્થીઓ
                  </span>
                </div>
              )}

              {displayMode === "cards" ? (
                <div className="grid grid-cols-1 gap-3 p-3 sm:grid-cols-2 lg:grid-cols-3 sm:p-4">
                  {students.map((student, idx) => {
                    const name = studentListName(student);
                    const father = studentDisplayFatherName(student);
                    const isSel = selected.has(student.id);
                    const sr = (page - 1) * pageSize + idx + 1;
                    return (
                      <article
                        key={student.id}
                        className={cn(
                          "group relative flex flex-col gap-3 rounded-2xl border p-3.5 transition-all",
                          isSel
                            ? "border-teal-500 bg-teal-50/40 ring-2 ring-teal-500/15"
                            : "border-slate-200 bg-white hover:border-sky-300 hover:shadow-md",
                        )}
                      >
                        <div className="flex items-start gap-2.5">
                          <button
                            type="button"
                            onClick={() => toggleSelect(student.id)}
                            className="mt-1 shrink-0"
                            aria-label="Select student"
                          >
                            {isSel ? (
                              <CheckSquare className="h-4 w-4 text-teal-600" />
                            ) : (
                              <Square className="h-4 w-4 text-slate-400" />
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => setQuickPreviewStudent(student)}
                            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0f294a] to-[#0d7377] text-sm font-black text-amber-300"
                            title="ઝલક જુઓ"
                          >
                            {studentInitial(name)}
                          </button>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-1.5">
                              <button
                                type="button"
                                onClick={() => setQuickPreviewStudent(student)}
                                className="text-left text-sm font-black leading-snug text-slate-900 hover:text-teal-700"
                              >
                                {sr}. {name}
                              </button>
                              <Badge status={student.status} />
                            </div>
                            {father && (
                              <p className="mt-0.5 truncate text-xs text-slate-500">
                                {t("fields.fatherName")}: {father}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <ClassAssignControl
                            student={student}
                            t={t}
                            onAssign={() => openAssignFor([student.id])}
                          />
                          <span
                            className={cn(
                              "inline-flex items-center rounded-md border px-1.5 py-0.5 text-[11px] font-bold",
                              genderTone(student.gender),
                            )}
                          >
                            {genderShort(normalizeGender(student.gender))}
                          </span>
                          {student.category && <CategoryBadge category={student.category} />}
                        </div>

                        <PendingReasonPills student={student} t={t} />

                        <div className="grid grid-cols-2 gap-x-3 gap-y-1 rounded-xl border border-slate-100 bg-slate-50/80 px-2.5 py-2 text-[11px] text-slate-600">
                          <span
                            className={cn(
                              "font-mono font-bold",
                              student.grNumber && duplicateGrSet.has(student.grNumber)
                                ? "text-amber-800"
                                : "text-slate-700",
                            )}
                          >
                            GR {student.grNumber || "—"}
                          </span>
                          <span className="font-mono font-semibold">
                            Roll {student.rollNumber || "—"}
                          </span>
                          <span className="truncate tabular-nums">
                            <Phone className="mr-1 inline h-3 w-3 text-slate-400" />
                            {student.mobileNumber || "—"}
                          </span>
                          <span>DOB {student.dateOfBirth || "—"}</span>
                          <span className="col-span-2 font-mono text-slate-500">
                            Aadhaar: {maskAadhaar(student.aadhaarNumber)}
                          </span>
                        </div>

                        <div className="mt-auto pt-1">
                          <StudentRowActions
                            studentId={student.id}
                            compact
                            showAutoApply={canAutoApply}
                            onQuickPreview={() => setQuickPreviewStudent(student)}
                            onDeactivate={() => setDeactivateTarget(student)}
                            onDelete={() => void deleteStudent(student)}
                            onAssignClass={() => openAssignFor([student.id])}
                          />
                        </div>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <>
                  {/* Desktop Table View */}
                  <div className="hidden lg:block">
                    <GlobalDataTable
                      data={students}
                      columns={columns}
                      loading={loading}
                      emptyText={t("students.noStudents")}
                      manualPagination
                      hidePagination
                      totalRows={total}
                      pageSize={pageSize}
                      pageIndex={Math.max(page - 1, 0)}
                      onPageChange={(idx) => setPage(idx + 1)}
                      getRowClassName={(row) =>
                        selected.has(row.id) ? "bg-teal-50/50" : undefined
                      }
                      className="rounded-none border-0 shadow-none"
                    />
                  </div>

                  {/* Mobile / Tablet Compact Table View */}
                  <div className="lg:hidden">
                    <table className="w-full table-fixed text-left">
                      <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                        <tr>
                          <th className="w-12 px-2 py-3 text-center">
                            <button
                              type="button"
                              onClick={toggleAll}
                              className="inline-flex h-9 w-9 items-center justify-center rounded-xl hover:bg-slate-200"
                              aria-label={t("students.selected", { count: students.length })}
                            >
                              {selected.size === students.length && students.length > 0 ? (
                                <CheckSquare className="h-5 w-5 text-teal-600" />
                              ) : (
                                <Square className="h-5 w-5 text-slate-400" />
                              )}
                            </button>
                          </th>
                          <th className="px-2 py-3">{t("common.name")}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {students.map((student, idx) => {
                          const name = studentListName(student);
                          const father = studentDisplayFatherName(student);
                          const sr = (page - 1) * pageSize + idx + 1;
                          return (
                            <tr
                              key={student.id}
                              className={cn(
                                "align-top transition-colors",
                                selected.has(student.id) && "bg-teal-50/60",
                              )}
                            >
                              <td className="px-2 py-3 text-center">
                                <button
                                  type="button"
                                  onClick={() => toggleSelect(student.id)}
                                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl hover:bg-slate-100"
                                  aria-label={t("students.selected", {
                                    count: selected.has(student.id) ? 1 : 0,
                                  })}
                                >
                                  {selected.has(student.id) ? (
                                    <CheckSquare className="h-5 w-5 text-teal-600" />
                                  ) : (
                                    <Square className="h-5 w-5 text-slate-400" />
                                  )}
                                </button>
                              </td>
                              <td className="min-w-0 px-2 py-3 pr-3">
                                <div className="flex min-w-0 items-start gap-2.5">
                                  <button
                                    type="button"
                                    onClick={() => setQuickPreviewStudent(student)}
                                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0f294a] to-[#0d7377] text-sm font-black text-amber-300"
                                  >
                                    {studentInitial(name)}
                                  </button>
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-start justify-between gap-2">
                                      <div className="min-w-0">
                                        <button
                                          type="button"
                                          onClick={() => setQuickPreviewStudent(student)}
                                          className="text-left break-words text-sm font-bold leading-snug text-slate-900"
                                        >
                                          {sr}. {name}
                                        </button>
                                        {father ? (
                                          <p className="mt-0.5 text-xs text-slate-500">
                                            {t("fields.fatherName")}: {father}
                                          </p>
                                        ) : null}
                                      </div>
                                      <Badge status={student.status} />
                                    </div>

                                    <div className="mt-2 flex flex-wrap gap-1.5">
                                      <ClassAssignControl
                                        student={student}
                                        t={t}
                                        onAssign={() => openAssignFor([student.id])}
                                      />
                                      <span
                                        className={cn(
                                          "inline-flex items-center rounded-md border px-1.5 py-0.5 text-[11px] font-bold",
                                          genderTone(student.gender),
                                        )}
                                      >
                                        {genderShort(normalizeGender(student.gender))}
                                      </span>
                                      {student.category ? (
                                        <CategoryBadge category={student.category} />
                                      ) : null}
                                    </div>
                                    <PendingReasonPills student={student} t={t} />

                                    <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 rounded-xl border border-slate-100 bg-slate-50/80 px-2.5 py-2 text-[11px] text-slate-600">
                                      <span
                                        className={cn(
                                          "font-mono font-semibold",
                                          student.grNumber && duplicateGrSet.has(student.grNumber)
                                            ? "text-amber-800"
                                            : "text-slate-700",
                                        )}
                                      >
                                        GR {student.grNumber || "—"}
                                        {student.grNumber && duplicateGrSet.has(student.grNumber)
                                          ? " · 2+"
                                          : ""}
                                      </span>
                                      <span>Roll {student.rollNumber || "—"}</span>
                                      <span className="truncate tabular-nums">
                                        {student.mobileNumber || "—"}
                                      </span>
                                      <span>DOB {student.dateOfBirth || "—"}</span>
                                      <span className="col-span-2 font-mono tracking-wide text-slate-500">
                                        {maskAadhaar(student.aadhaarNumber)}
                                      </span>
                                    </div>

                                    <div className="mt-2.5">
                                      <StudentRowActions
                                        studentId={student.id}
                                        compact
                                        showAutoApply={canAutoApply}
                                        onQuickPreview={() => setQuickPreviewStudent(student)}
                                        onDeactivate={() => setDeactivateTarget(student)}
                                        onDelete={() => void deleteStudent(student)}
                                        onAssignClass={() => openAssignFor([student.id])}
                                      />
                                    </div>
                                  </div>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}

              {/* Unified Responsive Pagination Bar (Desktop, Tablet & Mobile) */}
              <StudentsPaginationBar
                page={page}
                total={total}
                pageSize={pageSize}
                loading={loading}
                onPageChange={(nextPage) => setPage(nextPage)}
                onPageSizeChange={(nextSize) => {
                  setPageSize(nextSize);
                  setPage(1);
                }}
              />
            </>
          )}
        </Card>
      </div>

      {/* Royal Navy Floating Bulk Action Dock */}
      {selected.size > 0 && (
        <div className="sticky bottom-2 z-40 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sky-400/30 bg-[#08172b]/95 px-4 py-3 text-white shadow-xl backdrop-blur-md">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-teal-500 text-xs font-black text-white tabular-nums">
              {selected.size}
            </span>
            <span className="text-xs sm:text-sm font-extrabold">
              {t("students.selected", { count: selected.size })}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              className="h-9 bg-teal-500 hover:bg-teal-400 text-white font-bold text-xs"
              onClick={() => openDivisionModal("assign")}
            >
              <Layers className="h-3.5 w-3.5" />
              {t("students.assignDivision")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={exportSelected}
              className="h-9 !bg-white/10 !text-white !border-white/25 hover:!bg-white/20 text-xs"
            >
              <Download className="h-3.5 w-3.5" />
              CSV એક્સપોર્ટ
            </Button>
            {selected.size > 1 && userRole === "school_admin" && canAutoApply && (
              <Link href={`/auto-apply?ids=${Array.from(selected).join(",")}`}>
                <Button
                  size="sm"
                  className="h-9 bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs"
                >
                  <Play className="h-3 w-3" />
                  {t("autoApply.title")}
                </Button>
              </Link>
            )}
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-9 text-slate-300 hover:bg-white/10 hover:text-white px-2"
              onClick={() => setSelected(new Set())}
              aria-label="Clear selection"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {/* Division Assign Modal */}
      <InfoModal
        isOpen={divisionModalOpen}
        onClose={() => {
          if (assigningDivision) return;
          setDivisionModalOpen(false);
        }}
        title={
          divisionIntent === "admit"
            ? t("students.admitDraftsTitle")
            : t("students.assignDivisionTitle")
        }
        eyebrow={t("students.selected", { count: selected.size })}
      >
        <p className="mb-3 text-sm text-slate-600">
          {divisionIntent === "admit"
            ? t("students.admitDraftsDesc")
            : t("students.assignDivisionDesc")}
        </p>
        <p className="mb-3 text-xs font-semibold text-slate-500">
          {t("students.selected", { count: selected.size })}
          {selectedStandards.length === 1
            ? ` · ${t("students.assignDivisionStdHint", { standard: selectedStandards[0] })}`
            : ""}
        </p>
        {divisionClasses.length === 0 ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-900">
            <p>{t("students.assignDivisionEmpty")}</p>
            <Link
              href="/classes"
              className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700"
            >
              <School className="h-4 w-4" />
              {t("students.assignDivisionOpenClasses")}
            </Link>
          </div>
        ) : (
          <div className="max-h-[50vh] space-y-4 overflow-y-auto pr-1">
            {divisionGroups.map((group) => (
              <div key={group.label}>
                <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  {group.label}
                </p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {group.classes.map((c) => {
                    const active = pickClassId === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setPickClassId(c.id)}
                        className={cn(
                          "rounded-xl border px-3 py-2.5 text-left transition",
                          active
                            ? "border-teal-600 bg-teal-50 shadow-sm ring-2 ring-teal-600/20"
                            : "border-slate-200 bg-white hover:border-teal-400",
                        )}
                      >
                        <span className="block text-base font-black text-slate-900">
                          {c.section}
                        </span>
                        <span className="mt-0.5 block text-xs font-medium text-slate-600">
                          {c.name}
                        </span>
                        {typeof c._count?.students === "number" ? (
                          <span className="mt-1 block text-[11px] text-slate-400">
                            {t("classes.studentsCount", { count: c._count.students })}
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
        <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button
            variant="outline"
            type="button"
            disabled={assigningDivision}
            onClick={() => setDivisionModalOpen(false)}
          >
            {t("common.cancel")}
          </Button>
          <Button
            type="button"
            disabled={!pickClassId || assigningDivision || divisionClasses.length === 0}
            onClick={() => void assignDivision()}
          >
            <Layers className="h-4 w-4" />
            {assigningDivision
              ? t("common.saving")
              : divisionIntent === "admit"
                ? t("students.admitDraftsAction")
                : t("students.assignDivision")}
          </Button>
        </div>
      </InfoModal>

      {/* Quick Student Preview Modal */}
      <StudentQuickPreviewModal
        student={quickPreviewStudent}
        classDisplay={quickPreviewStudent ? classLabel(quickPreviewStudent, t) : "—"}
        showAutoApply={canAutoApply}
        onClose={() => setQuickPreviewStudent(null)}
        onAssignClass={() => {
          if (quickPreviewStudent) openAssignFor([quickPreviewStudent.id]);
        }}
        onDeactivate={() => {
          if (quickPreviewStudent) setDeactivateTarget(quickPreviewStudent);
        }}
      />

      <ConfirmDialog />

      {deactivateTarget ? (
        <DeactivateStudentDialog
          student={deactivateTarget}
          onClose={() => setDeactivateTarget(null)}
          onDone={() => finishDeactivate(deactivateTarget.id)}
        />
      ) : null}
    </PageShell>
  );
}
