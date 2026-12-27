import { toLatinDigits } from "@/lib/digits";
import { formatDateDMYSlash, parseFlexibleDateParts } from "@/lib/certificates/gujarati-date";
import { lcGuText } from "@/lib/certificates/lc-bilingual";

const DEVANAGARI_TO_LATIN: Record<string, string> = {
  "०": "0",
  "१": "1",
  "२": "2",
  "३": "3",
  "४": "4",
  "५": "5",
  "६": "6",
  "७": "7",
  "८": "8",
  "९": "9",
};

const SPOKEN_NUMBER_WORDS: Record<string, string> = {
  zero: "0",
  one: "1",
  two: "2",
  three: "3",
  four: "4",
  five: "5",
  six: "6",
  seven: "7",
  eight: "8",
  nine: "9",
  ten: "10",
  શૂન્ય: "0",
  એક: "1",
  બે: "2",
  ત્રણ: "3",
  ચાર: "4",
  પાંચ: "5",
  છ: "6",
  સાત: "7",
  આઠ: "8",
  નવ: "9",
  દસ: "10",
  एक: "1",
  दो: "2",
  तीन: "3",
  चार: "4",
  पांच: "5",
  पाँच: "5",
  छह: "6",
  सात: "7",
  आठ: "8",
  नौ: "9",
  दस: "10",
};

export function normalizeVoiceText(raw: string): string {
  const withDigits = toLatinDigits(String(raw || ""))
    .replace(/[०-९]/g, (ch) => DEVANAGARI_TO_LATIN[ch] ?? ch)
    .replace(/\s+/g, " ")
    .trim();
  return withDigits;
}

const WAKE_WORD_RE =
  /(?:^|[\s,.;:!?])(?:(?:hey|hyy|hy|hi|hello|he|ok|okay)\s+)?(?:school|स्कूल|સ્કૂલ|સ્કુલ)(?=$|[\s,.;:!?])|(?:^|[\s,.;:!?])(?:હે|હાય|હેલો|ઓકે)\s*(?:સ્કૂલ|સ્કુલ)(?=$|[\s,.;:!?])|(?:^|[\s,.;:!?])(?:हे|हाय|हेलो|ओके)\s*(?:स्कूल|स्कुल)(?=$|[\s,.;:!?])/i;

/** Detects "Hey School" / "હે સ્કૂલ" / "हे स्कूल" wake phrase and extracts any trailing command. */
export function parseWakeWord(raw: string): { woke: boolean; trailingCommand: string } {
  const text = normalizeVoiceText(raw);
  const match = WAKE_WORD_RE.exec(text);
  if (!match) return { woke: false, trailingCommand: text };
  const after = text
    .slice(match.index + match[0].length)
    .replace(/^[,.\s:!?-]+/, "")
    .trim();
  return { woke: true, trailingCommand: after };
}

export type VoiceActionTarget =
  | { type: "stop" }
  | { type: "help" }
  | { type: "print" }
  | { type: "back" }
  | { type: "locale"; locale: "gu" | "en" }
  | { type: "navigate"; path: string; label: string; labelGu: string }
  | { type: "student_doc"; doc: "lc" | "bonafide" | "character" | "gr" | "profile" | "edit" | "analysis" | "marks"; studentQuery?: string }
  | { type: "marks_update"; subjectQuery: string; marks: number | null; isAbsent: boolean; studentQuery?: string }
  | { type: "field_update"; field: VoiceEditableField; value: string; studentQuery?: string }
  | { type: "lookup_student"; query: string; isGr: boolean };

export type VoiceEditableField =
  | "birthPlace"
  | "nativePlace"
  | "motherName"
  | "mobileNumber"
  | "admissionDate"
  | "leavingDate"
  | "reason"
  | "progress"
  | "conduct"
  | "remarks";

function extractStudentReference(text: string): { grNumber: string | null; cleanedWithoutGr: string } {
  // Match explicit GR patterns first: "GR 6731", "G.R. 6731", "જીઆર નંબર 6731", "6731"
  const explicitGr = text.match(
    /(?:g\.?\s*r\.?\s*(?:no\.?|number|નંબર|નં\.?)?|જીઆર\s*(?:નંબર|નં\.?)?|जीआर\s*(?:नंबर|नं\.?)?)\s*[:#-]?\s*(\d{1,8})/i,
  );
  if (explicitGr) {
    const cleaned = (
      text.slice(0, explicitGr.index) +
      " " +
      text.slice((explicitGr.index || 0) + explicitGr[0].length)
    )
      .replace(/\s+/g, " ")
      .trim();
    return { grNumber: explicitGr[1], cleanedWithoutGr: cleaned };
  }
  return { grNumber: null, cleanedWithoutGr: text };
}

function isPureDigitsCommand(text: string): string | null {
  const m = text.match(/^(?:roll\s*|id\s*|number\s*)?(\d{1,8})$/i);
  if (m) return m[1];
  const tokens = text.toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length > 0 && tokens.every((t) => SPOKEN_NUMBER_WORDS[t] || /^\d+$/.test(t))) {
    return tokens.map((t) => SPOKEN_NUMBER_WORDS[t] ?? t).join("");
  }
  return null;
}

const DOC_PATTERNS: Array<{
  doc: "lc" | "bonafide" | "character" | "gr" | "profile" | "edit" | "analysis" | "marks";
  patterns: RegExp[];
}> = [
  {
    doc: "lc",
    patterns: [
      /(?:^|[\s,.;:!?])l\.?\s*c\.?(?=$|[\s,.;:!?])/i,
      /leaving\s*cert/i,
      /એલ\.?\s*સી/,
      /લિવિંગ/,
      /લીવીંગ/,
      /શાળા\s*છોડ્યા/,
      /एल\.?\s*सी/,
      /लिविंग/,
    ],
  },
  {
    doc: "bonafide",
    patterns: [/bonafide/i, /બોનાફાઈડ/, /બોનાફાઇડ/, /बोनाफाइड/],
  },
  {
    doc: "character",
    patterns: [/character/i, /કેરેક્ટર/, /ચારિત્ર્ય/, /कैरेक्टर/],
  },
  {
    doc: "gr",
    patterns: [/general\s*register/i, /જનરલ\s*રજિસ્ટર/, /જનરલ\s*રજીસ્ટર/, /जनरल\s*रजिस्टर/],
  },
  {
    doc: "analysis",
    patterns: [/\bresult/i, /\bmarksheet/i, /પરિણામ/, /માર્કશીટ/, /रिजल्ट/, /मार्कशीट/],
  },
  {
    doc: "marks",
    patterns: [
      /\b(?:add|enter|open|update)?\s*marks?\b/i,
      /માર્ક(?:સ)?\s*(?:ઉમેરો|લખો|એન્ટ્રી|ખોલો|નાખો)?/,
      /માર્કસ/,
      /मार्क(?:्स)?/,
      /अंक\s*(?:डालें|जोड़ें)?/,
    ],
  },
  {
    doc: "edit",
    patterns: [/\bedit\b/i, /સુધારો/, /બદલો/, /ફેરફાર/, /सुधार/, /बदलें/],
  },
  {
    doc: "profile",
    patterns: [/\bprofile\b/i, /\bdetails?\b/i, /\bdocuments?\b/i, /પ્રોફાઈલ/, /વિગત/, /ડોક્યુમેન્ટ/],
  },
];

const NAV_ROUTES: Array<{
  path: string;
  label: string;
  labelGu: string;
  patterns: RegExp[];
}> = [
  {
    path: "/dashboard",
    label: "Dashboard",
    labelGu: "ડેશબોર્ડ",
    patterns: [/\bdashboard\b/i, /\bhome\b/i, /ડેશબોર્ડ/, /હોમ/, /डैशबोर्ड/],
  },
  {
    path: "/students/new",
    label: "Add New Student",
    labelGu: "નવો વિદ્યાર્થી ઉમેરો",
    patterns: [/\bnew\s*student/i, /\badd\s*student/i, /નવો\s*વિદ્યાર્થી/, /नया\s*छात्र/],
  },
  {
    path: "/students",
    label: "Students",
    labelGu: "વિદ્યાર્થીઓ",
    patterns: [/\bstudents?\s*(?:list|page)?\b/i, /વિદ્યાર્થીઓ/, /વિદ્યાર્થી\s*(?:યાદી|લિસ્ટ)/, /छात्र\s*सूची/],
  },
  {
    path: "/classes",
    label: "Classes",
    labelGu: "વર્ગો",
    patterns: [/\bclass(?:es)?\b/i, /વર્ગ(?:ો)?/, /ધોરણ/, /कक्षा/],
  },
  {
    path: "/attendance",
    label: "Attendance",
    labelGu: "હાજરી",
    patterns: [/\battendance\b/i, /હાજરી/, /उपस्थिति/, /हाजिरी/],
  },
  {
    path: "/results/entry",
    label: "Marks Entry",
    labelGu: "માર્ક્સ એન્ટ્રી",
    patterns: [/\bmarks?\s*entry/i, /\benter\s*marks?/i, /માર્ક(?:સ)?\s*એન્ટ્રી/],
  },
  {
    path: "/results",
    label: "Results",
    labelGu: "પરિણામ",
    patterns: [/\bresults?\b/i, /પરિણામ/, /રિઝલ્ટ/, /रिजल्ट/],
  },
  {
    path: "/events",
    label: "Event Passes",
    labelGu: "ઇવેન્ટ પાસ",
    patterns: [/\bevent\s*pass(?:es)?/i, /\bevents?\b/i, /ઇવેન્ટ\s*પાસ/, /ઈવેન્ટ/, /इवेंट\s*पास/],
  },
  {
    path: "/certificates",
    label: "Certificates Hub",
    labelGu: "પ્રમાણપત્ર હબ",
    patterns: [/\bcertificates?\b/i, /પ્રમાણપત્ર/, /सर्टिफिकेट/],
  },
  {
    path: "/accounting",
    label: "Accounting",
    labelGu: "હિસાબ",
    patterns: [/\baccounting\b/i, /\bvouchers?\b/i, /હિસાબ/, /વાઉચર/, /अकाउंट/],
  },
  {
    path: "/notices",
    label: "Notices",
    labelGu: "નોટિસ",
    patterns: [/\bnotices?\b/i, /નોટિસ/, /सूचना/],
  },
  {
    path: "/timetable",
    label: "Timetable",
    labelGu: "ટાઇમટેબલ",
    patterns: [/\btimetable\b/i, /ટાઇમટેબલ/, /સમયપત્રક/],
  },
  {
    path: "/activity/changes",
    label: "Change History",
    labelGu: "કોણે શું બદલ્યું",
    patterns: [/\bchange\s*log/i, /\bhistory\b/i, /કોણે\s*શું\s*બદલ્યું/, /હિસ્ટ્રી/, /इतिहास/],
  },
  {
    path: "/staff",
    label: "Staff",
    labelGu: "સ્ટાફ",
    patterns: [/\bstaff\b/i, /સ્ટાફ/, /શિક્ષકો/, /स्टाफ/],
  },
];

const FIELD_PATTERNS: Array<{
  field: VoiceEditableField;
  patterns: RegExp[];
}> = [
  {
    field: "nativePlace",
    patterns: [/(?:native\s*place|native|વતન|वतन)/i],
  },
  {
    field: "birthPlace",
    patterns: [/(?:birth\s*place|place\s*of\s*birth|જન્મ\s*સ્થળ|જન્મસ્થળ|जन्म\s*स्थान)/i],
  },
  {
    field: "motherName",
    patterns: [/(?:mother(?:'s)?\s*name|mother|માતા(?:નું)?\s*નામ|માતા|माता\s*का\s*नाम)/i],
  },
  {
    field: "mobileNumber",
    patterns: [/(?:mobile\s*(?:no\.?|number)?|phone|મોબાઇલ|ફોન|मोबाइल)/i],
  },
  {
    field: "admissionDate",
    patterns: [/(?:admission\s*date|date\s*of\s*admission|પ્રવેશ\s*તારીખ|પ્રવેશ|प्रवेश\s*तारीख)/i],
  },
  {
    field: "leavingDate",
    patterns: [/(?:leaving\s*date|date\s*of\s*leaving|શાળા\s*છોડ્યા\s*તારીખ|શાળા\s*છોડવાની\s*તારીખ)/i],
  },
  {
    field: "reason",
    patterns: [/(?:reason(?:\s*for\s*leaving)?|કારણ|શાળા\s*છોડ્યાનું\s*કારણ|कारण)/i],
  },
  {
    field: "progress",
    patterns: [/(?:progress|પ્રગતિ|प्रगति)/i],
  },
  {
    field: "conduct",
    patterns: [/(?:conduct|વર્તણૂંક|વર્તણૂક|વર્તન|आचरण)/i],
  },
  {
    field: "remarks",
    patterns: [/(?:remarks?|નોંધ|વિશેષ\s*નોંધ|રિમાર્ક|टिप्पणी)/i],
  },
];

function stripCommandFiller(value: string): string {
  return value
    .replace(
      /^(?:માં|મા|ને|નું|ની|ના|છે|કરો|રાખો|લખો|ઉમેરો|બદલો|સેટ\s*કરો|करो|रखो|लिखो|डालें|बदलें|to|as|is|=|:|-)+\s*/gi,
      "",
    )
    .replace(/\s*(?:કરો|રાખો|લખો|ઉમેરો|બદલો|સેટ\s*કરો|સાચવો|करो|रखो|लिखो|सेव\s*करो|save|set|update)$/gi, "")
    .trim();
}

export const SUBJECT_SYNONYMS: Array<{ canonical: string[]; match: RegExp }> = [
  { canonical: ["Gujarati", "ગુજરાતી"], match: /(?:gujarati|gujrati|ગુજરાતી|गुजराती)/i },
  { canonical: ["English", "અંગ્રેજી"], match: /(?:english|અંગ્રેજી|ઈંગ્લીશ|અંગ્રેજીમાં|अंग्रेजी|इंग्लिश)/i },
  { canonical: ["Maths", "Mathematics", "ગણિત"], match: /(?:math(?:s|ematics)?|ગણિત|गणित)/i },
  { canonical: ["Science", "વિજ્ઞાન"], match: /(?:science(?:\s*&\s*tech)?|વિજ્ઞાન|વિજ્ઞાન\s*અને\s*ટેકનોલોજી|विज्ञान)/i },
  { canonical: ["Social Science", "SS", "સામાજિક વિજ્ઞાન"], match: /(?:social\s*science|s\.?\s*s\.?|સામાજિક\s*વિજ્ઞાન|સામાજીક|सामाजिक\s*विज्ञान)/i },
  { canonical: ["Hindi", "હિન્દી"], match: /(?:hindi|હિન્દી|હિંદી|हिंदी|हिन्दी)/i },
  { canonical: ["Sanskrit", "સંસ્કૃત"], match: /(?:sanskrit|સંસ્કૃત|संस्कृत)/i },
  { canonical: ["Computer", "કમ્પ્યુટર"], match: /(?:computer|કમ્પ્યુટર|કોમ્પ્યુટર|कंप्यूटर)/i },
  { canonical: ["Environment", "Paryavaran", "પર્યાવરણ"], match: /(?:environment|paryavaran|પર્યાવરણ|પયાવરણ|पर्यावरण)/i },
  { canonical: ["Drawing", "Chitra", "ચિત્ર"], match: /(?:drawing|chitra|ચિત્ર|चित्र)/i },
  { canonical: ["PT", "Physical Education", "પી.ટી."], match: /(?:physical|\bp\.?\s*t\.?\b|પી\.?\s*ટી\.?|યોગ)/i },
  { canonical: ["Physics", "ભૌતિક વિજ્ઞાન"], match: /(?:physics|ભૌતિક)/i },
  { canonical: ["Chemistry", "રસાયણ વિજ્ઞાન"], match: /(?:chemistry|રસાયણ)/i },
  { canonical: ["Biology", "જીવ વિજ્ઞાન"], match: /(?:biology|જીવ)/i },
  { canonical: ["Account", "નામાનાં મૂળતત્ત્વો", "Accountancy"], match: /(?:account(?:ancy|s)?|નામાના)/i },
  { canonical: ["Statistics", "આંકડાશાસ્ત્ર"], match: /(?:statistics|stat|આંકડા)/i },
  { canonical: ["Economics", "અર્થશાસ્ત્ર"], match: /(?:economics|અર્થશાસ્ત્ર)/i },
];

function extractMarksCommand(
  text: string,
  studentQuery?: string,
): VoiceActionTarget | null {
  const isAbsent = /\babsent\b|ગેરહાજર|अनुपस्थित/i.test(text);
  const marksCue =
    /\bmarks?\b|માર્ક(?:સ|્સ)?|માર્ક|ગુણ|ઉમેરો|લખો|અપડેટ|अंक|नंबर/i.test(text);

  for (const subj of SUBJECT_SYNONYMS) {
    const m = subj.match.exec(text);
    if (!m) continue;
    const remainder = (text.slice(0, m.index) + " " + text.slice(m.index + m[0].length)).trim();
    const numMatch = remainder.match(/(\d{1,3}(?:\.\d+)?)/);
    if (isAbsent) {
      return {
        type: "marks_update",
        subjectQuery: subj.canonical[0],
        marks: null,
        isAbsent: true,
        studentQuery,
      };
    }
    if (numMatch && (marksCue || text.split(/\s+/).length <= 5)) {
      return {
        type: "marks_update",
        subjectQuery: subj.canonical[0],
        marks: Number(numMatch[1]),
        isAbsent: false,
        studentQuery,
      };
    }
  }
  return null;
}

/**
 * Parse natural spoken Gujarati / Hindi / English text into a structured portal command.
 */
export function parseVoiceCommand(
  rawText: string,
  hasActiveStudent = false,
): VoiceActionTarget {
  const normalized = normalizeVoiceText(rawText);
  if (!normalized) return { type: "help" };

  if (
    /^(?:stop|close|exit|cancel|bye(?:\s*school)?|બંધ\s*કરો|બસ|રદ\s*કરો|बंद\s*करो|रुको)$/i.test(
      normalized,
    )
  ) {
    return { type: "stop" };
  }

  if (/^(?:help|હેલ્પ(?:\s*કરો)?|મદદ(?:\s*કરો)?|શું\s*કરી\s*શકે|हेल्प|मदद(?:\s*करो)?|क्या\s*कर\s*सकते)$/i.test(normalized)) {
    return { type: "help" };
  }

  if (/(?:^|\b)(?:print\s*(?:karo|page|it)?|છાપો|પ્રિન્ટ\s*કરો|પ્રિન્ટ|प्रिंट\s*करो)(?:\b|$)/i.test(normalized)) {
    return { type: "print" };
  }

  if (/^(?:go\s*back|back|પાછા\s*જાઓ|પાછા|पीछे\s*जाओ)$/i.test(normalized)) {
    return { type: "back" };
  }

  if (/(?:gujarati\s*language|switch\s*to\s*gujarati|ગુજરાતી\s*ભાષા|ગુજરાતી\s*કરો|ગુજરાતીમાં\s*કરો)/i.test(normalized)) {
    return { type: "locale", locale: "gu" };
  }

  if (/(?:english\s*language|english\s*mode|switch\s*to\s*english|અંગ્રેજી\s*કરો|અંગ્રેજી\s*ભાષા)/i.test(normalized)) {
    return { type: "locale", locale: "en" };
  }

  const { grNumber, cleanedWithoutGr } = extractStudentReference(normalized);
  const pureDigits = isPureDigitsCommand(normalized);
  if (pureDigits) {
    return { type: "lookup_student", query: pureDigits, isGr: true };
  }

  // Try field updates ("native place વ્યારા લખો", "GR 6731 birth place વ્યારા કરો")
  for (const fp of FIELD_PATTERNS) {
    for (const pat of fp.patterns) {
      const m = pat.exec(cleanedWithoutGr);
      if (!m) continue;
      let val = stripCommandFiller(cleanedWithoutGr.slice(m.index + m[0].length));
      if (!val) continue;
      if (fp.field === "admissionDate" || fp.field === "leavingDate") {
        if (parseFlexibleDateParts(val)) val = formatDateDMYSlash(val);
      } else if (fp.field === "mobileNumber") {
        const digits = val.replace(/\D/g, "");
        if (digits.length >= 10) val = digits.slice(-10);
      } else if (fp.field === "birthPlace" || fp.field === "nativePlace" || fp.field === "motherName") {
        // Auto-convert Gujarati transliteration if user said English phrase
        if (/[A-Za-z]/.test(val) && !/[\u0A80-\u0AFF]/.test(val)) {
          val = `${val}|||${lcGuText(val)}`;
        }
      }
      return {
        type: "field_update",
        field: fp.field,
        value: val,
        studentQuery: grNumber || undefined,
      };
    }
  }

  // Try subject + marks update ("ગુજરાતીમાં 85 માર્ક્સ", "GR 6731 Maths 92")
  const marksIntent = extractMarksCommand(cleanedWithoutGr, grNumber || undefined);
  if (marksIntent) {
    return marksIntent;
  }

  // General navigation when no specific student/GR is targeted
  if (!grNumber && !hasActiveStudent) {
    for (const nav of NAV_ROUTES) {
      if (nav.patterns.some((p) => p.test(normalized))) {
        return { type: "navigate", path: nav.path, label: nav.label, labelGu: nav.labelGu };
      }
    }
  }

  // If explicit GR or active student was referenced alongside a document/action keyword
  for (const dp of DOC_PATTERNS) {
    if (dp.patterns.some((p) => p.test(cleanedWithoutGr))) {
      // Check if an unprefixed student name/GR was mentioned alongside document keyword
      const fallbackNum = cleanedWithoutGr.match(/\b(\d{2,8})\b/)?.[1];
      return {
        type: "student_doc",
        doc: dp.doc,
        studentQuery: grNumber || fallbackNum || undefined,
      };
    }
  }

  // General navigation ("events", "students", "attendance", "notices", etc.)
  if (!grNumber) {
    for (const nav of NAV_ROUTES) {
      if (nav.patterns.some((p) => p.test(normalized))) {
        return { type: "navigate", path: nav.path, label: nav.label, labelGu: nav.labelGu };
      }
    }
  }

  if (grNumber) {
    return { type: "lookup_student", query: grNumber, isGr: true };
  }

  // Student lookup by name ("વિદ્યાર્થી અંકિતા", "અંકિતા શિંદે")
  const strippedLookup = normalized
    .replace(/(?:^|\b)(?:find|search|open|show|select|student|વિદ્યાર્થી|શોધો|બતાવો|ખોલો|छात्र|खोजो)(?:\b|$)/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (strippedLookup.length >= 2) {
    return {
      type: "lookup_student",
      query: strippedLookup,
      isGr: /^\d+$/.test(strippedLookup),
    };
  }

  if (!hasActiveStudent) {
    return { type: "lookup_student", query: normalized, isGr: /^\d+$/.test(normalized) };
  }

  return { type: "help" };
}
