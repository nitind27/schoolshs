import { normalizeGender, parseImportDate } from "@/lib/import/import-formats";
import Papa from "papaparse";
import * as XLSX from "xlsx";
import { CSV_HEADERS, CSV_HEADER_LABELS, standardToCourseName, standardToCurrentYear, DEFAULT_ACADEMIC_YEAR } from "@/lib/constants";
import { defaultCourseTypeForStandard } from "@/lib/student-academic-rules";
import {
  normalizeStudentRow,
  validateStudent,
  type ValidationError,
} from "@/lib/validation";

export type ImportFieldKey = (typeof CSV_HEADERS)[number];

export interface ImportResult {
  total: number;
  created: number;
  updated: number;
  failed: number;
  errors: { row: number; aadhaarNumber: string; errors: string[] }[];
}

export interface ParsedImportFile {
  fileName: string;
  sheetNames: string[];
  selectedSheet: string;
  fileHeaders: string[];
  rawRows: Record<string, unknown>[];
  columnMap: Record<string, ImportFieldKey | "">;
}

export interface RowValidation {
  rowIndex: number;
  aadhaarNumber: string;
  name: string;
  status: "valid" | "warning" | "error";
  errors: ValidationError[];
  normalized: Record<string, unknown>;
}

const DATE_FIELDS = new Set<ImportFieldKey>([
  "dateOfBirth",
  "startDate",
  "completionDate",
  "idCardValidUpto",
]);

const NUMBER_FIELDS = new Set<ImportFieldKey>([
  "annualFamilyIncome",
  "percentage10th",
  "percentage12th",
  "familySize",
]);

const BOOLEAN_FIELDS = new Set<ImportFieldKey>(["isOrphan", "isHosteler"]);

/** Common header aliases → field key */
const HEADER_ALIASES: Record<string, ImportFieldKey> = (() => {
  const map: Record<string, ImportFieldKey> = {};

  const add = (alias: string, key: ImportFieldKey) => {
    const n = normalizeHeader(alias);
    if (n && !map[n]) map[n] = key;
  };

  for (const key of CSV_HEADERS) {
    add(key, key);
    const label = CSV_HEADER_LABELS[key];
    if (label) add(label, key);
  }

  const extras: [string, ImportFieldKey][] = [
    ["first name", "firstName"],
    ["fname", "firstName"],
    ["surname", "surname"],
    ["last name", "surname"],
    ["lname", "surname"],
    ["middle name", "middleName"],
    ["name as per aadhaar", "aadhaarName"],
    ["aadhaar name", "aadhaarName"],
    ["dob", "dateOfBirth"],
    ["date of birth", "dateOfBirth"],
    ["birth date", "dateOfBirth"],
    ["birth place", "birthPlace"],
    ["place of birth", "birthPlace"],
    ["dob place", "birthPlace"],
    ["aadhaar", "aadhaarNumber"],
    ["aadhar", "aadhaarNumber"],
    ["aadhaar no", "aadhaarNumber"],
    ["uid", "aadhaarNumber"],
    ["mobile", "mobileNumber"],
    ["phone", "mobileNumber"],
    ["contact", "mobileNumber"],
    ["mother", "motherName"],
    ["father", "fatherName"],
    ["mother aadhaar", "motherAadhaarNumber"],
    ["mother aadhar", "motherAadhaarNumber"],
    ["father aadhaar", "fatherAadhaarNumber"],
    ["father aadhar", "fatherAadhaarNumber"],
    ["pen", "penNumber"],
    ["pen no", "penNumber"],
    ["pen number", "penNumber"],
    ["pen.no", "penNumber"],
    ["guardian", "guardianName"],
    ["caste category", "category"],
    ["social category", "category"],
    ["income", "annualFamilyIncome"],
    ["family income", "annualFamilyIncome"],
    ["annual income", "annualFamilyIncome"],
    ["address", "currentAddress"],
    ["district", "currentDistrict"],
    ["city", "currentCity"],
    ["pincode", "currentPincode"],
    ["pin", "currentPincode"],
    ["permanent address", "permanentAddress"],
    ["scheme", "scholarshipScheme"],
    ["fy", "financialYear"],
    ["class", "standard"],
    ["std", "standard"],
    ["division", "section"],
    ["div", "section"],
    ["sec", "section"],
    ["roll", "rollNumber"],
    ["roll no", "rollNumber"],
    ["gr no", "grNumber"],
    ["gr number", "grNumber"],
    ["gr", "grNumber"],
    ["g r no", "grNumber"],
    ["g.r. no", "grNumber"],
    ["g.r. number", "grNumber"],
    ["general register", "grNumber"],
    ["admission no", "grNumber"],
    ["admission number", "grNumber"],
    ["જીઆર", "grNumber"],
    ["જી.આર.", "grNumber"],
    ["પ્રવેશ નંબર", "grNumber"],
    ["ssc seat prefix", "sscSeatPrefix"],
    ["10th seat prefix", "sscSeatPrefix"],
    ["ssc seat", "sscSeatNumber"],
    ["10th seat number", "sscSeatNumber"],
    ["hsc seat prefix", "hscSeatPrefix"],
    ["12th seat prefix", "hscSeatPrefix"],
    ["hsc seat", "hscSeatNumber"],
    ["12th seat number", "hscSeatNumber"],
    ["id card valid", "idCardValidUpto"],
    ["10th %", "percentage10th"],
    ["ssc %", "percentage10th"],
    ["12th %", "percentage12th"],
    ["hsc %", "percentage12th"],
    ["ifsc", "ifscCode"],
    ["account no", "accountNumber"],
    ["bank account", "accountNumber"],
    ["child uid", "childUid"],
    ["ssg uid", "childUid"],
    ["blood group", "bloodGroup"],
    ["પ્રથમ નામ", "firstName"],
    ["અટક", "surname"],
    ["જન્મ તારીખ", "dateOfBirth"],
    ["જન્મ સ્થળ", "birthPlace"],
    ["આધાર", "aadhaarNumber"],
    ["મોબાઇલ", "mobileNumber"],
    ["first name gujarati", "firstNameGu"],
    ["middle name gujarati", "middleNameGu"],
    ["surname gujarati", "surnameGu"],
    ["aadhaar name gujarati", "aadhaarNameGu"],
    ["mother name gujarati", "motherNameGu"],
    ["father name gujarati", "fatherNameGu"],
    ["guardian name gujarati", "guardianNameGu"],
    ["id card valid upto", "idCardValidUpto"],
  ];

  for (const [alias, key] of extras) add(alias, key);
  return map;
})();

export function normalizeHeader(h: string): string {
  return h
    .trim()
    .toLowerCase()
    .replace(/[_\-./()]/g, " ")
    .replace(/\s+/g, " ")
    .replace(/\s*\(.*?\)\s*/g, " ")
    .trim();
}

export function autoMapColumns(
  fileHeaders: string[],
): Record<string, ImportFieldKey | ""> {
  const map: Record<string, ImportFieldKey | ""> = {};
  const used = new Set<ImportFieldKey>();

  for (const header of fileHeaders) {
    const n = normalizeHeader(header);
    const key = HEADER_ALIASES[n];
    if (key && !used.has(key)) {
      map[header] = key;
      used.add(key);
    } else {
      map[header] = "";
    }
  }
  return map;
}

function coerceFieldValue(key: ImportFieldKey, value: unknown): unknown {
  if (value === null || value === undefined) return "";
  if (DATE_FIELDS.has(key)) return parseImportDate(value);
  if (NUMBER_FIELDS.has(key)) {
    if (typeof value === "number") return value;
    const cleaned = String(value).replace(/[,\s₹]/g, "");
    const num = parseFloat(cleaned);
    return Number.isFinite(num) ? num : "";
  }
  if (BOOLEAN_FIELDS.has(key)) {
    const s = String(value).toLowerCase().trim();
    if (["yes", "y", "true", "1", "હા"].includes(s)) return "Yes";
    if (["no", "n", "false", "0", "ના"].includes(s)) return "No";
    return value;
  }
  if (key === "gender") return normalizeGender(value);
  if (key === "ifscCode") return String(value).toUpperCase().trim();
  if (
    key === "aadhaarNumber" ||
    key === "motherAadhaarNumber" ||
    key === "fatherAadhaarNumber" ||
    key === "mobileNumber" ||
    key === "accountNumber" ||
    key === "childUid" ||
    key === "penNumber"
  ) {
    return String(value).replace(/\s/g, "").trim();
  }
  return String(value).trim();
}

export function applyColumnMap(
  rawRows: Record<string, unknown>[],
  columnMap: Record<string, ImportFieldKey | "">,
): Record<string, unknown>[] {
  return rawRows.map((raw) => {
    const row: Record<string, unknown> = {};
    for (const [fileHeader, fieldKey] of Object.entries(columnMap)) {
      if (!fieldKey || !(raw[fileHeader] !== undefined)) continue;
      const val = raw[fileHeader];
      if (val === null || val === undefined || String(val).trim() === "")
        continue;
      row[fieldKey] = coerceFieldValue(fieldKey, val);
    }
    return fillImportDefaults(row);
  });
}

/** Fill names, address copy, course from standard — so a filled template can save. */
export function fillImportDefaults(row: Record<string, unknown>): Record<string, unknown> {
  const out = { ...row };
  const first = String(out.firstName || "").trim();
  const middle = String(out.middleName || "").trim();
  const surname = String(out.surname || "").trim();
  if (!String(out.aadhaarName || "").trim()) {
    out.aadhaarName = [first, middle, surname].filter(Boolean).join(" ");
  }
  if (!String(out.permanentAddress || "").trim() && String(out.currentAddress || "").trim()) {
    out.permanentAddress = out.currentAddress;
    out.permanentDistrict = out.permanentDistrict || out.currentDistrict;
    out.permanentCity = out.permanentCity || out.currentCity;
    out.permanentPincode = out.permanentPincode || out.currentPincode;
  }
  const std = String(out.standard || "").replace(/^class\s+/i, "").trim();
  if (std) {
    out.standard = std;
    if (!String(out.courseName || "").trim()) out.courseName = standardToCourseName(std);
    if (!String(out.courseType || "").trim()) out.courseType = defaultCourseTypeForStandard(std);
    if (!String(out.currentYear || "").trim()) out.currentYear = standardToCurrentYear(std);
  }
  if (!String(out.financialYear || "").trim()) out.financialYear = DEFAULT_ACADEMIC_YEAR;
  if (!String(out.maritalStatus || "").trim()) out.maritalStatus = "Unmarried";
  if (!String(out.habitationType || "").trim()) out.habitationType = "Own";
  if (!String(out.residentType || "").trim()) out.residentType = "Rural";
  if (!String(out.admissionType || "").trim()) out.admissionType = "Regular";
  return out;
}

function isSampleImportRow(row: Record<string, unknown>): boolean {
  const aadhaar = String(row.aadhaarNumber || "").replace(/\s/g, "");
  const first = String(row.firstName || "").trim().toUpperCase();
  if (aadhaar === "123456789012") return true;
  if (first === "FIRST NAME") return true;
  const labels = new Set(Object.values(CSV_HEADER_LABELS).map((l) => l.toLowerCase()));
  if (first && labels.has(first.toLowerCase())) return true;
  return false;
}

function dropGuideAndSampleRows(
  rawRows: Record<string, unknown>[],
  columnMap: Record<string, ImportFieldKey | "">,
): Record<string, unknown>[] {
  const mapped = applyColumnMap(rawRows, columnMap);
  return rawRows.filter((_, i) => {
    const row = mapped[i];
    if (!row) return false;
    return !isSampleImportRow(row);
  });
}

export function validateImportRows(
  rows: Record<string, unknown>[],
): RowValidation[] {
  return rows.map((raw, i) => {
    const normalized = normalizeStudentRow(raw);
    const errors = validateStudent(normalized);
    const aadhaar = normalized.aadhaarNumber || "";
    const gr = String(normalized.grNumber || "").trim();
    const name =
      [normalized.firstName, normalized.surname].filter(Boolean).join(" ") ||
      "—";

    const hasIdentity = Boolean(aadhaar || gr || name !== "—");
    const status: RowValidation["status"] =
      errors.length > 0 || !hasIdentity ? "warning" : "valid";

    return {
      rowIndex: i + 1,
      aadhaarNumber: aadhaar,
      name,
      status,
      errors,
      normalized: raw,
    };
  });
}

export async function parseStudentImportFile(
  file: File,
  sheetName?: string,
): Promise<ParsedImportFile> {
  const ext = file.name.split(".").pop()?.toLowerCase() || "";

  if (ext === "csv") {
    const text = await file.text();
    const parsed = Papa.parse<Record<string, unknown>>(text, {
      header: true,
      skipEmptyLines: true,
      transformHeader: (h) => h.trim(),
    });
    const fileHeaders = parsed.meta.fields || [];
    const columnMap = autoMapColumns(fileHeaders);
    const rawRows = dropGuideAndSampleRows(
      (parsed.data || []).filter((r) =>
        Object.values(r).some(
          (v) => v !== null && v !== undefined && String(v).trim() !== "",
        ),
      ),
      columnMap,
    );
    return {
      fileName: file.name,
      sheetNames: ["CSV"],
      selectedSheet: "CSV",
      fileHeaders,
      rawRows,
      columnMap,
    };
  }

  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(new Uint8Array(buffer), {
    type: "array",
    cellDates: false,
  });
  const sheetNames = workbook.SheetNames.filter(
    (n) => !/^(instructions?|read me|lists|column guide|entry form|form\s?meta)$/i.test(n),
  );
  const selectedSheet =
    sheetName && sheetNames.includes(sheetName)
      ? sheetName
      : sheetNames.includes("Students")
        ? "Students"
        : sheetNames[0];
  const sheet = workbook.Sheets[selectedSheet];

  let headerRow = 0;
  const range = XLSX.utils.decode_range(sheet["!ref"] || "A1");
  for (let r = range.s.r; r <= Math.min(range.s.r + 5, range.e.r); r++) {
    const cells: string[] = [];
    for (let c = range.s.c; c <= range.e.c; c++) {
      const cell = sheet[XLSX.utils.encode_cell({ r, c })];
      cells.push(cell ? String(cell.v ?? "").trim() : "");
    }
    const nonEmpty = cells.filter(Boolean).length;
    if (nonEmpty >= 3) {
      const matched = cells.filter(
        (h) => HEADER_ALIASES[normalizeHeader(h)],
      ).length;
      if (
        matched >= 2 ||
        cells.some((h) => CSV_HEADERS.includes(h as ImportFieldKey))
      ) {
        headerRow = r;
        break;
      }
    }
  }

  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: "",
    range: headerRow,
    raw: true,
  });

  const filtered = rawRows.filter((r) =>
    Object.values(r).some(
      (v) => v !== null && v !== undefined && String(v).trim() !== "",
    ),
  );

  const fileHeaders = filtered.length > 0 ? Object.keys(filtered[0]) : [];
  const columnMap = autoMapColumns(fileHeaders);
  return {
    fileName: file.name,
    sheetNames,
    selectedSheet,
    fileHeaders,
    rawRows: dropGuideAndSampleRows(filtered, columnMap),
    columnMap,
  };
}

export const SAMPLE_IMPORT_ROW: Record<ImportFieldKey, string | number> = {
  firstName: "RAMESH",
  middleName: "KUMAR",
  surname: "PATEL",
  aadhaarName: "RAMESH KUMAR PATEL",
  dateOfBirth: "15/07/2010",
  birthPlace: "Songadh\nTa. Songadh\nDist. Tapi",
  gender: "Male",
  aadhaarNumber: "123456789012",
  mobileNumber: "9876543210",
  email: "",
  grNumber: "1234",
  standard: "10",
  section: "A",
  rollNumber: "15",
  bloodGroup: "B+",
  rationCardNumber: "",
  panNumber: "",
  apaarId: "",
  penNumber: "20522410726",
  childUid: "",
  motherName: "SUNITA BEN",
  fatherName: "MAHESH BHAI",
  motherAadhaarNumber: "234567890123",
  fatherAadhaarNumber: "345678901234",
  guardianName: "",
  category: "OBC",
  caste: "Patel",
  religion: "Hindu",
  maritalStatus: "Unmarried",
  parentOccupation: "Farmer",
  isOrphan: "No",
  annualFamilyIncome: 120000,
  familySize: 5,
  currentAddress: "At Post Songadh",
  currentDistrict: "Tapi",
  currentCity: "Songadh",
  currentPincode: "394670",
  permanentAddress: "At Post Songadh",
  permanentDistrict: "Tapi",
  permanentCity: "Songadh",
  permanentPincode: "394670",
  habitationType: "Own",
  residentType: "Rural",
  isHosteler: "No",
  hostelType: "",
  hostelName: "",
  scholarshipScheme: "Post Matric Scholarship - OBC",
  financialYear: DEFAULT_ACADEMIC_YEAR,
  courseType: "Secondary",
  courseName: "Class 10 (SSC)",
  institutionDistrict: "Tapi",
  institutionName: "Your School Name",
  currentYear: "1st Year",
  admissionType: "Regular",
  startDate: "15/06/2025",
  completionDate: "31/03/2026",
  sscSeatPrefix: "A",
  sscSeatNumber: "",
  board10th: "GSEB",
  percentage10th: 72.5,
  year10th: "2025",
  hscSeatPrefix: "",
  hscSeatNumber: "",
  board12th: "",
  percentage12th: "",
  year12th: "",
  previousQualification: "",
  bankName: "BANK OF BARODA",
  branchName: "SONGADH",
  accountNumber: "02670100012345",
  ifscCode: "BARB0FORTSO",
  accountHolderName: "RAMESH KUMAR PATEL",
  idCardValidUpto: "",
  firstNameGu: "",
  middleNameGu: "",
  surnameGu: "",
  aadhaarNameGu: "",
  motherNameGu: "",
  fatherNameGu: "",
  guardianNameGu: "",
};

export function downloadImportTemplate(format: "csv" | "xlsx") {
  const keys = [...CSV_HEADERS];
  const labels = keys.map((h) => CSV_HEADER_LABELS[h] || h);
  const sample = keys.map((k) => SAMPLE_IMPORT_ROW[k] ?? "");

  if (format === "csv") {
    const lines = [
      keys.join(","),
      labels.map((l) => `"${l}"`).join(","),
      sample.map((v) => `"${v}"`).join(","),
    ];
    const blob = new Blob([lines.join("\n")], {
      type: "text/csv;charset=utf-8",
    });
    triggerDownload(blob, "scholarship_import_template.csv");
  } else {
    const ws = XLSX.utils.aoa_to_sheet([keys, labels, sample]);
    ws["!cols"] = keys.map(() => ({ wch: 18 }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Students");

    const guideRows = [
      ["Field", "Format / Example"],
      ...keys.map((k) => [
        CSV_HEADER_LABELS[k] || k,
        String(SAMPLE_IMPORT_ROW[k] || "—"),
      ]),
    ];
    const guide = XLSX.utils.aoa_to_sheet(guideRows);
    guide["!cols"] = [{ wch: 35 }, { wch: 40 }];
    XLSX.utils.book_append_sheet(wb, guide, "Column Guide");
    XLSX.writeFile(wb, "scholarship_import_template.xlsx");
  }
}

export function downloadFailedRows(
  rows: RowValidation[],
  format: "csv" | "xlsx",
) {
  const keys = [...CSV_HEADERS];
  const data = rows
    .filter((r) => r.status !== "valid")
    .map((r) => {
      const normalized = normalizeStudentRow(r.normalized);
      const base = keys.map(
        (k) => normalized[k as keyof typeof normalized] ?? "",
      );
      return [...base, r.errors.map((e) => e.message).join("; ")];
    });

  if (data.length === 0) return;

  const headers = [...keys.map((k) => CSV_HEADER_LABELS[k] || k), "Errors"];

  if (format === "csv") {
    const csv = [
      headers.join(","),
      ...data.map((row) => row.map((v) => `"${v}"`).join(",")),
    ].join("\n");
    triggerDownload(
      new Blob([csv], { type: "text/csv" }),
      "import_failed_rows.csv",
    );
  } else {
    const ws = XLSX.utils.aoa_to_sheet([headers, ...data]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Failed Rows");
    XLSX.writeFile(wb, "import_failed_rows.xlsx");
  }
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const IMPORT_BATCH_SIZE = 50;

export async function runBulkImport(
  rows: Record<string, unknown>[],
  options: { skipInvalid?: boolean; validRowIndexes?: Set<number> },
  onProgress?: (done: number, total: number) => void,
): Promise<ImportResult> {
  const toSend = options.validRowIndexes
    ? rows.filter((_, i) => options.validRowIndexes!.has(i))
    : rows;

  const aggregate: ImportResult = {
    total: toSend.length,
    created: 0,
    updated: 0,
    failed: 0,
    errors: [],
  };

  for (let i = 0; i < toSend.length; i += IMPORT_BATCH_SIZE) {
    const batch = toSend.slice(i, i + IMPORT_BATCH_SIZE);
    const res = await fetch("/api/students/bulk-import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rows: batch }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Import failed");

    aggregate.created += data.created || 0;
    aggregate.updated += data.updated || 0;
    aggregate.failed += data.failed || 0;
    if (data.errors?.length) aggregate.errors.push(...data.errors);
    onProgress?.(Math.min(i + batch.length, toSend.length), toSend.length);
  }

  return aggregate;
}

export function getMappedFieldCount(
  columnMap: Record<string, ImportFieldKey | "">,
): number {
  return new Set(Object.values(columnMap).filter(Boolean)).size;
}

export const REQUIRED_IMPORT_FIELDS: ImportFieldKey[] = [
  "firstName",
  "surname",
  "aadhaarName",
  "dateOfBirth",
  "gender",
  "aadhaarNumber",
  "mobileNumber",
  "grNumber",
  "standard",
];

export const IMPORT_FIELD_GROUPS: { id: string; title: string; fields: ImportFieldKey[] }[] = [
  {
    id: "personal",
    title: "Personal",
    fields: [
      "firstName",
      "middleName",
      "surname",
      "aadhaarName",
      "dateOfBirth",
      "birthPlace",
      "gender",
      "aadhaarNumber",
      "mobileNumber",
      "email",
      "bloodGroup",
      "rationCardNumber",
      "panNumber",
      "apaarId",
      "penNumber",
      "idCardValidUpto",
    ],
  },
  {
    id: "school",
    title: "School register",
    fields: ["grNumber", "standard", "section", "rollNumber", "childUid"],
  },
  {
    id: "family",
    title: "Family",
    fields: [
      "motherName",
      "fatherName",
      "motherAadhaarNumber",
      "fatherAadhaarNumber",
      "guardianName",
      "category",
      "caste",
      "religion",
      "maritalStatus",
      "parentOccupation",
      "annualFamilyIncome",
      "isOrphan",
      "familySize",
    ],
  },
  {
    id: "address",
    title: "Address",
    fields: [
      "currentAddress",
      "currentDistrict",
      "currentCity",
      "currentPincode",
      "permanentAddress",
      "permanentDistrict",
      "permanentCity",
      "permanentPincode",
      "residentType",
      "habitationType",
    ],
  },
  {
    id: "academic",
    title: "Academic",
    fields: [
      "financialYear",
      "scholarshipScheme",
      "courseType",
      "courseName",
      "institutionName",
      "institutionDistrict",
      "currentYear",
      "admissionType",
      "startDate",
      "completionDate",
      "sscSeatPrefix",
      "sscSeatNumber",
      "board10th",
      "percentage10th",
      "year10th",
      "hscSeatPrefix",
      "hscSeatNumber",
      "board12th",
      "percentage12th",
      "year12th",
      "previousQualification",
    ],
  },
  {
    id: "hostel",
    title: "Hostel",
    fields: ["isHosteler", "hostelType", "hostelName"],
  },
  {
    id: "bank",
    title: "Bank",
    fields: ["bankName", "branchName", "accountNumber", "ifscCode", "accountHolderName"],
  },
  {
    id: "gujarati",
    title: "Gujarati names (optional)",
    fields: [
      "firstNameGu",
      "middleNameGu",
      "surnameGu",
      "aadhaarNameGu",
      "motherNameGu",
      "fatherNameGu",
      "guardianNameGu",
    ],
  },
];

export const IMPORT_PRESETS: Record<string, ImportFieldKey[]> = {
  essential: [
    "firstName",
    "middleName",
    "surname",
    "aadhaarName",
    "dateOfBirth",
    "gender",
    "aadhaarNumber",
    "mobileNumber",
    "grNumber",
    "standard",
    "section",
  ],
  admission: [
    "firstName",
    "middleName",
    "surname",
    "aadhaarName",
    "dateOfBirth",
    "gender",
    "aadhaarNumber",
    "mobileNumber",
    "grNumber",
    "standard",
    "section",
    "rollNumber",
    "motherName",
    "fatherName",
    "category",
    "caste",
    "religion",
    "parentOccupation",
    "annualFamilyIncome",
    "currentAddress",
    "currentDistrict",
    "currentCity",
    "currentPincode",
    "permanentAddress",
    "permanentDistrict",
    "permanentCity",
    "permanentPincode",
    "bloodGroup",
    "financialYear",
  ],
  full: [...CSV_HEADERS],
};

export function resolveImportTemplateFields(requested: string[]): ImportFieldKey[] {
  const allowed = new Set<string>(CSV_HEADERS);
  const picked = requested.filter((k): k is ImportFieldKey => allowed.has(k));
  const source = picked.length > 0 ? new Set<ImportFieldKey>(picked) : null;
  const ordered: ImportFieldKey[] = [];
  for (const k of CSV_HEADERS) {
    if (REQUIRED_IMPORT_FIELDS.includes(k) || !source || source.has(k)) {
      ordered.push(k);
    }
  }
  return ordered;
}
