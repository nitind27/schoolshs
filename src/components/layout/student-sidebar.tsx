"use client";

import { PortalSidebar, PortalLayout } from "@/components/layout/portal-sidebar";
import {
  LayoutDashboard,
  Award,
  FileText,
  GraduationCap,
  FileCheck,
  User,
  Armchair,
  CalendarCheck2,
  CalendarDays,
  Bell,
  Calendar,
  FileBadge2,
  Trophy,
  Images,
  Building2,
} from "lucide-react";
import { useT } from "@/i18n/locale-provider";

export function StudentLayout({ children }: { children: React.ReactNode }) {
  const t = useT();

  const navItems = [
    { href: "/student", label: t("studentNav.dashboard"), icon: LayoutDashboard, group: t("studentNav.groupPortal") },
    { href: "/student/profile", label: t("studentNav.myProfile"), icon: User, group: t("studentNav.groupPortal") },
    { href: "/student/notices", label: "સૂચનાઓ / Notices", icon: Bell, group: t("studentNav.groupPortal") },
    { href: "/student/requests", label: "માર્કશીટ & વિનંતીઓ / Requests", icon: FileBadge2, group: t("studentNav.groupPortal") },
    { href: "/student/holidays", label: "રજા કેલેન્ડર / Holidays", icon: Calendar, group: t("studentNav.groupPortal") },
    { href: "/student/activities", label: "પ્રવૃત્તિઓ / Activities", icon: Trophy, group: t("studentNav.groupPortal") },
    { href: "/student/gallery", label: "શાળા ગેલેરી / Gallery", icon: Images, group: t("studentNav.groupPortal") },
    { href: "/student/school", label: "વિષયો & શાળા / School", icon: Building2, group: t("studentNav.groupAcademics") },
    { href: "/student/attendance", label: "મારી હાજરી / Attendance", icon: CalendarCheck2, group: t("studentNav.groupAcademics") },
    { href: "/student/timetable", label: "ટાઈમટેબલ / Timetable", icon: CalendarDays, group: t("studentNav.groupAcademics") },
    { href: "/student/results", label: t("studentNav.myResults"), icon: Award, group: t("studentNav.groupAcademics") },
    { href: "/student/exam-seat-numbers", label: t("examSeats.myTitle"), icon: Armchair, group: t("studentNav.groupAcademics") },
    { href: "/student/board", label: t("studentNav.boardRecords"), icon: GraduationCap, group: t("studentNav.groupAcademics") },
    { href: "/student/scholarship", label: t("studentNav.scholarshipStatus"), icon: FileCheck, group: t("studentNav.groupScholarship") },
    { href: "/student/documents", label: t("studentNav.documents"), icon: FileText, group: t("studentNav.groupScholarship") },
  ];

  return (
    <PortalLayout profileHref="/student/profile" shellClassName="student-portal-shell">
      <PortalSidebar
        title={t("studentNav.title")}
        subtitle={t("studentNav.subtitle")}
        theme="student"
        navItems={navItems}
        homeHref="/student"
        roleIcon={GraduationCap}
      />
      <main className="shell-main">
        <div className="student-portal-pages mx-auto max-w-[1240px] px-4 pb-10 pt-[4.75rem] sm:px-6 lg:px-8">
          {children}
        </div>
      </main>
    </PortalLayout>
  );
}
