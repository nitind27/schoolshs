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
  return toLatinDigits(String(raw || ""))
    .replace(/[०-९]/g, (ch) => DEVANAGARI_TO_LATIN[ch] ?? ch)
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Phonetic + multi-script wake word regex:
 * Covers Chrome gu-IN / hi-IN / en-IN transcripts for "Hey School", "Hyy School", "Hi School", etc.
 */
const WAKE_WORD_RE =
  /(?:^|[\s,.;:!?])(?:(?:hey|hyy|hy|hi|hii|he|ok|okay|high|my|i|a|ai|oye|hello)\s+)?(?:school|skool|scool|skul)(?=$|[\s,.;:!?])|(?:^|[\s,.;:!?])(?:hey|hyy|hi|હે|હેય|હાય|હાઈ)\s*(?:cool|કુલ|કૂલ)(?=$|[\s,.;:!?])|(?:^|[\s,.;:!?])(?:(?:હે|હેય|હેઈ|હાય|હાઈ|હૈ|હેલો|ઓકે|માય|એ|હાઇ)\s*)?(?:સ્કૂલ|સ્કુલ|સકુલ|ઈસ્કૂલ|ઇસ્કૂલ)(?=$|[\s,.;:!?])|(?:^|[\s,.;:!?])(?:(?:हे|हेय|हाय|हाई|है|हेलो|ओके|माय|ए)\s*)?(?:स्कूल|स्कुल|इस्कूल)(?=$|[\s,.;:!?])|(?:^|[\s,.;:!?])(?:હેસ્કૂલ|હાયસ્કૂલ|હેયસ્કૂલ|હાઈસ્કૂલ|હેસ્કુલ|हेस्कूल|हायस्कूल)(?=$|[\s,.;:!?])/i;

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
  | "remarks"
  | "outwardNo";

export type VoicePageActionKind = "load_data" | "preview" | "save";

export type VoiceActionTarget =
  | { type: "stop" }
  | { type: "help" }
  | { type: "print" }
  | { type: "back" }
  | { type: "locale"; locale: "gu" | "en" }
  | { type: "page_action"; action: VoicePageActionKind }
  | { type: "daily_summary"; focus?: "attendance" | "students" | "general" }
  | { type: "navigate"; path: string; label: string; labelGu: string }
  | {
      type: "student_doc";
      doc: "lc" | "bonafide" | "character" | "gr" | "profile" | "edit" | "analysis" | "marks";
      studentQuery?: string;
    }
  | {
      type: "marks_update";
      subjectQuery: string;
      marks: number | null;
      isAbsent: boolean;
      studentQuery?: string;
    }
  | {
      type: "field_update";
      field: VoiceEditableField;
      value: string;
      studentQuery?: string;
    }
  | { type: "lookup_student"; query: string; isGr: boolean };

export type CompiledVoicePlan = {
  steps: VoiceActionTarget[];
  summaryEn: string;
  summaryGu: string;
};

function extractStudentReference(text: string): { grNumber: string | null; cleanedWithoutGr: string } {
  const explicitGr = text.match(
    /(?:g\.?\s*r\.?\s*(?:no\.?|number|નંબર|નં\.?)?|જીઆર\s*(?:નંબર|નં\.?)?|जीआर\s*(?:नंबर|नं\.?)?)\s*[:#-]?\s*(\d{1,8})/i,
  );
  if (explicitGr && explicitGr.index != null) {
    const cleaned = (
      text.slice(0, explicitGr.index) +
      " " +
      text.slice(explicitGr.index + explicitGr[0].length)
    )
      .replace(/\s+/g, " ")
      .trim();
    return { grNumber: explicitGr[1], cleanedWithoutGr: cleaned };
  }

  const connectorGr = text.match(
    /(?:^|\s)(\d{1,7})\s+(?:no|nu|ni|na|ne|ma|ka|ki|ke|ko|me|mein|નો|નું|ની|ના|ને|માં|માટે|કા|કી|કે|કો|में|का|की|के|को|के\s*लिए)(?=$|\s)/i,
  );
  if (connectorGr && connectorGr.index != null) {
    const num = connectorGr[1];
    const start = connectorGr.index;
    const end = start + connectorGr[0].length;
    const cleaned = (text.slice(0, start) + " " + text.slice(end)).replace(/\s+/g, " ").trim();
    return { grNumber: num, cleanedWithoutGr: cleaned };
  }

  const leadingMultiWordGr = text.match(/^(\d{3,7})\s+(?=\S)/);
  if (leadingMultiWordGr) {
    const num = leadingMultiWordGr[1];
    const cleaned = text.slice(leadingMultiWordGr[0].length).trim();
    return { grNumber: num, cleanedWithoutGr: cleaned };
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
      /(?:^|[\s,.;:!?])(?:l\.?\s*c\.?|t\.?\s*c\.?)(?=$|[\s,.;:!?])/i,
      /leaving\s*cert/i,
      /transfer\s*cert/i,
      /એલ\.?\s*સી/,
      /લિવિંગ/,
      /લીવીંગ/,
      /શાળા\s*છોડ્યા/,
      /एल\.?\s*सी/,
      /टी\.?\s*सी/,
      /लिविंग/,
    ],
  },
  {
    doc: "bonafide",
    patterns: [/bonafide/i, /bona\s*fide/i, /bonafaid/i, /બોનાફાઈડ/, /બોનાફાઇડ/, /बोनाफाइड/],
  },
  {
    doc: "character",
    patterns: [/character/i, /charitra/i, /કેરેક્ટર/, /ચરિત્ર/, /ચારિત્ર્ય/, /कैरेक्टर/, /चरित्र/],
  },
  {
    doc: "gr",
    patterns: [
      /general\s*register/i,
      /\bgr\s*register\b/i,
      /\bgr\s*book\b/i,
      /જનરલ\s*રજિસ્ટર/,
      /જનરલ\s*રજીસ્ટર/,
      /जनरल\s*रजिस्टर/,
    ],
  },
  {
    doc: "analysis",
    patterns: [
      /\bresults?\b/i,
      /\bmarksheets?\b/i,
      /\bparinam\b/i,
      /પરિણામ/,
      /રિઝલ્ટ/,
      /માર્કશીટ/,
      /रिजल्ट/,
      /मार्कशीट/,
    ],
  },
  {
    doc: "marks",
    patterns: [
      /\b(?:add|enter|open|update|dal|dalo|rakh|rakho)?\s*marks?\b/i,
      /માર્ક(?:સ)?\s*(?:ઉમેરો|લખો|એન્ટ્રી|ખોલો|નાખો)?/,
      /માર્કસ/,
      /मार्क(?:्स)?/,
      /अंक\s*(?:डालें|जोड़ें)?/,
    ],
  },
  {
    doc: "edit",
    patterns: [/\bedit\b/i, /\bsudharo\b/i, /\bbadlo\b/i, /સુધારો/, /બદલો/, /ફેરફાર/, /सुधार/, /बदलें/],
  },
  {
    doc: "profile",
    patterns: [
      /\bprofile\b/i,
      /\bdetails?\b/i,
      /\bvigat\b/i,
      /\bjankari\b/i,
      /\bdocuments?\b/i,
      /પ્રોફાઈલ/,
      /વિગત/,
      /ડોક્યુમેન્ટ/,
    ],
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
    patterns: [
      /\bnew\s*student/i,
      /\badd\s*student/i,
      /\badmission\b/i,
      /\bnavo\s*vidyarthi\b/i,
      /નવો\s*વિદ્યાર્થી/,
      /પ્રવેશ/,
      /नया\s*छात्र/,
    ],
  },
  {
    path: "/students/roll-numbers",
    label: "Roll Numbers",
    labelGu: "રોલ નંબર",
    patterns: [/\broll\s*numbers?\b/i, /રોલ\s*નંબર/, /रोल\s*नंबर/],
  },
  {
    path: "/students/scholarship-gaps",
    label: "Scholarship Tracker",
    labelGu: "શિષ્યવૃત્તિ",
    patterns: [/\bscholarship/i, /શિષ્યવૃત્તિ/, /સ્કોલરશીપ/, /छात्रवृत्ति/],
  },
  {
    path: "/students/board-records",
    label: "Board Records",
    labelGu: "બોર્ડ રેકોર્ડ",
    patterns: [/\bboard\s*records?\b/i, /બોર્ડ\s*રેકોર્ડ/],
  },
  {
    path: "/students",
    label: "Students",
    labelGu: "વિદ્યાર્થીઓ",
    patterns: [
      /\bstudents?\s*(?:list|page)?\b/i,
      /\bvidyarthi\s*list\b/i,
      /વિદ્યાર્થીઓ/,
      /વિદ્યાર્થી\s*(?:યાદી|લિસ્ટ)/,
      /छात्र\s*सूची/,
    ],
  },
  {
    path: "/classes",
    label: "Classes",
    labelGu: "વર્ગો",
    patterns: [/\bclass(?:es)?\b/i, /\bdhoran\b/i, /વર્ગ(?:ો)?/, /ધોરણ/, /कक्षा/],
  },
  {
    path: "/subjects",
    label: "Subjects",
    labelGu: "વિષયો",
    patterns: [/\bsubjects?\b/i, /\bvishay\b/i, /વિષયો/, /વિષય\s*લિસ્ટ/],
  },
  {
    path: "/attendance/reports",
    label: "Attendance Reports",
    labelGu: "હાજરી રિપોર્ટ",
    patterns: [/\battendance\s*reports?\b/i, /\bhajri\s*report\b/i, /હાજરી\s*રિપોર્ટ/],
  },
  {
    path: "/certificates/daily-attendance-book",
    label: "Daily Attendance Book",
    labelGu: "દૈનિક હાજરી નોંધ",
    patterns: [/\bdaily\s*attendance/i, /\battendance\s*book/i, /દૈનિક\s*હાજરી/],
  },
  {
    path: "/certificates/monthly-attendance",
    label: "Monthly Attendance",
    labelGu: "માસિક હાજરી પત્રક",
    patterns: [/\bmonthly\s*attendance/i, /\bmasik\s*hajri/i, /માસિક\s*હાજરી/],
  },
  {
    path: "/attendance",
    label: "Attendance",
    labelGu: "હાજરી",
    patterns: [/\battendance\b/i, /\bhajri\b/i, /\bhajari\b/i, /હાજરી/, /उपस्थिति/, /हाजिरी/],
  },
  {
    path: "/exams",
    label: "Exams",
    labelGu: "પરીક્ષાઓ",
    patterns: [/\bexams?\b/i, /\bpariksha\b/i, /પરીક્ષા(?:ઓ)?/, /परीक्षा/],
  },
  {
    path: "/exam-seat-numbers",
    label: "Exam Seat Numbers",
    labelGu: "પરીક્ષા બેઠક નંબર",
    patterns: [/\bseat\s*numbers?\b/i, /\bexam\s*seat\b/i, /બેઠક\s*નંબર/],
  },
  {
    path: "/exam-id-cards",
    label: "Exam Hall Tickets",
    labelGu: "પરીક્ષા હોલ ટિકિટ",
    patterns: [/\bhall\s*tickets?\b/i, /\bexam\s*id\s*cards?\b/i, /\badmit\s*cards?\b/i, /હોલ\s*ટિકિટ/],
  },
  {
    path: "/id-cards",
    label: "Student ID Cards",
    labelGu: "વિદ્યાર્થી આઈડી કાર્ડ",
    patterns: [/\bid\s*cards?\b/i, /\bidentity\s*cards?\b/i, /આઈડી\s*કાર્ડ/, /ઓળખપત્ર/],
  },
  {
    path: "/results/gun-patrak",
    label: "Gun Patrak",
    labelGu: "ગુણ પત્રક",
    patterns: [/\bgun\s*patrak\b/i, /ગુણ\s*પત્રક/, /ગુણપત્રક/],
  },
  {
    path: "/results/entry",
    label: "Marks Entry",
    labelGu: "માર્ક્સ એન્ટ્રી",
    patterns: [
      /\bmarks?\s*entry\b/i,
      /\benter\s*marks?\b/i,
      /માર્ક(?:સ)?\s*એન્ટ્રી/,
      /માર્ક(?:સ)?\s*નાખવા/,
    ],
  },
  {
    path: "/results",
    label: "Results",
    labelGu: "પરિણામ",
    patterns: [/\bresults?\b/i, /\bparinam\b/i, /પરિણામ/, /રિઝલ્ટ/, /रिजल्ट/],
  },
  {
    path: "/events",
    label: "Event Passes",
    labelGu: "ઇવેન્ટ પાસ",
    patterns: [
      /\bevent\s*pass(?:es)?/i,
      /\bevents?\b/i,
      /\bannual\s*function\b/i,
      /ઇવેન્ટ\s*પાસ/,
      /ઈવેન્ટ/,
      /વાર્ષિકોત્સવ/,
      /इवेंट\s*पास/,
    ],
  },
  {
    path: "/certificates",
    label: "Certificates Hub",
    labelGu: "પ્રમાણપત્ર હબ",
    patterns: [/\bcertificates?\b/i, /\bpramanpatra\b/i, /પ્રમાણપત્ર/, /सर्टिफिकेट/],
  },
  {
    path: "/staff/payroll",
    label: "Staff Payroll & Salary",
    labelGu: "સ્ટાફ પગાર",
    patterns: [/\bpayroll\b/i, /\bsalary\b/i, /\bpagar\b/i, /પગાર/, /સેલેરી/, /वेतन/],
  },
  {
    path: "/staff/holidays",
    label: "Holidays Calendar",
    labelGu: "રજા કેલેન્ડર",
    patterns: [/\bholidays?\b/i, /\braja\b/i, /રજા(?:ઓ)?/, /છુટ્ટી/, /छुट्टी/],
  },
  {
    path: "/staff/attendance",
    label: "Staff Attendance",
    labelGu: "સ્ટાફ હાજરી",
    patterns: [/\bstaff\s*attendance\b/i, /સ્ટાફ\s*હાજરી/],
  },
  {
    path: "/staff",
    label: "Staff",
    labelGu: "સ્ટાફ",
    patterns: [/\bstaff\b/i, /\bteachers?\b/i, /\bshikshak\b/i, /સ્ટાફ/, /શિક્ષકો/, /स्टाफ/],
  },
  {
    path: "/accounting/vouchers/new",
    label: "New Accounting Voucher",
    labelGu: "નવું વાઉચર",
    patterns: [/\bnew\s*voucher\b/i, /\bvoucher\b/i, /વાઉચર/, /नया\s*वाउचर/],
  },
  {
    path: "/accounting/day-book",
    label: "Day Book",
    labelGu: "રોજમેળ",
    patterns: [/\bday\s*book\b/i, /\brojmelo\b/i, /રોજમેળ/],
  },
  {
    path: "/accounting",
    label: "Accounting",
    labelGu: "હિસાબ",
    patterns: [/\baccounting\b/i, /\bhisab\b/i, /\bfees?\b/i, /હિસાબ/, /ફી/, /अकाउंट/],
  },
  {
    path: "/notices",
    label: "Notices",
    labelGu: "નોટિસ",
    patterns: [/\bnotices?\b/i, /\bcircular\b/i, /નોટિસ/, /सूचना/],
  },
  {
    path: "/timetable",
    label: "Timetable",
    labelGu: "ટાઇમટેબલ",
    patterns: [/\btimetable\b/i, /\btime\s*table\b/i, /ટાઇમટેબલ/, /સમયપત્રક/],
  },
  {
    path: "/gallery",
    label: "Photo Gallery",
    labelGu: "ફોટો ગેલેરી",
    patterns: [/\bgallery\b/i, /\bphotos?\b/i, /ગેલેરી/, /ફોટા/],
  },
  {
    path: "/chat",
    label: "Staff Chat",
    labelGu: "સ્ટાફ ચેટ",
    patterns: [/\bchat\b/i, /\bmessages?\b/i, /ચેટ/, /મેસેજ/],
  },
  {
    path: "/activity/changes",
    label: "Change History",
    labelGu: "કોણે શું બદલ્યું",
    patterns: [/\bchange\s*log/i, /\bhistory\b/i, /કોણે\s*શું\s*બદલ્યું/, /હિસ્ટ્રી/, /इतिहास/],
  },
  {
    path: "/profile",
    label: "My Profile",
    labelGu: "મારી પ્રોફાઇલ",
    patterns: [/\bmy\s*profile\b/i, /મારી\s*પ્રોફાઇલ/],
  },
];

const FIELD_PATTERNS: Array<{
  field: VoiceEditableField;
  patterns: RegExp[];
}> = [
  {
    field: "nativePlace",
    patterns: [/(?:native\s*place|native|vatan|વતન|वतन)/i],
  },
  {
    field: "birthPlace",
    patterns: [
      /(?:birth\s*place|place\s*of\s*birth|janam?\s*sthal|janm\s*sthal|જન્મ\s*સ્થળ|જન્મસ્થળ|जन्म\s*स्थान)/i,
    ],
  },
  {
    field: "motherName",
    patterns: [
      /(?:mother(?:'s)?\s*name|mata\s*(?:nu|no|ka)?\s*naam|mother|માતા(?:નું)?\s*નામ|માતા|माता\s*का\s*नाम)/i,
    ],
  },
  {
    field: "mobileNumber",
    patterns: [/(?:mobile\s*(?:no\.?|number)?|phone\s*(?:no\.?|number)?|મોબાઇલ(?:\s*નંબર)?|ફોન|मोबाइल)/i],
  },
  {
    field: "admissionDate",
    patterns: [/(?:admission\s*date|date\s*of\s*admission|પ્રવેશ\s*તારીખ|દાખલ\s*તારીખ|પ્રવેશ|प्रवेश\s*तारीख)/i],
  },
  {
    field: "leavingDate",
    patterns: [/(?:leaving\s*date|date\s*of\s*leaving|શાળા\s*છોડ્યા\s*તારીખ|શાળા\s*છોડવાની\s*તારીખ)/i],
  },
  {
    field: "reason",
    patterns: [/(?:reason(?:\s*for\s*leaving)?|karan|કારણ|શાળા\s*છોડ્યાનું\s*કારણ|कारण)/i],
  },
  {
    field: "progress",
    patterns: [/(?:progress|pragati|પ્રગતિ|प्रगति)/i],
  },
  {
    field: "conduct",
    patterns: [/(?:conduct|vartanuk|વર્તણૂંક|વર્તણૂક|વર્તન|आचरण)/i],
  },
  {
    field: "remarks",
    patterns: [/(?:remarks?|nondh|નોંધ|વિશેષ\s*નોંધ|રિમાર્ક|टिप्पणी)/i],
  },
  {
    field: "outwardNo",
    patterns: [/(?:outward\s*(?:no\.?|number)?|જાવક\s*(?:નંબર|નં\.?)?)/i],
  },
];

function stripCommandFiller(value: string): string {
  return value
    .replace(
      /^(?:is|as|to|in|at|for|no|nu|ni|na|ne|ma|ka|ki|ke|ko|me|mein|છે|કે|નો|નું|ની|ના|ને|માં|માટે|કા|કી|કે|કો|में|का|की|के|को|है|=|:|-)+\s+/gi,
      "",
    )
    .replace(
      /(?:^|\s+)(?:karo|kardo|kar\s*do|rakh\s*do|rakho|likho|dal\s*do|daal\s*do|set|update|save|lakho|kholo|banao|nikalo|dikhao|muko|aapo|કરો|લખો|રાખો|સેવ|સુધારો|બદલો|મૂકો|આપો|કરી\s*નાખો|करो|लिखो|रखो|बदलो|है)\s*$/gi,
      "",
    )
    .trim();
}

export const SUBJECT_SYNONYMS: Array<{ canonical: string[]; match: RegExp }> = [
  { canonical: ["Gujarati", "ગુજરાતી"], match: /\bguj(?:arati|rati)?\b|ગુજરાતી|ગુજ|गुजराती/i },
  { canonical: ["Hindi", "હિન્દી"], match: /\bhindi\b|હિન્દી|हिन्दी|हिंदी/i },
  { canonical: ["English", "અંગ્રેજી"], match: /\beng(?:lish)?\b|\bangrej[iy]\b|અંગ્રેજી|अंग्रेजी/i },
  {
    canonical: ["Mathematics", "Maths", "ગણિત"],
    match: /\bmath(?:s|ematics)?\b|\bganit\b|ગણિત|गणित/i,
  },
  {
    canonical: ["Science", "વિજ્ઞાન"],
    match: /\bsci(?:ence)?\b|\bvigyan\b|\bvignan\b|વિજ્ઞાન|विज्ञान/i,
  },
  {
    canonical: ["Social Science", "સામાજિક વિજ્ઞાન"],
    match: /\bsocial\b|\bs\.?\s*s\.?\b|\bsst\b|\bsamaj(?:ik)?\b|સામાજિક|સામાજીક|સમાજવિદ્યા|सामाजिक/i,
  },
  {
    canonical: ["Sanskrit", "સંસ્કૃત"],
    match: /\bsanskr[iu]t\b|સંસ્કૃત|संस्कृत/i,
  },
  {
    canonical: ["Computer", "કોમ્પ્યુટર"],
    match: /\bcomp(?:uter)?\b|કોમ્પ્યુટર|કમ્પ્યુટર|कंप्यूटर/i,
  },
  {
    canonical: ["Drawing", "ચિત્ર"],
    match: /\bdrawing\b|\bart\b|\bchitra\b|ચિત્ર|चित्र/i,
  },
  {
    canonical: ["PT", "P.T.", "શારીરિક શિક્ષણ"],
    match: /\bp\.?\s*t\.?\b|\bphysical\b|શારીરિક/i,
  },
  {
    canonical: ["Environment", "પર્યાવરણ"],
    match: /\benv(?:s|ironment)?\b|\bparyavaran\b|પર્યાવરણ/i,
  },
];

function extractAllMarksCommands(
  text: string,
  studentQuery?: string,
): VoiceActionTarget[] {
  const isAbsent = /(?:absent|\bab\b|ગેરહાજર|ગેર\s*હાજર|अनुपस्थित|गैर\s*हाजिर)/i.test(text);
  const marksCue =
    /(?:marks?|score|number|ank|માર્ક(?:સ)?|માર્કસ|અંક|ઉમેરો|લખો|રાખો|નાખો|સુધારો|બદલો|મૂકો|આપો|dal|dalo|rakh|rakho|set|add|update|mark|करो|मार्क(?:्स)?|अंक|नंबर|में|मा|મા)/i.test(
      text,
    );

  // Find every subject occurrence ordered by position so multiple subjects can be paired cleanly
  const hits: Array<{ canonical: string; index: number; end: number }> = [];
  for (const subj of SUBJECT_SYNONYMS) {
    const m = subj.match.exec(text);
    if (m) {
      hits.push({ canonical: subj.canonical[0], index: m.index, end: m.index + m[0].length });
    }
  }
  if (!hits.length) return [];
  hits.sort((a, b) => a.index - b.index);

  const out: VoiceActionTarget[] = [];
  for (let i = 0; i < hits.length; i++) {
    const cur = hits[i];
    const prevEnd = i === 0 ? 0 : hits[i - 1].end;
    const nextStart = i + 1 < hits.length ? hits[i + 1].index : text.length;
    const windowAfter = text.slice(cur.end, nextStart).trim();
    const windowBefore = text.slice(prevEnd, cur.index).trim();
    const numAfter = windowAfter.match(/(\d{1,3}(?:\.\d+)?)/);
    const numBefore = !numAfter ? windowBefore.match(/(\d{1,3}(?:\.\d+)?)(?:\s*(?:marks?|માર્ક(?:સ)?|અંક|number)?)?\s*$/i) : null;
    const numMatch = numAfter || numBefore;

    if (isAbsent && hits.length === 1) {
      out.push({
        type: "marks_update",
        subjectQuery: cur.canonical,
        marks: null,
        isAbsent: true,
        studentQuery,
      });
    } else if (numMatch && (marksCue || hits.length > 1 || text.split(/\s+/).length <= 5)) {
      out.push({
        type: "marks_update",
        subjectQuery: cur.canonical,
        marks: Number(numMatch[1]),
        isAbsent: false,
        studentQuery,
      });
    }
  }
  return out;
}

function formatFieldVal(field: VoiceEditableField, rawVal: string): string {
  let val = stripCommandFiller(rawVal);
  if (!val) return "";
  if (field === "admissionDate" || field === "leavingDate") {
    if (parseFlexibleDateParts(val)) val = formatDateDMYSlash(val);
  } else if (field === "mobileNumber") {
    const digits = val.replace(/\D/g, "");
    if (digits.length >= 10) val = digits.slice(-10);
  } else if (field === "birthPlace" || field === "nativePlace" || field === "motherName") {
    if (/[A-Za-z]/.test(val) && !/[\u0A80-\u0AFF]/.test(val)) {
      val = `${val}|||${lcGuText(val)}`;
    }
  }
  return val;
}

function extractFieldUpdate(
  cleanedText: string,
  studentQuery?: string,
): VoiceActionTarget | null {
  // Strip leading doc prefix words like "LC માં" / "in LC" / "એલસીમાં" when user says "LC માં વતન વ્યારા લખો"
  const withoutDocPrefix = cleanedText
    .replace(
      /^(?:in\s*)?(?:l\.?\s*c\.?|leaving\s*cert(?:ificate)?|એલ\.?\s*સી|લિવિંગ\s*સર્ટિફિકેટ)(?:\s*(?:માં|મા|me|mein|par|પર))?\s+/i,
      "",
    )
    .trim();

  for (const fp of FIELD_PATTERNS) {
    for (const pat of fp.patterns) {
      const m = pat.exec(withoutDocPrefix);
      if (!m) continue;
      // Prefer text AFTER the keyword; if empty, support reverse phrasing like "વ્યારા વતન કરો"
      const after = withoutDocPrefix.slice(m.index + m[0].length).trim();
      const before = withoutDocPrefix.slice(0, m.index).trim();
      const rawCandidate = stripCommandFiller(after) || stripCommandFiller(before);
      const formatted = formatFieldVal(fp.field, rawCandidate);
      if (!formatted) continue;
      return {
        type: "field_update",
        field: fp.field,
        value: formatted,
        studentQuery,
      };
    }
  }
  return null;
}

function splitMultiStepClauses(normalized: string): string[] {
  // Split explicit clause conjunctions ("અને", "પછી", "ત્યારબાદ", "and", "then", "aur")
  const primary = normalized
    .split(
      /\s+(?:અને|પછી|ત્યારબાદ|ત્યાર\s*પછી|और|फिर|उसके\s*बाद|and|then|aur|pachi|pachhi)\s+|(?:\s*;\s*|\s+&\s+)/i,
    )
    .map((s) => s.trim())
    .filter(Boolean);
  return primary.length ? primary : [normalized];
}

function parseSingleClause(
  clause: string,
  hasActiveStudent: boolean,
  inheritedGr?: string,
): VoiceActionTarget[] {
  const normalized = clause.trim();
  if (!normalized) return [];

  if (
    /^(?:stop|close|exit|cancel|bye(?:\s*school)?|બંધ\s*કરો|બસ|રદ\s*કરો|बंद\s*करो|रुको)$/i.test(
      normalized,
    )
  ) {
    return [{ type: "stop" }];
  }

  if (
    /^(?:help|હેલ્પ(?:\s*કરો)?|મદદ(?:\s*કરો)?|શું\s*કરી\s*શકે|हेल्प|मदद(?:\s*करो)?|क्या\s*कर\s*सकते)$/i.test(
      normalized,
    )
  ) {
    return [{ type: "help" }];
  }

  if (
    /(?:^|[\s,.;:!?])(?:print\s*(?:karo|nikalo|page|it)?|છાપો|પ્રિન્ટ\s*(?:કરો|નિકાળો)?|प्रिंट\s*(?:करो|निकालो)?)(?=$|[\s,.;:!?])/i.test(
      normalized,
    )
  ) {
    return [{ type: "print" }];
  }

  if (
    /^(?:load(?:\s*(?:data|student))?|fetch\s*data|ડેટા\s*લોડ(?:\s*કરો)?|લોડ\s*કરો|डेटा\s*लोड\s*करो)$/i.test(
      normalized,
    )
  ) {
    return [{ type: "page_action", action: "load_data" }];
  }

  if (
    /^(?:preview|show\s*template|ટેમ્પલેટ\s*જુઓ|પ્રિવ્યૂ|टेम्पलेट\s*देखो)$/i.test(normalized)
  ) {
    return [{ type: "page_action", action: "preview" }];
  }

  if (
    /^(?:save(?:\s*(?:changes|draft|karo|it))?|સેવ\s*કરો|સાચવો|सेव\s*करो)$/i.test(normalized)
  ) {
    return [{ type: "page_action", action: "save" }];
  }

  if (/^(?:go\s*back|back|pichhe|પાછા\s*જાઓ|પાછા|पीछे\s*जाओ)$/i.test(normalized)) {
    return [{ type: "back" }];
  }

  if (
    !/\d|marks?|number|માર્ક/i.test(normalized) &&
    /(?:gujarati\s*language|switch\s*to\s*gujarati|gujarati\s*(?:me|ma)\s*(?:karo|bolo)|ગુજરાતી\s*ભાષા|ગુજરાતી\s*કરો|ગુજરાતીમાં\s*(?:કરો|બદલો))/i.test(
      normalized,
    )
  ) {
    return [{ type: "locale", locale: "gu" }];
  }

  if (
    !/\d|marks?|number|માર્ક/i.test(normalized) &&
    /(?:english\s*language|english\s*mode|switch\s*to\s*english|english\s*(?:me|ma)\s*(?:karo|bolo)|અંગ્રેજી\s*કરો|અંગ્રેજી\s*ભાષા)/i.test(
      normalized,
    )
  ) {
    return [{ type: "locale", locale: "en" }];
  }

  if (
    /(?:aaj\s*(?:ki|ni|no|ka)?\s*(?:hajri|hajari|attendance|summary|report)|today(?:'s)?\s*(?:attendance|summary|report)|આજની\s*(?:હાજરી|સમરી|વિગત)|આજના\s*(?:સમાચાર|રિપોર્ટ)|કેટલા\s*વિદ્યાર્થી|કુલ\s*વિદ્યાર્થી|કુલ\s*હાજરી|कितने\s*छात्र|आज\s*की\s*हाजिरी)/i.test(
      normalized,
    )
  ) {
    const focus = /hajri|hajari|attendance|હાજરી|हाजिरी/i.test(normalized)
      ? "attendance"
      : /student|વિદ્યાર્થી|छात्र/i.test(normalized)
        ? "students"
        : "general";
    return [{ type: "daily_summary", focus }];
  }

  const pureDigits = isPureDigitsCommand(normalized);
  if (pureDigits) {
    return [{ type: "lookup_student", query: pureDigits, isGr: true }];
  }

  const { grNumber, cleanedWithoutGr } = extractStudentReference(normalized);
  const effectiveGr = grNumber || inheritedGr;

  // Check if clause mentions BOTH a student doc (e.g. "LC ખોલો") AND a field update (e.g. "વતન વ્યારા લખો") without "અને"!
  const fieldStep = extractFieldUpdate(cleanedWithoutGr, effectiveGr);
  if (fieldStep) {
    // Also detect if clause explicitly said "LC ખોલો ... અને/માં"
    const docStep = DOC_PATTERNS.find((dp) =>
      dp.patterns.some((p) => p.test(cleanedWithoutGr)),
    );
    if (docStep && /(?:kholo|open|banao|nikalo|ખોલો|બનાવો|નિકાળો|खोलो|बनाओ)/i.test(cleanedWithoutGr)) {
      return [
        fieldStep,
        { type: "student_doc", doc: docStep.doc, studentQuery: effectiveGr },
      ];
    }
    return [fieldStep];
  }

  // Subject + marks update (can extract 1 or multiple subjects in the clause)
  const marksSteps = extractAllMarksCommands(cleanedWithoutGr, effectiveGr);
  if (marksSteps.length > 0) {
    return marksSteps;
  }

  // General navigation when no student/GR is targeted
  if (!effectiveGr && !hasActiveStudent) {
    for (const nav of NAV_ROUTES) {
      if (nav.patterns.some((p) => p.test(normalized))) {
        return [{ type: "navigate", path: nav.path, label: nav.label, labelGu: nav.labelGu }];
      }
    }
  }

  // Student document or action keyword
  for (const dp of DOC_PATTERNS) {
    if (dp.patterns.some((p) => p.test(cleanedWithoutGr))) {
      const fallbackNum = cleanedWithoutGr.match(/\b(\d{2,8})\b/)?.[1];
      return [
        {
          type: "student_doc",
          doc: dp.doc,
          studentQuery: effectiveGr || fallbackNum || undefined,
        },
      ];
    }
  }

  // General navigation fallback
  if (!grNumber) {
    for (const nav of NAV_ROUTES) {
      if (nav.patterns.some((p) => p.test(normalized))) {
        return [{ type: "navigate", path: nav.path, label: nav.label, labelGu: nav.labelGu }];
      }
    }
  }

  if (grNumber) {
    return [{ type: "lookup_student", query: grNumber, isGr: true }];
  }

  const strippedLookup = normalized
    .replace(
      /(?:^|[\s,.;:!?])(?:find|search|open|show|select|student|dhundo|dikhao|batao|kholo|nikaalo|nikalo|ko|ka|ki|ke|mate|માટે|વિદ્યાર્થી|શોધો|બતાવો|ખોલો|ગોતો|छात्र|खोजो|दिखाओ|खोलो)(?=$|[\s,.;:!?])/gi,
      " ",
    )
    .replace(/\s+/g, " ")
    .trim();

  if (strippedLookup.length >= 2) {
    return [
      {
        type: "lookup_student",
        query: strippedLookup,
        isGr: /^\d+$/.test(strippedLookup),
      },
    ];
  }

  if (!hasActiveStudent) {
    return [{ type: "lookup_student", query: normalized, isGr: /^\d+$/.test(normalized) }];
  }

  return [{ type: "help" }];
}

function describeStepEn(step: VoiceActionTarget): string {
  switch (step.type) {
    case "lookup_student":
      return `Find student (${step.query})`;
    case "student_doc":
      return `Open ${step.doc.toUpperCase()}${step.studentQuery ? ` (${step.studentQuery})` : ""}`;
    case "field_update":
      return `Update ${step.field} = ${step.value.split("|||")[0]}`;
    case "marks_update":
      return step.isAbsent
        ? `Mark ${step.subjectQuery} Absent`
        : `Set ${step.subjectQuery} = ${step.marks}`;
    case "navigate":
      return `Open ${step.label}`;
    case "daily_summary":
      return "Check today's school summary";
    case "print":
      return "Print page";
    case "page_action":
      return step.action === "load_data" ? "Load student data" : step.action === "preview" ? "Show template preview" : "Save changes";
    case "locale":
      return `Switch language to ${step.locale.toUpperCase()}`;
    case "back":
      return "Go back";
    case "stop":
      return "Stop voice assistant";
    default:
      return "Show help";
  }
}

function describeStepGu(step: VoiceActionTarget): string {
  switch (step.type) {
    case "lookup_student":
      return `વિદ્યાર્થી શોધો (${step.query})`;
    case "student_doc":
      return `${step.doc.toUpperCase()} ખોલો${step.studentQuery ? ` (${step.studentQuery})` : ""}`;
    case "field_update":
      return `${step.field} → ${step.value.split("|||")[0]}`;
    case "marks_update":
      return step.isAbsent
        ? `${step.subjectQuery}: ગેરહાજર`
        : `${step.subjectQuery}: ${step.marks} માર્ક્સ`;
    case "navigate":
      return `${step.labelGu} ખોલો`;
    case "daily_summary":
      return "આજની શાળા વિગત";
    case "print":
      return "પ્રિન્ટ કરો";
    case "page_action":
      return step.action === "load_data" ? "ડેટા લોડ કરો" : step.action === "preview" ? "ટેમ્પલેટ જુઓ" : "સેવ કરો";
    case "locale":
      return `ભાષા: ${step.locale === "gu" ? "ગુજરાતી" : "English"}`;
    case "back":
      return "પાછા જાઓ";
    case "stop":
      return "બંધ કરો";
    default:
      return "મદદ";
  }
}

/**
 * Compiles any natural multi-part Gujarati / Hindi / Hinglish / English voice input
 * into an ordered sequence of portal actions.
 */
export function compileVoicePlan(
  rawText: string,
  hasActiveStudent = false,
): CompiledVoicePlan {
  const normalized = normalizeVoiceText(rawText);
  if (!normalized) {
    return { steps: [{ type: "help" }], summaryEn: "Show help", summaryGu: "મદદ" };
  }

  const clauses = splitMultiStepClauses(normalized);
  const steps: VoiceActionTarget[] = [];
  let runningGr: string | undefined;
  let runningActive = hasActiveStudent;

  for (const clause of clauses) {
    const clauseRef = extractStudentReference(clause);
    if (clauseRef.grNumber) runningGr = clauseRef.grNumber;
    const parsed = parseSingleClause(clause, runningActive, runningGr);
    for (const st of parsed) {
      steps.push(st);
      if (st.type === "lookup_student" || st.type === "student_doc") {
        runningActive = true;
      }
    }
  }

  const finalSteps: VoiceActionTarget[] = steps.length ? steps : [{ type: "help" }];
  return {
    steps: finalSteps,
    summaryEn: finalSteps.map(describeStepEn).join(" → "),
    summaryGu: finalSteps.map(describeStepGu).join(" → "),
  };
}

/**
 * Single-intent helper (returns first compiled step).
 */
export function parseVoiceCommand(
  rawText: string,
  hasActiveStudent = false,
): VoiceActionTarget {
  return compileVoicePlan(rawText, hasActiveStudent).steps[0];
}
