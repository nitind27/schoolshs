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

export type VoiceActionTarget =
  | { type: "stop" }
  | { type: "help" }
  | { type: "print" }
  | { type: "back" }
  | { type: "locale"; locale: "gu" | "en" }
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

/**
 * Extracts explicit GR reference ("GR 6731", "જીઆર 6731") OR leading/possessive student GR ("6731 no lc", "6731 ka result", "6731 gujarati 85").
 */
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

  // Leading GR number paired with possessive/locative connectors ("6731 no lc", "6731 ka result", "6731 ma gujarati 85")
  const connectorGr = text.match(
    /(?:^|\s)(\d{1,7})\s+(?:no|nu|ni|na|ne|ma|ka|ki|ke|ko|me|mein|નો|નું|ની|ના|ને|માં|કા|કી|કે|કો|में|का|की|के|को)(?=$|\s)/i,
  );
  if (connectorGr && connectorGr.index != null) {
    const num = connectorGr[1];
    const start = connectorGr.index;
    const end = start + connectorGr[0].length;
    const cleaned = (text.slice(0, start) + " " + text.slice(end)).replace(/\s+/g, " ").trim();
    return { grNumber: num, cleanedWithoutGr: cleaned };
  }

  // Unprefixed 3-7 digit GR at start of a multi-word command ("6731 gujarati 85", "6731 leaving certificate")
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
];

function stripCommandFiller(value: string): string {
  return value
    .replace(
      /^(?:is|as|to|in|at|for|no|nu|ni|na|ne|ma|ka|ki|ke|ko|me|mein|છે|કે|નો|નું|ની|ના|ને|માં|का|की|के|को|में|है)\s+/gi,
      "",
    )
    .replace(
      /\s+(?:karo|kardo|kar\s*do|rakh\s*do|rakho|likho|dal\s*do|daal\s*do|set|update|save|lakho|kholo|banao|nikalo|dikhao|કરો|લખો|રાખો|સેવ|સુધારો|બદલો|करो|लिखो|रखो|बदलो|है)\s*$/gi,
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

function extractMarksCommand(
  text: string,
  studentQuery?: string,
): VoiceActionTarget | null {
  const isAbsent = /(?:absent|\bab\b|ગેરહાજર|ગેર\s*હાજર|अनुपस्थित|गैर\s*हाजिर)/i.test(text);
  const marksCue =
    /(?:marks?|score|number|ank|માર્ક(?:સ)?|માર્કસ|અંક|ઉમેરો|લખો|રાખો|નાખો|સુધારો|બદલો|dal|dalo|rakh|rakho|set|add|update|mark|करो|मार्क(?:्स)?|अंक|नंबर|में|मा|મા)/i.test(
      text,
    );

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
 * Parse natural spoken Gujarati / Hindi / Hinglish / Gujlish / English text into a structured portal command.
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

  if (
    /^(?:help|હેલ્પ(?:\s*કરો)?|મદદ(?:\s*કરો)?|શું\s*કરી\s*શકે|हेल्प|मदद(?:\s*करो)?|क्या\s*कर\s*सकते)$/i.test(
      normalized,
    )
  ) {
    return { type: "help" };
  }

  if (
    /(?:^|[\s,.;:!?])(?:print\s*(?:karo|nikalo|page|it)?|છાપો|પ્રિન્ટ\s*(?:કરો|નિકાળો)?|प्रिंट\s*(?:करो|निकालो)?)(?=$|[\s,.;:!?])/i.test(
      normalized,
    )
  ) {
    return { type: "print" };
  }

  if (/^(?:go\s*back|back|pichhe|પાછા\s*જાઓ|પાછા|पीछे\s*जाओ)$/i.test(normalized)) {
    return { type: "back" };
  }

  if (
    !/\d|marks?|number|માર્ક/i.test(normalized) &&
    /(?:gujarati\s*language|switch\s*to\s*gujarati|gujarati\s*(?:me|ma)\s*(?:karo|bolo)|ગુજરાતી\s*ભાષા|ગુજરાતી\s*કરો|ગુજરાતીમાં\s*(?:કરો|બદલો))/i.test(
      normalized,
    )
  ) {
    return { type: "locale", locale: "gu" };
  }

  if (
    !/\d|marks?|number|માર્ક/i.test(normalized) &&
    /(?:english\s*language|english\s*mode|switch\s*to\s*english|english\s*(?:me|ma)\s*(?:karo|bolo)|અંગ્રેજી\s*કરો|અંગ્રેજી\s*ભાષા)/i.test(
      normalized,
    )
  ) {
    return { type: "locale", locale: "en" };
  }

  // Spoken daily live school summary ("aaj ki hajri kitni hai", "આજની હાજરી બતાવો", "today summary", "ketla students che")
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
    return { type: "daily_summary", focus };
  }

  const pureDigits = isPureDigitsCommand(normalized);
  if (pureDigits) {
    return { type: "lookup_student", query: pureDigits, isGr: true };
  }

  const { grNumber, cleanedWithoutGr } = extractStudentReference(normalized);

  // Field updates ("native place વ્યારા લખો", "6731 no vatan songadh", "mother name sunitaben")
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

  // Subject + marks update ("ગુજરાતીમાં 85 માર્ક્સ", "6731 gujarati me 85 marks", "math 92")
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

  // Student document / action keyword
  for (const dp of DOC_PATTERNS) {
    if (dp.patterns.some((p) => p.test(cleanedWithoutGr))) {
      const fallbackNum = cleanedWithoutGr.match(/\b(\d{2,8})\b/)?.[1];
      return {
        type: "student_doc",
        doc: dp.doc,
        studentQuery: grNumber || fallbackNum || undefined,
      };
    }
  }

  // General navigation fallback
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

  // Student lookup by name ("વિદ્યાર્થી અંકિતા", "ankita shinde ko dhundo")
  const strippedLookup = normalized
    .replace(
      /(?:^|[\s,.;:!?])(?:find|search|open|show|select|student|dhundo|dikhao|batao|kholo|nikaalo|nikalo|ko|ka|ki|ke|વિદ્યાર્થી|શોધો|બતાવો|ખોલો|ગોતો|छात्र|खोजो|दिखाओ|खोलो)(?=$|[\s,.;:!?])/gi,
      " ",
    )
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
