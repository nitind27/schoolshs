"use client";

import { useMemo, useState } from "react";
import { SCHOOL_LOGO_URL } from "@/lib/school-assets";
import { studentListName } from "@/lib/student-names";
import { CalendarDays, MapPin, Clock, Scissors } from "lucide-react";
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
  className = "ep-tkt__logo",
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
  labels: {
    entryPass: string;
    studentNameLabel: string;
    grNo: string;
    rollNo: string;
    className: string;
    oneStudentWith: string;
    studentUnit: string;
    parentsUnit: string;
    totalLabel: string;
    personUnit: string;
    principal: string;
    validNote: string;
  };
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
  const eventDisplayName = event.nameGu?.trim() || event.name;
  const eventSecondaryName =
    event.nameGu?.trim() && event.nameGu.trim() !== event.name.trim()
      ? event.name
      : null;

  const parentsCount = Math.max(0, Number(pass.personsAllowed ?? 3));
  const totalCount = 1 + parentsCount;

  return (
    <article
      className={`ep-tkt ep-tkt--d${density}`}
      data-theme-variant={event.theme || "royal"}
    >
      {/* Left Main Pass */}
      <div className="ep-tkt__main">
        {/* Subtle Background Crest Watermark */}
        <div className="ep-tkt__watermark" aria-hidden>
          <SchoolCrestImg
            logoPath={school.logoPath}
            schoolName=""
            className="ep-tkt__watermark-img"
          />
        </div>

        {/* Rich Top Header */}
        <header className="ep-tkt__head">
          <div className="ep-tkt__crest">
            <SchoolCrestImg
              logoPath={school.logoPath}
              schoolName={schoolDisplayName}
            />
          </div>
          <div className="ep-tkt__school">
            {school.trustGu && density !== 8 ? (
              <p className="ep-tkt__trust">{school.trustGu}</p>
            ) : null}
            <h3 className="ep-tkt__school-name">{schoolDisplayName}</h3>
            <p className="ep-tkt__school-sub">
              {school.sectionGu || school.address || `કોડ: ${school.code}`}
            </p>
          </div>
        </header>

        {/* Event Banner */}
        <div className="ep-tkt__event">
          <div className="ep-tkt__event-row">
            <span className="ep-tkt__event-pill">{labels.entryPass}</span>
            <h4 className="ep-tkt__event-name">{eventDisplayName}</h4>
          </div>
          {eventSecondaryName && density === 4 ? (
            <p className="ep-tkt__event-sub">{eventSecondaryName}</p>
          ) : null}
          <div className="ep-tkt__meta-row">
            <span className="ep-tkt__meta-item">
              <CalendarDays className="ep-tkt__ico" />
              {formatEventDateDisplay(event.eventDate)}
            </span>
            {event.eventTime ? (
              <span className="ep-tkt__meta-item">
                <Clock className="ep-tkt__ico" />
                {event.eventTime}
              </span>
            ) : null}
            {event.venue && density !== 8 ? (
              <span className="ep-tkt__meta-item ep-tkt__meta-item--venue">
                <MapPin className="ep-tkt__ico" />
                {event.venue}
              </span>
            ) : null}
          </div>
        </div>

        {/* Open Typographic Student Identity (no boxy frames) */}
        <div className="ep-tkt__student">
          <span className="ep-tkt__lbl">{labels.studentNameLabel}</span>
          <div className="ep-tkt__student-name">{studentName}</div>

          <div className="ep-tkt__specs">
            <div className="ep-tkt__spec">
              <span>{labels.grNo}</span>
              <strong>{grNo}</strong>
            </div>
            <div className="ep-tkt__spec-sep" aria-hidden />
            <div className="ep-tkt__spec">
              <span>{labels.className}</span>
              <strong>{classLabel}</strong>
            </div>
            <div className="ep-tkt__spec-sep" aria-hidden />
            <div className="ep-tkt__spec">
              <span>{labels.rollNo}</span>
              <strong>{rollNo}</strong>
            </div>
          </div>
        </div>

        {/* Minimal Footer Strip (no QR, no Principal signature) */}
        <footer className="ep-tkt__foot">
          <span>{labels.validNote}</span>
          <span className="ep-tkt__code">કોડ : {school.code}</span>
        </footer>
      </div>

      {/* Perforated Divider with Top & Bottom Ticket Notches */}
      <div className="ep-tkt__perf" aria-hidden>
        <span className="ep-tkt__notch ep-tkt__notch--top" />
        <span className="ep-tkt__perf-line" />
        <span className="ep-tkt__notch ep-tkt__notch--bot" />
      </div>

      {/* Right Gate Stub — Entry Count Hero */}
      <aside className="ep-tkt__stub">
        <div className="ep-tkt__stub-top">
          <span className="ep-tkt__stub-no">{pass.passNumber}</span>
        </div>

        <div className="ep-tkt__stub-mid">
          <span className="ep-tkt__stub-kicker">
            1 {labels.studentUnit} {labels.oneStudentWith} {parentsCount}
          </span>

          <div className="ep-tkt__stub-list">
            <div className="ep-tkt__stub-line">
              <strong>1</strong> {labels.studentUnit}
            </div>
            <div className="ep-tkt__stub-line">
              <strong>{parentsCount}</strong> {labels.parentsUnit}
            </div>
          </div>
        </div>

        <div className="ep-tkt__stub-total">
          <span>{labels.totalLabel}</span>
          <strong>
            {totalCount} {labels.personUnit}
          </strong>
        </div>
      </aside>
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
  labels: {
    entryPass: string;
    studentNameLabel: string;
    grNo: string;
    rollNo: string;
    className: string;
    oneStudentWith: string;
    studentUnit: string;
    parentsUnit: string;
    totalLabel: string;
    personUnit: string;
    principal: string;
    validNote: string;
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
              <strong>{schoolDisplayName}</strong> ({school.code}) ·{" "}
              {eventDisplayName} · {formatEventDateDisplay(event.eventDate)}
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
