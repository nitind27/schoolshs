/**
 * Harikrishna-family (Virat, Nilkanth, Ghanshyam, Sugam, …) → Unicode.
 *
 * Character map is the publicly documented Harikrishna keyboard layout.
 * Conversion uses longest-token substitution + short-i / reph reordering
 * (our implementation — not third-party proprietary converter code).
 */

const CONSONANTS = "કખગઘઙચછજઝઞટઠડઢણતથદધનપફબભમયરલળવશષસહ";
const MATRAS = "ાિીુૂૃેૈોૌંઃૅૉ";

/** Multi-char tokens first (Sugam extras included when profile is sugam) */
const BASE_TOKENS: Array<[string, string]> = [
  // Independent vowels
  ["ai[", "ઓ"],
  ["ai]", "ઔ"],
  ["ai", "આ"],
  ["a[", "એ"],
  ["a]", "ઐ"],
  ["a", "અ"],
  ["e", "ઇ"],
  ["E", "ઈ"],
  ["u", "ઉ"],
  ["U", "ઊ"],
  ["ä", "ઋ"],
  // Common conjuncts / ligatures
  ["_i", "ત્ત"],
  ["#i", "ત્ર"],
  ["ji]", "જૌ"],
  ["ji[", "જો"],
  ["Ô]", "જૌ"],
  ["Ô[", "જો"],
  ["Ô&", "જુ"],
  ["Ô", "જા"],
  ["ã", "હૃ"],
  ["@", "રુ"],
  ["$", "રૂ"],
  ["J", "જી"],
  ["Â", "્ય"],
  ["ß", "પ્ત"],
  ["Ü", "દ્ધ"],
  ["á", "શ્ચ"],
  ["â", "શ્ન"],
  ["Ö", "ષ્ટ"],
  ["×", "ષ્ઠ"],
  ["Ñ", "દ્દ"],
  ["Ò", "ન્ન"],
  ["Ó", "લ્લ"],
  ["Õ", "જ્ર"],
  ["Ø", "દ્ર"],
  ["Ê", "ક્ક"],
  ["Ì", "જ્જ"],
  ["Í", "ટ્ટ"],
  ["Î", "ઠ્ઠ"],
  ["Ï", "ડ્ડ"],
  ["Ð", "ઢ્ઢ"],
  ["Þ", "દ્મ"],
  ["~", "શ્ર"],
  ["H", "હ્ય"],
  ["M", "હ્મ"],
  ["o", "દ્વ"],
  ["V", "શ્વ"],
  ["W", "દ્ર"],
  ["w", "દ્ય"],
  ["Ë", "ચ્ચ"],
  ["å", "ખ્ત"],
  ["Û", "દ્ઘ"],
  ["Ý", "દ્ભ"],
  ["x", "ક્ષ"],
  ["X", "જ્ઞ"],
  ["à", "સ્ત્ર"],
  // Half consonants (extended ASCII)
  ["±", "ક્"],
  ["²", "ખ્"],
  ["³", "ગ્"],
  ["´", "ઘ્"],
  ["µ", "ચ્"],
  ["C`", "છ્"],
  ["¶", "જ્"],
  ["z`", "ઝ્"],
  ["T`", "ટ્"],
  ["q`", "ઠ્"],
  ["D`", "ડ્"],
  ["Q`", "ઢ્"],
  ["·", "ણ્"],
  ["R", "ત્"],
  ["¸", "થ્"],
  ["d`", "દ્"],
  ["¹", "ધ્"],
  ["º", "ન્"],
  ["¼", "પ્"],
  ["f`", "ફ્"],
  ["¾", "બ્"],
  ["¿", "ભ્"],
  ["À", "મ્"],
  ["Á", "ય્"],
  ["Ç", "લ્"],
  ["Ä", "ળ્"],
  ["Æ", "વ્"],
  ["O", "શ્"],
  ["A", "ષ્"],
  ["h`", "સ્"],
  ["È", "હ્"],
  ["É", "ક્ષ્"],
  ["#", "ત્ર્"],
  // Vowel signs (multi first)
  ["i]", "ૌ"],
  ["i[", "ો"],
  ["i", "ા"],
  [")", "ી"],
  ["&", "ુ"],
  ["*", "ૂ"],
  ["Z", "ૃ"],
  ["[", "ે"],
  ["]", "ૈ"],
  [">", "ં"],
  ["`", "્"],
  // Full consonants
  ["k", "ક"],
  ["K", "ખ"],
  ["g", "ગ"],
  ["G", "ઘ"],
  ["c", "ચ"],
  ["C", "છ"],
  ["j", "જ"],
  ["z", "ઝ"],
  ["T", "ટ"],
  ["q", "ઠ"],
  ["D", "ડ"],
  ["Q", "ઢ"],
  ["N", "ણ"],
  ["t", "ત"],
  ["Y", "થ"],
  ["d", "દ"],
  ["F", "ધ"],
  ["n", "ન"],
  ["p", "પ"],
  ["f", "ફ"],
  ["b", "બ"],
  ["B", "ભ"],
  ["m", "મ"],
  ["y", "ય"],
  ["r", "ર"],
  ["l", "લ"],
  ["L", "ળ"],
  ["v", "વ"],
  ["S", "શ"],
  ["P", "ષ"],
  ["s", "સ"],
  ["h", "હ"],
  // Digits → Gujarati digits
  ["0", "૦"],
  ["1", "૧"],
  ["2", "૨"],
  ["3", "૩"],
  ["4", "૪"],
  ["5", "૫"],
  ["6", "૬"],
  ["7", "૭"],
  ["8", "૮"],
  ["9", "૯"],
  // Subscript ra variants
  ["\\", "્ર"],
  ["|", "્ર"],
  ["^", "્ર"],
];

const SUGAM_EXTRA: Array<[string, string]> = [
  ["õ", "ક્ર"],
  ["Ú", "દૃ"],
];

function isConsonant(ch: string): boolean {
  return CONSONANTS.includes(ch);
}

function substituteTokens(text: string, sugam: boolean): string {
  const tokens = sugam ? [...SUGAM_EXTRA, ...BASE_TOKENS] : BASE_TOKENS;
  const sorted = [...tokens].sort((a, b) => b[0].length - a[0].length);
  let out = "";
  let i = 0;
  while (i < text.length) {
    let matched = false;
    for (const [from, to] of sorted) {
      if (text.slice(i, i + from.length) === from) {
        out += to;
        i += from.length;
        matched = true;
        break;
      }
    }
    if (!matched) {
      out += text[i];
      i++;
    }
  }
  return out;
}

/**
 * Harikrishna types short-i as `(` or `I` before the consonant.
 * Replace those markers with િ after the following cluster.
 */
function applyShortIMarkers(text: string): string {
  // First pass: marker chars still in ASCII form before substitution —
  // we convert markers after token pass using leftover `(` / `I` before Gujarati.
  let out = "";
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if ((ch === "(" || ch === "I") && i + 1 < text.length) {
      // Find following consonant cluster (already unicode after subst, or still ASCII)
      let j = i + 1;
      // Skip if next is not letter-like; leave marker
      const next = text[j];
      if (!next || next === " " || next === "\n") {
        out += ch;
        i++;
        continue;
      }
      // Consume one "base" unit: either unicode consonant(+virama chains) or leave for later
      if (isConsonant(next)) {
        j++;
        while (j + 1 < text.length && text[j] === "્" && isConsonant(text[j + 1])) {
          j += 2;
        }
        // optional ્ર already attached
        if (j + 1 < text.length && text[j] === "્" && text[j + 1] === "ર") {
          j += 2;
        }
        out += text.slice(i + 1, j) + "િ";
        i = j;
        continue;
      }
    }
    out += ch;
    i++;
  }
  return out;
}

/** Reph typed as `<` after syllable → ર્ before syllable */
function applyRephMarkers(text: string): string {
  let out = "";
  let i = 0;
  while (i < text.length) {
    if (text[i] === "<") {
      let k = out.length;
      while (k > 0 && MATRAS.includes(out[k - 1])) k--;
      while (k > 0 && isConsonant(out[k - 1])) {
        k--;
        if (k > 0 && out[k - 1] === "્") {
          k--;
          continue;
        }
        break;
      }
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

function fixLeadingI(text: string): string {
  // Move orphan િ that ended up before a consonant
  let out = "";
  let i = 0;
  while (i < text.length) {
    if (text[i] === "િ" && i + 1 < text.length && isConsonant(text[i + 1])) {
      let j = i + 2;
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

export function convertHarikrishnaToUnicode(
  text: string,
  variant: "harikrishna" | "sugam" = "harikrishna"
): string {
  if (!text) return "";
  const sugam = variant === "sugam";
  // Handle short-i / reph markers while still in ASCII, then substitute
  // Pre-handle `(cons` and `Icons` patterns before substitution destroys letters
  let pre = text;
  // Convert (X / IX short-i for ASCII consonants before full map
  pre = pre.replace(/([!(I])([kKgGcCjzTqDQNtYdFnmpfbBmryrlLvSPsh])/g, (_, mark, cons) => {
    // mark `(` or `I` → short i after cons; `!` unused
    if (mark === "(" || mark === "I") return cons + "\u0003"; // TEMP short-i after
    return mark + cons;
  });
  // `<` reph after syllable — keep for post
  let mapped = substituteTokens(pre, sugam);
  mapped = mapped.replace(/\u0003/g, "િ");
  mapped = applyShortIMarkers(mapped);
  mapped = applyRephMarkers(mapped);
  mapped = fixLeadingI(mapped);
  return mapped;
}

export function looksLikeHarikrishna(text: string): boolean {
  if (!text || /[\u0A80-\u0AFF]/.test(text)) return false;
  // Typical Harikrishna sample: g&jrit) BiPi
  return /[kgcjtpnmsbhvylrdf]&|[)(I][a-zA-Z]|g&jrit/.test(text);
}
