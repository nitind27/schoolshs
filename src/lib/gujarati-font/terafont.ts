/**
 * TeraFont Trilochan / Varun ↔ Unicode Gujarati converter.
 *
 * Mapping tables and Unicode→Tera logic adapted from
 * https://github.com/ankitpipalia/terafont-trilochan-converter (MIT).
 * Tera→Unicode includes short-i / reph / half-form post-processing
 * so Excel legacy text converts correctly.
 */

const UNICODE_TO_TERA: Record<string, string> = {
  "અ": "V",
  "આ": "VF",
  "ઇ": ">",
  "ઈ": ".",
  "ઉ": "p",
  "ઊ": "é",
  "ઋ": "°",
  "એ": "V[",
  "ઐ": "V{",
  "ઓ": "VM",
  "ઔ": "VÁ",
  "ા": "F",
  "િ": "l",
  "ી": "L",
  "ુ": "]",
  "ૂ": "}",
  "ૃ": "'",
  "ે": "[",
  "ૈ": "{",
  "ો": "M",
  "ૌ": "F{",
  "ં": "\\",
  "ઃ": "o",
  "ઁ": "¥",
  "ક": "S",
  "ખ": "B",
  "ગ": "U",
  "ઘ": "3",
  "ઙ": "¢",
  "ચ": "R",
  "છ": "K",
  "જ": "H",
  "ઝ": "h",
  "ઞ": "¿",
  "ટ": "8",
  "ઠ": "9",
  "ડ": "0",
  "ઢ": "-",
  "ણ": "6",
  "ત": "T",
  "થ": "Y",
  "દ": "N",
  "ધ": "W",
  "ન": "G",
  "પ": "5",
  "ફ": "O",
  "બ": "A",
  "ભ": "E",
  "મ": "D",
  "ય": "I",
  "ર": "Z",
  "લ": ",",
  "ળ": "/",
  "વ": "J",
  "શ": "X",
  "ષ": "QF",
  "સ": ";",
  "હ": "C",
  "।": "P",
  "॥": "PP",
  "ૐ": "›",
};

/** Digit glyphs that share keys with letters — only used Unicode→Tera */
const DIGIT_TO_TERA: Record<string, string> = {
  "૦": "_",
  "૧": "!",
  "૨": "Z",
  "૩": "#",
  "૪": "$",
  "૫": "5",
  "૬": "&",
  "૭": "*",
  "૮": "(",
  "૯": ")",
  "०": "_",
  "१": "!",
  "२": "Z",
  "३": "#",
  "४": "$",
  "५": "5",
  "६": "&",
  "७": "*",
  "८": "(",
  "९": ")",
};

const HALF_FORMS: Record<string, string> = {
  "બ": "a",
  "ખ": "b",
  "ગ": "u",
  "ભ": "e",
  "મ": "d",
  "ચ": "r",
  "ત": "t",
  "ધ": "w",
  "ન": "g",
  "પ": "%",
  "લ": "<",
  "વ": "j",
  "શ": "`",
  "ષ": "Q",
  "સ": ":",
};

const CONJUNCT_PATTERNS: Record<string, string> = {
  "ક્ષ": "1F",
  "જ્ઞ": "7",
  "ત્ર": "+",
  "શ્ર": "z",
  "ક્ષિ": "l1F",
  "જ્ઞિ": "l7",
  "ત્રિ": "l+",
  "શ્રિ": "lz",
  "શ્રી": "zL",
  "શ્રો": "zM",
  "શ્ચિ": "lü",
  "શ્ચ": "ü",
  "દ્ર": "ã",
  "ત્ત": "¿",
  "ક્કી": "ÞL",
  "રૂ": "~",
  "જી": "Ò",
};

const MATRAS = "ાિીુૂૃેૈોૌંઃ";
const CONSONANTS = "કખગઘઙચછજઝઞટઠડઢણતથદધનપફબભમયરલળવશષસહ";
const RETROFLEX = new Set(["ટ", "ઠ", "ડ", "ઢ", "ણ"]);
const REPH_MARKER = "\u0001";
const REPH_END = "\u0002";

const SORTED_CONJUNCTS = Object.keys(CONJUNCT_PATTERNS).sort(
  (a, b) => b.length - a.length
);

function teraOf(char: string): string {
  if (DIGIT_TO_TERA[char] !== undefined) return DIGIT_TO_TERA[char];
  if (UNICODE_TO_TERA[char] !== undefined) return UNICODE_TO_TERA[char];
  return char;
}

function isConsonant(char: string): boolean {
  return CONSONANTS.includes(char);
}

function encodeCluster(c1: string, c2: string): string {
  if (c2 === "ર") {
    return teraOf(c1) + (RETROFLEX.has(c1) ? "=" : "|");
  }
  if (HALF_FORMS[c1]) return HALF_FORMS[c1] + teraOf(c2);
  return teraOf(c1) + teraOf(c2);
}

function convertCluster(syllable: string): string {
  let result = "";
  let i = 0;
  while (i < syllable.length) {
    let matched = false;
    for (const pattern of SORTED_CONJUNCTS) {
      if (syllable.slice(i, i + pattern.length) === pattern) {
        result += CONJUNCT_PATTERNS[pattern];
        i += pattern.length;
        matched = true;
        break;
      }
    }
    if (matched) continue;

    const c0 = syllable[i];
    const c1 = syllable[i + 1] || "";
    const c2 = syllable[i + 2] || "";
    const c3 = syllable[i + 3] || "";

    if (isConsonant(c0) && c1 === "્" && isConsonant(c2)) {
      const cluster = encodeCluster(c0, c2);
      if (c3 === "િ") {
        result += "l" + cluster;
        i += 4;
      } else {
        result += cluster;
        i += 3;
      }
      continue;
    }
    if (isConsonant(c0) && c1 === "િ") {
      result += "l" + teraOf(c0);
      i += 2;
      continue;
    }
    if (c0 === "્" && c1 === "ર") {
      result += "=";
      i += 2;
      continue;
    }
    if (c0 === "્") {
      i++;
      continue;
    }
    if (c0 === "િ") {
      result += "l";
      i++;
      continue;
    }
    result += teraOf(c0);
    i++;
  }
  return result;
}

function preprocessReph(text: string): string {
  let result = "";
  let i = 0;
  while (i < text.length) {
    if (text[i] === "ર" && text[i + 1] === "્" && i + 2 < text.length) {
      const next = text[i + 2];
      if (isConsonant(next) && next !== "ર") {
        result += REPH_MARKER;
        i += 2;
        continue;
      }
    }
    result += text[i];
    i++;
  }
  return result;
}

/** Unicode Gujarati → TeraFont ASCII encoding */
export function convertUnicodeToTera(text: string): string {
  if (!text) return "";
  text = preprocessReph(text);
  let result = "";
  let i = 0;

  while (i < text.length) {
    if (text[i] === REPH_MARKER) {
      let j = i + 1;
      if (j < text.length && isConsonant(text[j])) j++;
      while (j + 1 < text.length && text[j] === "્" && isConsonant(text[j + 1])) {
        j += 2;
      }
      while (j < text.length && MATRAS.includes(text[j])) j++;
      result += convertCluster(text.slice(i + 1, j)) + '"';
      i = j;
      continue;
    }

    let matched = false;
    for (const pattern of SORTED_CONJUNCTS) {
      if (text.slice(i, i + pattern.length) === pattern) {
        result += CONJUNCT_PATTERNS[pattern];
        i += pattern.length;
        matched = true;
        break;
      }
    }
    if (matched) continue;

    const c0 = text[i];
    const c1 = text[i + 1] || "";
    const c2 = text[i + 2] || "";
    const c3 = text[i + 3] || "";

    if (isConsonant(c0) && c1 === "્" && isConsonant(c2)) {
      const cluster = encodeCluster(c0, c2);
      if (c3 === "િ") {
        result += "l" + cluster;
        i += 4;
      } else {
        result += cluster;
        i += 3;
      }
      continue;
    }
    if (isConsonant(c0) && c1 === "િ") {
      result += "l" + teraOf(c0);
      i += 2;
      continue;
    }
    if (c0 === "્" && c1 === "ર") {
      result += "=";
      i += 2;
      continue;
    }
    if (c0 === "્") {
      i++;
      continue;
    }
    if (c0 === "િ") {
      result += "l";
      i++;
      continue;
    }
    result += teraOf(c0);
    i++;
  }
  return result;
}

function buildTeraToUnicodeMap(): Record<string, string> {
  const map: Record<string, string> = {};

  for (const [unicode, tera] of Object.entries(CONJUNCT_PATTERNS)) {
    if (tera && !map[tera]) map[tera] = unicode;
  }
  for (const [unicode, tera] of Object.entries(HALF_FORMS)) {
    if (tera && !map[tera]) map[tera] = unicode + "્";
  }
  // Prefer letters over digits for ambiguous single keys (5, Z, ()
  for (const [unicode, tera] of Object.entries(UNICODE_TO_TERA)) {
    if (tera && !map[tera]) map[tera] = unicode;
  }
  for (const [unicode, tera] of Object.entries(DIGIT_TO_TERA)) {
    if (tera && !map[tera]) map[tera] = unicode;
  }

  map["|"] = "્ર";
  map["="] = "્ર";
  map['"'] = REPH_END;

  return map;
}

const TERA_TO_UNICODE = buildTeraToUnicodeMap();
const TERA_KEYS = Object.keys(TERA_TO_UNICODE).sort((a, b) => b.length - a.length);

function decodeRaw(text: string): string {
  let result = "";
  let i = 0;
  while (i < text.length) {
    let matched = false;
    for (const key of TERA_KEYS) {
      if (text.slice(i, i + key.length) === key) {
        result += TERA_TO_UNICODE[key];
        i += key.length;
        matched = true;
        break;
      }
    }
    if (!matched) {
      result += text[i];
      i++;
    }
  }
  return result;
}

/** Move leading િ onto the following consonant cluster */
function fixShortI(text: string): string {
  let out = "";
  let i = 0;
  while (i < text.length) {
    if (text[i] === "િ" && i + 1 < text.length && isConsonant(text[i + 1])) {
      let j = i + 1;
      j++; // first consonant
      while (j + 1 < text.length && text[j] === "્" && isConsonant(text[j + 1])) {
        j += 2;
      }
      out += text.slice(i + 1, j) + "િ";
      i = j;
      continue;
    }
    out += text[i];
    i++;
  }
  return out;
}

/** Convert trailing reph marker into ર્ before the syllable */
function fixReph(text: string): string {
  let out = "";
  let i = 0;
  while (i < text.length) {
    if (text[i] === REPH_END) {
      // Walk back over matras and one consonant cluster in `out`
      let end = out.length;
      let k = end;
      while (k > 0 && MATRAS.includes(out[k - 1])) k--;
      // Walk back consonant(s) joined by virama (and ્ર)
      while (k > 0) {
        if (isConsonant(out[k - 1])) {
          k--;
          // if preceded by ્ (half) keep going
          if (k > 0 && out[k - 1] === "્") {
            k--;
            continue;
          }
          break;
        }
        // ્ર attached after consonant already counted via consonant above
        break;
      }
      // Also swallow trailing ્ર that was attached (્ર after base)
      // Insert reph before syllable start
      const syllable = out.slice(k);
      out = out.slice(0, k) + "ર્" + syllable;
      i++;
      continue;
    }
    out += text[i];
    i++;
  }
  return out;
}

/** TeraFont ASCII → Unicode Gujarati */
export function convertTeraToUnicode(text: string): string {
  if (!text) return "";
  return fixReph(fixShortI(decodeRaw(text)));
}

export function looksLikeTeraFont(text: string): boolean {
  if (!text || /[\u0A80-\u0AFF]/.test(text)) return false;
  // Common Tera glyphs mixed with ASCII letters
  return /[lFMLS;GZUHADTXJ]|[|="~]/.test(text);
}
