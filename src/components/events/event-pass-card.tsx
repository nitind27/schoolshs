"use client";

import { useMemo, useState } from "react";
import { studentListName } from "@/lib/student-names";
import {
  CalendarDays,
  MapPin,
  Clock,
  Scissors,
  User,
  GraduationCap,
  ScanBarcode,
  IdCard,
} from "lucide-react";
import "./event-pass.css";

export type EventPassSchoolBrand = {
  id: string;
  code: string;
  name: string;
  nameGu?: string | null;
  trustGu?: string | null;
  sectionGu?: string | null;
  address?: string | null;
  phone?: string | null;
  udiseCode?: string | null;
  tagline?: string | null;
  logoPath?: string | null;
  signaturePath?: string | null;
};

export type EventPassEventMeta = {
  id: string;
  name: string;
  nameGu?: string | null;
  eventDate: string;
  eventTime?: string | null;
  venue?: string | null;
  defaultPersonsAllowed: number;
  passPerPage: number;
  theme: string;
  academicYear?: string;
};

export type EventPassRecord = {
  id: string;
  passNumber: string;
  personsAllowed: number;
  issuedDate: string;
  classNameSnapshot?: string | null;
  studentNameSnapshot: string;
  grNumberSnapshot?: string | null;
  rollNumberSnapshot?: string | null;
  classId?: string | null;
  schoolClass?: {
    id: string;
    name: string;
    standard: string;
    section: string;
  } | null;
  student: {
    id: string;
    firstName: string;
    middleName?: string | null;
    surname: string;
    firstNameGu?: string | null;
    middleNameGu?: string | null;
    surnameGu?: string | null;
    fatherName?: string | null;
    fatherNameGu?: string | null;
    grNumber?: string | null;
    rollNumber?: string | null;
    standard?: string | null;
    section?: string | null;
    schoolClass?: {
      id: string;
      name: string;
      standard: string;
      section: string;
    } | null;
  };
};

export type EventPassLabels = {
  entryPass: string;
  studentNameLabel: string;
  fatherNameLabel?: string;
  grNo: string;
  rollNo: string;
  className: string;
  passNo?: string;
  academicYear?: string;
  schoolCode?: string;
  oneStudentWith: string;
  studentUnit: string;
  parentsUnit: string;
  totalLabel: string;
  personUnit: string;
  principal?: string;
  validNote: string;
};

export function formatEventDateDisplay(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || "").trim());
  if (!m) return iso;
  return `${m[3]}-${m[2]}-${m[1]}`;
}

export function formatGujaratiClassLabel(raw?: string | null): string {
  const s = String(raw || "").trim();
  if (!s) return "—";
  if (/^ધો/.test(s)) return s;
  const cleaned = s.replace(/^(class|std\.?|standard)\s+/i, "").trim();
  if (/^balvatika$/i.test(cleaned)) return "બાલવાટિકા";
  if (/^\d/.test(cleaned)) return `ધો. ${cleaned}`;
  return cleaned;
}

const PASS_LOGO_URL = "/logo/school-logo-clear.png";

function uploadUrl(path?: string | null): string {
  if (!path) return PASS_LOGO_URL;
  const normalized = path.replace(/^uploads\//, "");
  if (
    normalized.endsWith("school-logo.png") ||
    normalized.endsWith("school-logo-clear.png")
  ) {
    return PASS_LOGO_URL;
  }
  if (path.startsWith("http") || path.startsWith("/")) return path;
  return `/api/uploads/${normalized}`;
}

function chunkPasses<T>(items: T[], size: number): T[][] {
  const pages: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    pages.push(items.slice(i, i + size));
  }
  return pages;
}

function SchoolCrestImg({
  logoPath,
  schoolName,
  className = "ep-wp__logo",
}: {
  logoPath?: string | null;
  schoolName: string;
  className?: string;
}) {
  const primarySrc = uploadUrl(logoPath);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const src = failedSrc === primarySrc ? PASS_LOGO_URL : primarySrc;

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={schoolName}
      className={className}
      onError={() => {
        if (src !== PASS_LOGO_URL) setFailedSrc(primarySrc);
      }}
    />
  );
}

function LaurelSprig({ side }: { side: "left" | "right" }) {
  return (
    <svg
      viewBox="0 0 48 78"
      className={`ep-wp__laurel ep-wp__laurel--${side}`}
      aria-hidden
    >
      <path
        d="M32 76 C16 62, 10 42, 20 6"
        fill="none"
        stroke="#b8860b"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <ellipse cx="16" cy="10" rx="10" ry="3.4" transform="rotate(-58 16 10)" fill="#d4a02a" />
      <ellipse cx="30" cy="14" rx="9.2" ry="3.1" transform="rotate(48 30 14)" fill="#f0c85a" />
      <ellipse cx="11" cy="22" rx="10.2" ry="3.5" transform="rotate(-40 11 22)" fill="#c4921a" />
      <ellipse cx="29" cy="26" rx="9.4" ry="3.2" transform="rotate(38 29 26)" fill="#e8b93a" />
      <ellipse cx="9" cy="34" rx="10.4" ry="3.5" transform="rotate(-22 9 34)" fill="#d4a02a" />
      <ellipse cx="29" cy="38" rx="9.6" ry="3.2" transform="rotate(28 29 38)" fill="#f0c85a" />
      <ellipse cx="11" cy="46" rx="10" ry="3.4" transform="rotate(-8 11 46)" fill="#c4921a" />
      <ellipse cx="30" cy="50" rx="9.2" ry="3.1" transform="rotate(20 30 50)" fill="#e8b93a" />
      <ellipse cx="15" cy="58" rx="9.4" ry="3.2" transform="rotate(6 15 58)" fill="#d4a02a" />
      <ellipse cx="30" cy="62" rx="8.4" ry="2.8" transform="rotate(28 30 62)" fill="#e0b03a" />
      <ellipse cx="20" cy="70" rx="8" ry="2.7" transform="rotate(16 20 70)" fill="#c4921a" />
    </svg>
  );
}

function PeopleMark() {
  return (
    <svg className="ep-wp__ico-users" viewBox="0 0 24 24" aria-hidden>
      <circle cx="8.2" cy="8" r="3.15" fill="currentColor" />
      <circle cx="15.6" cy="8.5" r="2.55" fill="currentColor" />
      <path
        d="M2.4 19.4c0-3.15 2.55-5.15 5.8-5.15s5.8 2 5.8 5.15v.7H2.4v-.7z"
        fill="currentColor"
      />
      <path
        d="M13.7 14.7c2.35.35 4.15 1.9 4.15 4.35v1.05h-3.55v-.85c0-1.7-.2-3.15-.6-4.55z"
        fill="currentColor"
      />
    </svg>
  );
}

function PartySparkles() {
  return (
    <svg className="ep-wp__sparkles" viewBox="0 0 1000 680" preserveAspectRatio="none" aria-hidden>
      <circle cx="78" cy="70" r="4.2" fill="#ffe7a3" opacity="0.95" />
      <circle cx="156" cy="42" r="2.8" fill="#ffd0ea" opacity="0.95" />
      <circle cx="902" cy="54" r="3.4" fill="#ffe7a3" opacity="0.95" />
      <circle cx="952" cy="112" r="2.4" fill="#fff4cf" opacity="0.9" />
      <circle cx="58" cy="248" r="3.2" fill="#f6c84a" opacity="0.9" />
      <circle cx="942" cy="262" r="3" fill="#e38ab8" opacity="0.85" />
      <circle cx="22" cy="500" r="2.6" fill="#f0c85a" opacity="0.8" />
      <circle cx="982" cy="500" r="2.6" fill="#e8a0c4" opacity="0.8" />
      <path d="M112 86 l4.2 9.4 9.4 4.2 -9.4 4.2 -4.2 9.4 -4.2 -9.4 -9.4 -4.2 9.4 -4.2 z" fill="#ffe7a3" opacity="0.95" />
      <path d="M862 78 l3.4 7.6 7.6 3.4 -7.6 3.4 -3.4 7.6 -3.4 -7.6 -7.6 -3.4 7.6 -3.4 z" fill="#ffd7a8" opacity="0.92" />
      <path d="M78 300 l2.8 6.4 6.4 2.8 -6.4 2.8 -2.8 6.4 -2.8 -6.4 -6.4 -2.8 6.4 -2.8 z" fill="#e8b43a" opacity="0.8" />
      <path d="M922 304 l2.8 6.4 6.4 2.8 -6.4 2.8 -2.8 6.4 -2.8 -6.4 -6.4 -2.8 6.4 -2.8 z" fill="#f0c85a" opacity="0.8" />
    </svg>
  );
}

function DiscoBackdrop({ safeId }: { safeId: string }) {
  const tiles = `discoTiles-${safeId}`;
  const glow = `discoGlow-${safeId}`;
  const ball = `discoBall-${safeId}`;
  const beam = `discoBeam-${safeId}`;

  return (
    <svg
      className="ep-wp__disco"
      viewBox="0 0 1000 680"
      preserveAspectRatio="none"
      aria-hidden
    >
      <defs>
        <pattern id={tiles} width="36" height="36" patternUnits="userSpaceOnUse">
          <rect x="2" y="2" width="14" height="14" rx="2.2" fill="#f3d48a" opacity="0.34" />
          <rect x="20" y="2" width="14" height="14" rx="2.2" fill="#e7b7d4" opacity="0.28" />
          <rect x="2" y="20" width="14" height="14" rx="2.2" fill="#f6e2b4" opacity="0.26" />
          <rect x="20" y="20" width="14" height="14" rx="2.2" fill="#f0c86a" opacity="0.3" />
        </pattern>
        <radialGradient id={glow} cx="50%" cy="42%" r="58%">
          <stop offset="0%" stopColor="#fff4d2" stopOpacity="0.95" />
          <stop offset="46%" stopColor="#f8e7f2" stopOpacity="0.42" />
          <stop offset="100%" stopColor="#fff8f1" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={ball} cx="38%" cy="32%" r="68%">
          <stop offset="0%" stopColor="#fffdf6" />
          <stop offset="42%" stopColor="#f3d27a" />
          <stop offset="100%" stopColor="#c9a24a" />
        </radialGradient>
        <linearGradient id={beam} x1="50%" y1="0%" x2="50%" y2="100%">
          <stop offset="0%" stopColor="#f6d27a" stopOpacity="0.72" />
          <stop offset="100%" stopColor="#f6d27a" stopOpacity="0" />
        </linearGradient>
      </defs>

      <rect x="0" y="150" width="1000" height="530" fill={`url(#${tiles})`} opacity="0.72" />
      <rect x="0" y="140" width="1000" height="540" fill={`url(#${glow})`} />

      <path d="M500 168 L430 620 L470 620 Z" fill={`url(#${beam})`} />
      <path d="M500 168 L560 620 L530 620 Z" fill={`url(#${beam})`} />
      <path d="M500 168 L300 620 L360 620 Z" fill={`url(#${beam})`} opacity="0.7" />
      <path d="M500 168 L700 620 L640 620 Z" fill={`url(#${beam})`} opacity="0.7" />
      <path d="M500 168 L160 560 L210 590 Z" fill={`url(#${beam})`} opacity="0.45" />
      <path d="M500 168 L840 560 L790 590 Z" fill={`url(#${beam})`} opacity="0.45" />

      <g transform="translate(500 368)" opacity="0.52">
        <circle r="118" fill={`url(#${ball})`} />
        <circle r="118" fill="none" stroke="#b8892e" strokeWidth="2.4" />
        <ellipse rx="118" ry="34" fill="none" stroke="#fff8e4" strokeWidth="1.6" />
        <ellipse rx="118" ry="70" fill="none" stroke="#fff8e4" strokeWidth="1.3" />
        <ellipse rx="34" ry="118" fill="none" stroke="#fff8e4" strokeWidth="1.6" />
        <ellipse rx="70" ry="118" fill="none" stroke="#fff8e4" strokeWidth="1.3" />
        <path d="M-118 0 H118 M0 -118 V118" stroke="#fff6dc" strokeWidth="1.4" />
        <path d="M-82 -82 L82 82 M82 -82 L-82 82" stroke="#fff6dc" strokeWidth="1.2" />
      </g>
    </svg>
  );
}

export function EventPassCard({
  pass,
  event,
  school,
  density,
  labels,
  variant = "sheet",
}: {
  pass: EventPassRecord;
  event: EventPassEventMeta;
  school: EventPassSchoolBrand;
  density: 4 | 6 | 8;
  labels: EventPassLabels;
  variant?: "sheet" | "hero";
}) {
  const studentName =
    studentListName(pass.student) || pass.studentNameSnapshot || "—";
  const grNo = pass.student.grNumber || pass.grNumberSnapshot || "—";
  const rollNo = pass.student.rollNumber || pass.rollNumberSnapshot || "—";
  const rawClassLabel =
    pass.student.schoolClass?.name ||
    pass.schoolClass?.name ||
    pass.classNameSnapshot ||
    (pass.student.standard
      ? `${pass.student.standard}${pass.student.section ? `-${pass.student.section}` : ""}`
      : "");
  const classLabel = formatGujaratiClassLabel(rawClassLabel);

  const schoolDisplayName = school.nameGu || school.name;
  const schoolSub = school.sectionGu?.trim() || school.address?.trim() || "";
  const eventDisplayName = event.nameGu?.trim() || event.name;

  const parentsCount = Math.max(0, Number(pass.personsAllowed ?? 3));
  const totalCount = 1 + parentsCount;

  const safeId = `${pass.id.replace(/[^a-zA-Z0-9_-]/g, "")}-${variant}`;

  return (
    <article
      className={`ep-wp ep-wp--d${density}${variant === "hero" ? " ep-wp--hero" : ""}`}
      data-theme-variant={event.theme || "royal"}
    >
      <DiscoBackdrop safeId={safeId} />
      <PartySparkles />

      <header className="ep-wp__hdr">
        <svg
          className="ep-wp__hdr-svg"
          viewBox="0 0 1000 345"
          preserveAspectRatio="none"
          aria-hidden
        >
          <defs>
            <linearGradient id={`hdrNavy-${safeId}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="var(--ep-navy-1)" />
              <stop offset="55%" stopColor="var(--ep-navy-2)" />
              <stop offset="100%" stopColor="var(--ep-navy-3)" />
            </linearGradient>
            <linearGradient id={`hdrGold-${safeId}`} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#c48916" />
              <stop offset="28%" stopColor="#f6de86" />
              <stop offset="62%" stopColor="#d9a12a" />
              <stop offset="100%" stopColor="#f8e7a0" />
            </linearGradient>
          </defs>
          <path
            d="M0 0 H1000 V345 H0 Z"
            fill={`url(#hdrNavy-${safeId})`}
          />
          <path
            d="M-4 176 C 38 188, 74 212, 124 250"
            fill="none"
            stroke={`url(#hdrGold-${safeId})`}
            strokeWidth="11"
            strokeLinecap="round"
          />
          <path
            d="M-4 204 C 34 216, 68 236, 116 270"
            fill="none"
            stroke={`url(#hdrGold-${safeId})`}
            strokeWidth="6.5"
            strokeLinecap="round"
            opacity="0.9"
          />
          <path
            d="M1004 198 C 940 208, 886 228, 836 258"
            fill="none"
            stroke={`url(#hdrGold-${safeId})`}
            strokeWidth="18"
            strokeLinecap="round"
          />
          <path
            d="M1004 230 C 938 242, 882 262, 828 292"
            fill="none"
            stroke={`url(#hdrGold-${safeId})`}
            strokeWidth="12"
            strokeLinecap="round"
          />
          <path
            d="M0 274 C 118 266, 196 256, 268 246 C 340 236, 404 226, 478 230 C 568 236, 668 246, 764 262 C 848 276, 922 310, 1000 342 L 1000 345 L 0 345 Z"
            fill="var(--ep-paper)"
          />
          <path
            d="M0 274 C 118 266, 196 256, 268 246 C 340 236, 404 226, 478 230 C 568 236, 668 246, 764 262 C 848 276, 922 310, 1000 342"
            fill="none"
            stroke={`url(#hdrGold-${safeId})`}
            strokeWidth="9"
          />
          <path
            d="M-8 286 C 70 274, 140 286, 220 276"
            fill="none"
            stroke="#ead9a6"
            strokeWidth="1.5"
            opacity="0.85"
          />
          <path
            d="M-8 298 C 78 286, 150 298, 236 288"
            fill="none"
            stroke="#f3e7c4"
            strokeWidth="1.2"
            opacity="0.8"
          />
        </svg>

        <div className="ep-wp__hdr-inner">
          <div className="ep-wp__crest">
            <SchoolCrestImg
              logoPath={school.logoPath}
              schoolName={schoolDisplayName}
              className="ep-wp__logo"
            />
          </div>

          <div className="ep-wp__hdr-sep" aria-hidden />

          <div className="ep-wp__school">
            {school.trustGu ? (
              <p className="ep-wp__trust">{school.trustGu}</p>
            ) : null}
            <h3 className="ep-wp__school-name">{schoolDisplayName}</h3>
            {schoolSub ? (
              <p className="ep-wp__school-sub">{schoolSub}</p>
            ) : null}
          </div>

          <div className="ep-wp__passno-wrap">
            <svg className="ep-wp__passno-svg" viewBox="0 0 188 58" aria-hidden>
              <defs>
                <linearGradient id={`passGold-${safeId}`} x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#fff4b0" />
                  <stop offset="48%" stopColor="#f6c84a" />
                  <stop offset="100%" stopColor="#e09a18" />
                </linearGradient>
              </defs>
              <path
                d="M46 3 H174 Q184 3 184 13 V45 Q184 55 174 55 H46 L6 29 Z"
                fill={`url(#passGold-${safeId})`}
                stroke="#8a5a08"
                strokeWidth="1.8"
              />
              <path
                d="M50 8 H170 Q178 8 178 15 V43 Q178 50 170 50 H50 L16 29 Z"
                fill="none"
                stroke="#fff6d2"
                strokeWidth="1.2"
              />
              <circle cx="34" cy="29" r="4.2" fill="#4a1248" stroke="#8a5a08" strokeWidth="1.1" />
            </svg>
            <span className="ep-wp__passno">{pass.passNumber}</span>
          </div>
        </div>
      </header>

      <div className="ep-wp__event-zone">
        <div className="ep-wp__event-row">
          <LaurelSprig side="left" />
          <div className="ep-wp__event-pill">
            <svg className="ep-wp__event-shape" viewBox="0 0 420 64" preserveAspectRatio="none" aria-hidden>
              <defs>
                <linearGradient id={`eventGold-${safeId}`} x1="0%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor="#fff4c8" />
                  <stop offset="55%" stopColor="#f6d36a" />
                  <stop offset="100%" stopColor="#e8b43a" />
                </linearGradient>
              </defs>
              <path
                d="M46 6 H374 Q390 6 398 16 L414 32 L398 48 Q390 58 374 58 H46 Q30 58 22 48 L6 32 L22 16 Q30 6 46 6 Z"
                fill={`url(#eventGold-${safeId})`}
                stroke="#c4921a"
                strokeWidth="2.6"
              />
              <path
                d="M50 12 H370 Q384 12 390 20 L402 32 L390 44 Q384 52 370 52 H50 Q36 52 30 44 L18 32 L30 20 Q36 12 50 12 Z"
                fill="none"
                stroke="#e8c56a"
                strokeWidth="1.4"
              />
            </svg>
            <h4 className="ep-wp__event-name">{eventDisplayName}</h4>
          </div>
          <LaurelSprig side="right" />
        </div>

        <div className="ep-wp__date-bar">
          <span className="ep-wp__date-rule" aria-hidden />
          <div className="ep-wp__date-pill">
            <span className="ep-wp__meta-item">
              <CalendarDays className="ep-wp__ico-meta" />
              {formatEventDateDisplay(event.eventDate)}
            </span>
            {event.eventTime ? (
              <span className="ep-wp__meta-item">
                <Clock className="ep-wp__ico-meta" />
                {event.eventTime}
              </span>
            ) : null}
            {event.venue ? (
              <span className="ep-wp__meta-item ep-wp__meta-item--venue">
                <MapPin className="ep-wp__ico-meta" />
                {event.venue}
              </span>
            ) : null}
          </div>
          <span className="ep-wp__date-rule" aria-hidden />
        </div>
      </div>

      <div className="ep-wp__body">
        <div className="ep-wp__student-box">
          <div className="ep-wp__name-sec">
            <div className="ep-wp__lbl-row">
              <span className="ep-wp__lbl-icon" aria-hidden>
                <User className="ep-wp__ico-badge" />
              </span>
              <span className="ep-wp__lbl">{labels.studentNameLabel}</span>
            </div>
            <div className="ep-wp__name-pill">
              <span className="ep-wp__student-name">{studentName}</span>
            </div>
          </div>

          <div className="ep-wp__specs">
            <div className="ep-wp__spec">
              <div className="ep-wp__spec-lbl">
                <GraduationCap className="ep-wp__ico-spec" />
                <span>{labels.className}</span>
              </div>
              <strong>{classLabel}</strong>
            </div>
            <div className="ep-wp__spec-sep" aria-hidden />
            <div className="ep-wp__spec">
              <div className="ep-wp__spec-lbl">
                <ScanBarcode className="ep-wp__ico-spec" />
                <span>{labels.grNo}</span>
              </div>
              <strong>{grNo}</strong>
            </div>
            <div className="ep-wp__spec-sep" aria-hidden />
            <div className="ep-wp__spec">
              <div className="ep-wp__spec-lbl">
                <IdCard className="ep-wp__ico-spec" />
                <span>{labels.rollNo}</span>
              </div>
              <strong>{rollNo}</strong>
            </div>
          </div>
        </div>

        <aside className="ep-wp__gate-box">
          <div className="ep-wp__gate-pill">
            <span aria-hidden>✦</span>
            {labels.entryPass}
            <span aria-hidden>✦</span>
          </div>

          <div className="ep-wp__gate-mid">
            <span className="ep-wp__gate-icon" aria-hidden>
              <PeopleMark />
            </span>
            <div className="ep-wp__gate-lines">
              <div className="ep-wp__gate-line">
                <strong>1</strong> {labels.studentUnit}
              </div>
              <div className="ep-wp__gate-line">
                {labels.oneStudentWith} <strong>{parentsCount}</strong>{" "}
                {labels.parentsUnit}
              </div>
            </div>
          </div>

          <div className="ep-wp__gate-total">
            <span>{labels.totalLabel}</span>
            <strong>
              {totalCount} {labels.personUnit}
            </strong>
          </div>
        </aside>
      </div>

      <footer className="ep-wp__foot">
        <svg
          className="ep-wp__foot-svg"
          viewBox="0 0 1000 100"
          preserveAspectRatio="none"
          aria-hidden
        >
          <defs>
            <linearGradient id={`ftNavy-${safeId}`} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="var(--ep-navy-1)" />
              <stop offset="50%" stopColor="var(--ep-navy-2)" />
              <stop offset="100%" stopColor="var(--ep-navy-1)" />
            </linearGradient>
            <linearGradient id={`ftGold-${safeId}`} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#d49a22" />
              <stop offset="50%" stopColor="#fde68a" />
              <stop offset="100%" stopColor="#c48617" />
            </linearGradient>
          </defs>
          <path d="M0 0 H1000 V100 H0 Z" fill="var(--ep-paper)" />
          <path
            d="M0 0 C 96 8, 176 28, 276 70 L 0 92 Z"
            fill={`url(#ftGold-${safeId})`}
          />
          <path
            d="M1000 0 C 860 8, 760 30, 640 78 L 1000 96 Z"
            fill={`url(#ftGold-${safeId})`}
          />
          <path
            d="M0 34 C 150 18, 320 22, 500 30 C 690 40, 840 22, 1000 16 L 1000 100 L 0 100 Z"
            fill={`url(#ftNavy-${safeId})`}
          />
          <path
            d="M16 52 L 72 98 M32 50 L 90 100 M48 50 L 108 100"
            fill="none"
            stroke="rgba(255,255,255,0.14)"
            strokeWidth="2.2"
          />
        </svg>

        <div className="ep-wp__foot-inner">
          <span className="ep-wp__foot-note">
            <MapPin className="ep-wp__ico-foot" />
            {labels.validNote}
          </span>
          <span className="ep-wp__foot-sep" aria-hidden>
            |
          </span>
          <span className="ep-wp__foot-code">#{school.code}</span>
        </div>
      </footer>
    </article>
  );
}

export function EventPassHeroPreview({
  pass,
  event,
  school,
  labels,
}: {
  pass: EventPassRecord;
  event: EventPassEventMeta;
  school: EventPassSchoolBrand;
  labels: EventPassLabels;
}) {
  return (
    <div className="ep-hero-preview ep-no-print">
      <EventPassCard
        pass={pass}
        event={event}
        school={school}
        density={4}
        labels={labels}
        variant="hero"
      />
    </div>
  );
}

export function EventPassA4SheetBundle({
  passes,
  event,
  school,
  density,
  labels,
}: {
  passes: EventPassRecord[];
  event: EventPassEventMeta;
  school: EventPassSchoolBrand;
  density: 4 | 6 | 8;
  labels: EventPassLabels & {
    cutGuide: string;
    pageOf: (page: number, total: number) => string;
  };
}) {
  const pages = useMemo(() => chunkPasses(passes, density), [passes, density]);
  const schoolDisplayName = school.nameGu || school.name;
  const eventDisplayName = event.nameGu?.trim() || event.name;

  if (pages.length === 0) return null;

  return (
    <div className="ep-print-root">
      {pages.map((pagePasses, pageIndex) => (
        <section
          key={`a4-page-${pageIndex}`}
          className={`ep-a4-sheet ep-a4-sheet--d${density}`}
        >
          <div className="ep-sheet-hdr">
            <span className="ep-sheet-hdr__left">
              <strong>{schoolDisplayName}</strong>{" "}
              <span>
                ({school.code}) · {eventDisplayName} ·{" "}
                {formatEventDateDisplay(event.eventDate)}
              </span>
            </span>
            <span className="ep-sheet-hdr__right">
              <Scissors className="ep-ico-cut" />
              {labels.cutGuide} · {labels.pageOf(pageIndex + 1, pages.length)}
            </span>
          </div>

          <div className={`ep-sheet-grid ep-sheet-grid--d${density}`}>
            {pagePasses.map((p) => (
              <div key={p.id} className="ep-slot">
                <EventPassCard
                  pass={p}
                  event={event}
                  school={school}
                  density={density}
                  labels={labels}
                />
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
