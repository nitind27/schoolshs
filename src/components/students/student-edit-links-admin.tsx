"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  CheckSquare,
  Clock,
  Copy,
  Download,
  ExternalLink,
  KeyRound,
  Layers,
  Link2,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Send,
  Smartphone,
  Sparkles,
  Square,
  Trash2,
  Unlock,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { PageShell } from "@/components/layout/page-shell";
import { Button } from "@/components/ui/button";
import { InfoModal } from "@/components/ui/info-modal";
import { Spinner } from "@/components/ui/loader";
import { Select } from "@/components/ui/select";
import { toast } from "@/components/ui/toast";
import { useLocale, useT } from "@/i18n/locale-provider";
import {
  EDIT_LINK_GROUPS,
  EDIT_LINK_LABELS,
  type EditLinkField,
} from "@/lib/student-edit-link";
import { studentListName } from "@/lib/student-names";
import { cn } from "@/lib/utils";

type ClassOption = {
  id: string;
  name: string;
  standard?: string;
  section?: string;
  academicYear?: string;
  _count?: { students?: number };
};

type PreviewStudent = {
  id: string;
  firstName?: string | null;
  middleName?: string | null;
  surname?: string | null;
  firstNameGu?: string | null;
  middleNameGu?: string | null;
  surnameGu?: string | null;
  fatherName?: string | null;
  fatherNameGu?: string | null;
  rollNumber?: string | null;
  grNumber?: string | null;
};

type ClassTeacherMeta = {
  staffId: string;
  userId: string | null;
  name: string;
  email: string | null;
  hasUserAccount: boolean;
  hasMobileApp: boolean;
};

type DispatchSummary = {
  notifiedCount: number;
  sentTo: Array<{
    linkId: string;
    code: string;
    classId: string;
    className: string;
    teacherStaffId: string;
    teacherUserId: string;
    teacherName: string;
  }>;
  skipped: Array<{
    linkId: string;
    code: string;
    classId: string;
    className: string;
    reason: string;
  }>;
};

type LinkRow = {
  id: string;
  code: string;
  password: string;
  path: string;
  fields: EditLinkField[];
  isActive: boolean;
  createdAt: string;
  lastUsedAt?: string | null;
  classTeacher?: ClassTeacherMeta | null;
  class: {
    id: string;
    name: string;
    standard?: string;
    section?: string;
    academicYear: string;
  };
};

type MainTab = "builder" | "links";
type StatusFilter = "all" | "active" | "closed";

const GROUP_LABEL: Record<string, string> = {
  name: "groupName",
  family: "groupFamily",
  community: "groupCommunity",
  contact: "groupContact",
  ids: "groupIds",
  address: "groupAddress",
  hostel: "groupHostel",
  academic: "groupAcademic",
  education: "groupEducation",
  bank: "groupBank",
  notes: "groupNotes",
};

const FIELD_PRESETS: ReadonlyArray<{
  id: string;
  title: string;
  desc: string;
  fields: readonly EditLinkField[];
}> = [
  {
    id: "basic",
    title: "સામાન્ય અને જાતિ",
    desc: "જાતિ, કેટેગરી, ધર્મ, મોબાઈલ, જન્મ સ્થળ",
    fields: ["caste", "category", "religion", "mobileNumber", "startDate", "birthPlace"],
  },
  {
    id: "aadhaar",
    title: "નામ અને આધાર",
    desc: "ગુજરાતી/અંગ્રેજી નામ, આધાર નામ અને નંબર",
    fields: [
      "firstName",
      "middleName",
      "surname",
      "firstNameGu",
      "middleNameGu",
      "surnameGu",
      "aadhaarName",
      "aadhaarNameGu",
      "aadhaarNumber",
    ],
  },
  {
    id: "family",
    title: "માતા-પિતા અને આવક",
    desc: "માતા-પિતાના નામ, આધાર, વ્યવસાય, આવક",
    fields: [
      "motherName",
      "motherNameGu",
      "motherAadhaarNumber",
      "fatherName",
      "fatherNameGu",
      "fatherAadhaarNumber",
      "parentOccupation",
      "annualFamilyIncome",
    ],
  },
  {
    id: "address",
    title: "સરનામું અને પિનકોડ",
    desc: "હાલનું અને કાયમી સરનામું, જિલ્લો, પિનકોડ",
    fields: [
      "currentAddress",
      "currentDistrict",
      "currentCity",
      "currentPincode",
      "permanentAddress",
      "permanentDistrict",
      "permanentCity",
      "permanentPincode",
    ],
  },
  {
    id: "bank",
    title: "બેંક ખાતા વિગત",
    desc: "બેંક, શાખા, IFSC, ખાતા નંબર, ખાતેદાર નામ",
    fields: ["bankName", "branchName", "ifscCode", "accountNumber", "accountHolderName"],
  },
  {
    id: "scholarship",
    title: "સ્કોલરશીપ અને બોર્ડ",
    desc: "સ્કીમ, ધો. 10/12 બોર્ડ ટકા, SSC સીટ નં.",
    fields: [
      "scholarshipScheme",
      "board10th",
      "percentage10th",
      "year10th",
      "sscSeatPrefix",
      "sscSeatNumber",
    ],
  },
];

function formatDateTime(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function normStdNum(std?: string): number {
  const n = Number(String(std || "").replace(/\D/g, ""));
  return Number.isFinite(n) ? n : 0;
}

export function StudentEditLinksAdmin() {
  const t = useT();
  const { locale } = useLocale();
  const lang = locale === "en" ? "en" : "gu";

  const [activeTab, setActiveTab] = useState<MainTab>("builder");
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [bulkMode, setBulkMode] = useState(false);
  const [classId, setClassId] = useState("");
  const [bulkClassIds, setBulkClassIds] = useState<Set<string>>(new Set());
  const [students, setStudents] = useState<PreviewStudent[]>([]);
  const [studentQuery, setStudentQuery] = useState("");
  const [loadingStudents, setLoadingStudents] = useState(false);

  const [fields, setFields] = useState<EditLinkField[]>([
    "caste",
    "category",
    "religion",
    "mobileNumber",
    "startDate",
    "birthPlace",
  ]);
  const [links, setLinks] = useState<LinkRow[]>([]);
  const [classTeachers, setClassTeachers] = useState<Record<string, ClassTeacherMeta | null>>({});
  const [linksLoading, setLinksLoading] = useState(true);
  const [createdBatch, setCreatedBatch] = useState<LinkRow[]>([]);
  const [dispatchSummary, setDispatchSummary] = useState<DispatchSummary | null>(null);
  const [sendToTeacher, setSendToTeacher] = useState(true);
  const [notifyBusyId, setNotifyBusyId] = useState("");
  const [editing, setEditing] = useState<LinkRow | null>(null);
  const [inspectLinkId, setInspectLinkId] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);
  const [actionBusyId, setActionBusyId] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState("");
  const [pendingDelete, setPendingDelete] = useState("");

  // Registry filters
  const [linkSearch, setLinkSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");

  const loadLinks = useCallback(async () => {
    setLinksLoading(true);
    try {
      const res = await fetch("/api/students/edit-links", { cache: "no-store" });
      const json = await res.json();
      if (res.ok) {
        setLinks(json.links || []);
        if (json.classTeachers) setClassTeachers(json.classTeachers);
      }
    } catch {
      setError(t("editLink.loadFailed"));
    } finally {
      setLinksLoading(false);
    }
  }, [t]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/classes")
      .then((res) => res.json())
      .then((json) => {
        if (!cancelled) setClasses(json.classes || []);
      })
      .catch(() => {
        if (!cancelled) setError(t("editLink.loadFailed"));
      });
    fetch("/api/students/edit-links", { cache: "no-store" })
      .then((res) => res.json().then((d) => ({ ok: res.ok, d })))
      .then(({ ok, d }) => {
        if (!cancelled && ok) {
          setLinks(d.links || []);
          if (d.classTeachers) setClassTeachers(d.classTeachers);
        }
      })
      .catch(() => {
        if (!cancelled) setError(t("editLink.loadFailed"));
      })
      .finally(() => {
        if (!cancelled) setLinksLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [t]);

  useEffect(() => {
    if (!classId || bulkMode) {
      const tmr = window.setTimeout(() => setStudents([]), 0);
      return () => window.clearTimeout(tmr);
    }
    let cancelled = false;
    const tmr = window.setTimeout(() => setLoadingStudents(true), 0);
    fetch(`/api/roll-numbers?classId=${encodeURIComponent(classId)}`)
      .then((res) => res.json())
      .then((json) => {
        if (!cancelled) setStudents(json.students || []);
      })
      .catch(() => {
        if (!cancelled) setStudents([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingStudents(false);
      });
    return () => {
      cancelled = true;
      window.clearTimeout(tmr);
    };
  }, [classId, bulkMode]);

  const fieldLabel = useCallback(
    (field: EditLinkField) => EDIT_LINK_LABELS[field]?.[lang] || field,
    [lang],
  );

  const toggleField = (field: EditLinkField) => {
    setFields((prev) =>
      prev.includes(field) ? prev.filter((item) => item !== field) : [...prev, field],
    );
  };

  const toggleGroupFields = (groupFields: readonly EditLinkField[]) => {
    const allPresent = groupFields.every((f) => fields.includes(f));
    if (allPresent) {
      setFields((prev) => prev.filter((f) => !groupFields.includes(f)));
    } else {
      setFields((prev) => Array.from(new Set([...prev, ...groupFields])));
    }
  };

  const shareText = (link: LinkRow) => {
    const url =
      typeof window === "undefined"
        ? link.path
        : `${window.location.origin}${link.path}`;
    return [
      `📋 ${link.class.name} (${link.class.academicYear}) — વિદ્યાર્થી વિગત અપડેટ લિંક`,
      `${t("editLink.link")}: ${url}`,
      `${t("editLink.linkId")}: ${link.code}`,
      `${t("editLink.password")}: ${link.password}`,
      `કોલમ (${link.fields.length}): ${link.fields.map(fieldLabel).join(", ")}`,
    ].join("\n");
  };

  const copyText = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopied(key);
    toast.push({ title: t("editLink.copied"), variant: "success", duration: 1500 });
    window.setTimeout(() => setCopied(""), 1600);
  };

  const startEdit = (link: LinkRow) => {
    setError("");
    setCreatedBatch([]);
    setPendingDelete("");
    setBulkMode(false);
    setEditing(link);
    setClassId(link.class.id);
    setFields([...link.fields]);
    setInspectLinkId(null);
    setActiveTab("builder");
    window.setTimeout(() => {
      document
        .getElementById("edit-link-fields")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 60);
  };

  const cancelEdit = () => {
    setEditing(null);
    setFields(["caste", "category", "religion", "mobileNumber"]);
  };

  const create = async () => {
    setError("");
    const targetIds = bulkMode ? Array.from(bulkClassIds) : classId ? [classId] : [];
    if (!targetIds.length) {
      toast.warning("પહેલા વર્ગ પસંદ કરો");
      return;
    }
    if (!fields.length) {
      setError(t("editLink.needFields"));
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/students/edit-links", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          bulkMode
            ? { classIds: targetIds, fields, sendToTeacher }
            : { classId: targetIds[0], fields, sendToTeacher },
        ),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || t("editLink.createFailed"));
      const batch: LinkRow[] = Array.isArray(json.links)
        ? json.links
        : json.link
          ? [json.link]
          : [];
      const summary = (json.dispatchSummary || null) as DispatchSummary | null;
      setCreatedBatch(batch);
      setDispatchSummary(summary);
      setEditing(null);
      if (bulkMode) setBulkClassIds(new Set());
      if (summary && summary.notifiedCount > 0) {
        toast.success(
          `${batch.length} લિંક બની અને ${summary.notifiedCount} વર્ગ શિક્ષક એકાઉન્ટમાં મોકલાઈ!`,
        );
      } else {
        toast.success(
          batch.length > 1
            ? `${batch.length} વર્ગો માટે એડિટ લિંક બની ગઈ!`
            : "નવી એડિટ લિંક તૈયાર છે!",
        );
      }
      await loadLinks();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("editLink.createFailed"));
    } finally {
      setBusy(false);
    }
  };

  const notifyClassTeachers = async (linkIds?: string[], allActive = false) => {
    const busyKey = allActive ? "__all__" : linkIds?.[0] || "__batch__";
    setNotifyBusyId(busyKey);
    try {
      const res = await fetch("/api/students/edit-links/notify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(allActive ? { allActive: true } : { linkIds }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to send");
      const count = Number(json.notifiedCount || 0);
      const skipped = Array.isArray(json.skipped) ? json.skipped : [];
      if (count > 0) {
        toast.success(`${count} વર્ગ શિક્ષકના App Notification માં લિંક મોકલાઈ!`);
      } else if (skipped.length > 0) {
        toast.warning(skipped[0].reason || "આ વર્ગ માટે શિક્ષકનું App એકાઉન્ટ મળ્યું નથી");
      }
      setDispatchSummary(json as DispatchSummary);
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "નોટિફિકેશન મોકલવામાં ભૂલ થઈ");
    } finally {
      setNotifyBusyId("");
    }
  };

  const saveFields = async () => {
    if (!editing) return;
    setError("");
    if (!fields.length) {
      setError(t("editLink.needFields"));
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/students/edit-links/${editing.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fields }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || t("editLink.updateFailed"));
      const next = json.link as LinkRow | undefined;
      if (next) {
        setEditing(next);
        setFields([...next.fields]);
        setLinks((prev) => prev.map((item) => (item.id === next.id ? next : item)));
        setCreatedBatch((prev) => prev.map((item) => (item.id === next.id ? next : item)));
      }
      toast.success(t("editLink.fieldsSaved"));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("editLink.updateFailed"));
    } finally {
      setBusy(false);
    }
  };

  const toggleLinkActive = async (link: LinkRow, nextActive: boolean) => {
    setActionBusyId(link.id);
    try {
      const res = await fetch(`/api/students/edit-links/${link.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: nextActive }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || t("editLink.updateFailed"));
      const updated = json.link as LinkRow | undefined;
      if (updated) {
        setLinks((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
        setCreatedBatch((prev) =>
          prev.map((item) => (item.id === updated.id ? updated : item)),
        );
      } else {
        await loadLinks();
      }
      toast.success(nextActive ? "લિંક ફરી ચાલુ કરી" : "લિંક બંધ કરી");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("editLink.loadFailed"));
    } finally {
      setActionBusyId("");
    }
  };

  const resetPassword = async (link: LinkRow) => {
    setActionBusyId(link.id);
    try {
      const res = await fetch(`/api/students/edit-links/${link.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reset_password" }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || t("editLink.updateFailed"));
      const updated = json.link as LinkRow | undefined;
      if (updated) {
        setLinks((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
        setCreatedBatch((prev) =>
          prev.map((item) => (item.id === updated.id ? updated : item)),
        );
      }
      toast.success("નવો પાસવર્ડ જનરેટ થઈ ગયો");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("editLink.updateFailed"));
    } finally {
      setActionBusyId("");
    }
  };

  const removeLink = async (id: string) => {
    setError("");
    const res = await fetch(`/api/students/edit-links/${id}`, { method: "DELETE" });
    if (!res.ok) {
      setError(t("editLink.deleteFailed"));
      return;
    }
    setLinks((prev) => prev.filter((item) => item.id !== id));
    setCreatedBatch((prev) => prev.filter((item) => item.id !== id));
    if (editing?.id === id) cancelEdit();
    if (inspectLinkId === id) setInspectLinkId(null);
    setPendingDelete("");
    toast.success(t("editLink.deleted"));
  };

  const exportLinksCsv = (rows: LinkRow[]) => {
    if (!rows.length) return;
    const origin = typeof window === "undefined" ? "" : window.location.origin;
    const csv = [
      ["Class", "Academic Year", "Code", "Password", "URL", "Status", "Fields Count", "Fields"],
      ...rows.map((l) => [
        l.class.name,
        l.class.academicYear,
        l.code,
        l.password,
        `${origin}${l.path}`,
        l.isActive ? "Active" : "Closed",
        String(l.fields.length),
        l.fields.map(fieldLabel).join(" | "),
      ]),
    ]
      .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob([`\ufeff${csv}`], { type: "text/csv;charset=utf-8" }),
    );
    link.download = "student-edit-links.csv";
    link.click();
    URL.revokeObjectURL(link.href);
  };

  const classOptions = useMemo(
    () =>
      classes.map((item) => ({
        value: item.id,
        label: `${item.name}${item.academicYear ? ` · ${item.academicYear}` : ""}${typeof item._count?.students === "number" ? ` (${item._count.students})` : ""}`,
      })),
    [classes],
  );

  const filteredPreviewStudents = useMemo(() => {
    const q = studentQuery.trim().toLowerCase();
    if (!q) return students;
    return students.filter((s) =>
      [studentListName(s), s.firstName, s.surname, s.grNumber, s.rollNumber]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q),
    );
  }, [students, studentQuery]);

  const activeCount = links.filter((l) => l.isActive).length;
  const closedCount = links.length - activeCount;
  const usedCount = links.filter((l) => Boolean(l.lastUsedAt)).length;

  const filteredLinks = useMemo(() => {
    const q = linkSearch.trim().toLowerCase();
    return links.filter((l) => {
      if (statusFilter === "active" && !l.isActive) return false;
      if (statusFilter === "closed" && l.isActive) return false;
      if (!q) return true;
      const fieldNames = l.fields.map((f) => fieldLabel(f)).join(" ");
      return `${l.class.name} ${l.class.academicYear} ${l.code} ${fieldNames}`
        .toLowerCase()
        .includes(q);
    });
  }, [links, statusFilter, linkSearch, fieldLabel]);

  const inspectLink = useMemo(
    () => (inspectLinkId ? links.find((l) => l.id === inspectLinkId) || null : null),
    [inspectLinkId, links],
  );

  const toggleBulkClass = (id: string) => {
    setBulkClassIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectBulkByBand = (minStd: number, maxStd: number) => {
    const ids = classes
      .filter((c) => {
        const n = normStdNum(c.standard);
        return n >= minStd && n <= maxStd && (c._count?.students ?? 1) > 0;
      })
      .map((c) => c.id);
    setBulkClassIds(new Set(ids));
  };

  return (
    <PageShell
      title={t("editLink.title")}
      subtitle={t("editLink.subtitle")}
      icon={<Link2 className="h-5 w-5" />}
      breadcrumbs={[
        { label: t("nav.dashboard"), href: "/dashboard" },
        { label: t("nav.students"), href: "/students" },
        { label: t("editLink.title") },
      ]}
      actions={
        <div className="flex flex-wrap gap-2">
          <Link href="/students">
            <Button type="button" variant="outline" size="sm">
              <ArrowLeft className="h-3.5 w-3.5" />
              {t("nav.students")}
            </Button>
          </Link>
          {links.length > 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => exportLinksCsv(links)}
            >
              <Download className="h-3.5 w-3.5" />
              CSV એક્સપોર્ટ
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadLinks()}
          >
            <RefreshCw className={cn("h-3.5 w-3.5", linksLoading && "animate-spin")} />
            રિફ્રેશ
          </Button>
        </div>
      }
    >
      <div className="mx-auto max-w-6xl space-y-4 pb-12">
        {/* Royal Navy Hero */}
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
                <Sparkles className="h-3.5 w-3.5" />
                વર્ગવાર સુરક્ષિત ડેટા અપડેટ પોર્ટલ લિંક
              </span>
              <h2 className="text-lg sm:text-xl font-black tracking-tight text-white">
                શિક્ષકો અથવા ક્લાર્ક માટે કોલમ-મર્યાદિત એડિટ લિંક્સ
              </h2>
              <p className="text-xs text-slate-300 leading-relaxed max-w-2xl">
                માત્ર પસંદ કરેલા કોલમ (જેમ કે જાતિ, આધાર, બેંક, સરનામું) સુધારવા માટે વર્ગ દીઠ પાસવર્ડ-સુરક્ષિત લિંક બનાવો અને સરળતાથી શેર કરો.
              </p>
            </div>
            <div className="lg:col-span-5 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-2 tabular-nums">
              <div className="rounded-xl border border-white/15 bg-white/10 p-2.5">
                <span className="block text-[10px] font-bold text-slate-300">ચાલુ લિંક્સ</span>
                <strong className="mt-0.5 block text-lg font-black text-emerald-300">
                  {activeCount}
                </strong>
              </div>
              <div className="rounded-xl border border-white/15 bg-white/10 p-2.5">
                <span className="block text-[10px] font-bold text-slate-300">બંધ લિંક્સ</span>
                <strong className="mt-0.5 block text-lg font-black text-amber-300">
                  {closedCount}
                </strong>
              </div>
              <div className="rounded-xl border border-white/15 bg-white/10 p-2.5">
                <span className="block text-[10px] font-bold text-slate-300">વપરાયેલ લિંક્સ</span>
                <strong className="mt-0.5 block text-lg font-black text-sky-200">
                  {usedCount}
                </strong>
              </div>
              <div className="rounded-xl border border-white/15 bg-white/10 p-2.5">
                <span className="block text-[10px] font-bold text-slate-300">પસંદ કરેલ કોલમ</span>
                <strong className="mt-0.5 block text-lg font-black text-white">
                  {fields.length}
                </strong>
              </div>
            </div>
          </div>
        </section>

        {error ? (
          <p className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-semibold text-red-700">
            {error}
          </p>
        ) : null}

        {/* Freshly Created Credential Highlight Card */}
        {createdBatch.length > 0 && (
          <section className="rounded-2xl border border-emerald-300 bg-gradient-to-br from-emerald-50 via-white to-teal-50/70 p-4 sm:p-5 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
                <div>
                  <h2 className="text-sm font-black text-emerald-950">
                    {createdBatch.length > 1
                      ? `${createdBatch.length} વર્ગો માટે નવી એડિટ લિંક્સ બની ગઈ!`
                      : t("editLink.createdTitle")}
                  </h2>
                  <p className="text-[11px] font-semibold text-emerald-800/80">
                    નીચેની લિંક, ID અને પાસવર્ડ કોપી કરીને શેર કરો.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {createdBatch.length > 1 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => exportLinksCsv(createdBatch)}
                  >
                    <Download className="h-3.5 w-3.5" />
                    બધા CSV ડાઉનલોડ
                  </Button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setCreatedBatch([]);
                    setDispatchSummary(null);
                  }}
                  className="rounded-lg p-1 text-emerald-700 hover:bg-emerald-100"
                  aria-label="Close"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {dispatchSummary && (
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 px-3 py-2 text-xs text-indigo-950 space-y-1">
                <div className="font-bold flex items-center gap-1.5">
                  <UserCheck className="h-4 w-4 text-indigo-700" />
                  ક્લાસ ટીચર App Notification: {dispatchSummary.notifiedCount} વર્ગ ટીચર એકાઉન્ટમાં સીધી મોકલાઈ
                </div>
                {dispatchSummary.skipped.length > 0 && (
                  <div className="text-[11px] text-amber-800">
                    બાકી વર્ગ:{" "}
                    {dispatchSummary.skipped
                      .map((s) => `${s.className} (${s.reason})`)
                      .join(", ")}
                  </div>
                )}
              </div>
            )}

            <div className="space-y-3">
              {createdBatch.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-emerald-200 bg-white p-3 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-black text-slate-900">
                        {item.class.name} ({item.class.academicYear})
                      </span>
                      <TeacherStatusBadge teacher={item.classTeacher || classTeachers[item.class.id]} />
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={notifyBusyId === item.id}
                        onClick={() => void notifyClassTeachers([item.id])}
                      >
                        <Send className="h-3 w-3 text-indigo-600" />
                        ટીચરને મોકલો
                      </Button>
                      <a
                        href={item.path}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 hover:bg-sky-100 px-2.5 py-1 text-[11px] font-bold text-sky-900"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        પોર્ટલ ખોલો
                      </a>
                    </div>
                  </div>
                  <CredentialBits
                    link={item}
                    copied={copied}
                    onCopy={copyText}
                    shareText={shareText}
                  />
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Workspace Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-2xl border border-slate-200 bg-white p-1 shadow-2xs">
            <button
              type="button"
              onClick={() => setActiveTab("builder")}
              className={cn(
                "inline-flex min-h-9 items-center gap-2 rounded-xl px-3.5 py-1.5 text-xs sm:text-sm font-bold transition",
                activeTab === "builder"
                  ? "bg-gradient-to-r from-[#0f294a] to-[#0d7377] text-white shadow-xs"
                  : "text-slate-600 hover:bg-slate-50",
              )}
            >
              <Plus className="h-3.5 w-3.5" />
              {editing ? "લિંક કોલમ સુધારો" : "નવી લિંક બનાવો"}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("links")}
              className={cn(
                "inline-flex min-h-9 items-center gap-2 rounded-xl px-3.5 py-1.5 text-xs sm:text-sm font-bold transition",
                activeTab === "links"
                  ? "bg-gradient-to-r from-[#0f294a] to-[#0d7377] text-white shadow-xs"
                  : "text-slate-600 hover:bg-slate-50",
              )}
            >
              <Layers className="h-3.5 w-3.5" />
              {t("editLink.recent")}
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums",
                  activeTab === "links"
                    ? "bg-white/20 text-white"
                    : "bg-slate-100 text-slate-700",
                )}
              >
                {links.length}
              </span>
            </button>
          </div>
        </div>

        {activeTab === "builder" && (
          <div className="space-y-4">
            {/* Step 1: Class Selector (Single vs Bulk) */}
            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-black text-slate-900">
                    1. વર્ગ પસંદ કરો
                  </h2>
                  <p className="text-xs text-slate-500">
                    એક વર્ગના વિદ્યાર્થીઓ જોઈને અથવા એકસાથે ઘણા વર્ગો માટે લિંક બનાવો.
                  </p>
                </div>
                {!editing && (
                  <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
                    <button
                      type="button"
                      onClick={() => setBulkMode(false)}
                      className={cn(
                        "rounded-lg px-2.5 py-1 text-xs font-bold transition",
                        !bulkMode
                          ? "bg-white text-slate-900 shadow-2xs"
                          : "text-slate-600 hover:text-slate-900",
                      )}
                    >
                      એક વર્ગ (Preview)
                    </button>
                    <button
                      type="button"
                      onClick={() => setBulkMode(true)}
                      className={cn(
                        "rounded-lg px-2.5 py-1 text-xs font-bold transition",
                        bulkMode
                          ? "bg-[#0f294a] text-white shadow-2xs"
                          : "text-slate-600 hover:text-slate-900",
                      )}
                    >
                      ઘણા વર્ગો (Bulk)
                    </button>
                  </div>
                )}
              </div>

              {!bulkMode ? (
                <>
                  <Select
                    label={t("editLink.selectClass")}
                    value={classId}
                    emptyLabel={t("editLink.chooseClass")}
                    options={classOptions}
                    disabled={Boolean(editing)}
                    onChange={(event) => setClassId(event.target.value)}
                  />
                  {classId && (
                    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs">
                      <span className="font-bold text-slate-600">વર્ગ શિક્ષક એકાઉન્ટ:</span>
                      <TeacherStatusBadge teacher={classTeachers[classId]} />
                    </div>
                  )}
                  {editing ? (
                    <p className="text-xs text-slate-500">{t("editLink.editClassLocked")}</p>
                  ) : null}

                  {classId && (
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="text-xs font-black text-slate-800 uppercase tracking-wide flex items-center gap-1.5">
                            <Users className="h-3.5 w-3.5 text-teal-600" />
                            {t("editLink.studentsTitle")} ({filteredPreviewStudents.length})
                          </h3>
                          <p className="text-[11px] text-slate-500">
                            {t("editLink.studentsHint")}
                          </p>
                        </div>
                        {students.length > 0 && (
                          <div className="relative w-full sm:w-56">
                            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                            <input
                              value={studentQuery}
                              onChange={(e) => setStudentQuery(e.target.value)}
                              placeholder="વિદ્યાર્થી શોધો..."
                              className="h-8 w-full rounded-lg border border-slate-300 bg-white pl-8 pr-2 text-xs outline-none focus:border-teal-600"
                            />
                          </div>
                        )}
                      </div>

                      {loadingStudents ? (
                        <div className="flex justify-center py-8">
                          <Spinner />
                        </div>
                      ) : !students.length ? (
                        <p className="rounded-xl bg-slate-50 px-3 py-6 text-center text-sm text-slate-500">
                          {t("editLink.noStudents")}
                        </p>
                      ) : (
                        <div className="max-h-64 overflow-auto rounded-xl border border-slate-200">
                          <table className="w-full text-left text-xs sm:text-sm">
                            <thead className="sticky top-0 bg-slate-100 text-[11px] font-extrabold uppercase tracking-wide text-slate-600">
                              <tr>
                                <th className="w-12 px-3 py-2">#</th>
                                <th className="w-20 px-3 py-2">Roll</th>
                                <th className="px-3 py-2">{t("common.name")}</th>
                                <th className="w-28 px-3 py-2">GR</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {filteredPreviewStudents.map((student, index) => (
                                <tr key={student.id} className="hover:bg-slate-50/80">
                                  <td className="px-3 py-2 font-mono text-xs text-slate-400">
                                    {index + 1}
                                  </td>
                                  <td className="px-3 py-2 font-mono font-bold text-slate-800">
                                    {student.rollNumber || "—"}
                                  </td>
                                  <td className="px-3 py-2 font-semibold text-slate-900">
                                    {studentListName(student)}
                                  </td>
                                  <td className="px-3 py-2 font-mono text-xs text-slate-600">
                                    {student.grNumber || "—"}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}
                </>
              ) : (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                    <span className="text-xs font-extrabold text-slate-700">
                      પસંદ કરેલ વર્ગો: {bulkClassIds.size} / {classes.length}
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setBulkClassIds(
                            new Set(
                              classes
                                .filter((c) => (c._count?.students ?? 1) > 0)
                                .map((c) => c.id),
                            ),
                          )
                        }
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:border-teal-400"
                      >
                        બધા વર્ગો
                      </button>
                      <button
                        type="button"
                        onClick={() => selectBulkByBand(1, 8)}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:border-teal-400"
                      >
                        ધો. 1–8
                      </button>
                      <button
                        type="button"
                        onClick={() => selectBulkByBand(9, 10)}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:border-teal-400"
                      >
                        ધો. 9–10
                      </button>
                      <button
                        type="button"
                        onClick={() => selectBulkByBand(11, 12)}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:border-teal-400"
                      >
                        ધો. 11–12
                      </button>
                      <button
                        type="button"
                        onClick={() => setBulkClassIds(new Set())}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-50"
                      >
                        ખાલી કરો
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
                    {classes.map((c) => {
                      const on = bulkClassIds.has(c.id);
                      const count = c._count?.students ?? 0;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => toggleBulkClass(c.id)}
                          className={cn(
                            "flex items-center justify-between gap-2 rounded-xl border p-2.5 text-left transition",
                            on
                              ? "border-teal-600 bg-teal-50/80 ring-1 ring-teal-500/30"
                              : "border-slate-200 bg-white hover:border-sky-300",
                          )}
                        >
                          <div className="min-w-0">
                            <span className="block truncate text-xs font-black text-slate-900">
                              {c.name}
                            </span>
                            <span className="block text-[10px] font-semibold text-slate-500">
                              {count} વિદ્યાર્થી
                            </span>
                            <span
                              className={cn(
                                "block truncate text-[10px] font-semibold mt-0.5",
                                classTeachers[c.id]?.userId
                                  ? "text-emerald-700"
                                  : "text-amber-700",
                              )}
                            >
                              {classTeachers[c.id]?.userId
                                ? `👩‍🏫 ${classTeachers[c.id]!.name}`
                                : classTeachers[c.id]
                                  ? "લોગિન એકાઉન્ટ બાકી"
                                  : "ટીચર નિયુક્ત નથી"}
                            </span>
                          </div>
                          {on ? (
                            <CheckSquare className="h-4 w-4 text-teal-600 shrink-0" />
                          ) : (
                            <Square className="h-4 w-4 text-slate-300 shrink-0" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>

            {/* Step 2: Field Presets + Editable Fields */}
            <section
              id="edit-link-fields"
              className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 space-y-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-sm font-black text-slate-900">
                    2. {editing ? t("editLink.editFieldsTitle") : t("editLink.fieldsTitle")}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {editing ? t("editLink.editFieldsHint") : t("editLink.fieldsHint")}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-teal-50 border border-teal-200 px-2.5 py-1 text-xs font-black text-teal-800 tabular-nums">
                    {fields.length} કોલમ પસંદ
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setFields(EDIT_LINK_GROUPS.flatMap((group) => [...group.fields]))
                    }
                  >
                    {t("editLink.selectAll")}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setFields([])}
                  >
                    {t("editLink.clearAll")}
                  </Button>
                </div>
              </div>

              {/* 1-Click Field Presets */}
              <div className="space-y-1.5">
                <p className="text-[11px] font-extrabold text-slate-600 uppercase tracking-wide flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                  1-ક્લિક ઝડપી કોલમ પ્રીસેટ્સ
                </p>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {FIELD_PRESETS.map((preset) => {
                    const isExact =
                      preset.fields.length === fields.length &&
                      preset.fields.every((f) => fields.includes(f));
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setFields([...preset.fields])}
                        className={cn(
                          "rounded-xl border px-3 py-2 text-left transition",
                          isExact
                            ? "border-teal-500 bg-teal-50 ring-1 ring-teal-300"
                            : "border-slate-200 bg-slate-50/70 hover:border-teal-300 hover:bg-teal-50/40",
                        )}
                      >
                        <span className="block text-xs font-black text-slate-900">
                          {preset.title} ({preset.fields.length})
                        </span>
                        <span className="mt-0.5 block text-[10px] text-slate-500 truncate">
                          {preset.desc}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Field Groups Grid */}
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {EDIT_LINK_GROUPS.map((group) => {
                  const selectedInGroup = group.fields.filter((f) => fields.includes(f)).length;
                  const allGroup = selectedInGroup === group.fields.length;
                  return (
                    <div
                      key={group.id}
                      className={cn(
                        "rounded-xl border p-3 transition",
                        selectedInGroup > 0
                          ? "border-teal-200 bg-teal-50/20"
                          : "border-slate-200 bg-white",
                      )}
                    >
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <p className="text-xs font-black uppercase tracking-wide text-slate-700">
                          {t(`editLink.${GROUP_LABEL[group.id] || group.id}`)}
                          <span className="ml-1.5 text-[10px] font-bold text-teal-700 tabular-nums">
                            ({selectedInGroup}/{group.fields.length})
                          </span>
                        </p>
                        <button
                          type="button"
                          onClick={() => toggleGroupFields(group.fields)}
                          className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-bold text-slate-600 hover:border-teal-400 hover:text-teal-800"
                        >
                          {allGroup ? "બધા હટાવો" : "બધા પસંદ"}
                        </button>
                      </div>
                      <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                        {group.fields.map((field) => (
                          <label
                            key={field}
                            className="flex min-h-8 cursor-pointer items-center gap-2 rounded-lg px-1.5 text-xs sm:text-sm text-slate-800 hover:bg-white"
                          >
                            <input
                              type="checkbox"
                              className="h-4 w-4 rounded border-slate-300 accent-teal-600"
                              checked={fields.includes(field)}
                              onChange={() => toggleField(field)}
                            />
                            <span className="leading-snug">{fieldLabel(field)}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>

              {editing ? (
                <div className="rounded-xl border border-teal-200 bg-teal-50 px-3.5 py-2.5 text-sm text-teal-900">
                  <p className="font-bold">{t("editLink.editKeepLogin")}</p>
                  <p className="mt-1 font-mono text-xs">
                    {t("editLink.linkId")}: {editing.code} · {t("editLink.password")}:{" "}
                    {editing.password}
                  </p>
                </div>
              ) : null}

              {!editing && (
                <label className="flex items-start gap-2.5 rounded-xl border border-indigo-200 bg-indigo-50/60 p-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sendToTeacher}
                    onChange={(e) => setSendToTeacher(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[#0f294a]"
                  />
                  <div>
                    <div className="text-xs font-bold text-[#0f294a]">
                      લિંક બનતા જ સીધી વર્ગ શિક્ષકના App Notification માં મોકલો
                    </div>
                    <div className="text-[11px] text-slate-600 mt-0.5">
                      દરેક પસંદ કરેલ વર્ગની એડિટ લિંક, ID અને પાસવર્ડ આપોઆપ તે વર્ગના શિક્ષકની Staff App ID પર મોકલાશે (Notification + Shared Edit Links બંનેમાં દેખાશે).
                    </div>
                  </div>
                </label>
              )}

              <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-100">
                {editing ? (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={cancelEdit}
                      disabled={busy}
                    >
                      <X className="h-4 w-4" />
                      {t("common.cancel")}
                    </Button>
                    <Button
                      type="button"
                      onClick={saveFields}
                      loading={busy}
                      disabled={!fields.length}
                    >
                      <Pencil className="h-4 w-4" />
                      {busy ? t("editLink.savingFields") : t("editLink.saveFields")}
                    </Button>
                  </>
                ) : (
                  <Button
                    type="button"
                    onClick={create}
                    loading={busy}
                    disabled={
                      bulkMode
                        ? !bulkClassIds.size || !fields.length
                        : !classId || !students.length || !fields.length
                    }
                  >
                    <Link2 className="h-4 w-4" />
                    {busy
                      ? t("editLink.creating")
                      : bulkMode
                        ? `${bulkClassIds.size} વર્ગો માટે લિંક બનાવો`
                        : t("editLink.create")}
                  </Button>
                )}
              </div>
            </section>
          </div>
        )}

        {activeTab === "links" && (
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 space-y-4">
            {/* Search + Status Pills */}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative flex-1 max-w-md">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  value={linkSearch}
                  onChange={(e) => setLinkSearch(e.target.value)}
                  placeholder="વર્ગ, કોડ અથવા કોલમ નામથી શોધો..."
                  className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-sm outline-none focus:border-teal-600"
                />
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {activeCount > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={notifyBusyId === "__all__"}
                    onClick={() => void notifyClassTeachers(undefined, true)}
                    className="border-indigo-200 bg-indigo-50/60 text-indigo-900 hover:bg-indigo-100"
                  >
                    {notifyBusyId === "__all__" ? (
                      <Spinner size="sm" />
                    ) : (
                      <Send className="h-3.5 w-3.5 text-indigo-700" />
                    )}
                    બધી ચાલુ લિંક ટીચરોને મોકલો
                  </Button>
                )}
                {(
                  [
                    { id: "all" as const, label: `બધા (${links.length})` },
                    { id: "active" as const, label: `ચાલુ (${activeCount})` },
                    { id: "closed" as const, label: `બંધ (${closedCount})` },
                  ] as const
                ).map((pill) => (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setStatusFilter(pill.id)}
                    className={cn(
                      "rounded-full border px-3 py-1 text-xs font-bold transition",
                      statusFilter === pill.id
                        ? "border-transparent bg-[#0f294a] text-white"
                        : "border-slate-200 bg-slate-50 text-slate-700 hover:border-teal-300",
                    )}
                  >
                    {pill.label}
                  </button>
                ))}
              </div>
            </div>

            {linksLoading ? (
              <div className="flex justify-center py-12">
                <Spinner />
              </div>
            ) : !filteredLinks.length ? (
              <div className="rounded-2xl border border-dashed border-slate-300 py-12 text-center text-sm text-slate-500">
                <Link2 className="mx-auto mb-2 h-8 w-8 text-slate-300" />
                <p>{links.length ? "ફિલ્ટર મુજબ કોઈ લિંક મળી નથી" : t("editLink.noLinks")}</p>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredLinks.map((link) => {
                  const rowBusy = actionBusyId === link.id;
                  return (
                    <article
                      key={link.id}
                      className={cn(
                        "rounded-2xl border p-3.5 sm:p-4 space-y-3 transition",
                        editing?.id === link.id
                          ? "border-teal-400 bg-teal-50/40"
                          : link.isActive
                            ? "border-slate-200 bg-white"
                            : "border-slate-200 bg-slate-50/70 opacity-90",
                      )}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm sm:text-base font-black text-slate-900">
                              {link.class.name}
                            </p>
                            <span
                              className={cn(
                                "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-extrabold",
                                link.isActive
                                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                                  : "border-slate-300 bg-slate-100 text-slate-600",
                              )}
                            >
                              {link.isActive ? t("editLink.active") : t("editLink.closed")}
                            </span>
                            <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-800">
                              {link.fields.length} કોલમ
                            </span>
                            <TeacherStatusBadge
                              teacher={link.classTeacher || classTeachers[link.class.id]}
                            />
                          </div>
                          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-semibold text-slate-500">
                            <span>સત્ર: {link.class.academicYear}</span>
                            <span className="inline-flex items-center gap-1">
                              <Clock className="h-3 w-3" />
                              {link.lastUsedAt
                                ? `છેલ્લે વપરાયેલ: ${formatDateTime(link.lastUsedAt)}`
                                : "હજી વપરાઈ નથી"}
                            </span>
                          </p>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          {link.isActive && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={notifyBusyId === link.id}
                              onClick={() => void notifyClassTeachers([link.id])}
                              className="border-indigo-200 text-indigo-900 hover:bg-indigo-50"
                              title="વર્ગ શિક્ષકને Notification મોકલો"
                            >
                              {notifyBusyId === link.id ? (
                                <Spinner size="sm" />
                              ) : (
                                <Send className="h-3.5 w-3.5 text-indigo-600" />
                              )}
                              ટીચરને મોકલો
                            </Button>
                          )}
                          <a
                            href={link.path}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 hover:bg-sky-100 px-2.5 text-xs font-bold text-sky-900"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            ખોલો
                          </a>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setInspectLinkId(link.id)}
                          >
                            વિગત
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => startEdit(link)}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            {t("common.edit")}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={rowBusy}
                            onClick={() => void resetPassword(link)}
                            title="નવો પાસવર્ડ જનરેટ કરો"
                          >
                            <KeyRound className="h-3.5 w-3.5 text-indigo-600" />
                            પાસવર્ડ બદલો
                          </Button>
                          {link.isActive ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={rowBusy}
                              onClick={() => void toggleLinkActive(link, false)}
                            >
                              <Lock className="h-3.5 w-3.5 text-amber-600" />
                              {t("editLink.revoke")}
                            </Button>
                          ) : (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={rowBusy}
                              className="border-emerald-200 text-emerald-800 hover:bg-emerald-50"
                              onClick={() => void toggleLinkActive(link, true)}
                            >
                              <Unlock className="h-3.5 w-3.5" />
                              ફરી ચાલુ કરો
                            </Button>
                          )}
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="border-red-200 text-red-700 hover:bg-red-50"
                            onClick={() =>
                              setPendingDelete(pendingDelete === link.id ? "" : link.id)
                            }
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>

                      {pendingDelete === link.id ? (
                        <div className="flex flex-col gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
                          <p className="text-xs font-semibold text-red-800">
                            {t("editLink.deleteAsk")}
                          </p>
                          <div className="flex gap-2">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => setPendingDelete("")}
                            >
                              {t("common.cancel")}
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              className="bg-red-700 hover:bg-red-800"
                              onClick={() => void removeLink(link.id)}
                            >
                              {t("editLink.delete")}
                            </Button>
                          </div>
                        </div>
                      ) : null}

                      {/* Allowed Fields Preview Chips */}
                      <div className="flex flex-wrap gap-1">
                        {link.fields.slice(0, 8).map((f) => (
                          <span
                            key={f}
                            className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-bold text-slate-700"
                          >
                            {fieldLabel(f)}
                          </span>
                        ))}
                        {link.fields.length > 8 && (
                          <button
                            type="button"
                            onClick={() => setInspectLinkId(link.id)}
                            className="rounded-md bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-800 hover:bg-indigo-100"
                          >
                            +{link.fields.length - 8} વધુ
                          </button>
                        )}
                      </div>

                      <CredentialBits
                        link={link}
                        copied={copied}
                        onCopy={copyText}
                        shareText={shareText}
                      />
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </div>

      {/* Link Details & Share Modal */}
      <InfoModal
        isOpen={Boolean(inspectLink)}
        onClose={() => setInspectLinkId(null)}
        title={inspectLink ? `${inspectLink.class.name} · એડિટ લિંક વિગત` : ""}
        eyebrow={inspectLink?.class.academicYear || ""}
        wide
      >
        {inspectLink && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
              <div className="rounded-xl border border-slate-200 bg-white p-3">
                <span className="block text-[10px] font-bold text-slate-500">સ્થિતિ</span>
                <strong
                  className={cn(
                    "mt-0.5 block text-sm font-black",
                    inspectLink.isActive ? "text-emerald-700" : "text-slate-600",
                  )}
                >
                  {inspectLink.isActive ? "ચાલુ (Active)" : "બંધ (Closed)"}
                </strong>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-3">
                <span className="block text-[10px] font-bold text-slate-500">બનાવ્યા તારીખ</span>
                <strong className="mt-0.5 block text-xs font-bold text-slate-800">
                  {formatDateTime(inspectLink.createdAt)}
                </strong>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-3 col-span-2 sm:col-span-1">
                <span className="block text-[10px] font-bold text-slate-500">છેલ્લે વપરાયેલ</span>
                <strong className="mt-0.5 block text-xs font-bold text-slate-800">
                  {inspectLink.lastUsedAt
                    ? formatDateTime(inspectLink.lastUsedAt)
                    : "હજી વપરાઈ નથી"}
                </strong>
              </div>
            </div>

            <CredentialBits
              link={inspectLink}
              copied={copied}
              onCopy={copyText}
              shareText={shareText}
            />

            <div className="space-y-1.5">
              <p className="text-xs font-black text-slate-800">
                મંજૂર કરેલ કોલમ ({inspectLink.fields.length})
              </p>
              <div className="flex flex-wrap gap-1.5">
                {inspectLink.fields.map((f) => (
                  <span
                    key={f}
                    className="rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1 text-xs font-bold text-teal-900"
                  >
                    {fieldLabel(f)}
                  </span>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
              <div className="flex flex-wrap gap-2">
                <a href={inspectLink.path} target="_blank" rel="noopener noreferrer">
                  <Button type="button" size="sm" variant="outline">
                    <ExternalLink className="h-3.5 w-3.5" />
                    પોર્ટલ ખોલો
                  </Button>
                </a>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => startEdit(inspectLink)}
                >
                  <Pencil className="h-3.5 w-3.5" />
                  કોલમ બદલો
                </Button>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setInspectLinkId(null)}
              >
                બંધ કરો
              </Button>
            </div>
          </div>
        )}
      </InfoModal>
    </PageShell>
  );
}

function TeacherStatusBadge({
  teacher,
}: {
  teacher?: ClassTeacherMeta | null;
}) {
  if (!teacher) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">
        વર્ગ શિક્ષક નિયુક્ત નથી
      </span>
    );
  }
  if (!teacher.userId) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">
        {teacher.name} (એપ લોગિન બાકી)
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
      <UserCheck className="h-3 w-3" />
      <span>{teacher.name}</span>
      {teacher.hasMobileApp && <Smartphone className="h-2.5 w-2.5 text-emerald-700" />}
    </span>
  );
}

function CredentialBits({
  link,
  copied,
  onCopy,
  shareText,
}: {
  link: LinkRow;
  copied: string;
  onCopy: (key: string, text: string) => void;
  shareText: (link: LinkRow) => string;
}) {
  const t = useT();
  const url =
    typeof window === "undefined"
      ? link.path
      : `${window.location.origin}${link.path}`;
  const items = [
    { key: "url", label: t("editLink.link"), value: url },
    { key: "id", label: t("editLink.linkId"), value: link.code },
    { key: "password", label: t("editLink.password"), value: link.password },
  ];
  return (
    <div className="space-y-1.5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5">
      {items.map((item) => (
        <div
          key={item.key}
          className="flex flex-col gap-1.5 rounded-lg bg-white px-3 py-1.5 sm:flex-row sm:items-center"
        >
          <span className="w-24 shrink-0 text-[11px] font-extrabold uppercase tracking-wide text-slate-500">
            {item.label}
          </span>
          <span className="min-w-0 flex-1 break-all font-mono text-xs sm:text-sm font-bold text-slate-900">
            {item.value}
          </span>
          <button
            type="button"
            className="inline-flex items-center gap-1 self-start rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
            onClick={() => void onCopy(`${link.id}-${item.key}`, item.value)}
          >
            {copied === `${link.id}-${item.key}` ? (
              <Check className="h-3 w-3 text-emerald-600" />
            ) : (
              <Copy className="h-3 w-3" />
            )}
            {copied === `${link.id}-${item.key}`
              ? t("editLink.copied")
              : t("editLink.copy")}
          </button>
        </div>
      ))}
      <button
        type="button"
        className="inline-flex items-center gap-1.5 pt-1 text-xs font-bold text-teal-800 hover:underline"
        onClick={() => void onCopy(`${link.id}-all`, shareText(link))}
      >
        <Copy className="h-3.5 w-3.5" />
        {copied === `${link.id}-all` ? t("editLink.copied") : t("editLink.copyAll")}
      </button>
    </div>
  );
}
