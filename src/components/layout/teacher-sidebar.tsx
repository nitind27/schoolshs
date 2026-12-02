"use client";

import {
  PortalSidebar,
  PortalLayout,
} from "@/components/layout/portal-sidebar";
import {
  LayoutDashboard,
  Users,
  FileText,
  Award,
  BookMarked,
  ClipboardList,
  CalendarClock,
  Hash,
  Armchair,
  CalendarDays,
  PartyPopper,
  GraduationCap,
  Images,
  Megaphone,
  Link2,
} from "lucide-react";
import { useT } from "@/i18n/locale-provider";
import { hrefToFeature, isFeatureEnabled } from "@/lib/school-features";
import { useSchoolFeatures } from "@/components/school/use-school-features";
import "@/components/teacher/teacher-portal.css";

export function TeacherLayout({ children }: { children: React.ReactNode }) {
  const t = useT();
  const { features } = useSchoolFeatures();

  const navItems = [
    {
      href: "/teacher",
      label: t("teacherNav.dashboard"),
      icon: LayoutDashboard,
      group: t("teacherNav.groupOverview"),
    },
    {
      href: "/teacher/attendance",
      label: t("teacherNav.attendance"),
      icon: ClipboardList,
      group: t("teacherNav.groupMyWork"),
    },
    {
      href: "/attendance/shortfall",
      label: t("shortfall.title"),
      icon: ClipboardList,
      group: t("teacherNav.groupMyWork"),
    },
    {
      href: "/results/attendance",
      label: "પરીક્ષા મુજબ હાજરી",
      icon: CalendarDays,
      group: t("teacherNav.groupMyWork"),
    },
    {
      href: "/teacher/timetable",
      label: t("timetable.myTimetable"),
      icon: CalendarClock,
      group: t("teacherNav.groupMyWork"),
    },
    {
      href: "/teacher/students",
      label: t("teacherNav.students"),
      icon: Users,
      group: t("teacherNav.groupMyWork"),
    },
    {
      href: "/students/edit-links",
      label: "શેર એડિટ લિંક",
      icon: Link2,
      group: t("teacherNav.groupMyWork"),
    },
    {
      href: "/students/login-slips",
      label: "વિદ્યાર્થી લોગિન PIN",
      icon: Hash,
      group: t("teacherNav.groupMyWork"),
    },
    {
      href: "/teacher/roll-numbers",
      label: t("teacherNav.rollNumbers"),
      icon: Hash,
      group: t("teacherNav.groupMyWork"),
    },
    {
      href: "/teacher/exam-seat-numbers",
      label: t("teacherNav.examSeats"),
      icon: Armchair,
      group: t("teacherNav.groupMyWork"),
    },
    {
      href: "/teacher/board-records?view=entry&std=10",
      label: t("teacherNav.boardSeats"),
      icon: GraduationCap,
      group: t("teacherNav.groupMyWork"),
    },
    {
      href: "/results",
      label: t("teacherNav.results"),
      icon: Award,
      group: t("teacherNav.groupAcademics"),
    },
    {
      href: "/results/pass-fail",
      label: t("teacherNav.passFail"),
      icon: Award,
      group: t("teacherNav.groupAcademics"),
    },
    {
      href: "/teacher/board-records",
      label: t("teacherNav.boardRecords"),
      icon: FileText,
      group: t("teacherNav.groupAcademics"),
    },
    {
      href: "/teacher/holidays",
      label: t("nav.staffHolidays"),
      icon: CalendarDays,
      group: t("teacherNav.groupAcademics"),
    },
    {
      href: "/notices",
      label: "નોટિસ અને મેસેજ",
      icon: Megaphone,
      group: t("teacherNav.groupAcademics"),
    },
    {
      href: "/teacher/activities",
      label: t("teacherNav.activities"),
      icon: PartyPopper,
      group: t("teacherNav.groupAcademics"),
    },
    {
      href: "/gallery",
      label: t("teacherNav.gallery"),
      icon: Images,
      group: t("teacherNav.groupAcademics"),
    },
  ];

  const filteredItems = features
    ? navItems.filter((item) => {
        const key = hrefToFeature(item.href);
        return !key || isFeatureEnabled(features, key);
      })
    : navItems;

  return (
    <PortalLayout profileHref="/profile" shellClassName="teacher-portal-shell">
      <PortalSidebar
        title={t("teacherNav.title")}
        subtitle={t("teacherNav.subtitle")}
        theme="teacher"
        navItems={filteredItems}
        homeHref="/teacher"
        roleIcon={BookMarked}
      />
      <main className="shell-main">
        <div className="teacher-main-content mx-auto max-w-[1600px] w-full min-w-0 px-3 pb-6 pt-[4.75rem] sm:px-4 lg:px-6 lg:pb-8">
          {children}
        </div>
      </main>
    </PortalLayout>
  );
}
