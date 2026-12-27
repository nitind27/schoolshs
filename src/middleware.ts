import { NextRequest, NextResponse } from "next/server";
import { parseSessionToken } from "@/lib/session-token";
import { corsHeaders, extractBearerToken } from "@/lib/mobile-api";
import { getRoleHome, type UserRole } from "@/lib/roles";

const PUBLIC_PATHS = [
  "/login",
  "/privacy",
  "/contact",
  "/api/auth/login",
  "/api/auth/mobile/login",
  "/api/auth/captcha",
  "/api/auth/school-branding",
  "/api/auth/verify-email",
  "/api/auth/verify-otp",
  "/api/auth/resend-verification",
  "/api/auth/student-first-login",
  "/verify-email",
  "/verify/result",
  "/api/verify/result",
  "/staff-result",
  "/student-result",
  "/api/results/release-link/public",
  "/api/auth/logout",
  "/api/health",
  "/api/contact-support",
  "/api/automation/sms/webhook",
  "/api/automation/sms/relay",
  "/m/sms-bridge",
  "/m/forwarder-setup",
  "/m/id-cards",
  "/m/id",
  "/m/exam-id",
  "/api/id-cards/share",
  "/api/id-cards/public",
  "/api/exam-id-cards/public",
  "/letterhead/view",
  "/api/letterhead/share",
  "/student-edit",
  "/api/student-edit-link",
  "/logo",
  "/pwa",
  "/manifest.webmanifest",
  "/sw.js",
  "/offline",
];

const ROLE_ROUTES: Record<string, UserRole[]> = {
  "/admin": ["super_admin"],
  "/api/admin": ["super_admin"],
  "/auto-apply": ["school_admin", "clerk"],
  "/api/automation": ["school_admin", "clerk"],
  // Teacher UI is teacher-only — school_admin must not open /teacher/* (help/chat isolation).
  // /api/teacher stays shared where admin tools (e.g. attendance export) need it.
  "/teacher": ["teacher"],
  "/api/teacher": ["teacher", "school_admin"],
  "/clerk": ["clerk"],
  "/api/clerk": ["clerk", "school_admin"],
  "/ca": ["ca"],
  "/api/ca": ["ca", "school_admin"],
  "/student": ["student"],
  "/api/student-portal": ["student"],
  "/accounting": ["school_admin", "clerk", "ca"],
  "/api/accounting": ["school_admin", "clerk", "ca"],
  "/admissions": ["school_admin", "clerk"],
  "/api/admissions": ["school_admin", "clerk"],
  "/results": ["school_admin", "teacher", "clerk"],
  "/api/results": ["school_admin", "teacher", "clerk"],
  "/api/results/print": ["school_admin", "teacher", "student", "clerk"],
  "/student/results/print": ["student"],
  "/help-desk": ["school_admin", "clerk"],
  "/exam-id-cards": ["school_admin", "clerk"],
  "/api/exam-id-cards": ["school_admin", "clerk"],
  "/gallery": ["school_admin", "clerk", "teacher"],
  "/api/gallery": ["school_admin", "clerk", "teacher"],
};

/** Exact segment match — avoids `/api/help` wrongly matching `/api/holidays`. */
function pathMatches(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(prefix + "/");
}

function getRouteRoles(pathname: string): UserRole[] | null {
  for (const [prefix, roles] of Object.entries(ROLE_ROUTES)) {
    if (!pathMatches(pathname, prefix)) continue;
    if (roles.includes("school_admin") && !roles.includes("supervisor")) {
      return [...roles, "supervisor"];
    }
    return roles;
  }
  return null;
}

/** Holiday calendar APIs + pages — read access for school staff and students. */
function isHolidayRoute(pathname: string): boolean {
  return (
    pathMatches(pathname, "/staff/holidays") ||
    pathMatches(pathname, "/teacher/holidays") ||
    pathMatches(pathname, "/student/holidays") ||
    pathMatches(pathname, "/api/holidays") ||
    pathMatches(pathname, "/api/teacher/holidays") ||
    pathMatches(pathname, "/api/staff/holidays") ||
    pathMatches(pathname, "/api/student-portal/holidays")
  );
}

/** Staff passport photo upload/remove — self-service on /profile (API enforces ownership). */
function isStaffSelfPhotoApi(pathname: string): boolean {
  return /^\/api\/staff\/[^/]+\/photo\/?$/.test(pathname);
}

function isSchoolAdminRoute(pathname: string): boolean {
  if (pathMatches(pathname, "/admin") || pathMatches(pathname, "/api/admin"))
    return false;
  if (pathMatches(pathname, "/teacher") || pathMatches(pathname, "/api/teacher"))
    return false;
  if (pathMatches(pathname, "/clerk") || pathMatches(pathname, "/api/clerk"))
    return false;
  if (pathMatches(pathname, "/ca") || pathMatches(pathname, "/api/ca"))
    return false;
  if (
    pathMatches(pathname, "/student") ||
    pathMatches(pathname, "/api/student-portal")
  )
    return false;
  if (pathMatches(pathname, "/login") || pathMatches(pathname, "/m/"))
    return false;
  if (pathMatches(pathname, "/api/auth")) return false;
  if (pathMatches(pathname, "/api/automation/sms")) return false;
  if (pathMatches(pathname, "/api/health")) return false;
  // Must use pathMatches — `startsWith("/api/help")` wrongly matches `/api/holidays`
  if (pathMatches(pathname, "/api/help")) return false;
  if (pathMatches(pathname, "/api/notifications")) return false;
  if (pathMatches(pathname, "/api/voice")) return false;
  return pathname.startsWith("/api/") || !pathname.startsWith("/_next");
}

function resolveSessionToken(request: NextRequest): string | null {
  const cookieToken = request.cookies.get("shs_session")?.value;
  if (cookieToken) return cookieToken;
  return extractBearerToken(request.headers.get("authorization"));
}

function safeNextPath(raw: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed === "/" ||
    trimmed.startsWith("/login")
  ) {
    return null;
  }
  return trimmed;
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const origin = request.headers.get("origin");

  if (request.method === "OPTIONS" && pathname.startsWith("/api/")) {
    return new NextResponse(null, {
      status: 204,
      headers: corsHeaders(origin),
    });
  }

  const token = resolveSessionToken(request);
  const session = token ? await parseSessionToken(token) : null;

  if (
    PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(p + "/"))
  ) {
    if (session && pathname === "/login") {
      const nextTarget = safeNextPath(request.nextUrl.searchParams.get("next"));
      return NextResponse.redirect(
        new URL(nextTarget || getRoleHome(session.role), request.url),
      );
    }
    return NextResponse.next();
  }

  if (
    process.env.NODE_ENV !== "production" &&
    pathname.startsWith("/api/seed/")
  ) {
    return NextResponse.next();
  }

  if (
    process.env.NODE_ENV !== "production" &&
    pathname.startsWith("/api/dev/")
  ) {
    return NextResponse.next();
  }

  if (pathname === "/" && !session) {
    return NextResponse.next();
  }

  if (pathname === "/" && session) {
    return NextResponse.redirect(
      new URL(getRoleHome(session.role), request.url),
    );
  }

  if (!token || !session) {
    if (pathname.startsWith("/api/")) {
      const res = NextResponse.json(
        { error: "Login required" },
        { status: 401 },
      );
      for (const [key, value] of Object.entries(corsHeaders(origin))) {
        res.headers.set(key, value);
      }
      return res;
    }
    const login = new URL("/login", request.url);
    login.searchParams.set("next", `${pathname}${request.nextUrl.search}`);
    if (pathname === "/ca" || pathname.startsWith("/ca/")) {
      login.searchParams.set("portal", "ca");
    }
    return NextResponse.redirect(login);
  }

  const routeRoles = getRouteRoles(pathname);
  // Holiday calendar is shared read-access — bypass narrow role route tables
  // (e.g. /api/teacher/* is teacher-only, but /api/teacher/holidays must work for staff apps).
  if (
    isHolidayRoute(pathname) &&
    ["school_admin", "supervisor", "teacher", "clerk", "student"].includes(session.role)
  ) {
    return NextResponse.next();
  }

  if (routeRoles && !routeRoles.includes(session.role)) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Access denied" }, { status: 403 });
    }
    return NextResponse.redirect(
      new URL(getRoleHome(session.role), request.url),
    );
  }

  if (
    session.role === "super_admin" &&
    isSchoolAdminRoute(pathname) &&
    !pathname.startsWith("/api/uploads")
  ) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json(
        { error: "School access required" },
        { status: 403 },
      );
    }
    return NextResponse.redirect(new URL("/admin", request.url));
  }

  if (
    pathname === "/api/school/theme" &&
    request.method === "GET" &&
    session.schoolId
  ) {
    return NextResponse.next();
  }

  if (session.role === "student" && isSchoolAdminRoute(pathname)) {
    // Students may view holidays, notices/notifications, and change their own password
    if (
      isHolidayRoute(pathname) ||
      pathMatches(pathname, "/api/notices") ||
      pathMatches(pathname, "/api/notifications") ||
      pathname === "/api/account/password"
    ) {
      return NextResponse.next();
    }
    // Own document files and same-school gallery media — schoolId/ownership enforced in /api/uploads
    if (
      pathname.startsWith("/api/uploads/students/") ||
      pathname.startsWith("/api/uploads/gallery/")
    ) {
      return NextResponse.next();
    }
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Access denied" }, { status: 403 });
    }
    return NextResponse.redirect(new URL("/student", request.url));
  }

  if (
    session.role === "teacher" &&
    (pathname === "/attendance" || pathname.startsWith("/attendance/")) &&
    pathname !== "/attendance/shortfall"
  ) {
    const url = new URL("/teacher/attendance", request.url);
    url.search = request.nextUrl.search;
    return NextResponse.redirect(url);
  }

  // Chat attachments — staff in same school may view/download (room check in API route)
  if (
    pathname.startsWith("/api/uploads/chat/") &&
    session.schoolId &&
    ["school_admin", "supervisor", "teacher", "clerk", "ca"].includes(session.role)
  ) {
    return NextResponse.next();
  }

  // Student / staff / gallery photos — school staff (ownership checked in /api/uploads)
  if (
    (pathname.startsWith("/api/uploads/students/") ||
      pathname.startsWith("/api/uploads/staff/") ||
      pathname.startsWith("/api/uploads/gallery/") ||
      pathname.startsWith("/api/uploads/schools/")) &&
    session.schoolId &&
    ["school_admin", "supervisor", "teacher", "clerk", "ca"].includes(session.role)
  ) {
    return NextResponse.next();
  }

  if (
    ["teacher", "clerk", "ca"].includes(session.role) &&
    isSchoolAdminRoute(pathname)
  ) {
    const clerkRoutes = [
      "/dashboard",
      "/students",
      "/api/students",
      "/admissions",
      "/api/admissions",
      "/accounting",
      "/api/accounting",
      "/import",
      "/api/students/bulk-import",
      "/bulk-submit",
      "/api/students/bulk-submit",
      "/export",
      "/api/students/export",
      "/api/reports/export",
      "/api/stats",
      "/api/stats/export",
      "/categories",
      "/certificates",
      "/api/certificates",
      "/api/general-register",
      "/api/board-records",
      "/students/board-records",
      "/attendance",
      "/api/attendance",
      "/attendance/reports",
      "/api/attendance/reports",
      "/activity",
      "/api/activity",
      "/staff",
      "/api/staff",
      "/staff/attendance",
      "/staff/payroll",
      "/staff/holidays",
      "/activities",
      "/events",
      "/event",
      "/gallery",
      "/api/staff-hr",
      "/api/holidays",
      "/api/activities",
      "/api/events",
      "/api/gallery",
      "/api/uploads/gallery",
      "/chat",
      "/api/chat",
      "/api/uploads/chat",
      "/help-desk",
      "/api/help",
      "/api/uploads/students",
      "/api/uploads/staff",
      "/api/notifications",
      "/api/birthdays",
      "/api/help",
      "/id-cards",
      "/api/id-cards",
      "/exam-id-cards",
      "/api/exam-id-cards",
      "/classes",
      "/api/classes",
      "/subjects",
      "/api/subjects",
      "/exams",
      "/api/exams",
      "/exam-seat-numbers",
      "/api/exam-seat-numbers",
      "/timetable",
      "/api/timetable",
      "/results",
      "/api/results",
      "/auto-apply",
      "/api/automation",
      "/api/clerk",
      "/api/school",
      "/profile",
      "/api/account",
      "/letterhead",
      "/notices",
      "/api/notices",
    ];
    const allowed =
      (session.role === "teacher" &&
        (pathname.startsWith("/results") ||
          pathname.startsWith("/api/results") ||
          pathname.startsWith("/classes") ||
          pathname.startsWith("/api/classes") ||
          pathname.startsWith("/students/board-records") ||
          pathname.startsWith("/students/edit-links") ||
          pathname.startsWith("/api/students/edit-links") ||
          pathname.startsWith("/students/login-slips") ||
          pathname.startsWith("/api/students/login-slips") ||
          pathname.startsWith("/api/board-records") ||
          pathname.startsWith("/api/teacher") ||
          pathname.startsWith("/teacher") ||
          pathname.startsWith("/api/roll-numbers") ||
          pathname.startsWith("/api/exam-seat-numbers") ||
          pathname.startsWith("/api/exams") ||
          pathname.startsWith("/api/attendance") ||
          pathname.startsWith("/attendance/shortfall") ||
          pathname.startsWith("/api/timetable") ||
          pathname.startsWith("/timetable") ||
          pathname.startsWith("/certificates/class-register") ||
          pathname.startsWith("/api/certificates") ||
          pathname.startsWith("/chat") ||
          pathname.startsWith("/api/chat") ||
          pathname.startsWith("/api/uploads/chat") ||
          pathname.startsWith("/notices") ||
          pathname.startsWith("/api/notices") ||
          pathname.startsWith("/api/notifications") ||
          pathname.startsWith("/api/birthdays") ||
          pathname.startsWith("/api/help") ||
          pathname.startsWith("/staff/holidays") ||
          pathname.startsWith("/teacher/holidays") ||
          pathname.startsWith("/teacher/activities") ||
          pathname.startsWith("/teacher/gallery") ||
          pathname.startsWith("/gallery") ||
          pathname.startsWith("/api/gallery") ||
          pathname.startsWith("/api/activities") ||
          pathname.startsWith("/api/holidays") ||
          pathname.startsWith("/api/staff/holidays") ||
          pathname.startsWith("/api/teacher/holidays") ||
          pathname.startsWith("/profile") ||
          pathname.startsWith("/api/account") ||
          isStaffSelfPhotoApi(pathname))) ||
      (session.role === "clerk" &&
        (clerkRoutes.some(
          (r) => pathname === r || pathname.startsWith(r + "/"),
        ) ||
          pathname.startsWith("/activities") ||
          pathname.startsWith("/gallery") ||
          pathname.startsWith("/api/activities") ||
          pathname.startsWith("/api/gallery"))) ||
      (session.role === "ca" &&
        (pathname.startsWith("/accounting") ||
          pathname.startsWith("/api/accounting") ||
          pathname.startsWith("/ca") ||
          pathname.startsWith("/api/ca") ||
          pathname.startsWith("/api/notifications") ||
          pathname.startsWith("/api/birthdays") ||
          pathname.startsWith("/api/help") ||
          pathname.startsWith("/profile") ||
          pathname.startsWith("/api/account") ||
          isStaffSelfPhotoApi(pathname)));

    if (!allowed) {
      if (pathname.startsWith("/api/")) {
        return NextResponse.json({ error: "Access denied" }, { status: 403 });
      }
      return NextResponse.redirect(
        new URL(getRoleHome(session.role), request.url),
      );
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icon.png|apple-icon.png|apple-touch-icon.png|manifest.webmanifest|sw.js|pwa/|logo/|shs/|video/|banner/).*)",
  ],
};
