"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Award,
  BookMarked,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  ClipboardCheck,
  Copy,
  Layers,
  Pencil,
  Plus,
  Save,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { PageShell } from "@/components/layout/page-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/loader";
import { InfoModal } from "@/components/ui/info-modal";
import { useT } from "@/i18n/locale-provider";
import { cn } from "@/lib/utils";
import { toast } from "@/components/ui/toast";
import { requiredMarksForTotal } from "@/lib/results/exam-rules";
import {
  ClassExamBlueprintPanel,
  effectiveSubjectMarksForTerm,
  MasterMarksAnalysisCard,
  type ClassExamInfo,
} from "@/components/subjects/exam-marks-analysis";
import "./subjects-hub.css";

type TabId = "master" | "classes";
type MasterTypeFilter = "all" | "numeric" | "grade";

type MasterRow = {
  id?: string;
  name: string;
  code: string;
  shortName: string;
  type: "numeric" | "grade";
  maxMarks: number;
  sortOrder: number;
  isActive: boolean;
};

type ClassRow = {
  id: string;
  name: string;
  standard: string;
  section: string;
  stream: string;
  academicYear: string;
  _count: { classSubjects: number; students: number };
};

type FieldErrors = {
  name?: string;
  code?: string;
  shortName?: string;
};

const CODE_RE = /^[A-Z0-9_]{2,12}$/;

const GUJARAT_PRESET_SUBJECTS: Array<{
  name: string;
  code: string;
  shortName: string;
  type: "numeric" | "grade";
  maxMarks: number;
}> = [
  { name: "ગુજરાતી", code: "GUJ", shortName: "ગુજ", type: "numeric", maxMarks: 100 },
  { name: "અંગ્રેજી", code: "ENG", shortName: "અંગ્ર", type: "numeric", maxMarks: 100 },
  { name: "હિન્દી", code: "HIN", shortName: "હિન્દી", type: "numeric", maxMarks: 100 },
  { name: "સંસ્કૃત", code: "SKT", shortName: "સંસ્કૃ", type: "numeric", maxMarks: 100 },
  { name: "ગણિત", code: "MATH", shortName: "ગણિત", type: "numeric", maxMarks: 100 },
  { name: "વિજ્ઞાન", code: "SCI", shortName: "વિજ્ઞા", type: "numeric", maxMarks: 100 },
  { name: "સામાજિક વિજ્ઞાન", code: "SS", shortName: "સા.વિ.", type: "numeric", maxMarks: 100 },
  { name: "કમ્પ્યુટર", code: "COMP", shortName: "કમ્પ્યુ", type: "numeric", maxMarks: 100 },
  { name: "શા. શિક્ષણ", code: "PT", shortName: "શા.શિ", type: "grade", maxMarks: 0 },
  { name: "ચિત્રકામ", code: "ART", shortName: "ચિત્ર", type: "grade", maxMarks: 0 },
];

function normalizeCode(raw: string) {
  return raw.trim().toUpperCase().replace(/\s+/g, "_").replace(/[^A-Z0-9_]/g, "");
}

function stdOrder(std: string): number {
  const s = String(std || "").trim();
  if (/bal|બાળ|બાલ/i.test(s)) return 0;
  const n = parseInt(s, 10);
  return Number.isFinite(n) ? n : 99;
}

function emptyMaster(order: number): MasterRow {
  return {
    name: "",
    code: "",
    shortName: "",
    type: "numeric",
    maxMarks: 100,
    sortOrder: order,
    isActive: true,
  };
}

function validateSubjectRow(
  row: Pick<MasterRow, "name" | "code" | "shortName">,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  t: (key: any, params?: Record<string, string | number>) => string,
  others: Array<{ code: string }>,
  selfIndex?: number,
): FieldErrors {
  const errors: FieldErrors = {};
  const name = row.name.trim();
  const code = normalizeCode(row.code);
  const shortName = row.shortName.trim();

  if (!name) errors.name = t("subjectsHub.errNameRequired");
  else if (name.length > 80) errors.name = t("subjectsHub.errNameLong");

  if (!code) errors.code = t("subjectsHub.errCodeRequired");
  else if (!CODE_RE.test(code)) errors.code = t("subjectsHub.errCodeFormat");
  else if (
    others.some(
      (s, i) =>
        normalizeCode(s.code) === code &&
        (selfIndex == null || i !== selfIndex),
    )
  ) {
    errors.code = t("subjectsHub.errCodeDup");
  }

  if (shortName.length > 8) errors.shortName = t("subjectsHub.errShortLong");

  return errors;
}

function mapMaster(rows: MasterRow[]): MasterRow[] {
  return (rows || []).map((s, i) => ({
    id: s.id,
    name: s.name,
    code: s.code,
    shortName: s.shortName || "",
    type: s.type === "grade" ? "grade" : "numeric",
    maxMarks: s.maxMarks ?? 100,
    sortOrder: s.sortOrder ?? i,
    isActive: s.isActive !== false,
  }));
}

export default function SubjectsHubPage() {
  const t = useT();
  const [tab, setTab] = useState<TabId>("master");

  // Step 1 — master
  const [master, setMaster] = useState<MasterRow[]>([]);
  const [masterLoading, setMasterLoading] = useState(true);
  const [masterSaving, setMasterSaving] = useState(false);
  const [masterSearch, setMasterSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<MasterTypeFilter>("all");
  const [addOpen, setAddOpen] = useState(false);
  const [addSaving, setAddSaving] = useState(false);
  const [draft, setDraft] = useState<MasterRow>(() => emptyMaster(0));
  const [draftErrors, setDraftErrors] = useState<FieldErrors>({});
  const [invalidRows, setInvalidRows] = useState<Set<number>>(new Set());
  const [editIndex, setEditIndex] = useState<number | null>(null);
  const [deleteIndex, setDeleteIndex] = useState<number | null>(null);
  const [deleteSaving, setDeleteSaving] = useState(false);

  // Step 2 — by class
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [classesLoading, setClassesLoading] = useState(false);
  const [classId, setClassId] = useState("");
  const [classSubjectsLoading, setClassSubjectsLoading] = useState(false);
  const [assignedIds, setAssignedIds] = useState<string[]>([]);
  const [classOverrides, setClassOverrides] = useState<
    Record<string, { type: "numeric" | "grade"; maxMarks: number }>
  >({});
  const [classExamInfo, setClassExamInfo] = useState<ClassExamInfo | null>(null);
  const [classExamLoading, setClassExamLoading] = useState(false);
  const [classSaving, setClassSaving] = useState(false);
  const [syncingExam, setSyncingExam] = useState(false);
  const [classSearch, setClassSearch] = useState("");
  const [classOnlyMissing, setClassOnlyMissing] = useState(false);
  const [copySourceId, setCopySourceId] = useState("");

  const selectedClass = classes.find((c) => c.id === classId);

  const loadHubOverview = useCallback(async () => {
    try {
      const res = await fetch("/api/subjects?view=classes", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed");
      setClasses(data.classes || []);
      setMaster(mapMaster(data.subjects || []));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("subjectsHub.loadFailed"));
    } finally {
      setMasterLoading(false);
      setClassesLoading(false);
    }
  }, [t]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/subjects?view=classes", { cache: "no-store" })
      .then((res) => res.json().then((d) => ({ ok: res.ok, d })))
      .then(({ ok, d }) => {
        if (cancelled) return;
        if (!ok) throw new Error(d?.error || "Failed");
        setClasses(d.classes || []);
        setMaster(mapMaster(d.subjects || []));
      })
      .catch((e) => {
        if (!cancelled) {
          toast.error(e instanceof Error ? e.message : t("subjectsHub.loadFailed"));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setMasterLoading(false);
          setClassesLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [t]);

  const loadClassSubjects = useCallback(
    async (id: string, academicYear?: string) => {
      if (!id) {
        setAssignedIds([]);
        setClassOverrides({});
        setClassExamInfo(null);
        return;
      }
      setClassSubjectsLoading(true);
      setClassExamLoading(true);
      try {
        const examQuery = academicYear
          ? `/api/exams?academicYear=${encodeURIComponent(academicYear)}`
          : "/api/exams";
        const [subjRes, examRes] = await Promise.all([
          fetch(`/api/classes/${id}/subjects?seed=0`, { cache: "no-store" }),
          fetch(examQuery, { cache: "no-store" }).catch(() => null),
        ]);
        const data = await subjRes.json();
        if (!subjRes.ok) throw new Error(data.error || "Failed");

        if (examRes && examRes.ok) {
          const examData = await examRes.json().catch(() => null);
          const matched = Array.isArray(examData?.classes)
            ? examData.classes.find((row: { id: string }) => row.id === id)
            : null;
          if (matched) {
            setClassExamInfo({
              examId: matched.examId ?? null,
              isPublished: Boolean(matched.isPublished),
              midExamCount: matched.midExamCount ?? 0,
              totalOutOf: matched.totalOutOf ?? 0,
              termsList: Array.isArray(matched.termsList) ? matched.termsList : [],
            });
          } else {
            setClassExamInfo(null);
          }
        } else {
          setClassExamInfo(null);
        }

        const classRows = (data.subjects || []) as Array<{
          code: string;
          type?: string;
          maxMarks?: number;
          isActive?: boolean;
          sortOrder?: number;
        }>;
        const active = classRows
          .filter((s) => s.isActive !== false)
          .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));

        const byCode = new Map(
          master.filter((m) => m.id).map((m) => [m.code.toUpperCase(), m.id!]),
        );

        const ids: string[] = [];
        const nextOverrides: Record<string, { type: "numeric" | "grade"; maxMarks: number }> = {};
        for (const row of active) {
          const idFromCode = byCode.get(String(row.code || "").toUpperCase());
          if (idFromCode && !ids.includes(idFromCode)) {
            ids.push(idFromCode);
            nextOverrides[idFromCode] = {
              type: row.type === "grade" ? "grade" : "numeric",
              maxMarks:
                row.type === "grade"
                  ? 0
                  : Math.max(1, Number(row.maxMarks) || 100),
            };
          }
        }
        setAssignedIds(ids);
        setClassOverrides(nextOverrides);
      } catch (e) {
        setAssignedIds([]);
        setClassOverrides({});
        setClassExamInfo(null);
        toast.error(e instanceof Error ? e.message : t("subjectsHub.loadFailed"));
      } finally {
        setClassSubjectsLoading(false);
        setClassExamLoading(false);
      }
    },
    [master, t],
  );

  const copyFromAnotherClass = async (srcId: string) => {
    if (!srcId) return;
    setCopySourceId(srcId);
    try {
      const res = await fetch(`/api/classes/${srcId}/subjects?seed=0`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed");
      const active = ((data.subjects || []) as Array<{
        code: string;
        type?: string;
        maxMarks?: number;
        isActive?: boolean;
        sortOrder?: number;
      }>)
        .filter((s) => s.isActive !== false)
        .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
      const byCode = new Map(
        master.filter((m) => m.id).map((m) => [m.code.toUpperCase(), m.id!]),
      );
      const ids: string[] = [];
      const copiedOverrides: Record<string, { type: "numeric" | "grade"; maxMarks: number }> = {};
      for (const row of active) {
        const idFromCode = byCode.get(String(row.code || "").toUpperCase());
        if (idFromCode && !ids.includes(idFromCode)) {
          ids.push(idFromCode);
          copiedOverrides[idFromCode] = {
            type: row.type === "grade" ? "grade" : "numeric",
            maxMarks:
              row.type === "grade"
                ? 0
                : Math.max(1, Number(row.maxMarks) || 100),
          };
        }
      }
      if (!ids.length) {
        toast.warning("પસંદ કરેલા વર્ગમાં કોઈ મેચિંગ વિષય મળ્યો નથી");
      } else {
        setAssignedIds(ids);
        setClassOverrides(copiedOverrides);
        const srcName = classes.find((c) => c.id === srcId)?.name || "Class";
        toast.push({
          title: `${srcName} માંથી ${ids.length} વિષયો & ગુણ કોપી થયા (હવે Save દબાવો)`,
          variant: "success",
          duration: 3000,
        });
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("subjectsHub.loadFailed"));
    } finally {
      setCopySourceId("");
    }
  };

  const openAddModal = () => {
    setEditIndex(null);
    setDraft(emptyMaster(master.length));
    setDraftErrors({});
    setAddOpen(true);
  };

  const openEditModal = (index: number) => {
    const row = master[index];
    if (!row) return;
    setEditIndex(index);
    setDraft({ ...row });
    setDraftErrors({});
    setAddOpen(true);
  };

  const closeAddModal = () => {
    setAddOpen(false);
    setEditIndex(null);
    setDraftErrors({});
    setDraft(emptyMaster(0));
  };

  const updateMaster = (index: number, patch: Partial<MasterRow>) => {
    setMaster((rows) => {
      const next = [...rows];
      next[index] = { ...next[index]!, ...patch };
      if (patch.type === "grade") next[index]!.maxMarks = 0;
      if (patch.type === "numeric" && next[index]!.maxMarks === 0) {
        next[index]!.maxMarks = 100;
      }
      if (patch.name && !next[index]!.code) {
        next[index]!.code = patch.name
          .slice(0, 6)
          .toUpperCase()
          .replace(/\s+/g, "_");
      }
      return next;
    });
  };

  const persistMaster = async (next: MasterRow[], successTitle: string) => {
    setMasterSaving(true);
    try {
      const res = await fetch("/api/subjects", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "save_master", subjects: next }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed");
      setMaster(mapMaster(data.subjects || []));
      toast.push({ title: successTitle, variant: "success", duration: 2800 });
      void loadHubOverview();
      return true;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("subjectsHub.saveFailed"));
      return false;
    } finally {
      setMasterSaving(false);
    }
  };

  const quickAddPreset = async (preset: (typeof GUJARAT_PRESET_SUBJECTS)[number]) => {
    const exists = master.some(
      (m) => normalizeCode(m.code) === normalizeCode(preset.code),
    );
    if (exists) return;
    const next: MasterRow[] = [
      ...master,
      {
        name: preset.name,
        code: preset.code,
        shortName: preset.shortName,
        type: preset.type,
        maxMarks: preset.maxMarks,
        sortOrder: master.length,
        isActive: true,
      },
    ];
    await persistMaster(next, `${preset.name} (${preset.code}) ઉમેરાયો`);
  };

  const submitAddModal = async () => {
    const errors = validateSubjectRow(draft, t, master, editIndex ?? undefined);
    setDraftErrors(errors);
    if (errors.name || errors.code || errors.shortName) {
      toast.warning(t("subjectsHub.fixHasErrors"));
      return;
    }

    const name = draft.name.trim();
    const code = normalizeCode(draft.code);
    const row: MasterRow = {
      ...draft,
      name,
      code,
      shortName: (draft.shortName || name.slice(0, 2)).trim().slice(0, 8),
      type: draft.type === "grade" ? "grade" : "numeric",
      maxMarks:
        draft.type === "grade" ? 0 : Math.max(0, Number(draft.maxMarks) || 100),
      isActive: true,
      sortOrder: editIndex != null ? draft.sortOrder : master.length,
    };

    const next =
      editIndex != null
        ? master.map((r, i) => (i === editIndex ? row : r))
        : [...master, row];

    setAddSaving(true);
    const ok = await persistMaster(
      next,
      editIndex != null
        ? t("subjectsHub.modalUpdated")
        : t("subjectsHub.modalAdded"),
    );
    setAddSaving(false);
    if (ok) {
      setInvalidRows(new Set());
      closeAddModal();
    }
  };

  const confirmDeleteSubject = async () => {
    if (deleteIndex == null) return;
    const next = master
      .filter((_, idx) => idx !== deleteIndex)
      .map((r, idx) => ({ ...r, sortOrder: idx }));
    setDeleteSaving(true);
    const ok = await persistMaster(next, t("subjectsHub.deleteDone"));
    setDeleteSaving(false);
    if (ok) setDeleteIndex(null);
  };

  const updateDraft = (patch: Partial<MasterRow>) => {
    setDraft((prev) => {
      const next = { ...prev, ...patch };
      if (patch.type === "grade") next.maxMarks = 0;
      if (patch.type === "numeric" && next.maxMarks === 0) next.maxMarks = 100;
      if (patch.name && !prev.code) {
        next.code = normalizeCode(patch.name).slice(0, 6);
      }
      if (patch.code != null) {
        next.code = normalizeCode(patch.code).slice(0, 12);
      }
      if (patch.name && !prev.shortName) {
        next.shortName = patch.name.slice(0, 2);
      }
      if (patch.shortName != null) {
        next.shortName = patch.shortName.slice(0, 8);
      }
      return next;
    });
    setDraftErrors({});
  };

  const saveMaster = async () => {
    if (!master.length) {
      toast.warning(t("subjectsHub.masterEmpty"));
      return;
    }
    const bad = new Set<number>();
    const normalized = master.map((row, i) => {
      const errors = validateSubjectRow(row, t, master, i);
      if (errors.name || errors.code || errors.shortName) bad.add(i);
      return {
        ...row,
        name: row.name.trim(),
        code: normalizeCode(row.code),
        shortName: (row.shortName || row.name.trim().slice(0, 2)).trim().slice(0, 8),
      };
    });
    setInvalidRows(bad);
    if (bad.size) {
      toast.warning(
        t("subjectsHub.masterHasErrors", { count: String(bad.size) }),
      );
      return;
    }
    setMaster(normalized);
    const ok = await persistMaster(normalized, t("subjectsHub.masterSaved"));
    if (ok) setInvalidRows(new Set());
  };

  const toggleAssigned = (id: string) => {
    setAssignedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const moveAssigned = (id: string, dir: -1 | 1) => {
    setAssignedIds((prev) => {
      const i = prev.indexOf(id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= prev.length) return prev;
      const next = [...prev];
      const tmp = next[i]!;
      next[i] = next[j]!;
      next[j] = tmp;
      return next;
    });
  };

  const assignedOrdered = useMemo(() => {
    const byId = new Map(master.filter((s) => s.id).map((s) => [s.id!, s]));
    return assignedIds
      .map((id) => {
        const m = byId.get(id);
        if (!m) return null;
        const ov = classOverrides[id];
        return ov
          ? { ...m, type: ov.type, maxMarks: ov.type === "grade" ? 0 : ov.maxMarks }
          : m;
      })
      .filter(Boolean) as MasterRow[];
  }, [assignedIds, master, classOverrides]);

  const updateClassSubjectMarks = (
    id: string,
    patch: Partial<{ type: "numeric" | "grade"; maxMarks: number }>,
  ) => {
    const base = master.find((m) => m.id === id);
    setClassOverrides((prev) => {
      const cur = prev[id] || {
        type: base?.type === "grade" ? "grade" : "numeric",
        maxMarks: base?.type === "grade" ? 0 : base?.maxMarks || 100,
      };
      const nextType = patch.type ?? cur.type;
      const nextMax =
        nextType === "grade"
          ? 0
          : Math.max(1, Number(patch.maxMarks ?? (cur.maxMarks || 100)) || 100);
      return { ...prev, [id]: { type: nextType, maxMarks: nextMax } };
    });
  };

  const applyBatchClassMaxMarks = (maxMarks: number) => {
    setClassOverrides((prev) => {
      const next = { ...prev };
      for (const s of assignedOrdered) {
        if (!s.id || s.type === "grade") continue;
        next[s.id] = { type: "numeric", maxMarks };
      }
      return next;
    });
    toast.push({
      title: `બધા ગુણ વિષયો ${maxMarks} ગુણ પર સેટ થયા (હવે Save દબાવો)`,
      variant: "info",
      duration: 2400,
    });
  };

  const masterStats = useMemo(() => {
    const numericCount = master.filter((m) => m.type !== "grade").length;
    const gradeCount = master.filter((m) => m.type === "grade").length;
    const assignedClasses = classes.filter((c) => c._count.classSubjects > 0).length;
    const pendingClasses = classes.length - assignedClasses;
    return {
      total: master.length,
      numericCount,
      gradeCount,
      totalClasses: classes.length,
      assignedClasses,
      pendingClasses,
    };
  }, [master, classes]);

  const filteredMasterEntries = useMemo(() => {
    const q = masterSearch.trim().toLowerCase();
    return master
      .map((row, idx) => ({ row, idx }))
      .filter(({ row }) => {
        if (typeFilter === "numeric" && row.type === "grade") return false;
        if (typeFilter === "grade" && row.type !== "grade") return false;
        if (!q) return true;
        return (
          row.name.toLowerCase().includes(q) ||
          row.code.toLowerCase().includes(q) ||
          row.shortName.toLowerCase().includes(q)
        );
      });
  }, [master, masterSearch, typeFilter]);

  const isMasterFiltered = Boolean(masterSearch.trim() || typeFilter !== "all");

  const filteredClasses = useMemo(() => {
    const q = classSearch.trim().toLowerCase();
    return [...classes]
      .sort(
        (a, b) =>
          stdOrder(a.standard) - stdOrder(b.standard) ||
          a.section.localeCompare(b.section),
      )
      .filter((c) => {
        if (classOnlyMissing && c._count.classSubjects > 0) return false;
        if (!q) return true;
        return [c.name, c.standard, c.section, c.stream, c.academicYear]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
          .includes(q);
      });
  }, [classes, classSearch, classOnlyMissing]);

  const existingCodeSet = useMemo(
    () => new Set(master.map((m) => normalizeCode(m.code))),
    [master],
  );

  const copySourceOptions = useMemo(
    () =>
      classes
        .filter((c) => c.id !== classId && c._count.classSubjects > 0)
        .sort(
          (a, b) =>
            stdOrder(a.standard) - stdOrder(b.standard) ||
            a.section.localeCompare(b.section),
        ),
    [classes, classId],
  );

  const saveClassSubjects = async () => {
    if (!classId || !selectedClass) return;
    if (!assignedOrdered.length) {
      toast.warning(t("subjectsHub.pickAtLeastOne"));
      return;
    }
    setClassSaving(true);
    try {
      const payload = assignedOrdered.map((s, i) => ({
        name: s.name,
        code: s.code,
        shortName: s.shortName || s.name.slice(0, 2),
        type: s.type,
        maxMarks: s.type === "grade" ? 0 : s.maxMarks || 100,
        sortOrder: i,
        isActive: true,
      }));
      const res = await fetch(`/api/classes/${classId}/subjects`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subjects: payload, syncExam: true }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed");

      setClasses((prev) =>
        prev.map((c) =>
          c.id === classId
            ? {
                ...c,
                _count: {
                  ...c._count,
                  classSubjects: payload.length,
                },
              }
            : c,
        ),
      );

      toast.push({
        title: t("subjectsHub.classSaved"),
        description: t("subjectsHub.classSavedDesc", {
          class: selectedClass.name,
          count: payload.length,
        }),
        variant: "success",
        duration: 3500,
      });
      await loadClassSubjects(classId, selectedClass.academicYear);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("subjectsHub.saveFailed"));
    } finally {
      setClassSaving(false);
    }
  };

  const syncExamNow = async () => {
    if (!classId || !selectedClass) return;
    setSyncingExam(true);
    try {
      const res = await fetch(`/api/classes/${classId}/subjects`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "sync_exam" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to sync exam");
      toast.push({
        title: "પરીક્ષા સિંક થઈ ગઈ",
        description: `${selectedClass.name} માટે ${data.subjectCount ?? assignedOrdered.length} વિષયો પરીક્ષા પત્રકમાં અપડેટ થયા.`,
        variant: "success",
        duration: 3200,
      });
      await loadClassSubjects(classId, selectedClass.academicYear);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("subjectsHub.saveFailed"));
    } finally {
      setSyncingExam(false);
    }
  };

  const tabs: { id: TabId; label: string; count: number; icon: typeof BookMarked }[] = [
    { id: "master", label: t("subjectsHub.tabMaster"), count: masterStats.total, icon: BookMarked },
    { id: "classes", label: t("subjectsHub.tabClasses"), count: masterStats.totalClasses, icon: Layers },
  ];

  return (
    <PageShell
      title={t("subjectsHub.title")}
      subtitle={t("subjectsHub.subtitle")}
      breadcrumbs={[
        { label: t("nav.dashboard"), href: "/dashboard" },
        { label: t("subjectsHub.title") },
      ]}
      icon={<BookMarked className="h-5 w-5 text-[#0f294a]" />}
      actions={
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            className="bg-[#0f294a] hover:bg-slate-800"
            onClick={openAddModal}
          >
            <Plus className="h-4 w-4" />
            {t("subjectsHub.addSubject")}
          </Button>
        </div>
      }
    >
      <div className="subhub space-y-4">
        {/* Royal Navy Workflow Guide Banner */}
        <section className="rounded-2xl border border-[#0f294a]/30 border-t-[3px] border-t-orange-500 bg-gradient-to-br from-[#091d3a] via-[#0f294a] to-[#0e4a5c] p-4 sm:p-5 text-white shadow-md">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-white/10 border border-white/20 px-2.5 py-0.5 text-[11px] font-bold text-amber-200">
                <Sparkles className="h-3 w-3" />
                વિષય અને વર્ગ મેપિંગ હબ
              </div>
              <p className="text-sm sm:text-base font-extrabold text-white">
                {t("subjectsHub.intro")}
              </p>
            </div>
            <div className="flex flex-wrap gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 border border-white/20 px-3 py-1.5 font-semibold text-slate-100">
                <span className="h-5 w-5 rounded-full bg-amber-400 text-[#0f294a] font-black text-[11px] inline-flex items-center justify-center">
                  1
                </span>
                {t("subjectsHub.step1")}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 border border-white/20 px-3 py-1.5 font-semibold text-slate-100">
                <span className="h-5 w-5 rounded-full bg-emerald-400 text-[#0f294a] font-black text-[11px] inline-flex items-center justify-center">
                  2
                </span>
                {t("subjectsHub.step2")}
              </span>
            </div>
          </div>
        </section>

        {/* 4 Live Executive KPI Cards */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => setTab("master")}
            className="rounded-2xl border border-blue-200 bg-gradient-to-br from-blue-50/90 via-white to-white p-4 text-left shadow-xs hover:shadow-md hover:-translate-y-0.5 transition-all"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="h-9 w-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
                <BookMarked className="h-4 w-4" />
              </span>
              <span className="text-2xl font-black text-slate-900 tabular-nums">
                {masterStats.total}
              </span>
            </div>
            <p className="mt-2.5 text-xs font-extrabold text-slate-800 truncate">
              માસ્ટર વિષયો (Master)
            </p>
          </button>

          <button
            type="button"
            onClick={() => {
              setTab("master");
              setTypeFilter((prev) => (prev === "grade" ? "all" : "grade"));
            }}
            className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-50/90 via-white to-white p-4 text-left shadow-xs hover:shadow-md hover:-translate-y-0.5 transition-all"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="h-9 w-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
                <Award className="h-4 w-4" />
              </span>
              <span className="text-xl sm:text-2xl font-black text-slate-900 tabular-nums">
                {masterStats.numericCount} <span className="text-xs font-bold text-slate-400">/</span>{" "}
                <span className="text-violet-700">{masterStats.gradeCount}</span>
              </span>
            </div>
            <p className="mt-2.5 text-xs font-extrabold text-indigo-950 truncate">
              ગુણ (Numeric) / ગ્રેડ (Grade)
            </p>
          </button>

          <button
            type="button"
            onClick={() => {
              setTab("classes");
              setClassOnlyMissing(false);
            }}
            className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50/90 via-white to-white p-4 text-left shadow-xs hover:shadow-md hover:-translate-y-0.5 transition-all"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="h-9 w-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                <CheckCircle2 className="h-4 w-4" />
              </span>
              <span className="text-2xl font-black text-slate-900 tabular-nums">
                {masterStats.assignedClasses}/{masterStats.totalClasses}
              </span>
            </div>
            <p className="mt-2.5 text-xs font-extrabold text-emerald-950 truncate">
              વિષય સોંપાયેલા વર્ગો
            </p>
          </button>

          <button
            type="button"
            onClick={() => {
              setTab("classes");
              setClassId("");
              setClassOnlyMissing(true);
            }}
            className="rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50/90 via-white to-white p-4 text-left shadow-xs hover:shadow-md hover:-translate-y-0.5 transition-all"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="h-9 w-9 rounded-xl bg-amber-600 text-white flex items-center justify-center shrink-0">
                <AlertTriangle className="h-4 w-4" />
              </span>
              <span className="text-2xl font-black text-slate-900 tabular-nums">
                {masterStats.pendingClasses}
              </span>
            </div>
            <p className="mt-2.5 text-xs font-extrabold text-amber-950 truncate">
              વિષય બાકી વર્ગો
            </p>
          </button>
        </section>

        {/* Tab Switcher */}
        <div className="grid grid-cols-2 gap-2 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xs" role="tablist">
          {tabs.map((tb) => {
            const active = tab === tb.id;
            return (
              <button
                key={tb.id}
                type="button"
                role="tab"
                aria-selected={active}
                className={cn(
                  "flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-extrabold transition-all",
                  active
                    ? "bg-[#0f294a] text-white shadow-sm"
                    : "text-slate-600 hover:bg-slate-50 hover:text-slate-900",
                )}
                onClick={() => setTab(tb.id)}
              >
                <tb.icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{tb.label}</span>
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 text-[11px] font-black tabular-nums",
                    active
                      ? "bg-white/20 text-white"
                      : "bg-slate-100 text-slate-700",
                  )}
                >
                  {tb.count}
                </span>
              </button>
            );
          })}
        </div>

        {tab === "master" && (
          <section className="subhub__panel rounded-2xl">
            <div className="subhub__panel-head">
              <div>
                <h2>{t("subjectsHub.masterTitle")}</h2>
                <p>{t("subjectsHub.masterDesc")}</p>
              </div>
              <div className="subhub__actions subhub__actions--master">
                <Button
                  variant="outline"
                  size="sm"
                  type="button"
                  onClick={openAddModal}
                >
                  <Plus className="h-3.5 w-3.5" />
                  {t("subjectsHub.addSubject")}
                </Button>
                <Button
                  size="sm"
                  type="button"
                  className="bg-[#0f294a] hover:bg-slate-800"
                  disabled={masterSaving || !master.length}
                  onClick={() => void saveMaster()}
                >
                  {masterSaving ? (
                    <Spinner size="sm" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  {t("common.save")}
                </Button>
                {master.length > 0 ? (
                  <Button
                    size="sm"
                    type="button"
                    variant="outline"
                    onClick={() => setTab("classes")}
                  >
                    {t("subjectsHub.goClasses")}
                  </Button>
                ) : null}
              </div>
            </div>

            {/* Quick Presets + Search & Type Filters */}
            <div className="border-b border-slate-100 bg-slate-50/70 px-4 py-3 space-y-3">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
                <div className="relative flex-1 max-w-sm">
                  <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={masterSearch}
                    onChange={(e) => setMasterSearch(e.target.value)}
                    placeholder="વિષયનું નામ કે કોડ (e.g. GUJ, MATH) શોધો..."
                    className="w-full rounded-xl border border-slate-300 bg-white pl-9 pr-8 py-2 text-xs sm:text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0f294a]"
                  />
                  {masterSearch && (
                    <button
                      type="button"
                      onClick={() => setMasterSearch("")}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                      aria-label="Clear search"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { key: "all", label: "બધા", count: masterStats.total },
                      { key: "numeric", label: "ગુણ (Numeric)", count: masterStats.numericCount },
                      { key: "grade", label: "ગ્રેડ (Grade)", count: masterStats.gradeCount },
                    ] as { key: MasterTypeFilter; label: string; count: number }[]
                  ).map((f) => {
                    const active = typeFilter === f.key;
                    return (
                      <button
                        key={f.key}
                        type="button"
                        onClick={() => setTypeFilter(f.key)}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold border transition-colors",
                          active
                            ? "bg-[#0f294a] text-white border-[#0f294a]"
                            : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100",
                        )}
                      >
                        <span>{f.label}</span>
                        <span
                          className={cn(
                            "rounded-full px-1.5 text-[10px] font-black tabular-nums",
                            active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-700",
                          )}
                        >
                          {f.count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Quick Gujarat Presets Strip */}
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-[11px] font-bold text-slate-600 mr-1">
                  ⚡ ઝડપી ઉમેરો:
                </span>
                {GUJARAT_PRESET_SUBJECTS.map((p) => {
                  const added = existingCodeSet.has(normalizeCode(p.code));
                  return (
                    <button
                      key={p.code}
                      type="button"
                      disabled={added || masterSaving}
                      onClick={() => void quickAddPreset(p)}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold transition-all",
                        added
                          ? "bg-emerald-50 border-emerald-200 text-emerald-700 cursor-default"
                          : "bg-white border-slate-300 text-slate-700 hover:border-blue-400 hover:bg-blue-50 hover:text-blue-800",
                      )}
                    >
                      {added ? "✓" : "+"} {p.name} ({p.code})
                    </button>
                  );
                })}
              </div>
            </div>

            {masterLoading ? (
              <div className="flex justify-center py-16">
                <Spinner size="lg" />
              </div>
            ) : master.length === 0 ? (
              <div className="subhub__empty">
                <BookMarked className="h-10 w-10 opacity-30" />
                <p>{t("subjectsHub.masterEmpty")}</p>
                <div className="subhub__actions">
                  <Button type="button" onClick={openAddModal}>
                    <Plus className="h-4 w-4" />
                    {t("subjectsHub.addSubject")}
                  </Button>
                </div>
              </div>
            ) : filteredMasterEntries.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500 space-y-2">
                <p className="font-bold text-slate-700">આ સર્ચ માટે કોઈ વિષય મળ્યો નથી.</p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setMasterSearch("");
                    setTypeFilter("all");
                  }}
                >
                  ફિલ્ટર સાફ કરો
                </Button>
              </div>
            ) : (
              <>
                {invalidRows.size > 0 ? (
                  <div className="subhub__banner subhub__banner--error" role="alert">
                    {t("subjectsHub.masterHasErrors", {
                      count: String(invalidRows.size),
                    })}
                  </div>
                ) : null}
                <MasterMarksAnalysisCard subjects={master} />
                <div className="subhub__table-wrap">
                  <table className="subhub__table">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>{t("subjectsHub.colName")}</th>
                        <th>{t("subjectsHub.colCode")}</th>
                        <th>{t("subjectsHub.colShort")}</th>
                        <th>પ્રકાર / કુલ ગુણ</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {filteredMasterEntries.map(({ row, idx: i }) => {
                        const bad = invalidRows.has(i);
                        return (
                          <tr
                            key={row.id || `new-${i}`}
                            className={cn(bad && "subhub__row--invalid")}
                          >
                            <td className="subhub__num" data-label="#">
                              {i + 1}
                            </td>
                            <td data-label={t("subjectsHub.colName")}>
                              <Input
                                value={row.name}
                                onChange={(e) => {
                                  updateMaster(i, { name: e.target.value });
                                  setInvalidRows((prev) => {
                                    if (!prev.has(i)) return prev;
                                    const next = new Set(prev);
                                    next.delete(i);
                                    return next;
                                  });
                                }}
                                placeholder={t("subjectsHub.namePh")}
                                aria-invalid={bad}
                              />
                            </td>
                            <td data-label={t("subjectsHub.colCode")}>
                              <Input
                                value={row.code}
                                onChange={(e) => {
                                  updateMaster(i, {
                                    code: normalizeCode(e.target.value).slice(
                                      0,
                                      12,
                                    ),
                                  });
                                  setInvalidRows((prev) => {
                                    if (!prev.has(i)) return prev;
                                    const next = new Set(prev);
                                    next.delete(i);
                                    return next;
                                  });
                                }}
                                className="font-mono"
                                aria-invalid={bad}
                              />
                            </td>
                            <td data-label={t("subjectsHub.colShort")}>
                              <Input
                                value={row.shortName}
                                onChange={(e) =>
                                  updateMaster(i, {
                                    shortName: e.target.value.slice(0, 8),
                                  })
                                }
                                aria-invalid={bad}
                              />
                            </td>
                            <td data-label="પ્રકાર / ગુણ">
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateMaster(i, {
                                      type: row.type === "grade" ? "numeric" : "grade",
                                    })
                                  }
                                  className={cn(
                                    "rounded-lg border px-2.5 py-1.5 text-[11px] font-extrabold transition-colors shrink-0",
                                    row.type === "grade"
                                      ? "bg-violet-50 border-violet-200 text-violet-800 hover:bg-violet-100"
                                      : "bg-sky-50 border-sky-200 text-sky-800 hover:bg-sky-100",
                                  )}
                                >
                                  {row.type === "grade" ? "ગ્રેડ (Grade)" : "ગુણ (Marks)"}
                                </button>
                                {row.type !== "grade" ? (
                                  <>
                                    <input
                                      type="number"
                                      min={1}
                                      max={500}
                                      value={row.maxMarks || 100}
                                      onChange={(e) =>
                                        updateMaster(i, {
                                          maxMarks: Math.max(1, Number(e.target.value) || 100),
                                        })
                                      }
                                      className="w-16 h-8 rounded-lg border border-slate-300 px-2 text-xs font-bold text-slate-900 tabular-nums"
                                      title="Max Marks"
                                    />
                                    <span className="rounded-md bg-emerald-50 border border-emerald-200 px-2 py-1 text-[10px] font-extrabold text-emerald-800 whitespace-nowrap tabular-nums">
                                      પાસ: {requiredMarksForTotal(row.maxMarks || 100)}
                                    </span>
                                  </>
                                ) : (
                                  <span className="rounded-md bg-violet-50 border border-violet-200 px-2 py-1 text-[10px] font-bold text-violet-700 whitespace-nowrap">
                                    A–E ગ્રેડ
                                  </span>
                                )}
                              </div>
                            </td>
                            <td
                              className="subhub__row-actions-cell"
                              data-label={t("common.actions")}
                            >
                              <div className="subhub__row-btns">
                                <button
                                  type="button"
                                  className="subhub__icon-btn"
                                  title={t("common.edit")}
                                  aria-label={t("common.edit")}
                                  onClick={() => openEditModal(i)}
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  className="subhub__icon-btn"
                                  disabled={i === 0 || isMasterFiltered}
                                  aria-label="Move up"
                                  onClick={() => {
                                    setMaster((rows) => {
                                      const next = [...rows];
                                      const tmp = next[i]!;
                                      next[i] = next[i - 1]!;
                                      next[i - 1] = tmp;
                                      return next.map((r, idx) => ({
                                        ...r,
                                        sortOrder: idx,
                                      }));
                                    });
                                  }}
                                >
                                  <ChevronUp className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  className="subhub__icon-btn"
                                  disabled={i === master.length - 1 || isMasterFiltered}
                                  aria-label="Move down"
                                  onClick={() => {
                                    setMaster((rows) => {
                                      const next = [...rows];
                                      const tmp = next[i]!;
                                      next[i] = next[i + 1]!;
                                      next[i + 1] = tmp;
                                      return next.map((r, idx) => ({
                                        ...r,
                                        sortOrder: idx,
                                      }));
                                    });
                                  }}
                                >
                                  <ChevronDown className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  className="subhub__icon-btn subhub__icon-btn--danger"
                                  aria-label={t("common.delete")}
                                  onClick={() => setDeleteIndex(i)}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <div className="subhub__sticky-save subhub__sticky-save--mobile">
                  <Button
                    type="button"
                    disabled={masterSaving || !master.length}
                    onClick={() => void saveMaster()}
                    className="w-full sm:w-auto"
                  >
                    {masterSaving ? (
                      <Spinner size="sm" />
                    ) : (
                      <Save className="h-3.5 w-3.5" />
                    )}
                    {t("common.save")}
                  </Button>
                </div>
              </>
            )}
          </section>
        )}

        {tab === "classes" && (
          <section className="subhub__panel rounded-2xl">
            <div className="subhub__panel-head">
              <div>
                <h2>{t("subjectsHub.classesStepTitle")}</h2>
                <p>{t("subjectsHub.classesStepDesc")}</p>
              </div>
            </div>

            {master.filter((s) => s.id && s.isActive !== false).length === 0 ? (
              <div className="subhub__empty">
                <p>{t("subjectsHub.needMasterFirst")}</p>
                <Button type="button" size="sm" onClick={() => setTab("master")}>
                  {t("subjectsHub.tabMaster")}
                </Button>
              </div>
            ) : classesLoading ? (
              <div className="flex justify-center py-16">
                <Spinner size="lg" />
              </div>
            ) : !classId ? (
              <div className="subhub__class-pick">
                <div className="subhub__class-pick-head">
                  <div className="min-w-0">
                    <h3>{t("subjectsHub.pickClassTitle")}</h3>
                    <p>{t("subjectsHub.pickClassHint")}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setClassOnlyMissing((v) => !v)}
                      className={cn(
                        "rounded-full border px-3 py-1.5 text-xs font-bold transition-colors",
                        classOnlyMissing
                          ? "bg-amber-600 text-white border-amber-600"
                          : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100",
                      )}
                    >
                      ફક્ત વિષય બાકી ({masterStats.pendingClasses})
                    </button>
                    <div className="subhub__class-search">
                      <Input
                        value={classSearch}
                        onChange={(e) => setClassSearch(e.target.value)}
                        placeholder={t("subjectsHub.searchClass")}
                        aria-label={t("subjectsHub.searchClass")}
                      />
                    </div>
                  </div>
                </div>

                {filteredClasses.length === 0 ? (
                  <div className="subhub__empty subhub__empty--sm">
                    <p>{t("subjectsHub.noClasses")}</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {filteredClasses.map((c) => {
                      const hasSubj = c._count.classSubjects > 0;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            setClassId(c.id);
                            void loadClassSubjects(c.id, c.academicYear);
                          }}
                          className={cn(
                            "group rounded-2xl border p-4 text-left transition-all hover:shadow-md hover:-translate-y-0.5 flex flex-col justify-between gap-2.5",
                            hasSubj
                              ? "border-slate-200 bg-white hover:border-emerald-300"
                              : "border-amber-300 bg-amber-50/60 hover:border-amber-400",
                          )}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <strong className="block text-sm sm:text-base font-black text-slate-900 group-hover:text-[#0f294a] truncate">
                                {c.name}
                              </strong>
                              <span className="text-xs font-semibold text-slate-500">
                                Std {c.standard}
                                {c.stream ? ` · ${c.stream}` : ""} · {c.academicYear}
                              </span>
                            </div>
                            <span
                              className={cn(
                                "rounded-full px-2.5 py-0.5 text-[10px] font-extrabold border shrink-0",
                                hasSubj
                                  ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                                  : "bg-amber-100 text-amber-900 border-amber-300",
                              )}
                            >
                              {hasSubj ? `${c._count.classSubjects} વિષય` : "વિષય બાકી"}
                            </span>
                          </div>
                          <div className="text-xs font-bold text-slate-600 tabular-nums pt-2 border-t border-slate-100 flex items-center justify-between">
                            <span>
                              {c._count.students} {t("subjectsHub.studentsShort")}
                            </span>
                            <span className="text-[#0f294a] group-hover:underline">
                              સેટ કરો →
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <div className="subhub__class-assign">
                <div className="subhub__class-assign-bar flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setClassId("");
                      setAssignedIds([]);
                      setClassOverrides({});
                      setClassExamInfo(null);
                    }}
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    <span className="subhub__btn-label">
                      {t("subjectsHub.backToClasses")}
                    </span>
                  </Button>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-black text-slate-900">
                      {selectedClass?.name}
                    </p>
                    <p className="text-xs text-slate-500">
                      {t("subjectsHub.assignForClass", {
                        count: assignedOrdered.length,
                      })}
                    </p>
                  </div>

                  {/* Copy From Another Class */}
                  {copySourceOptions.length > 0 && (
                    <div className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1">
                      <Copy className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                      <select
                        value={copySourceId}
                        onChange={(e) => void copyFromAnotherClass(e.target.value)}
                        className="bg-transparent text-xs font-bold text-slate-800 focus:outline-none max-w-[160px]"
                      >
                        <option value="">બીજા વર્ગમાંથી કોપી...</option>
                        {copySourceOptions.map((src) => (
                          <option key={src.id} value={src.id}>
                            {src.name} ({src._count.classSubjects})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <Link
                    href={`/results/term?classId=${classId}`}
                    className="inline-flex items-center gap-1 rounded-xl border border-teal-200 bg-teal-50 hover:bg-teal-100 px-3 py-1.5 text-xs font-bold text-teal-800"
                  >
                    <ClipboardCheck className="h-3.5 w-3.5" />
                    માર્ક્સ એન્ટ્રી
                  </Link>

                  <Button
                    type="button"
                    size="sm"
                    className="subhub__desktop-save bg-[#0f294a] hover:bg-slate-800"
                    disabled={
                      classSaving ||
                      classSubjectsLoading ||
                      !assignedOrdered.length
                    }
                    onClick={() => void saveClassSubjects()}
                  >
                    {classSaving ? (
                      <Spinner size="sm" />
                    ) : (
                      <Save className="h-3.5 w-3.5" />
                    )}
                    {t("subjectsHub.saveClassSubjects")}
                  </Button>
                </div>

                {classSubjectsLoading ? (
                  <div className="flex justify-center py-16">
                    <Spinner size="lg" />
                  </div>
                ) : (
                  <>
                    <ClassExamBlueprintPanel
                      classId={classId}
                      classStandard={selectedClass?.standard || ""}
                      classSubjects={assignedOrdered}
                      examInfo={classExamInfo}
                      examLoading={classExamLoading}
                      syncingExam={syncingExam}
                      onBatchSetMaxMarks={applyBatchClassMaxMarks}
                      onSyncExamNow={() => void syncExamNow()}
                    />
                    <div className="subhub__split">
                      <div className="subhub__col">
                        <div className="subhub__col-head">
                          <div>
                            <h3>{t("subjectsHub.pickSubjects")}</h3>
                            <p className="subhub__hint">
                              {t("subjectsHub.pickSubjectsForClass")}
                            </p>
                          </div>
                          <div className="subhub__quick-acts">
                            <button
                              type="button"
                              className="subhub__link-btn"
                              onClick={() =>
                                setAssignedIds(
                                  master
                                    .filter((s) => s.id && s.isActive !== false)
                                    .map((s) => s.id!),
                                )
                              }
                            >
                              {t("subjectsHub.selectAllSubjects")}
                            </button>
                            <button
                              type="button"
                              className="subhub__link-btn"
                              onClick={() => setAssignedIds([])}
                            >
                              {t("subjectsHub.clearSubjects")}
                            </button>
                          </div>
                        </div>
                        <div className="subhub__checklist">
                          {master
                            .filter((s) => s.id && s.isActive !== false)
                            .map((s) => {
                              const on = assignedIds.includes(s.id!);
                              return (
                                <button
                                  key={s.id}
                                  type="button"
                                  className={cn(
                                    "subhub__check",
                                    on && "subhub__check--on",
                                  )}
                                  onClick={() => toggleAssigned(s.id!)}
                                  aria-pressed={on}
                                >
                                  <CheckSquare
                                    className={cn(
                                      "h-4 w-4 shrink-0",
                                      on ? "opacity-100" : "opacity-30",
                                    )}
                                  />
                                  <span className="subhub__check-body flex-1">
                                    <span className="subhub__check-name">
                                      {s.name}
                                    </span>
                                    <span className="subhub__check-meta">
                                      {s.code} · {s.type === "grade" ? "ગ્રેડ" : `${s.maxMarks || 100} ગુણ`}
                                    </span>
                                  </span>
                                </button>
                              );
                            })}
                        </div>
                      </div>

                      <div className="subhub__col">
                        <h3>
                          {t("subjectsHub.assignedOrder")}{" "}
                          <span className="subhub__count">
                            {assignedOrdered.length}
                          </span>
                        </h3>
                        <p className="subhub__hint">
                          {t("subjectsHub.assignedOrderHint")}
                        </p>
                        {assignedOrdered.length === 0 ? (
                          <p className="subhub__muted">
                            {t("subjectsHub.noneAssigned")}
                          </p>
                        ) : (
                          <ul className="subhub__order-list">
                            {assignedOrdered.map((s, i) => {
                              const regularTerms = (classExamInfo?.termsList || []).filter(
                                (t) => t.subjectScope !== "computer",
                              );
                              return (
                              <li key={s.id} className="flex-wrap gap-y-2">
                                <span className="subhub__order-idx">
                                  {i + 1}
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate font-semibold text-slate-900">
                                    {s.name}
                                  </span>
                                  <span className="block text-[11px] text-slate-500">
                                    {s.code} ·{" "}
                                    {s.type === "grade"
                                      ? "ગ્રેડ (A–E)"
                                      : `ડિફોલ્ટ ${s.maxMarks || 100} (પાસ ${requiredMarksForTotal(s.maxMarks || 100)})`}
                                  </span>
                                  {s.type !== "grade" && regularTerms.length > 0 && (
                                    <span className="mt-1 flex flex-wrap gap-1">
                                      {regularTerms.slice(0, 3).map((term) => {
                                        const eff = effectiveSubjectMarksForTerm(s, term);
                                        if (eff <= 0) return null;
                                        const termLabel =
                                          (term.labelGu || term.labelEn)
                                            .replace(/\s*પરીક્ષા\s*$/u, "")
                                            .trim() || term.labelEn;
                                        const termPass =
                                          eff === (term.totalMax || term.maxMarks) &&
                                          term.passMarks != null
                                            ? term.passMarks
                                            : requiredMarksForTotal(eff);
                                        return (
                                          <span
                                            key={term.key}
                                            className="inline-flex items-center rounded border border-sky-200/80 bg-sky-50/70 px-1.5 py-0.5 text-[10px] font-bold text-sky-900 tabular-nums"
                                          >
                                            {termLabel}: /{eff} (પાસ {termPass})
                                          </span>
                                        );
                                      })}
                                    </span>
                                  )}
                                </span>
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      s.id &&
                                      updateClassSubjectMarks(s.id, {
                                        type: s.type === "grade" ? "numeric" : "grade",
                                      })
                                    }
                                    className={cn(
                                      "rounded-md border px-2 py-1 text-[10px] font-extrabold transition-colors",
                                      s.type === "grade"
                                        ? "bg-violet-50 border-violet-200 text-violet-800"
                                        : "bg-sky-50 border-sky-200 text-sky-800",
                                    )}
                                    title="Toggle Marks / Grade for this class"
                                  >
                                    {s.type === "grade" ? "ગ્રેડ" : "ગુણ"}
                                  </button>
                                  {s.type !== "grade" && (
                                    <input
                                      type="number"
                                      min={1}
                                      max={500}
                                      value={s.maxMarks || 100}
                                      onChange={(e) =>
                                        s.id &&
                                        updateClassSubjectMarks(s.id, {
                                          maxMarks: Math.max(1, Number(e.target.value) || 100),
                                        })
                                      }
                                      className="w-14 h-7 rounded-md border border-slate-300 px-1.5 text-[11px] font-bold text-slate-900 tabular-nums"
                                      title="Class subject max marks"
                                    />
                                  )}
                                  <button
                                    type="button"
                                    className="subhub__icon-btn"
                                    disabled={i === 0}
                                    aria-label="Move up"
                                    onClick={() => moveAssigned(s.id!, -1)}
                                  >
                                    <ChevronUp className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    className="subhub__icon-btn"
                                    disabled={i === assignedOrdered.length - 1}
                                    aria-label="Move down"
                                    onClick={() => moveAssigned(s.id!, 1)}
                                  >
                                    <ChevronDown className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </li>
                              );
                            })}
                          </ul>
                        )}
                      </div>
                    </div>

                    <div className="subhub__sticky-save">
                      {!assignedOrdered.length ? (
                        <p className="subhub__sticky-hint">
                          {t("subjectsHub.pickAtLeastOne")}
                        </p>
                      ) : null}
                      <Button
                        type="button"
                        disabled={classSaving || !assignedOrdered.length}
                        onClick={() => void saveClassSubjects()}
                        className="w-full bg-[#0f294a] hover:bg-slate-800 sm:w-auto"
                      >
                        {classSaving ? (
                          <Spinner size="sm" />
                        ) : (
                          <Save className="h-3.5 w-3.5" />
                        )}
                        {t("subjectsHub.saveClassSubjects")}
                      </Button>
                    </div>
                  </>
                )}
              </div>
            )}
          </section>
        )}
      </div>

      <InfoModal
        isOpen={addOpen}
        onClose={closeAddModal}
        title={
          editIndex != null
            ? t("subjectsHub.modalEditTitle")
            : t("subjectsHub.modalAddTitle")
        }
      >
        <div className="subhub__modal-form">
          <Input
            label={t("subjectsHub.colName")}
            value={draft.name}
            onChange={(e) => updateDraft({ name: e.target.value })}
            placeholder={t("subjectsHub.namePh")}
            error={draftErrors.name}
            required
            autoFocus
            maxLength={80}
          />
          <div className="subhub__modal-grid">
            <Input
              label={t("subjectsHub.colCode")}
              value={draft.code}
              onChange={(e) => updateDraft({ code: e.target.value })}
              className="font-mono"
              error={draftErrors.code}
              required
              maxLength={12}
            />
            <Input
              label={t("subjectsHub.colShort")}
              value={draft.shortName}
              onChange={(e) => updateDraft({ shortName: e.target.value })}
              error={draftErrors.shortName}
              maxLength={8}
            />
          </div>

          <div className="grid grid-cols-2 gap-3 pt-1">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                મૂલ્યાંકન પ્રકાર (Type)
              </label>
              <select
                value={draft.type}
                onChange={(e) =>
                  updateDraft({ type: e.target.value === "grade" ? "grade" : "numeric" })
                }
                className="w-full h-10 rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900"
              >
                <option value="numeric">ગુણ (Numeric Marks)</option>
                <option value="grade">ગ્રેડ (Grade Only)</option>
              </select>
            </div>
            {draft.type !== "grade" && (
              <Input
                label="કુલ ગુણ (Max Marks)"
                type="number"
                min={1}
                max={500}
                value={String(draft.maxMarks || 100)}
                onChange={(e) =>
                  updateDraft({ maxMarks: Math.max(1, Number(e.target.value) || 100) })
                }
              />
            )}
          </div>

          <p className="subhub__modal-hint">{t("subjectsHub.modalHint")}</p>
          {draft.type !== "grade" && (
            <p className="text-[11px] text-sky-700 font-semibold bg-sky-50 border border-sky-200/80 rounded-lg px-2.5 py-1.5">
              નોંધ: ડિફોલ્ટ 100 ગુણ રાખવાથી દરેક વર્ગની પરીક્ષા મુજબ (જેમ કે ધો. 9 માં પ્રથમ પરીક્ષા 50, ધો. 10 માં 80, વાર્ષિક 100) ગુણ આપમેળે લાગુ થાય છે.
            </p>
          )}
          <div className="subhub__modal-actions">
            <Button
              type="button"
              variant="outline"
              onClick={closeAddModal}
              disabled={addSaving}
            >
              {t("common.cancel")}
            </Button>
            <Button
              type="button"
              onClick={() => void submitAddModal()}
              disabled={addSaving}
            >
              {addSaving ? (
                <Spinner size="sm" />
              ) : (
                <Plus className="h-3.5 w-3.5" />
              )}
              {editIndex != null
                ? t("common.save")
                : t("subjectsHub.addSubject")}
            </Button>
          </div>
        </div>
      </InfoModal>

      <InfoModal
        isOpen={deleteIndex != null}
        onClose={() => !deleteSaving && setDeleteIndex(null)}
        title={t("subjectsHub.deleteTitle")}
      >
        <div className="subhub__modal-form">
          <p className="text-sm text-slate-700">
            {t("subjectsHub.deleteConfirm", {
              name:
                deleteIndex != null ? master[deleteIndex]?.name || "—" : "—",
              code: deleteIndex != null ? master[deleteIndex]?.code || "" : "",
            })}
          </p>
          <p className="subhub__modal-hint">{t("subjectsHub.deleteHint")}</p>
          <div className="subhub__modal-actions">
            <Button
              type="button"
              variant="outline"
              disabled={deleteSaving}
              onClick={() => setDeleteIndex(null)}
            >
              {t("common.cancel")}
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deleteSaving}
              onClick={() => void confirmDeleteSubject()}
            >
              {deleteSaving ? (
                <Spinner size="sm" />
              ) : (
                <Trash2 className="h-3.5 w-3.5" />
              )}
              {t("common.delete")}
            </Button>
          </div>
        </div>
      </InfoModal>
    </PageShell>
  );
}
