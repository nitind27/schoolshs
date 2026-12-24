"use client";

import { useMemo, useState } from "react";
import { SCHOOL_LOGO_URL } from "@/lib/school-assets";
import {
  studentDisplayFatherName,
  studentListName,
} from "@/lib/student-names";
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
    photoPath?: string | null;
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
  fatherNameLabel: string;
  grNo: string;
  rollNo: string;
  className: string;
  passNo: string;
  academicYear: string;
  schoolCode: string;
  oneStudentWith: string;
  studentUnit: string;
  parentsUnit: string;
  totalLabel: string;
  personUnit: string;
  principal: string;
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

function studentPhotoUrl(path?: string | null): string | null {
  if (!path) return null;
  return uploadUrl(path);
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
  className = "ep-pass__logo",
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

function StudentPhoto({
  photoPath,
  studentName,
}: {
  photoPath?: string | null;
  studentName: string;
}) {
  const src = studentPhotoUrl(photoPath);
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <div className="ep-pass__photo ep-pass__photo--empty" aria-hidden>
        <span>{studentName.slice(0, 1)}</span>
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={studentName}
      className="ep-pass__photo"
      onError={() => setFailed(true)}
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
  labels: EventPassLabels;
}) {
  const studentName =
    studentListName(pass.student) || pass.studentNameSnapshot || "—";
  const fatherName = studentDisplayFatherName(pass.student);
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
  const showPhoto = density !== 8;
  const showFather = Boolean(fatherName) && density === 4;
  const signatureSrc = school.signaturePath
    ? uploadUrl(school.signaturePath)
    : null;

  return (
    <article
      className={`ep-pass ep-pass--d${density}`}
      data-theme-variant={event.theme || "royal"}
    >
      <div className="ep-pass__watermark" aria-hidden>
        <SchoolCrestImg
          logoPath={school.logoPath}
          schoolName=""
          className="ep-pass__watermark-img"
        />
      </div>

      <header className="ep-pass__head">
        <div className="ep-pass__crest">
          <SchoolCrestImg
            logoPath={school.logoPath}
            schoolName={schoolDisplayName}
          />
        </div>
        <div className="ep-pass__brand">
          {school.trustGu ? (
            <p className="ep-pass__trust">{school.trustGu}</p>
          ) : null}
          <h3 className="ep-pass__school">{schoolDisplayName}</h3>
          <p className="ep-pass__section">
            {school.sectionGu || school.address || `${labels.schoolCode}: ${school.code}`}
          </p>
        </div>
        <div className="ep-pass__badge">
          <span>{labels.entryPass}</span>
          <strong>{pass.passNumber}</strong>
        </div>
      </header>

      <div className="ep-pass__event">
        <div className="ep-pass__event-main">
          {event.academicYear ? (
            <p className="ep-pass__year">
              {labels.academicYear} {event.academicYear}
            </p>
          ) : null}
          <h4 className="ep-pass__event-name">{eventDisplayName}</h4>
          {eventSecondaryName && density !== 8 ? (
            <p className="ep-pass__event-sub">{eventSecondaryName}</p>
          ) : null}
        </div>
        <div className="ep-pass__when">
          <span>
            <CalendarDays className="ep-pass__ico" />
            {formatEventDateDisplay(event.eventDate)}
          </span>
          {event.eventTime ? (
            <span>
              <Clock className="ep-pass__ico" />
              {event.eventTime}
            </span>
          ) : null}
          {event.venue ? (
            <span className="ep-pass__venue">
              <MapPin className="ep-pass__ico" />
              {event.venue}
            </span>
          ) : null}
        </div>
      </div>

      <div className="ep-pass__body">
        {showPhoto ? (
          <StudentPhoto
            photoPath={pass.student.photoPath}
            studentName={studentName}
          />
        ) : null}
        <div className="ep-pass__who">
          <span className="ep-pass__lbl">{labels.studentNameLabel}</span>
          <div className="ep-pass__student-name">{studentName}</div>
          {showFather ? (
            <p className="ep-pass__father">
              {labels.fatherNameLabel}: <strong>{fatherName}</strong>
            </p>
          ) : null}
          <div className="ep-pass__facts">
            <div>
              <span>{labels.grNo}</span>
              <strong>{grNo}</strong>
            </div>
            <div>
              <span>{labels.className}</span>
              <strong>{classLabel}</strong>
            </div>
            <div>
              <span>{labels.rollNo}</span>
              <strong>{rollNo}</strong>
            </div>
          </div>
        </div>
      </div>

      <footer className="ep-pass__foot">
        <div className="ep-pass__admit">
          <p>
            1 {labels.studentUnit} {labels.oneStudentWith} {parentsCount}{" "}
            {labels.parentsUnit}
          </p>
          <strong>
            {labels.totalLabel}: {totalCount} {labels.personUnit}
          </strong>
        </div>
        <div className="ep-pass__meta">
          <span>{labels.validNote}</span>
          <span>
            {labels.schoolCode}: {school.code}
          </span>
        </div>
        <div className="ep-pass__sign">
          {signatureSrc && density !== 8 ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={signatureSrc} alt="" className="ep-pass__sign-img" />
          ) : (
            <span className="ep-pass__sign-line" />
          )}
          <em>{labels.principal}</em>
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
              <SchoolCrestImg
                logoPath={school.logoPath}
                schoolName={schoolDisplayName}
                className="ep-sheet-hdr__logo"
              />
              <strong>{schoolDisplayName}</strong>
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
