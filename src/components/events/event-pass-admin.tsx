"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { PageShell } from "@/components/layout/page-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { PageLoader, Spinner } from "@/components/ui/loader";
import { useT } from "@/i18n/locale-provider";
import { SCHOOL_LOGO_URL } from "@/lib/school-assets";
import { studentListName } from "@/lib/student-names";
import {
  EventPassA4SheetBundle,
  EventPassHeroPreview,
  formatEventDateDisplay,
  type EventPassEventMeta,
  type EventPassRecord,
  type EventPassSchoolBrand,
} from "@/components/events/event-pass-card";
import {
  CalendarDays,
  Check,
  Edit3,
  LayoutGrid,
  List,
  MapPin,
  Minus,
  Plus,
  Printer,
  School as SchoolIcon,
  Search,
  Sparkles,
  Ticket,
  Trash2,
  Users,
  X,
} from "lucide-react";

type AdminSchoolOption = {
  id: string;
  code: string;
  name: string;
  settings?: { schoolName?: string | null; logoPath?: string | null } | null;
  _count?: { classes: number; students: number; schoolEvents: number };
};

type EventSummary = EventPassEventMeta & {
  _count?: { passes: number };
};

type EventDetail = EventPassEventMeta & {
  notes?: string | null;
  passes: EventPassRecord[];
  _count?: { passes: number };
};

type ClassOption = {
  id: string;
  name: string;
  standard: string;
  section: string;
  stream?: string;
  _count?: { students: number };
};

type ClassStudentRow = {
  id: string;
  displayName: string;
  grNumber?: string | null;
  rollNumber?: string | null;
  gender?: string | null;
  passId?: string | null;
  passNumber?: string | null;
  personsAllowed?: number | null;
};

const FEATURED_CODES = ["24261004404", "24261004403", "24261004405"];

function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function schoolLogoSrc(logoPath?: string | null) {
  if (!logoPath) return SCHOOL_LOGO_URL;
  return `/api/uploads/${logoPath.replace(/^uploads\//, "")}`;
}

export function EventPassAdmin({
  mode = "school",
}: {
  mode?: "school" | "admin";
}) {
  const t = useT();
  const apiBase = mode === "admin" ? "/api/admin/events" : "/api/events";

  const [schools, setSchools] = useState<AdminSchoolOption[]>([]);
  const [selectedSchoolId, setSelectedSchoolId] = useState("");
  const [school, setSchool] = useState<EventPassSchoolBrand | null>(null);

  const [events, setEvents] = useState<EventSummary[]>([]);
  const [selectedEventId, setSelectedEventId] = useState("");
  const [eventDetail, setEventDetail] = useState<EventDetail | null>(null);
  const [classes, setClasses] = useState<ClassOption[]>([]);

  const [dateFilter, setDateFilter] = useState("");
  const [loadingList, setLoadingList] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);

  // Event modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [savingEvent, setSavingEvent] = useState(false);
  const [formErr, setFormErr] = useState("");
  const [form, setForm] = useState({
    name: "",
    nameGu: "",
    eventDate: "",
    eventTime: "",
    venue: "",
    defaultPersonsAllowed: 3,
    passPerPage: 6 as 4 | 6 | 8,
    theme: "royal",
  });

  // Class-wise generator state
  const [genClassId, setGenClassId] = useState("ALL");
  const [genPersons, setGenPersons] = useState(3);
  const [generating, setGenerating] = useState(false);
  const [classStudents, setClassStudents] = useState<ClassStudentRow[]>([]);
  const [classStudentsLoading, setClassStudentsLoading] = useState(false);
  const [selectedStudentIds, setSelectedStudentIds] = useState<Set<string>>(new Set());
  const [studentSearch, setStudentSearch] = useState("");

  // Stored passes + print studio state
  const [passClassFilter, setPassClassFilter] = useState("ALL");
  const [passSearch, setPassSearch] = useState("");
  const [density, setDensity] = useState<4 | 6 | 8>(6);
  const [studioTab, setStudioTab] = useState<"preview" | "table">("preview");
  const [busyPassId, setBusyPassId] = useState<string | null>(null);

  const [toast, setToast] = useState<{ text: string; tone: "ok" | "err" } | null>(null);

  const notify = (text: string, tone: "ok" | "err" = "ok") => {
    setToast({ text, tone });
    window.setTimeout(() => setToast(null), 3500);
  };

  const buildQuery = useCallback(
    (extra: Record<string, string | undefined>) => {
      const sp = new URLSearchParams();
      if (mode === "admin" && selectedSchoolId) {
        sp.set("schoolId", selectedSchoolId);
      }
      for (const [k, v] of Object.entries(extra)) {
        if (v) sp.set(k, v);
      }
      const q = sp.toString();
      return q ? `${apiBase}?${q}` : apiBase;
    },
    [apiBase, mode, selectedSchoolId],
  );

  const loadEvents = useCallback(
    async (preferEventId?: string) => {
      setLoadingList(true);
      try {
        const res = await fetch(
          buildQuery({ date: dateFilter || undefined }),
          { cache: "no-store" },
        );
        const data = await res.json();
        if (!res.ok) {
          notify(data.error || "Failed to load events", "err");
          setEvents([]);
          return;
        }
        if (mode === "admin" && Array.isArray(data.schools)) {
          setSchools(data.schools);
          if (!selectedSchoolId && data.schools.length > 0) {
            setSelectedSchoolId(data.schools[0].id);
          }
        }
        if (data.school) setSchool(data.school);
        const list: EventSummary[] = Array.isArray(data.events) ? data.events : [];
        setEvents(list);

        if (list.length === 0) {
          setSelectedEventId("");
          setEventDetail(null);
        } else {
          const target =
            preferEventId && list.some((e) => e.id === preferEventId)
              ? preferEventId
              : selectedEventId && list.some((e) => e.id === selectedEventId)
                ? selectedEventId
                : list[0].id;
          setSelectedEventId(target);
        }
      } finally {
        setLoadingList(false);
      }
    },
    [buildQuery, dateFilter, mode, selectedEventId, selectedSchoolId],
  );

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (!cancelled) void loadEvents();
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedSchoolId, dateFilter]);

  const loadEventDetail = useCallback(
    async (evId: string) => {
      if (!evId) {
        setEventDetail(null);
        return;
      }
      setLoadingDetail(true);
      try {
        const res = await fetch(buildQuery({ id: evId }), { cache: "no-store" });
        const data = await res.json();
        if (res.ok && data.event) {
          setEventDetail(data.event);
          if (data.school) setSchool(data.school);
          setClasses(Array.isArray(data.classes) ? data.classes : []);
          const d = Number(data.event.passPerPage);
          setDensity(d === 4 || d === 8 ? d : 6);
          setGenPersons(Number(data.event.defaultPersonsAllowed ?? 3));
        } else {
          setEventDetail(null);
        }
      } finally {
        setLoadingDetail(false);
      }
    },
    [buildQuery],
  );

  useEffect(() => {
    if (!selectedEventId) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (!cancelled) void loadEventDetail(selectedEventId);
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [selectedEventId, loadEventDetail]);

  // Load class students when a single class is chosen in the generator
  useEffect(() => {
    if (!selectedEventId || !genClassId || genClassId === "ALL") {
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      setClassStudentsLoading(true);
      fetch(buildQuery({ id: selectedEventId, classId: genClassId }), {
        cache: "no-store",
      })
        .then((r) => r.json())
        .then((d) => {
          if (cancelled) return;
          const rows: ClassStudentRow[] = Array.isArray(d.students) ? d.students : [];
          setClassStudents(rows);
          setSelectedStudentIds(new Set(rows.map((s) => s.id)));
        })
        .catch(() => {
          if (!cancelled) setClassStudents([]);
        })
        .finally(() => {
          if (!cancelled) setClassStudentsLoading(false);
        });
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [selectedEventId, genClassId, buildQuery]);

  const openCreateModal = () => {
    setEditingEventId(null);
    setForm({
      name: "",
      nameGu: "",
      eventDate: dateFilter || todayIso(),
      eventTime: "",
      venue: "",
      defaultPersonsAllowed: 3,
      passPerPage: 6,
      theme: "royal",
    });
    setFormErr("");
    setModalOpen(true);
  };

  const openEditModal = (ev: EventSummary) => {
    setEditingEventId(ev.id);
    setForm({
      name: ev.name,
      nameGu: ev.nameGu || "",
      eventDate: ev.eventDate,
      eventTime: ev.eventTime || "",
      venue: ev.venue || "",
      defaultPersonsAllowed: ev.defaultPersonsAllowed ?? 3,
      passPerPage: (ev.passPerPage === 4 || ev.passPerPage === 8 ? ev.passPerPage : 6) as 4 | 6 | 8,
      theme: ev.theme || "royal",
    });
    setFormErr("");
    setModalOpen(true);
  };

  const saveEvent = async () => {
    if (!form.name.trim()) {
      setFormErr(t("eventPasses.fieldName"));
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.eventDate)) {
      setFormErr(t("eventPasses.fieldDate"));
      return;
    }
    setSavingEvent(true);
    setFormErr("");
    try {
      const res = await fetch(apiBase, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(mode === "admin" ? { schoolId: selectedSchoolId } : {}),
          action: editingEventId ? "update" : "create",
          id: editingEventId || undefined,
          ...form,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFormErr(data.error || "Failed to save event");
        return;
      }
      setModalOpen(false);
      notify(t("eventPasses.eventSaved"));
      const savedId = data.event?.id || editingEventId || undefined;
      await loadEvents(savedId);
      if (savedId) await loadEventDetail(savedId);
    } finally {
      setSavingEvent(false);
    }
  };

  const deleteEvent = async (ev: EventSummary) => {
    if (
      !confirm(
        t("eventPasses.deleteEventConfirm", { name: ev.name, date: ev.eventDate }),
      )
    ) {
      return;
    }
    const res = await fetch(apiBase, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...(mode === "admin" ? { schoolId: selectedSchoolId } : {}),
        action: "delete",
        id: ev.id,
      }),
    });
    if (res.ok) {
      notify(t("eventPasses.eventDeleted"));
      await loadEvents();
    } else {
      notify("Failed to delete event", "err");
    }
  };

  const generatePasses = async (opts: {
    allClasses?: boolean;
    classId?: string;
    studentIds?: string[];
  }) => {
    if (!selectedEventId) return;
    setGenerating(true);
    try {
      const res = await fetch(apiBase, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(mode === "admin" ? { schoolId: selectedSchoolId } : {}),
          action: "generate_passes",
          eventId: selectedEventId,
          personsAllowed: genPersons,
          ...opts,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        notify(data.error || "Failed to generate passes", "err");
        return;
      }
      if (data.event) setEventDetail(data.event);
      notify(
        t("eventPasses.passesGenerated", {
          created: data.created ?? 0,
          updated: data.updated ?? 0,
        }),
      );
      await loadEvents(selectedEventId);
      if (genClassId && genClassId !== "ALL") {
        const clsRes = await fetch(
          buildQuery({ id: selectedEventId, classId: genClassId }),
          { cache: "no-store" },
        );
        const clsData = await clsRes.json().catch(() => ({}));
        if (Array.isArray(clsData.students)) setClassStudents(clsData.students);
      }
      if (opts.classId) {
        setPassClassFilter(opts.classId);
      }
    } finally {
      setGenerating(false);
    }
  };

  const updateSinglePassPersons = async (passId: string, nextPersons: number) => {
    const clamped = Math.max(0, Math.min(50, nextPersons));
    setBusyPassId(passId);
    try {
      const res = await fetch(apiBase, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(mode === "admin" ? { schoolId: selectedSchoolId } : {}),
          action: "update_pass",
          passId,
          personsAllowed: clamped,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.pass && eventDetail) {
        setEventDetail({
          ...eventDetail,
          passes: eventDetail.passes.map((p) => (p.id === passId ? data.pass : p)),
        });
      }
    } finally {
      setBusyPassId(null);
    }
  };

  const removeSinglePass = async (passId: string) => {
    setBusyPassId(passId);
    try {
      const res = await fetch(apiBase, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(mode === "admin" ? { schoolId: selectedSchoolId } : {}),
          action: "delete_pass",
          passId,
        }),
      });
      if (res.ok && eventDetail) {
        setEventDetail({
          ...eventDetail,
          passes: eventDetail.passes.filter((p) => p.id !== passId),
        });
        void loadEvents(selectedEventId);
      }
    } finally {
      setBusyPassId(null);
    }
  };

  const clearFilteredPasses = async () => {
    if (!selectedEventId) return;
    if (!confirm(t("eventPasses.clearPassesConfirm"))) return;
    const res = await fetch(apiBase, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...(mode === "admin" ? { schoolId: selectedSchoolId } : {}),
        action: "clear_passes",
        eventId: selectedEventId,
        classId: passClassFilter !== "ALL" ? passClassFilter : undefined,
      }),
    });
    if (res.ok) {
      await loadEventDetail(selectedEventId);
      await loadEvents(selectedEventId);
    }
  };

  const filteredClassStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    if (!q) return classStudents;
    return classStudents.filter((s) =>
      [s.displayName, s.grNumber, s.rollNumber]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q),
    );
  }, [classStudents, studentSearch]);

  const filteredPasses = useMemo(() => {
    const list = eventDetail?.passes || [];
    const q = passSearch.trim().toLowerCase();
    return list.filter((p) => {
      if (
        passClassFilter !== "ALL" &&
        p.classId !== passClassFilter &&
        p.student.schoolClass?.id !== passClassFilter
      ) {
        return false;
      }
      if (!q) return true;
      const hay = [
        studentListName(p.student),
        p.studentNameSnapshot,
        p.student.grNumber,
        p.grNumberSnapshot,
        p.passNumber,
        p.student.schoolClass?.name,
        p.classNameSnapshot,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [eventDetail, passClassFilter, passSearch]);

  const totalA4Pages = Math.max(1, Math.ceil(filteredPasses.length / density));

  const passLabels = useMemo(
    () => ({
      entryPass: t("eventPasses.passLabels.entryPass"),
      studentNameLabel: t("eventPasses.passLabels.studentNameLabel"),
      fatherNameLabel: t("eventPasses.passLabels.fatherNameLabel"),
      grNo: t("eventPasses.passLabels.grNo"),
      rollNo: t("eventPasses.passLabels.rollNo"),
      className: t("eventPasses.passLabels.className"),
      passNo: t("eventPasses.passLabels.passNo"),
      academicYear: t("eventPasses.passLabels.academicYear"),
      schoolCode: t("eventPasses.passLabels.schoolCode"),
      oneStudentWith: t("eventPasses.passLabels.oneStudentWith"),
      studentUnit: t("eventPasses.passLabels.studentUnit"),
      parentsUnit: t("eventPasses.passLabels.parentsUnit"),
      totalLabel: t("eventPasses.passLabels.totalLabel"),
      personUnit: t("eventPasses.passLabels.personUnit"),
      principal: t("eventPasses.passLabels.principal"),
      validNote: t("eventPasses.passLabels.validNote"),
      cutGuide: t("eventPasses.passLabels.cutGuide"),
      pageOf: (page: number, total: number) =>
        t("eventPasses.passLabels.pageOf", { page, total }),
    }),
    [t],
  );

  // Group events date-wise for clean visual archive
  const eventsByDate = useMemo(() => {
    const map = new Map<string, EventSummary[]>();
    for (const ev of events) {
      const key = ev.eventDate;
      const arr = map.get(key) || [];
      arr.push(ev);
      map.set(key, arr);
    }
    return Array.from(map.entries());
  }, [events]);

  const featuredSchools = useMemo(
    () => schools.filter((s) => FEATURED_CODES.includes(s.code)),
    [schools],
  );

  return (
    <div className="space-y-4">
      <div className="ep-no-print">
        <PageShell
          title={t("eventPasses.title")}
          subtitle={t("eventPasses.subtitle")}
          icon={<Ticket className="h-6 w-6 text-teal-700" />}
          accentColor="border-teal-600"
          breadcrumbs={[
            {
              label: t("nav.dashboard"),
              href: mode === "admin" ? "/admin" : "/dashboard",
            },
            { label: t("eventPasses.title") },
          ]}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              {filteredPasses.length > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  className="gap-2 border-teal-300 text-teal-800 hover:bg-teal-50"
                  onClick={() => window.print()}
                >
                  <Printer className="h-4 w-4" />
                  {t("eventPasses.printBtn")} ({filteredPasses.length})
                </Button>
              )}
              <Button type="button" className="gap-2" onClick={openCreateModal}>
                <Plus className="h-4 w-4" />
                {t("eventPasses.newEvent")}
              </Button>
            </div>
          }
        >
          {toast && (
            <div
              className={`rounded-xl border px-4 py-2.5 text-sm font-semibold ${
                toast.tone === "ok"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border-rose-200 bg-rose-50 text-rose-800"
              }`}
            >
              {toast.text}
            </div>
          )}

          {/* Super Admin School Switcher (Codes 24261004404, 24261004403, 24261004405 + All) */}
          {mode === "admin" && schools.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wide text-slate-600">
                  <SchoolIcon className="h-4 w-4 text-teal-700" />
                  <span>{t("eventPasses.schoolSelectorLabel")}</span>
                </div>
                <div className="w-full sm:w-72">
                  <Select
                    value={selectedSchoolId}
                    hideEmptyOption
                    onChange={(e) => {
                      setSelectedSchoolId(e.target.value);
                      setSelectedEventId("");
                      setEventDetail(null);
                      setClasses([]);
                      setClassStudents([]);
                      setGenClassId("ALL");
                    }}
                    options={schools.map((s) => ({
                      value: s.id,
                      label: `${s.code} — ${s.settings?.schoolName || s.name}`,
                    }))}
                  />
                </div>
              </div>

              {featuredSchools.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {featuredSchools.map((s) => {
                    const active = s.id === selectedSchoolId;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          setSelectedSchoolId(s.id);
                          setSelectedEventId("");
                          setEventDetail(null);
                          setClasses([]);
                          setClassStudents([]);
                          setGenClassId("ALL");
                        }}
                        className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                          active
                            ? "border-teal-600 bg-teal-600 text-white shadow-xs"
                            : "border-slate-200 bg-slate-50 text-slate-700 hover:border-teal-300 hover:bg-teal-50"
                        }`}
                      >
                        <span className="font-mono">{s.code}</span>
                        <span className="truncate max-w-[14rem]">
                          {s.settings?.schoolName || s.name}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Active School Identity Strip */}
          {school && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
              <div className="flex items-center gap-3 min-w-0">
                <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-white p-1">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={schoolLogoSrc(school.logoPath)}
                    alt={school.name}
                    className="h-full w-full object-contain"
                    onError={(e) => {
                      const img = e.currentTarget;
                      if (!img.src.endsWith(SCHOOL_LOGO_URL)) {
                        img.src = SCHOOL_LOGO_URL;
                      }
                    }}
                  />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="truncate text-base font-extrabold text-slate-900">
                      {school.nameGu || school.name}
                    </h2>
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-bold text-slate-700">
                      {school.code}
                    </span>
                  </div>
                  {school.sectionGu || school.address ? (
                    <p className="truncate text-xs text-slate-500">
                      {school.sectionGu || school.address}
                    </p>
                  ) : null}
                </div>
              </div>
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-600">
                <span className="rounded-lg bg-teal-50 px-2.5 py-1 text-teal-800 border border-teal-200">
                  {events.length} {t("eventPasses.eventListTitle")}
                </span>
              </div>
            </div>
          )}

          {/* Main Grid: Date-wise Events List + Active Event Pass Studio */}
          <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
            {/* Left Sidebar: Date-wise Stored Events */}
            <aside className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3 h-fit">
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
                  <CalendarDays className="h-4 w-4 text-teal-700" />
                  {t("eventPasses.eventListTitle")}
                </h3>
                {dateFilter && (
                  <button
                    type="button"
                    onClick={() => setDateFilter("")}
                    className="text-xs font-bold text-teal-700 hover:underline"
                  >
                    {t("eventPasses.allDates")}
                  </button>
                )}
              </div>

              <Input
                label={t("eventPasses.filterDate")}
                type="date"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
              />

              {loadingList ? (
                <div className="flex justify-center py-8">
                  <Spinner />
                </div>
              ) : eventsByDate.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-center space-y-2">
                  <Ticket className="mx-auto h-7 w-7 text-teal-600" />
                  <p className="text-sm font-bold text-slate-800">
                    {t("eventPasses.noEvents")}
                  </p>
                  <p className="text-xs text-slate-500">
                    {t("eventPasses.noEventsHint")}
                  </p>
                  <Button size="sm" onClick={openCreateModal} className="gap-1.5">
                    <Plus className="h-3.5 w-3.5" />
                    {t("eventPasses.createFirst")}
                  </Button>
                </div>
              ) : (
                <div className="space-y-3 max-h-[65vh] overflow-y-auto pr-0.5">
                  {eventsByDate.map(([dateKey, dayEvents]) => (
                    <div key={dateKey} className="space-y-1.5">
                      <div className="sticky top-0 bg-white/95 py-0.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                        {formatEventDateDisplay(dateKey)}
                      </div>
                      {dayEvents.map((ev) => {
                        const active = ev.id === selectedEventId;
                        return (
                          <div
                            key={ev.id}
                            className={`rounded-xl border p-2.5 transition cursor-pointer ${
                              active
                                ? "border-teal-600 bg-teal-50/70 shadow-xs"
                                : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
                            }`}
                            onClick={() => {
                              setSelectedEventId(ev.id);
                              setPassClassFilter("ALL");
                              setPassSearch("");
                              setClassStudents([]);
                              setSelectedStudentIds(new Set());
                            }}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="truncate text-sm font-extrabold text-slate-900">
                                  {ev.name}
                                </p>
                                {ev.nameGu ? (
                                  <p className="truncate text-xs text-slate-600">
                                    {ev.nameGu}
                                  </p>
                                ) : null}
                              </div>
                              <div
                                className="flex items-center gap-1 shrink-0"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  className="rounded-lg p-1 text-slate-500 hover:bg-slate-200/70 hover:text-slate-900"
                                  onClick={() => openEditModal(ev)}
                                  title={t("eventPasses.editEvent")}
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  className="rounded-lg p-1 text-slate-400 hover:bg-rose-100 hover:text-rose-700"
                                  onClick={() => void deleteEvent(ev)}
                                  title="Delete"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>

                            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                              <span className="rounded-md bg-amber-100 px-1.5 py-0.5 text-amber-900">
                                <Users className="mr-1 inline h-3 w-3" />
                                {t("eventPasses.totalPreview", {
                                  parents: ev.defaultPersonsAllowed,
                                  total: 1 + ev.defaultPersonsAllowed,
                                })}
                              </span>
                              <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-slate-700">
                                {t("eventPasses.passesCount", {
                                  count: ev._count?.passes ?? 0,
                                })}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              )}
            </aside>

            {/* Right Main Panel: Class-wise Generator + A4 Print Studio */}
            <div className="space-y-4 min-w-0">
              {loadingDetail ? (
                <PageLoader />
              ) : !eventDetail ? (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center space-y-3">
                  <Sparkles className="mx-auto h-10 w-10 text-teal-600" />
                  <h3 className="text-base font-extrabold text-slate-900">
                    {t("eventPasses.noEvents")}
                  </h3>
                  <p className="text-sm text-slate-500 max-w-md mx-auto">
                    {t("eventPasses.noEventsHint")}
                  </p>
                  <Button onClick={openCreateModal} className="gap-2">
                    <Plus className="h-4 w-4" />
                    {t("eventPasses.newEvent")}
                  </Button>
                </div>
              ) : (
                <>
                  {/* Class-Wise Pass Generator Card */}
                  <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-lg font-black text-slate-900">
                            {eventDetail.name}
                          </h3>
                          <span className="rounded-full bg-teal-100 px-2.5 py-0.5 text-xs font-bold text-teal-800">
                            {formatEventDateDisplay(eventDetail.eventDate)}
                          </span>
                          {eventDetail.eventTime ? (
                            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                              {eventDetail.eventTime}
                            </span>
                          ) : null}
                        </div>
                        {eventDetail.venue ? (
                          <p className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                            <MapPin className="h-3.5 w-3.5" />
                            {eventDetail.venue}
                          </p>
                        ) : null}
                      </div>

                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => openEditModal(eventDetail)}
                        className="gap-1.5"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        {t("eventPasses.editEvent")}
                      </Button>
                    </div>

                    {/* Class Selector + Allowed Persons + Generate Button */}
                    <div className="grid gap-3 sm:grid-cols-[1fr_200px_auto] items-end">
                      <Select
                        label={t("eventPasses.selectClass")}
                        value={genClassId}
                        hideEmptyOption
                        onChange={(e) => {
                          const next = e.target.value;
                          setGenClassId(next);
                          if (next === "ALL") {
                            setClassStudents([]);
                            setSelectedStudentIds(new Set());
                          }
                        }}
                        options={[
                          { value: "ALL", label: t("eventPasses.allClasses") },
                          ...classes.map((c) => ({
                            value: c.id,
                            label: `${c.name} (${c._count?.students ?? 0})`,
                          })),
                        ]}
                      />

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          {t("eventPasses.personsForBatch")}
                        </label>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setGenPersons((n) => Math.max(0, n - 1))}
                            className="h-10 w-10 rounded-xl border border-slate-300 bg-white flex items-center justify-center hover:bg-slate-50"
                          >
                            <Minus className="h-4 w-4" />
                          </button>
                          <input
                            type="number"
                            min={0}
                            max={50}
                            value={genPersons}
                            onChange={(e) =>
                              setGenPersons(
                                Math.max(0, Math.min(50, Number(e.target.value) || 0)),
                              )
                            }
                            className="h-10 w-full rounded-xl border border-slate-300 bg-white text-center font-mono text-sm font-black outline-none focus:border-teal-600"
                          />
                          <button
                            type="button"
                            onClick={() => setGenPersons((n) => Math.min(50, n + 1))}
                            className="h-10 w-10 rounded-xl border border-slate-300 bg-white flex items-center justify-center hover:bg-slate-50"
                          >
                            <Plus className="h-4 w-4" />
                          </button>
                        </div>
                        <p className="mt-1 text-[11px] font-bold text-amber-800">
                          {t("eventPasses.totalPreview", {
                            parents: genPersons,
                            total: 1 + genPersons,
                          })}
                        </p>
                      </div>

                      <Button
                        type="button"
                        disabled={generating}
                        onClick={() =>
                          void generatePasses(
                            genClassId === "ALL"
                              ? { allClasses: true }
                              : { classId: genClassId },
                          )
                        }
                        className="h-10 gap-2"
                      >
                        {generating ? (
                          <Spinner size="sm" />
                        ) : (
                          <Sparkles className="h-4 w-4" />
                        )}
                        {genClassId === "ALL"
                          ? t("eventPasses.generateAllBtn")
                          : t("eventPasses.generateClassBtn")}
                      </Button>
                    </div>

                    {/* Optional Specific Student Picker when a single class is selected */}
                    {genClassId !== "ALL" && (
                      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-extrabold text-slate-700">
                            {t("eventPasses.classStudentsTitle")} ({classStudents.length})
                          </span>
                          <div className="flex flex-wrap items-center gap-2">
                            <div className="relative">
                              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                              <input
                                value={studentSearch}
                                onChange={(e) => setStudentSearch(e.target.value)}
                                placeholder={t("eventPasses.searchPasses")}
                                className="h-8 rounded-lg border border-slate-300 bg-white pl-8 pr-2.5 text-xs outline-none focus:border-teal-600"
                              />
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedStudentIds(
                                  new Set(classStudents.map((s) => s.id)),
                                )
                              }
                              className="text-xs font-bold text-teal-700 hover:underline"
                            >
                              {t("eventPasses.selectAllStudents")}
                            </button>
                            <button
                              type="button"
                              onClick={() => setSelectedStudentIds(new Set())}
                              className="text-xs font-bold text-slate-500 hover:underline"
                            >
                              {t("eventPasses.clearSelection")}
                            </button>
                            {selectedStudentIds.size > 0 &&
                              selectedStudentIds.size < classStudents.length && (
                                <Button
                                  type="button"
                                  size="sm"
                                  disabled={generating}
                                  onClick={() =>
                                    void generatePasses({
                                      classId: genClassId,
                                      studentIds: Array.from(selectedStudentIds),
                                    })
                                  }
                                >
                                  {t("eventPasses.generateSelectedBtn", {
                                    count: selectedStudentIds.size,
                                  })}
                                </Button>
                              )}
                          </div>
                        </div>

                        {classStudentsLoading ? (
                          <div className="flex justify-center py-4">
                            <Spinner size="sm" />
                          </div>
                        ) : (
                          <div className="grid gap-1.5 sm:grid-cols-2 md:grid-cols-3 max-h-56 overflow-y-auto pr-1">
                            {filteredClassStudents.map((st) => {
                              const checked = selectedStudentIds.has(st.id);
                              return (
                                <label
                                  key={st.id}
                                  className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs cursor-pointer transition ${
                                    checked
                                      ? "border-teal-300 bg-white"
                                      : "border-slate-200 bg-slate-100/60 opacity-75"
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => {
                                      setSelectedStudentIds((prev) => {
                                        const next = new Set(prev);
                                        if (next.has(st.id)) next.delete(st.id);
                                        else next.add(st.id);
                                        return next;
                                      });
                                    }}
                                    className="rounded border-slate-300 text-teal-600"
                                  />
                                  <div className="min-w-0 flex-1">
                                    <p className="truncate font-bold text-slate-900">
                                      {st.displayName}
                                    </p>
                                    <p className="truncate text-[10px] text-slate-500">
                                      GR: {st.grNumber || "—"} · Roll:{" "}
                                      {st.rollNumber || "—"}
                                      {st.passNumber ? (
                                        <span className="ml-1 text-emerald-700 font-bold">
                                          · {st.passNumber} ({st.personsAllowed})
                                        </span>
                                      ) : null}
                                    </p>
                                  </div>
                                </label>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </section>

                  {/* Stored Passes & A4 Print Studio */}
                  <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-black text-slate-900">
                          {t("eventPasses.generatedTitle")}
                        </h3>
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-700">
                          {t("eventPasses.passesCount", {
                            count: filteredPasses.length,
                          })}
                        </span>
                        {filteredPasses.length > 0 && (
                          <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-bold text-indigo-800 border border-indigo-200">
                            {t("eventPasses.a4PagesCount", { pages: totalA4Pages })}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {/* A4 Density Selector (4 / 6 / 8 per page) */}
                        <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5">
                          {([4, 6, 8] as const).map((d) => (
                            <button
                              key={d}
                              type="button"
                              onClick={() => setDensity(d)}
                              className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                                density === d
                                  ? "bg-white text-teal-800 shadow-xs"
                                  : "text-slate-600 hover:text-slate-900"
                              }`}
                            >
                              {t(`eventPasses.density${d}` as never)}
                            </button>
                          ))}
                        </div>

                        {/* View toggle: A4 Preview vs Table */}
                        <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5">
                          <button
                            type="button"
                            onClick={() => setStudioTab("preview")}
                            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                              studioTab === "preview"
                                ? "bg-white text-slate-900 shadow-xs"
                                : "text-slate-600"
                            }`}
                          >
                            <LayoutGrid className="h-3.5 w-3.5" />
                            A4
                          </button>
                          <button
                            type="button"
                            onClick={() => setStudioTab("table")}
                            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                              studioTab === "table"
                                ? "bg-white text-slate-900 shadow-xs"
                                : "text-slate-600"
                            }`}
                          >
                            <List className="h-3.5 w-3.5" />
                            List
                          </button>
                        </div>

                        <Button
                          type="button"
                          onClick={() => window.print()}
                          disabled={filteredPasses.length === 0}
                          className="gap-2"
                        >
                          <Printer className="h-4 w-4" />
                          {t("eventPasses.printBtn")}
                        </Button>
                      </div>
                    </div>

                    {/* Filter bar */}
                    <div className="flex flex-wrap items-end gap-3">
                      <div className="w-full sm:w-56">
                        <Select
                          label={t("eventPasses.filterGeneratedClass")}
                          value={passClassFilter}
                          hideEmptyOption
                          onChange={(e) => setPassClassFilter(e.target.value)}
                          options={[
                            {
                              value: "ALL",
                              label: t("eventPasses.allGeneratedClasses"),
                            },
                            ...classes.map((c) => ({
                              value: c.id,
                              label: c.name,
                            })),
                          ]}
                        />
                      </div>
                      <div className="relative flex-1 min-w-[200px]">
                        <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          value={passSearch}
                          onChange={(e) => setPassSearch(e.target.value)}
                          placeholder={t("eventPasses.searchPasses")}
                          className="h-10 w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 text-sm outline-none focus:border-teal-600"
                        />
                      </div>
                      {filteredPasses.length > 0 && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => void clearFilteredPasses()}
                          className="text-rose-700 border-rose-200 hover:bg-rose-50"
                        >
                          <Trash2 className="h-3.5 w-3.5 mr-1" />
                          {t("eventPasses.clearPassesBtn")}
                        </Button>
                      )}
                    </div>

                    {/* Table view for editing individual allowed person counts */}
                    {studioTab === "table" && (
                      <div className="overflow-x-auto rounded-xl border border-slate-200">
                        <table className="w-full text-left text-xs sm:text-sm">
                          <thead className="bg-slate-100 text-[11px] font-extrabold uppercase tracking-wide text-slate-600">
                            <tr>
                              <th className="px-3 py-2">Pass #</th>
                              <th className="px-3 py-2">
                                {t("eventPasses.passLabels.grNo")}
                              </th>
                              <th className="px-3 py-2">Student Name</th>
                              <th className="px-3 py-2">
                                {t("eventPasses.passLabels.className")}
                              </th>
                              <th className="px-3 py-2">
                                {t("eventPasses.passLabels.parentsUnit")} /{" "}
                                {t("eventPasses.passLabels.totalLabel")}
                              </th>
                              <th className="px-3 py-2 text-right">Action</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {filteredPasses.length === 0 ? (
                              <tr>
                                <td
                                  colSpan={6}
                                  className="px-4 py-8 text-center text-slate-500"
                                >
                                  Select a class above and click Generate Class Passes.
                                </td>
                              </tr>
                            ) : (
                              filteredPasses.map((p) => (
                                <tr key={p.id} className="hover:bg-slate-50">
                                  <td className="px-3 py-2 font-mono font-bold text-teal-800">
                                    {p.passNumber}
                                  </td>
                                  <td className="px-3 py-2 font-mono font-bold text-slate-800">
                                    {p.student.grNumber || p.grNumberSnapshot || "—"}
                                  </td>
                                  <td className="px-3 py-2 font-semibold text-slate-900">
                                    {studentListName(p.student) ||
                                      p.studentNameSnapshot}
                                  </td>
                                  <td className="px-3 py-2 text-slate-600">
                                    {p.student.schoolClass?.name ||
                                      p.schoolClass?.name ||
                                      p.classNameSnapshot ||
                                      "—"}
                                  </td>
                                  <td className="px-3 py-2">
                                    <div className="inline-flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        disabled={busyPassId === p.id || p.personsAllowed <= 0}
                                        onClick={() =>
                                          void updateSinglePassPersons(
                                            p.id,
                                            p.personsAllowed - 1,
                                          )
                                        }
                                        className="h-7 w-7 rounded-lg border border-slate-300 bg-white flex items-center justify-center hover:bg-slate-50 disabled:opacity-40"
                                      >
                                        <Minus className="h-3 w-3" />
                                      </button>
                                      <span className="w-7 text-center font-mono font-black text-amber-900">
                                        {p.personsAllowed}
                                      </span>
                                      <button
                                        type="button"
                                        disabled={busyPassId === p.id}
                                        onClick={() =>
                                          void updateSinglePassPersons(
                                            p.id,
                                            p.personsAllowed + 1,
                                          )
                                        }
                                        className="h-7 w-7 rounded-lg border border-slate-300 bg-white flex items-center justify-center hover:bg-slate-50 disabled:opacity-40"
                                      >
                                        <Plus className="h-3 w-3" />
                                      </button>
                                      <span className="ml-1 text-[11px] font-bold text-slate-600">
                                        ({t("eventPasses.passLabels.totalLabel")}: {1 + p.personsAllowed})
                                      </span>
                                    </div>
                                  </td>
                                  <td className="px-3 py-2 text-right">
                                    <button
                                      type="button"
                                      disabled={busyPassId === p.id}
                                      onClick={() => void removeSinglePass(p.id)}
                                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                                    >
                                      <Trash2 className="h-4 w-4" />
                                    </button>
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {/* Screen Preview Notice */}
                    {studioTab === "preview" && filteredPasses.length === 0 && (
                      <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-sm text-slate-500">
                        Select a class above and click{" "}
                        <strong>{t("eventPasses.generateClassBtn")}</strong> to
                        preview & print A4 passes.
                      </div>
                    )}
                  </section>
                </>
              )}
            </div>
          </div>
        </PageShell>
      </div>

      {/* Live A4 Print Bundle — Visible in Preview tab on screen AND always active in @media print */}
      {eventDetail && school && filteredPasses.length > 0 && (
        <div
          className={
            studioTab === "preview"
              ? "ep-preview-stage"
              : "hidden print:block"
          }
        >
          {studioTab === "preview" ? (
            <EventPassHeroPreview
              pass={filteredPasses[0]}
              event={eventDetail}
              school={school}
              labels={passLabels}
            />
          ) : null}
          <EventPassA4SheetBundle
            passes={filteredPasses}
            event={eventDetail}
            school={school}
            density={density}
            labels={passLabels}
          />
        </div>
      )}

      {/* Create / Edit Event Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs ep-no-print"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
            <header className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <div>
                <h2 className="text-base font-extrabold text-slate-900">
                  {editingEventId
                    ? t("eventPasses.editEvent")
                    : t("eventPasses.newEvent")}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </header>

            <div className="p-5 space-y-3.5 max-h-[75vh] overflow-y-auto">
              <Input
                label={t("eventPasses.fieldName")}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder={t("eventPasses.fieldNamePlaceholder")}
              />
              <Input
                label={t("eventPasses.fieldNameGu")}
                value={form.nameGu}
                onChange={(e) => setForm({ ...form, nameGu: e.target.value })}
                placeholder={t("eventPasses.fieldNameGuPlaceholder")}
              />

              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  label={t("eventPasses.fieldDate")}
                  type="date"
                  value={form.eventDate}
                  onChange={(e) =>
                    setForm({ ...form, eventDate: e.target.value })
                  }
                />
                <Input
                  label={t("eventPasses.fieldTime")}
                  value={form.eventTime}
                  onChange={(e) =>
                    setForm({ ...form, eventTime: e.target.value })
                  }
                  placeholder={t("eventPasses.fieldTimePlaceholder")}
                />
              </div>

              <Input
                label={t("eventPasses.fieldVenue")}
                value={form.venue}
                onChange={(e) => setForm({ ...form, venue: e.target.value })}
                placeholder={t("eventPasses.fieldVenuePlaceholder")}
              />

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  {t("eventPasses.fieldPersons")}
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  {[0, 1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() =>
                        setForm({ ...form, defaultPersonsAllowed: n })
                      }
                      className={`h-9 min-w-[2.5rem] rounded-xl border px-3 text-sm font-extrabold transition ${
                        form.defaultPersonsAllowed === n
                          ? "border-teal-600 bg-teal-600 text-white"
                          : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                  <input
                    type="number"
                    min={0}
                    max={50}
                    value={form.defaultPersonsAllowed}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        defaultPersonsAllowed: Math.max(
                          0,
                          Math.min(50, Number(e.target.value) || 0),
                        ),
                      })
                    }
                    className="h-9 w-20 rounded-xl border border-slate-300 px-2 text-center font-mono text-sm font-bold outline-none focus:border-teal-600"
                  />
                </div>
                <p className="mt-1.5 text-xs font-bold text-amber-800">
                  {t("eventPasses.totalPreview", {
                    parents: form.defaultPersonsAllowed,
                    total: 1 + form.defaultPersonsAllowed,
                  })}
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <Select
                  label={t("eventPasses.fieldDensity")}
                  value={String(form.passPerPage)}
                  hideEmptyOption
                  onChange={(e) =>
                    setForm({
                      ...form,
                      passPerPage: (Number(e.target.value) as 4 | 6 | 8) || 6,
                    })
                  }
                  options={[
                    { value: "4", label: t("eventPasses.density4") },
                    { value: "6", label: t("eventPasses.density6") },
                    { value: "8", label: t("eventPasses.density8") },
                  ]}
                />

                <Select
                  label={t("eventPasses.fieldTheme")}
                  value={form.theme}
                  hideEmptyOption
                  onChange={(e) => setForm({ ...form, theme: e.target.value })}
                  options={[
                    { value: "royal", label: t("eventPasses.themes.royal") },
                    { value: "emerald", label: t("eventPasses.themes.emerald") },
                    { value: "maroon", label: t("eventPasses.themes.maroon") },
                    { value: "indigo", label: t("eventPasses.themes.indigo") },
                  ]}
                />
              </div>

              {formErr ? (
                <p className="text-sm font-semibold text-rose-600">{formErr}</p>
              ) : null}
            </div>

            <footer className="flex items-center justify-end gap-2 border-t border-slate-100 px-5 py-3.5 bg-slate-50">
              <Button
                type="button"
                variant="outline"
                onClick={() => setModalOpen(false)}
              >
                {t("common.cancel")}
              </Button>
              <Button
                type="button"
                disabled={savingEvent}
                onClick={() => void saveEvent()}
                className="gap-2"
              >
                {savingEvent ? (
                  <Spinner size="sm" />
                ) : (
                  <Check className="h-4 w-4" />
                )}
                {t("eventPasses.saveEvent")}
              </Button>
            </footer>
          </div>
        </div>
      )}
    </div>
  );
}
