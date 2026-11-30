/**
 * Rebuild proper Gujarati names for all students in school 24261004403.
 *
 * Strategy (safe):
 * 1) Dictionary / honorific-aware translate when English resolves cleanly
 * 2) Always polish broken Gu honorifics (ભાી → ભાઈ)
 * 3) Never replace an existing pure-Gu value with a weaker phonetic guess
 *
 * Dry run:  npx tsx scripts/fix-04403-gujarati.ts
 * Apply:    npx tsx scripts/fix-04403-gujarati.ts --apply
 */
import { prisma } from "../src/lib/db";
import { lookupCommonNameGu } from "../src/lib/gujarati/common-name-gu";
import { translateEnglishNameParts } from "../src/lib/gujarati/google-translate";
import { isGujaratiScript } from "../src/lib/gujarati/gujarati-script";
import {
  normalizeNamePartEn,
  normalizeNamePartGu,
  splitEnglishHonorific,
  gujaratiHonorific,
} from "../src/lib/student-name-normalize";

const SCHOOL_CODE = "24261004403";
const APPLY = process.argv.includes("--apply");
const LATIN_RE = /[A-Za-z]/;

/** Songadh primary corrections (on top of COMMON_NAME_GU). */
const EXTRA_GU: Record<string, string> = {
  jay: "જય",
  sharma: "શર્મા",
  aditya: "આદિત્ય",
  ananya: "અનન્યા",
  aryan: "આર્યન",
  bhavya: "ભવ્ય",
  dhruv: "ધ્રુવ",
  dhruvanshu: "ધ્રુવાંશુ",
  dhairya: "ધૈર્ય",
  dhyey: "ધ્યેય",
  dax: "દક્ષ",
  daxesh: "દક્ષેશ",
  luckky: "લકી",
  lucky: "લકી",
  aakansha: "આકાંક્ષા",
  aakanshakumari: "આકાંક્ષાકુમારી",
  aakanksha: "આકાંક્ષા",
  aakankshakumari: "આકાંક્ષાકુમારી",
  aaradhya: "આરાધ્યા",
  aarohi: "આરોહી",
  aayushi: "આયુષી",
  anvi: "અન્વી",
  anvikumari: "અન્વીકુમારી",
  arvi: "અર્વી",
  jyoti: "જ્યોતિ",
  jyotiben: "જ્યોતિબેન",
  hansa: "હંસા",
  hansaben: "હંસાબેન",
  krishna: "કૃષ્ણ",
  krishnabhai: "કૃષ્ણભાઈ",
  gadhvi: "ગઢવી",
  gadhavi: "ગઢવી",
  sahani: "સહાની",
  ramjanali: "રમજાનઅલી",
  ramzanali: "રમજાનઅલી",
  ramjan: "રમજાન",
  lala: "લાલા",
  lalabhai: "લાલાભાઈ",
  rama: "રામા",
  ramabhai: "રામાભાઈ",
  jannat: "જન્નત",
  jannatnisha: "જન્નત નિશા",
  "jannat nisha": "જન્નત નિશા",
  sunilbhai: "સુનીલભાઈ",
  dipakbhai: "દીપકભાઈ",
  deepakbhai: "દીપકભાઈ",
  gupta: "ગુપ્તા",
  vagh: "વાઘ",
  pavar: "પવાર",
  pawar: "પવાર",
  mer: "મેર",
  dhodiya: "ધોડિયા",
  mahale: "મહાલે",
  bagul: "બગુલ",
  luhar: "લુહાર",
  kapde: "કપડે",
  mallah: "મલ્લાહ",
  mali: "માળી",
  pardhi: "પરધી",
  salve: "સાલ્વે",
  pimpale: "પિમ્પળે",
  vaghari: "વઘરી",
  khairnar: "ખૈરનાર",
  shinde: "શિંદે",
  jadav: "જાદવ",
  jadhav: "જાદવ",
  dahejiya: "દહેજીયા",
  nandotiya: "નંદોતિયા",
  nimmedar: "નિમ્મેદર",
  varanakar: "વરણકર",
  aatke: "આટકે",
  diva: "દિવા",
  konkani: "કોંકણી",
  kokani: "કોંકણી",
  om: "ઓમ",
  yug: "યુગ",
  yugkumar: "યુગકુમાર",
  zankhit: "ઝંખિત",
  vihana: "વિહાના",
  vivan: "વિવાન",
  vikash: "વિકાશ",
  vikas: "વિકાસ",
  tanay: "તનય",
  siyon: "સિયોન",
  subodh: "સુબોધ",
  shivani: "શિવાની",
  riyan: "રિયાન",
  ritika: "રિતિકા",
  ritikakumar: "રિતિકાકુમાર",
  prinskumar: "પ્રિન્સકુમાર",
  purvi: "પૂર્વી",
  piyush: "પિયૂષ",
  naitik: "નૈતિક",
  naisha: "નૈશા",
  moni: "મોની",
  mahek: "મહેક",
  manthan: "મંથન",
  manav: "માનવ",
  mahi: "માહી",
  mahiben: "માહીબેન",
  mohit: "મોહિત",
  madhav: "માધવ",
  kartik: "કાર્તિક",
  kuldip: "કુલદીપ",
  lax: "લક્ષ",
  jeel: "જીલ",
  jiya: "જીયા",
  jiyan: "જિયાન",
  jayan: "જયાન",
  jayesh: "જયેશ",
  harsh: "હર્ષ",
  hiral: "હિરલ",
  hitesh: "હિતેશ",
  humera: "હુમેરા",
  gaurav: "ગૌરવ",
  dilza: "દિલઝા",
  dipika: "દીપિકા",
  ditya: "દિત્યા",
  divyanshi: "દિવ્યાંશી",
  devansh: "દેવાંશ",
  devika: "દેવિકા",
  devyanshi: "દેવ્યાંશી",
  archit: "અર્ચિત",
  anshika: "અંશિકા",
  ahad: "અહદ",
  ajaybhai: "અજયભાઈ",
  kishan: "કિશન",
  kishanbhai: "કિશનભાઈ",
  girish: "ગિરીશ",
  girishbhai: "ગિરીશભાઈ",
  hemant: "હેમંત",
  hemantbhai: "હેમંતભાઈ",
  ashokbhai: "અશોકભાઈ",
  pankesh: "પંકેશ",
  pankeshbhai: "પંકેશભાઈ",
  vijaybhai: "વિજયભાઈ",
  avinash: "અવિનાશ",
  avinashbhai: "અવિનાશભાઈ",
  hiteshbhai: "હિતેશભાઈ",
  manojbhai: "મનોજભાઈ",
  arjunbhai: "અર્જુનભાઈ",
  pankaj: "પંકજ",
  pankajbhai: "પંકજભાઈ",
  dineshbhai: "દિનેશભાઈ",
  dilipbhai: "દિલીપભાઈ",
  vinesh: "વિનેશ",
  vineshbhai: "વિનેશભાઈ",
  jitu: "જીતુ",
  jitubhai: "જીતુભાઈ",
  prakashbhai: "પ્રકાશભાઈ",
  pravinbhai: "પ્રવીણભાઈ",
  sureshbhai: "સુરેશભાઈ",
  bharatbhai: "ભરતભાઈ",
  haresh: "હરેશ",
  hareshbhai: "હરેશભાઈ",
  pradip: "પ્રદીપ",
  pradipbhai: "પ્રદીપભાઈ",
  puna: "પૂના",
  punabhai: "પૂનાભાઈ",
  farukh: "ફારુખ",
  farukhbhai: "ફારુખભાઈ",
  bhola: "ભોલા",
  bholabhai: "ભોલાભાઈ",
  mayur: "મયુર",
  mayurbhai: "મયુરભાઈ",
  gautam: "ગૌતમ",
  gautambhai: "ગૌતમભાઈ",
  govind: "ગોવિંદ",
  govindbhai: "ગોવિંદભાઈ",
  laxman: "લક્ષ્મણ",
  laxmanbhai: "લક્ષ્મણભાઈ",
  pritesh: "પ્રિતેશ",
  priteshbhai: "પ્રિતેશભાઈ",
  ashish: "આશિષ",
  ashishbhai: "આશિષભાઈ",
  jagdishbhai: "જગદીશભાઈ",
  jitendra: "જીતેન્દ્ર",
  jitendrabhai: "જીતેન્દ્રભાઈ",
  ganeshbhai: "ગણેશભાઈ",
  jayeshbhai: "જયેશભાઈ",
  kiranbhai: "કિરણભાઈ",
  kamleshbhai: "કમલેશભાઈ",
  babu: "બાબુ",
  bablu: "બાબલુ",
  bablubhai: "બાબલુભાઈ",
  rahulbhai: "રાહુલભાઈ",
  ratan: "રતન",
  ratanbhai: "રતનભાઈ",
  kishor: "કિશોર",
  kishorbhai: "કિશોરભાઈ",
  suraj: "સૂરજ",
  surajbhai: "સૂરજભાઈ",
  narendrabhai: "નરેન્દ્રભાઈ",
  hadu: "હાડુ",
  hadubhai: "હાડુભાઈ",
  yogeshbhai: "યોગેશભાઈ",
  amarjit: "અમરજીત",
  vaishali: "વૈશાલી",
};

function isPureGu(value: string): boolean {
  const gu = value.trim();
  if (!gu) return false;
  if (!isGujaratiScript(gu)) return false;
  if (LATIN_RE.test(gu)) return false;
  return true;
}

function polishGu(value: string): string {
  return normalizeNamePartGu(
    value
      .replace(/ભાી/gu, "ભાઈ")
      .replace(/ભાઇ/gu, "ભાઈ")
      .replace(/બેન/gu, "બેન"),
  );
}

function lookupExtra(en: string): string {
  const spaced = en.toLowerCase().trim();
  const key = spaced.replace(/\s+/g, "");
  return EXTRA_GU[spaced] || EXTRA_GU[key] || lookupCommonNameGu(en) || "";
}

async function resolveGu(
  enRaw: string | null | undefined,
  oldGuRaw: string | null | undefined,
): Promise<string> {
  const en = normalizeNamePartEn(enRaw || "");
  const oldGu = polishGu(String(oldGuRaw || "").trim());
  if (!en) return oldGu;

  const whole = lookupExtra(en);
  if (whole) return polishGu(whole);

  async function resolveOneToken(token: string): Promise<string> {
    const direct = lookupExtra(token);
    if (direct) return polishGu(direct);
    const { stem, suffix } = splitEnglishHonorific(token);
    const stemGu = lookupExtra(stem);
    if (stemGu) {
      const honor = gujaratiHonorific(suffix);
      return polishGu(honor && !stemGu.endsWith(honor) ? stemGu + honor : stemGu);
    }
    if (suffix && stem) {
      const t = await translateEnglishNameParts(stem);
      const honor = gujaratiHonorific(suffix);
      if (t && isPureGu(t) && honor) {
        return polishGu(t.endsWith(honor) ? t : t + honor);
      }
    }
    return "";
  }

  // Multi-word Aadhaar / full names: rebuild token-by-token when possible
  if (en.includes(" ")) {
    const parts = en.split(/\s+/);
    const resolved: string[] = [];
    let allOk = true;
    for (const part of parts) {
      const gu = await resolveOneToken(part);
      if (!gu) {
        allOk = false;
        break;
      }
      resolved.push(gu);
    }
    if (allOk) return polishGu(resolved.join(" "));
  } else {
    const one = await resolveOneToken(en);
    if (one) return one;
  }

  // Empty / Latin junk → try engine; otherwise polish existing Gu only
  if (!oldGu || !isPureGu(oldGu)) {
    const translated = await translateEnglishNameParts(en);
    if (translated && isPureGu(translated)) return polishGu(translated);
  }

  return oldGu;
}

const FIELDS = [
  ["firstName", "firstNameGu"],
  ["middleName", "middleNameGu"],
  ["surname", "surnameGu"],
  ["fatherName", "fatherNameGu"],
  ["motherName", "motherNameGu"],
  ["aadhaarName", "aadhaarNameGu"],
  ["guardianName", "guardianNameGu"],
] as const;

async function main() {
  const school = await prisma.school.findFirst({
    where: { OR: [{ code: SCHOOL_CODE }, { udiseCode: SCHOOL_CODE }] },
    select: { id: true, name: true, code: true },
  });
  if (!school) throw new Error(`School ${SCHOOL_CODE} not found`);
  console.log(`${APPLY ? "APPLY" : "DRY-RUN"} · ${school.name} (${school.code})`);

  const students = await prisma.student.findMany({
    where: { schoolId: school.id, status: { not: "archived" } },
    orderBy: [{ firstName: "asc" }, { surname: "asc" }],
  });
  console.log(`Students: ${students.length}`);

  let changedStudents = 0;
  let changedFields = 0;

  for (const student of students) {
    const patch: Record<string, string | null> = {};
    for (const [enKey, guKey] of FIELDS) {
      const en = String((student as Record<string, unknown>)[enKey] ?? "").trim();
      if (!en) continue;
      const oldGu = String((student as Record<string, unknown>)[guKey] ?? "").trim();
      const nextGu = await resolveGu(en, oldGu);
      if (!nextGu) continue;
      if (nextGu !== oldGu) {
        patch[guKey] = nextGu;
        changedFields++;
        console.log(`FIX ${en}: ${oldGu || "—"} → ${nextGu}`);
      }
    }

    if (!Object.keys(patch).length) continue;
    changedStudents++;
    if (!APPLY) continue;

    await prisma.student.update({
      where: { id: student.id },
      data: patch,
    });
  }

  console.log({
    mode: APPLY ? "applied" : "dry-run",
    changedStudents,
    changedFields,
  });
  if (!APPLY) console.log("Re-run with --apply to save.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
