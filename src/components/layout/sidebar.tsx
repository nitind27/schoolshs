"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Users,
  UserPlus,
  Upload,
  Send,
  Download,
  GraduationCap,
  Menu,
  X,
  BookOpen,
  BookMarked,
  Briefcase,
  CreditCard,
  Bot,
  Calculator,
  ClipboardCheck,
  Award,
  FileSearch,
  FileText,
  ClipboardList,
  AlertTriangle,
  History,
  Palette,
  IndianRupee,
  CalendarClock,
  Hash,
  Tags,
  Link2,
  PenLine,
  Armchair,
  CalendarDays,
  Trophy,
  BadgeCheck,
  UserX,
  Images,
  Megaphone,
  Ticket,
} from "lucide-react";
import { SchoolLogo } from "@/components/brand/school-logo";
import { cn } from "@/lib/utils";
import { useEffect, useState } from "react";
import {
  SidebarNavEntries,
  filterNavEntries,
  type NavEntry,
} from "@/components/layout/sidebar-nav";
import { useT } from "@/i18n/locale-provider";
import { isFeatureEnabled, type SchoolFeatureKey } from "@/lib/school-features";
import { TopNavbar } from "@/components/layout/top-navbar";
import {
  SIDEBAR_EXPANDED_W,
  SidebarCollapseHeaderBtn,
  SidebarCollapseToggle,
  useSidebarCollapse,
} from "@/components/layout/sidebar-collapse";
import "@/components/layout/sidebar-shell.css";

const useNavGroups = (
  t: (k: string) => string,
): { group: string; items: NavEntry[] }[] => [
  {
    group: "Overview",
    items: [
      {
        type: "link",
        href: "/dashboard",
        label: t("nav.dashboard"),
        icon: LayoutDashboard,
        featureKey: "dashboard",
      },
    ],
  },
  {
    group: "Academics",
    items: [
      {
        type: "link",
        href: "/classes",
        label: t("nav.classes"),
        icon: BookOpen,
        featureKey: "classes",
      },
      {
        type: "link",
        href: "/subjects",
        label: t("nav.subjects"),
        icon: BookMarked,
        featureKey: "classes",
      },
      {
        type: "link",
        href: "/exams",
        label: t("nav.exams"),
        icon: Award,
        featureKey: "results",
      },
      {
        type: "link",
        href: "/exam-seat-numbers",
        label: t("examSeats.navTitle"),
        icon: Armchair,
        featureKey: "results",
      },
      {
        type: "submenu",
        id: "students",
        label: t("nav.students"),
        icon: Users,
        featureKey: "students",
        children: [
          {
            href: "/students",
            label: t("nav.studentsAll"),
            icon: Users,
            featureKey: "students",
          },
          {
            href: "/students/inactive",
            label: t("nav.studentsInactive"),
            icon: UserX,
            featureKey: "students",
          },
          {
            href: "/students/new",
            label: t("nav.addStudent"),
            icon: UserPlus,
            featureKey: "students",
          },
          {
            href: "/students/roll-numbers",
            label: t("rollNumbers.title"),
            icon: Hash,
            featureKey: "students",
          },
          {
            href: "/students/caste",
            label: t("nav.classCaste"),
            icon: Tags,
            featureKey: "students",
          },
          {
            href: "/students/edit-links",
            label: t("nav.editLink"),
            icon: Link2,
            featureKey: "students",
          },
          {
            href: "/students/login-slips",
            label: "વિદ્યાર્થી લોગિન સ્લિપ (PIN)",
            icon: Hash,
            featureKey: "students",
          },
          {
            href: "/students/scholarship-gaps",
            label: t("paperDesk.title"),
            icon: FileSearch,
            featureKey: "students",
          },
        ],
      },
      {
        type: "submenu",
        id: "staff",
        label: t("nav.staff"),
        icon: Briefcase,
        featureKey: "staff",
        children: [
          {
            href: "/staff",
            label: t("nav.staffAll"),
            icon: Users,
            featureKey: "staff",
          },
          {
            href: "/staff/new",
            label: t("nav.staffAdd"),
            icon: UserPlus,
            featureKey: "staff",
          },
          {
            href: "/staff/attendance",
            label: t("nav.staffAttendance"),
            icon: ClipboardList,
            featureKey: "staff",
          },
          {
            href: "/staff/payroll",
            label: t("nav.staffPayroll"),
            icon: IndianRupee,
            featureKey: "staff",
          },
          {
            href: "/staff/register",
            label: t("staffRegister.title"),
            icon: FileText,
            featureKey: "staff",
          },
          {
            href: "/staff/salary-statement",
            label: t("salaryStatement.title"),
            icon: Calculator,
            featureKey: "staff",
          },
          {
            href: "/staff/salary-slip",
            label: t("salarySlip.title"),
            icon: CreditCard,
            featureKey: "staff",
          },
          {
            href: "/staff/salary-certificate",
            label: t("salaryCert.title"),
            icon: FileText,
            featureKey: "staff",
          },
          {
            href: "/staff/income-tax",
            label: t("incomeTax.title"),
            icon: Calculator,
            featureKey: "staff",
          },
          {
            href: "/staff/salary-ledger",
            label: t("salaryLedger.title"),
            icon: BookOpen,
            featureKey: "staff",
          },
          {
            href: "/staff/holidays",
            label: t("nav.staffHolidays"),
            icon: CalendarDays,
            featureKey: "staff",
          },
        ],
      },
      {
        type: "link",
        href: "/admissions",
        label: t("navExt.admissions"),
        icon: ClipboardCheck,
        featureKey: "admissions",
      },
      {
        type: "link",
        href: "/results",
        label: t("navExt.results"),
        icon: Award,
        featureKey: "results",
      },
      {
        type: "link",
        href: "/results/marks-access",
        label: t("nav.marksAccess"),
        icon: PenLine,
        featureKey: "results",
      },
      {
        type: "link",
        href: "/results/attendance",
        label: "પરીક્ષા મુજબ હાજરી",
        icon: ClipboardCheck,
        featureKey: "results",
      },
      {
        type: "link",
        href: "/results/requests",
        label: "વિદ્યાર્થી માર્કશીટ વિનંતી",
        icon: FileText,
        featureKey: "results",
      },
      {
        type: "link",
        href: "/attendance",
        label: t("navExt.studentAttendance"),
        icon: ClipboardList,
        featureKey: "attendance",
      },
      {
        type: "link",
        href: "/attendance/shortfall",
        label: t("shortfall.title"),
        icon: AlertTriangle,
        featureKey: "attendance",
      },
      {
        type: "link",
        href: "/activity/changes",
        label: t("changeLog.title"),
        icon: History,
        featureKey: "students",
      },
      {
        type: "link",
        href: "/notices",
        label: "નોટિસ અને મેસેજ",
        icon: Megaphone,
      },
      {
        type: "link",
        href: "/activities",
        label: t("nav.activities"),
        icon: Trophy,
        featureKey: "activities",
      },
      {
        type: "link",
        href: "/events",
        label: t("nav.eventPasses"),
        icon: Ticket,
        featureKey: "activities",
      },
      {
        type: "link",
        href: "/gallery",
        label: t("nav.gallery"),
        icon: Images,
        featureKey: "gallery",
      },
      {
        type: "link",
        href: "/timetable",
        label: t("navExt.timetable"),
        icon: CalendarClock,
        featureKey: "classes",
      },
    ],
  },
  {
    group: "Scholarship",
    items: [
      {
        type: "link",
        href: "/import",
        label: t("nav.bulkImport"),
        icon: Upload,
        featureKey: "scholarship_import",
      },
      {
        type: "link",
        href: "/bulk-submit",
        label: t("nav.bulkSubmit"),
        icon: Send,
        featureKey: "scholarship_bulk_submit",
      },
      {
        type: "link",
        href: "/auto-apply",
        label: t("nav.autoApply"),
        icon: Bot,
        featureKey: "scholarship_auto_apply",
      },
      {
        type: "link",
        href: "/export",
        label: t("nav.exportData"),
        icon: Download,
        featureKey: "scholarship_export",
      },
    ],
  },
  {
    group: "Admin",
    items: [
      {
        type: "link",
        href: "/accounting",
        label: t("navExt.accounting"),
        icon: Calculator,
        featureKey: "accounting",
      },
      {
        type: "link",
        href: "/students/board-records",
        label: t("navExt.boardRecords"),
        icon: FileSearch,
        featureKey: "board_records",
      },
      {
        type: "submenu",
        id: "reports-certs",
        label: t("megaMenu.trigger"),
        icon: FileText,
        featureKey: "certificates",
        children: [
          {
            href: "/certificates",
            label: t("megaMenu.allCertificates"),
            icon: FileText,
            featureKey: "certificates",
          },
          {
            href: "/certificates/bonafide",
            label: t("megaMenu.bonafide"),
            icon: FileText,
            featureKey: "certificates",
          },
          {
            href: "/certificates/lc",
            label: t("megaMenu.lc"),
            icon: FileText,
            featureKey: "certificates",
          },
          {
            href: "/certificates/general-register",
            label: t("megaMenu.generalRegister"),
            icon: BookOpen,
            featureKey: "certificates",
          },
          {
            href: "/students/board-records?view=entry&std=10",
            label: t("examSeats.guideBoardTitle"),
            icon: Armchair,
            featureKey: "board_records",
          },
          {
            href: "/students/board-records",
            label: t("megaMenu.boardViewPrint"),
            icon: GraduationCap,
            featureKey: "board_records",
          },
          {
            href: "/students/board-records/result-list",
            label: t("megaMenu.boardResultList"),
            icon: ClipboardList,
            featureKey: "board_records",
          },
          {
            href: "/students/board-records/exam-result-sheet",
            label: t("megaMenu.boardExamSheet"),
            icon: FileText,
            featureKey: "board_records",
          },
          {
            href: "/students/board-records/overall-analysis",
            label: t("megaMenu.boardOverall"),
            icon: FileSearch,
            featureKey: "board_records",
          },
          {
            href: "/export",
            label: t("megaMenu.reportsHub"),
            icon: Download,
            featureKey: "scholarship_export",
          },
          {
            href: "/staff/payroll",
            label: t("megaMenu.payroll"),
            icon: IndianRupee,
            featureKey: "staff",
          },
          {
            href: "/staff/salary-statement",
            label: t("megaMenu.salaryStatement"),
            icon: Calculator,
            featureKey: "staff",
          },
        ],
      },
      {
        type: "submenu",
        id: "id-cards",
        label: t("nav.idCards"),
        icon: CreditCard,
        featureKey: "id_cards",
        children: [
          {
            href: "/id-cards",
            label: t("idCards.title"),
            icon: CreditCard,
            featureKey: "id_cards",
          },
          {
            href: "/exam-id-cards",
            label: t("examIdCards.title"),
            icon: BadgeCheck,
            featureKey: "id_cards",
          },
        ],
      },
      {
        type: "link",
        href: "/settings/theme",
        label: t("theme.title"),
        icon: Palette,
      },
    ],
  },
];

export function Sidebar() {
  const pathname = usePathname();
  const t = useT();
  const { collapsed, widthFor } = useSidebarCollapse();
  const width = widthFor(SIDEBAR_EXPANDED_W);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [user, setUser] = useState<{
    name: string;
    schoolName?: string | null;
    role: string;
  } | null>(null);
  const [enabledFeatures, setEnabledFeatures] = useState<
    SchoolFeatureKey[] | null
  >(null);
  const navGroups = useNavGroups(t);

  useEffect(() => {
    Promise.all([
      fetch("/api/auth/me").then((r) => r.json()),
      fetch("/api/school/features").then((r) => (r.ok ? r.json() : null)),
    ]).then(([auth, features]) => {
      setUser(auth.user);
      if (features?.features) setEnabledFeatures(features.features);
    });
  }, []);

  useEffect(() => {
    document.documentElement.style.setProperty(
      "--shell-sidebar-w",
      `${width}px`,
    );
  }, [width]);

  const filteredGroups = navGroups
    .map((g) => ({
      ...g,
      items: filterNavEntries(g.items, enabledFeatures, isFeatureEnabled).filter((item) => {
        if (item.type === "link" && item.href === "/settings/theme") {
          return user?.role === "school_admin" || user?.role === "supervisor";
        }
        if (user?.role !== "supervisor") return true;
        return item.type !== "link" || item.href !== "/results/marks-access";
      }),
    }))
    .filter((g) => g.items.length > 0);

  const closeMobile = () => setMobileOpen(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setMobileOpen(true)}
        aria-label="Open menu"
        className="shell-menu-btn fixed left-2.5 z-[45] lg:hidden flex items-center justify-center rounded-xl bg-white border border-slate-200 shadow-sm text-slate-700 cursor-pointer"
      >
        <Menu className="h-[1.15rem] w-[1.15rem]" />
      </button>

      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <aside
        data-collapsed={collapsed && !mobileOpen ? "true" : "false"}
        className={cn(
          "shell-aside fixed inset-y-0 left-0 z-50 flex h-screen flex-col overflow-hidden",
          "text-white",
          "transform transition-transform duration-300 ease-in-out lg:translate-x-0",
          mobileOpen ? "translate-x-0 shadow-2xl" : "-translate-x-full",
        )}
        style={{
          width: mobileOpen ? SIDEBAR_EXPANDED_W : width,
          background: "var(--sidebar-bg)",
          borderRight: "1px solid rgba(255,255,255,.06)",
        }}
      >
        <div
          className="shell-brand flex shrink-0 items-center justify-between gap-2 px-3 py-3.5"
          style={{ borderBottom: "1px solid rgba(255,255,255,.08)" }}
        >
          <Link
            href="/dashboard"
            className="flex min-w-0 items-center gap-3"
            title={user?.schoolName || t("landing.productName")}
          >
            <SchoolLogo size="sm" />
            <div className="shell-brand-text min-w-0">
              <h1 className="truncate text-sm font-bold text-[#F9FAFB] leading-tight">
                {user?.schoolName || t("landing.productName")}
              </h1>
              <p className="truncate text-xs text-[#9CA3AF] leading-tight mt-0.5">
                {user?.schoolName
                  ? t("landing.productName")
                  : t("landing.productTag")}
              </p>
            </div>
          </Link>
          <div className="flex shrink-0 items-center gap-1">
            <SidebarCollapseHeaderBtn />
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="shrink-0 p-1.5 rounded-lg hover:bg-white/10 text-white/60 hover:text-white lg:hidden cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <nav className="shell-nav min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-2.5 py-3 space-y-4">
          {filteredGroups.map(({ group, items }) => (
            <div key={group}>
              <p className="shell-group-label px-3 mb-1.5 text-[10px] font-semibold uppercase tracking-widest text-[#9CA3AF]">
                {group}
              </p>
              <div className="space-y-0.5">
                <SidebarNavEntries
                  items={items}
                  pathname={pathname}
                  onNavigate={closeMobile}
                  collapsed={collapsed && !mobileOpen}
                />
              </div>
            </div>
          ))}
        </nav>

        <div
          className="shell-footer shrink-0 px-2.5 py-2"
          style={{ borderTop: "1px solid rgba(255,255,255,.08)" }}
        >
          <SidebarCollapseToggle />
        </div>
      </aside>
    </>
  );
}

export function MainLayout({ children }: { children: React.ReactNode }) {
  const { widthFor } = useSidebarCollapse();
  const width = widthFor(SIDEBAR_EXPANDED_W);

  useEffect(() => {
    document.documentElement.style.setProperty(
      "--shell-sidebar-w",
      `${width}px`,
    );
  }, [width]);

  return (
    <div className="min-h-screen bg-[#F8FAFC]">
      <TopNavbar profileHref="/profile" showProfile sidebarWidth={width} />
      <Sidebar />
      <main className="shell-main">
        <div className="max-w-[1600px] px-4 pb-4 pt-[4.5rem] lg:px-6 lg:pb-6">
          {children}
        </div>
      </main>
    </div>
  );
}
