"use client";

import { useMemo, useState } from "react";
import { SCHOOL_LOGO_URL } from "@/lib/school-assets";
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
  Users,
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

function uploadUrl(path?: string | null): string {
  if (!path) return SCHOOL_LOGO_URL;
  if (path.startsWith("http") || path.startsWith("/")) return path;
  return `/api/uploads/${path.replace(/^uploads\//, "")}`;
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
  const src = failedSrc === primarySrc ? SCHOOL_LOGO_URL : primarySrc;

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={schoolName}
      className={className}
      onError={() => {
        if (src !== SCHOOL_LOGO_URL) setFailedSrc(primarySrc);
      }}
    />
  );
}

function LaurelSprig({ side }: { side: "left" | "right" }) {
  return (
    <svg
      viewBox="0 0 36 52"
      className={`ep-wp__laurel ep-wp__laurel--${side}`}
      aria-hidden
    >
      <path
        d="M27 48 C15 39, 10 24, 15 6"
        fill="none"
        stroke="#b47b16"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <ellipse cx="14" cy="11" rx="4.6" ry="2.3" transform="rotate(-32 14 11)" fill="#d49b2a" />
      <ellipse cx="10" cy="19" rx="5" ry="2.4" transform="rotate(-24 10 19)" fill="#c98e1c" />
      <ellipse cx="10" cy="28" rx="5.2" ry="2.5" transform="rotate(-14 10 28)" fill="#d49b2a" />
      <ellipse cx="13" cy="37" rx="5.2" ry="2.4" transform="rotate(2 13 37)" fill="#c98e1c" />
      <ellipse cx="19" cy="44" rx="4.8" ry="2.2" transform="rotate(18 19 44)" fill="#b47b16" />
      <ellipse cx="20" cy="15" rx="4.2" ry="2.1" transform="rotate(30 20 15)" fill="#e2b042" />
      <ellipse cx="18" cy="24" rx="4.5" ry="2.2" transform="rotate(24 18 24)" fill="#d49b2a" />
      <ellipse cx="19" cy="33" rx="4.6" ry="2.2" transform="rotate(18 19 33)" fill="#e2b042" />
    </svg>
  );
}

export function EventPassCard({
  pass,
  event,
  school,
  density,
  labels,
}: {
  pass: EventPassRecord;
  event: EventPassEventMeta;
  school: EventPassSchoolBrand;
  density: 4 | 6 | 8;
  labels: EventPassLabels;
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

  const safeId = pass.id.replace(/[^a-zA-Z0-9_-]/g, "");

  return (
    <article
      className={`ep-wp ep-wp--d${density}`}
      data-theme-variant={event.theme || "royal"}
    >
      {/* Subtle School Watermark */}
      <div className="ep-wp__watermark" aria-hidden>
        <SchoolCrestImg
          logoPath={school.logoPath}
          schoolName={schoolDisplayName}
          className="ep-wp__watermark-img"
        />
      </div>

      {/* Top Curved Navy Banner + Gold Accent Wave */}
      <header className="ep-wp__hdr">
        <svg
          className="ep-wp__hdr-svg"
          viewBox="0 0 1000 220"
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
              <stop offset="0%" stopColor="#b87e14" />
              <stop offset="35%" stopColor="#fae08c" />
              <stop offset="70%" stopColor="#d99b26" />
              <stop offset="100%" stopColor="#fef08a" />
            </linearGradient>
          </defs>
          {/* Gold wave ribbon peeking below navy arc */}
          <path
            d="M0 170 Q 170 218, 430 185 T 1000 132 L 1000 162 Q 790 138, 520 184 Q 210 225, 0 198 Z"
            fill={`url(#hdrGold-${safeId})`}
          />
          {/* Navy wave main shape */}
          <path
            d="M0 0 L 1000 0 L 1000 130 Q 740 186, 440 184 Q 170 182, 0 162 Z"
            fill={`url(#hdrNavy-${safeId})`}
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
            <span className="ep-wp__passno">{pass.passNumber}</span>
          </div>
        </div>
      </header>

      {/* Center Event Laurel Ribbon & Date Pill */}
      <div className="ep-wp__event-zone">
        <div className="ep-wp__event-row">
          <LaurelSprig side="left" />
          <div className="ep-wp__event-pill">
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

      {/* Lower Split Body: Student Card (Left) + Gate Entry Allowance (Right) */}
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
          <div className="ep-wp__gate-pill">{labels.entryPass}</div>

          <div className="ep-wp__gate-mid">
            <Users className="ep-wp__ico-users" aria-hidden />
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

      {/* Bottom Curved Navy & Gold Wave Footer */}
      <footer className="ep-wp__foot">
        <svg
          className="ep-wp__foot-svg"
          viewBox="0 0 1000 72"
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
              <stop offset="0%" stopColor="#d49520" />
              <stop offset="50%" stopColor="#fde68a" />
              <stop offset="100%" stopColor="#c48617" />
            </linearGradient>
          </defs>
          {/* Left & Right diagonal gold sweep accents */}
          <path
            d="M0 0 Q 120 18, 250 32 L 0 42 Z"
            fill={`url(#ftGold-${safeId})`}
          />
          <path
            d="M1000 0 Q 870 18, 740 32 L 1000 44 Z"
            fill={`url(#ftGold-${safeId})`}
          />
          {/* Navy bottom wave staying high & solid under all footer text */}
          <path
            d="M0 24 Q 240 8, 500 12 Q 760 16, 1000 18 L 1000 72 L 0 72 Z"
            fill={`url(#ftNavy-${safeId})`}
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
