import { readSettings } from "../../../campaign/index.ts";
import { type Target, targetText } from "../../../dice/index.ts";
import type { Option } from "./types.ts";

// The words of the buttons, in the campaign's language, as the dashboard's languages (playtest 15); English for the others (ASK-7). A toss's for one coin and for
// more (ASK-15).
export const buttonWords: Record<string, { roll: string; change: string; choice: string; square: string; cards: string; rest: string; done: string; toss: string; tosses: string; }> = {
    en: { roll: "Roll", change: "Change my mind", choice: "Choice", square: "Move", cards: "Cards", rest: "Rest", done: "Done", toss: "Toss the coin", tosses: "Toss {count} coins" },
    it: { roll: "Tiro", change: "Cambio idea", choice: "Scelta", square: "Movimento", cards: "Carte", rest: "Riposo", done: "Ho finito", toss: "Lancia la moneta", tosses: "Lancia {count} monete" },
    ar: { roll: "رمية", change: "غيّرت رأيي", choice: "اختيار", square: "حركة", cards: "أوراق اللعب", rest: "استراحة", done: "انتهيت", toss: "ارمِ العملة", tosses: "ارمِ {count} عملات" },
    cs: { roll: "Hod", change: "Rozmyslet si to", choice: "Volba", square: "Pohyb", cards: "Karty", rest: "Odpočinek", done: "Hotovo", toss: "Hodit mincí", tosses: "Hodit {count} mincemi" },
    da: { roll: "Slag", change: "Jeg fortryder", choice: "Valg", square: "Bevægelse", cards: "Kort", rest: "Hvile", done: "Færdig", toss: "Kast mønten", tosses: "Kast {count} mønter" },
    de: { roll: "Wurf", change: "Ich überlege es mir anders", choice: "Wahl", square: "Bewegung", cards: "Karten", rest: "Rast", done: "Fertig", toss: "Münze werfen", tosses: "{count} Münzen werfen" },
    el: { roll: "Ζαριά", change: "Άλλαξα γνώμη", choice: "Επιλογή", square: "Κίνηση", cards: "Χαρτιά", rest: "Ανάπαυση", done: "Τελείωσα", toss: "Στρίψε το νόμισμα", tosses: "Στρίψε {count} νομίσματα" },
    es: { roll: "Tirada", change: "Cambio de idea", choice: "Elección", square: "Movimiento", cards: "Cartas", rest: "Descanso", done: "He terminado", toss: "Lanzar la moneda", tosses: "Lanzar {count} monedas" },
    fi: { roll: "Heitto", change: "Muutan mieleni", choice: "Valinta", square: "Liike", cards: "Kortit", rest: "Lepo", done: "Valmis", toss: "Heitä kolikkoa", tosses: "Heitä {count} kolikkoa" },
    fr: { roll: "Jet", change: "Je change d'avis", choice: "Choix", square: "Déplacement", cards: "Cartes", rest: "Repos", done: "J'ai fini", toss: "Lancer la pièce", tosses: "Lancer {count} pièces" },
    he: { roll: "הטלה", change: "שיניתי את דעתי", choice: "בחירה", square: "תנועה", cards: "קלפים", rest: "מנוחה", done: "סיימתי", toss: "להטיל את המטבע", tosses: "להטיל {count} מטבעות" },
    hi: { roll: "पासा", change: "मैंने मन बदल लिया", choice: "चुनाव", square: "चाल", cards: "पत्ते", rest: "विश्राम", done: "हो गया", toss: "सिक्का उछालें", tosses: "{count} सिक्के उछालें" },
    hu: { roll: "Dobás", change: "Meggondoltam magam", choice: "Választás", square: "Mozgás", cards: "Kártyák", rest: "Pihenő", done: "Kész", toss: "Érme feldobása", tosses: "{count} érme feldobása" },
    is: { roll: "Kast", change: "Ég skipti um skoðun", choice: "Val", square: "Hreyfing", cards: "Spil", rest: "Hvíld", done: "Búið", toss: "Kasta myntinni", tosses: "Kasta {count} myntum" },
    ja: { roll: "判定", change: "やっぱりやめる", choice: "選択", square: "移動", cards: "カード", rest: "休息", done: "終わり", toss: "コインを投げる", tosses: "コインを{count}枚投げる" },
    ko: { roll: "굴림", change: "마음을 바꿀게요", choice: "선택", square: "이동", cards: "카드", rest: "휴식", done: "다 했어요", toss: "동전 던지기", tosses: "동전 {count}개 던지기" },
    nb: { roll: "Kast", change: "Jeg ombestemmer meg", choice: "Valg", square: "Forflytning", cards: "Kort", rest: "Hvile", done: "Ferdig", toss: "Kast mynten", tosses: "Kast {count} mynter" },
    nl: { roll: "Worp", change: "Ik bedenk me", choice: "Keuze", square: "Verplaatsen", cards: "Kaarten", rest: "Rust", done: "Klaar", toss: "Munt opgooien", tosses: "{count} munten opgooien" },
    pl: { roll: "Rzut", change: "Zmieniam zdanie", choice: "Wybór", square: "Ruch", cards: "Karty", rest: "Odpoczynek", done: "Gotowe", toss: "Rzuć monetą", tosses: "Rzuć {count} monetami" },
    pt: { roll: "Rolagem", change: "Mudei de ideia", choice: "Escolha", square: "Movimento", cards: "Cartas", rest: "Descanso", done: "Terminei", toss: "Lançar a moeda", tosses: "Lançar {count} moedas" },
    ro: { roll: "Aruncare", change: "M-am răzgândit", choice: "Alegere", square: "Mișcare", cards: "Cărți", rest: "Odihnă", done: "Am terminat", toss: "Aruncă moneda", tosses: "Aruncă {count} monede" },
    ru: { roll: "Бросок", change: "Передумать", choice: "Выбор", square: "Перемещение", cards: "Карты", rest: "Отдых", done: "Готово", toss: "Бросить монету", tosses: "Бросить {count} монеты" },
    sv: { roll: "Slag", change: "Jag ångrar mig", choice: "Val", square: "Förflyttning", cards: "Kort", rest: "Vila", done: "Klar", toss: "Singla slant", tosses: "Singla {count} mynt" },
    tr: { roll: "Zar", change: "Fikrimi değiştirdim", choice: "Seçim", square: "Hareket", cards: "Kartlar", rest: "Dinlenme", done: "Bitirdim", toss: "Parayı at", tosses: "{count} para at" },
    uk: { roll: "Кидок", change: "Передумати", choice: "Вибір", square: "Переміщення", cards: "Карти", rest: "Відпочинок", done: "Готово", toss: "Кинути монету", tosses: "Кинути {count} монети" },
    zh: { roll: "掷骰", change: "我改主意了", choice: "选择", square: "移动", cards: "牌", rest: "休息", done: "完成", toss: "抛硬币", tosses: "抛{count}枚硬币" },
};

/** The words of the buttons in the campaign's language (ASK-7). */
export function buttonWordsOf(root: string): typeof buttonWords.en
{
    return buttonWords[(readSettings(root).language ?? "en").split("-")[0]] ?? buttonWords.en;
}

/** "Scavalcare il muro… (the checks: Atletica 1d20+5, Acrobazia 1d20-1; target >= 15)": the call as the master gave it, to ask in words. */
export function askedText(question: string, what: "checks" | "answers", options: Option[], target?: Target): string
{
    const reach = target === undefined ? "" : `; target ${targetText(target)}, which roll takes too`;
    return `${question} (the ${what}: ${options.map((option) => (option.notation === undefined ? option.label : `${option.label} ${option.notation}`)).join(", ")}${reach})`;
}

/**
 * A check as a form shows it, in words as the dashboard's button shows it in pictures (D-297, D-399): "Furtività · d20 +5, con vantaggio", "Spada corta · d6 +3",
 * the dice the game names as one die and the name; `named` gives the name a game has for some dice.
 */
export function formLabel(check: Option, named: (dice: string) => string | undefined): string
{
    const terms = (check.notation ?? "").replace(/\s+/g, "").split(/(?=[+-])/).filter((term) => term !== "");
    const dice = terms.filter((term) => /d/i.test(term));
    const modifier = terms.filter((term) => !/d/i.test(term)).reduce((sum, term) => sum + Number(term), 0);
    const name = dice.length === 1 ? named(dice[0].replace(/^\+/, "")) : undefined;
    const shown = dice.map((term, index) => {
        const sign = term.startsWith("-") ? "−" : "+";
        const body = name === undefined ? term.replace(/^[+-]/, "").replace(/^1(?=d)/i, "") : keptDice(term.replace(/^[+-]/, ""));
        return index === 0 && sign === "+" ? body : `${sign} ${body}`;
    });
    const added = modifier === 0 ? "" : ` ${modifier < 0 ? "−" : "+"}${Math.abs(modifier)}`;
    return `${check.label} · ${shown.join(" ")}${added}${name === undefined ? "" : `, ${name}`}`;
}

/** The dice a named roll keeps, as its name says the rest: 2d20kh1 is d20, 3d6kh2 is 2d6, 4d6dl1 is 3d6. */
function keptDice(term: string): string
{
    const match = /^(\d*)(d(?:\d+|%))([kd][hl])(\d*)/i.exec(term);

    if (match === null) {
        return term.replace(/^\d*(d(?:\d+|%)).*$/i, "$1");
    }

    const [, count, die, rule, number] = match;
    const told = Number(number === "" ? 1 : number);
    const kept = rule.toLowerCase().startsWith("k") ? told : Number(count === "" ? 1 : count) - told;
    return `${kept === 1 ? "" : kept}${die}`;
}
