"use client";

import {
  PortalSidebar,
  PortalLayout,
} from "@/components/layout/portal-sidebar";
import { filterNavEntries, type NavEntry } from "@/components/layout/sidebar-nav";
import {
  LayoutDashboard,
  Users,
  Send,
  Upload,
  ClipboardCheck,
  FileCheck,
  Calculator,
  FileText,
  UserCheck,
  BookOpen,
  CalendarDays,
  Download,
  CreditCard,
  Briefcase,
  School,
  UserPlus,
  UserX,
  Bot,
  Award,
  FileSearch,
  ClipboardList,
  IndianRupee,
  CalendarClock,
  FolderOpen,
  Hash,
  Tags,
  Armchair,
  PartyPopper,
  Trophy,
  BadgeCheck,
  Images,
  Megaphone,
  Ticket,
} from "lucide-react";
import { useT } from "@/i18n/locale-provider";
import { isFeatureEnabled } from "@/lib/school-features";
import { useSchoolFeatures } from "@/components/school/use-school-features";
import "@/components/clerk/clerk-portal.css";

/** Clerk nav — few top menus + collapsible submenus (easy to scan). */
export function ClerkLayout({ children }: { children: React.ReactNode }) {
  const t = useT();
  const { features } = useSchoolFeatures();

  const navEntries: NavEntry[] = [
    {
      type: "link",
      href: "/clerk",
      label: t("clerkNav.dashboard"),
      icon: LayoutDashboard,
    },
    {
      type: "link",
      href: "/activities",
      label: t("nav.activities"),
      icon: Trophy,
    },
    {
      type: "link",
      href: "/events",
      label: t("nav.eventPasses"),
      icon: Ticket,
    },
    {
      type: "link",
      href: "/gallery",
      label: t("nav.gallery"),
      icon: Images,
    },
    {
      type: "link",
      href: "/notices",
      label: "નોટિસ અને મેસેજ",
      icon: Megaphone,
    },
    {
      type: "submenu",
      id: "id-cards",
      label: t("nav.idCards"),
      icon: CreditCard,
      children: [
        {
          href: "/id-cards",
          label: t("idCards.title"),
          icon: CreditCard,
        },
        {
          href: "/exam-id-cards",
          label: t("examIdCards.title"),
          icon: BadgeCheck,
        },
      ],
    },
    {
      type: "submenu",
      id: "academics",
      label: t("clerkNav.groupAcademics"),
      icon: School,
      children: [
        { href: "/classes", label: t("nav.classes"), icon: School },
        { href: "/subjects", label: t("nav.subjects"), icon: BookOpen },
        { href: "/exams", label: t("nav.exams"), icon: Award },
        {
          href: "/exam-seat-numbers",
          label: t("examSeats.navTitle"),
          icon: Armchair,
        },
        { href: "/students", label: t("nav.studentsAll"), icon: Users },
        { href: "/students/inactive", label: t("nav.studentsInactive"), icon: UserX },
        { href: "/students/new", label: t("nav.addStudent"), icon: UserPlus },
        {
          href: "/students/roll-numbers",
          label: t("rollNumbers.title"),
          icon: Hash,
        },
        {
          href: "/students/caste",
          label: t("nav.classCaste"),
          icon: Tags,
        },
        {
          href: "/students/login-slips",
          label: "વિદ્યાર્થી લોગિન સ્લિપ (PIN)",
          icon: Hash,
        },
        {
          href: "/admissions",
          label: t("navExt.admissions"),
          icon: ClipboardCheck,
        },
        {
          href: "/attendance",
          label: t("navExt.studentAttendance"),
          icon: CalendarDays,
        },
        {
          href: "/attendance/shortfall",
          label: t("shortfall.title"),
          icon: ClipboardList,
        },
        {
          href: "/timetable",
          label: t("navExt.timetable"),
          icon: CalendarClock,
        },
        { href: "/results", label: t("navExt.results"), icon: Award },
        {
          href: "/results/requests",
          label: "વિદ્યાર્થી માર્કશીટ વિનંતી",
          icon: FileText,
        },
        {
          href: "/students/board-records?view=entry&std=10",
          label: t("examSeats.guideBoardTitle"),
          icon: Armchair,
        },
        {
          href: "/students/board-records",
          label: t("navExt.boardRecords"),
          icon: FileSearch,
        },
      ],
    },
    {
      type: "submenu",
      id: "staff",
      label: t("clerkNav.groupStaff"),
      icon: Briefcase,
      children: [
        { href: "/staff", label: t("nav.staffAll"), icon: Users },
        { href: "/staff/new", label: t("nav.staffAdd"), icon: UserPlus },
        {
          href: "/staff/attendance",
          label: t("nav.staffAttendance"),
          icon: ClipboardList,
        },
        {
          href: "/staff/payroll",
          label: t("nav.staffPayroll"),
          icon: IndianRupee,
        },
        {
          href: "/staff/register",
          label: t("staffRegister.title"),
          icon: FileText,
        },
        {
          href: "/staff/salary-statement",
          label: t("salaryStatement.title"),
          icon: Calculator,
        },
        {
          href: "/staff/salary-slip",
          label: t("salarySlip.title"),
          icon: CreditCard,
        },
        {
          href: "/staff/salary-certificate",
          label: t("salaryCert.title"),
          icon: FileText,
        },
        {
          href: "/staff/income-tax",
          label: t("incomeTax.title"),
          icon: Calculator,
        },
        {
          href: "/staff/salary-ledger",
          label: t("salaryLedger.title"),
          icon: BookOpen,
        },
        {
          href: "/staff/holidays",
          label: t("nav.staffHolidays"),
          icon: PartyPopper,
        },
      ],
    },
    {
      type: "submenu",
      id: "scholarship",
      label: t("clerkNav.groupScholarship"),
      icon: FileCheck,
      children: [
        {
          href: "/clerk/scholarship",
          label: t("clerkNav.scholarship"),
          icon: FileCheck,
        },
        {
          href: "/students/scholarship-gaps",
          label: t("paperDesk.title"),
          icon: FileSearch,
        },
        {
          href: "/activity/changes",
          label: t("changeLog.title"),
          icon: ClipboardList,
        },
        { href: "/import", label: t("nav.bulkImport"), icon: Upload },
        { href: "/bulk-submit", label: t("nav.bulkSubmit"), icon: Send },
        { href: "/auto-apply", label: t("nav.autoApply"), icon: Bot },
        { href: "/export", label: t("nav.exportData"), icon: Download },
      ],
    },
    {
      type: "submenu",
      id: "finance-docs",
      label: t("clerkNav.groupFinanceDocs"),
      icon: FolderOpen,
      children: [
        {
          href: "/accounting",
          label: t("navExt.accounting"),
          icon: Calculator,
        },
        {
          href: "/certificates",
          label: t("navExt.certificates"),
          icon: FileText,
        },
        {
          href: "/certificates/general-register",
          label: t("navExt.generalRegister"),
          icon: BookOpen,
        },
      ],
    },
    {
      type: "submenu",
      id: "reports-certs",
      label: t("megaMenu.trigger"),
      icon: FileText,
      children: [
        {
          href: "/certificates",
          label: t("megaMenu.allCertificates"),
          icon: FileText,
        },
        {
          href: "/certificates/bonafide",
          label: t("megaMenu.bonafide"),
          icon: FileText,
        },
        { href: "/certificates/lc", label: t("megaMenu.lc"), icon: FileText },
        {
          href: "/certificates/general-register",
          label: t("megaMenu.generalRegister"),
          icon: BookOpen,
        },
        {
          href: "/students/board-records",
          label: t("megaMenu.boardViewPrint"),
          icon: FileSearch,
        },
        {
          href: "/students/board-records/result-list",
          label: t("megaMenu.boardResultList"),
          icon: ClipboardList,
        },
        {
          href: "/students/board-records/exam-result-sheet",
          label: t("megaMenu.boardExamSheet"),
          icon: FileText,
        },
        {
          href: "/students/board-records/overall-analysis",
          label: t("megaMenu.boardOverall"),
          icon: Award,
        },
        { href: "/export", label: t("megaMenu.reportsHub"), icon: Download },
        {
          href: "/staff/payroll",
          label: t("megaMenu.payroll"),
          icon: IndianRupee,
        },
        {
          href: "/staff/salary-statement",
          label: t("megaMenu.salaryStatement"),
          icon: Calculator,
        },
        {
          href: "/attendance/reports",
          label: t("megaMenu.attendanceReports"),
          icon: CalendarDays,
        },
      ],
    },
  ];

  const filteredEntries = filterNavEntries(navEntries, features, isFeatureEnabled);

  return (
    <PortalLayout profileHref="/profile" shellClassName="clerk-portal-shell">
      <PortalSidebar
        title={t("clerkNav.title")}
        subtitle={t("clerkNav.subtitle")}
        theme="clerk"
        navEntries={filteredEntries}
        homeHref="/clerk"
        roleIcon={UserCheck}
      />
      <main className="shell-main">
        <div className="mx-auto max-w-[1600px] px-4 pb-5 pt-[4.5rem] lg:px-6 lg:pb-7">
          {children}
        </div>
      </main>
    </PortalLayout>
  );
}
