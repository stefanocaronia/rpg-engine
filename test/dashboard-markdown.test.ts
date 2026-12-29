// A page's text on the dashboard (D-275, VIEW-3): links only where they lead to a page the character knows and their words do not hide whom, secrets as the
// engine reads them, fenced blocks that never swallow the text, headings with nothing under them left out, pictures embedded left out.
import type { ComponentChildren, VNode } from "preact";
import { describe, expect, it } from "vitest";

// The page's .tsx modules are typed by the page's own tsconfig, which has JSX, not by the tests': this one is loaded by its address, with its functions' types.
const { InlineText, Markdown, plainLine } = await import(new URL("../src/dashboard/parts/markdown.tsx", import.meta.url).href) as {
    InlineText: (props: { text: string; link?: (name: string) => string | undefined; }) => ComponentChildren;
    Markdown: (
        props: {
            text: string;
            link?: (name: string) => string | undefined;
            secretKnowers?: (title: string) => string[] | undefined;
            lines?: boolean;
            own?: (words: string) => (string | { drawn: ComponentChildren; })[];
            pieces?: { link?(target: string, words: string): ComponentChildren; map?(): ComponentChildren; secret?(title: string, body: ComponentChildren): ComponentChildren; };
        },
    ) => ComponentChildren;
    plainLine: (text: string) => string | undefined;
};

const known = new Set(["Conte Ugo", "Bertoldo"]);
const link = (name: string): string | undefined => known.has(name) ? `#/world/lore/${encodeURIComponent(name)}` : undefined;

describe("a page's text on the dashboard (D-275)", () => {
    it("links a page the character knows only with no words, or its own name in them, whatever their case and accents", () => {
        expect(shown("La lettera è firmata da [[Conte Ugo|il tuo amico segreto]].")).toBe("<p>La lettera è firmata da il tuo amico segreto.</p>");
        expect(shown("Parla con [[Bertoldo]], [[Bertoldo|bèrtoldo]] e [[Bertoldo#Fato|lui]].")).toBe(
            '<p>Parla con <a href="#/world/lore/Bertoldo">Bertoldo</a>, <a href="#/world/lore/Bertoldo">bèrtoldo</a> e lui.</p>',
        );
        expect(shown("Il [[Re Nero|sovrano]] e [[Re Nero]], [[world/character/Bertoldo.md]].")).toBe('<p>Il sovrano e Re Nero, <a href="#/world/lore/Bertoldo">Bertoldo</a>.</p>');
        expect(shown("[[|parole]] e [[ ]].")).toBe("<p>parole e .</p>");
    });

    it("reads a link to a heading as Obsidian does, Page › Part, and links it to the page; with words, as any link", () => {
        expect(shown("Incontri: [[Bertoldo#Fato]], [[Valle#Incontri]], [[#Sotto]], [[Bertoldo#^a1b2]].")).toBe(
            '<p>Incontri: <a href="#/world/lore/Bertoldo">Bertoldo › Fato</a>, Valle › Incontri, Sotto, <a href="#/world/lore/Bertoldo">Bertoldo</a>.</p>',
        );
        expect(shown("[[Bertoldo#Fato|Bertoldo]] e [[Bertoldo#Fato|il suo destino]].")).toBe('<p><a href="#/world/lore/Bertoldo">Bertoldo</a> e il suo destino.</p>');
        expect(plainLine("Vedi [[Valle#Incontri]] e [[#Sotto]].")).toBe("Vedi Valle › Incontri e Sotto.");
    });

    it("keeps bold and italics around a link and across it", () => {
        expect(shown("**[[Bertoldo]]** e *da [[Bertoldo]])*: **L'oste [[Bertoldo]] (da *[[Conte Ugo]]*)**")).toBe(
            '<p><strong><a href="#/world/lore/Bertoldo">Bertoldo</a></strong> e <em>da <a href="#/world/lore/Bertoldo">Bertoldo</a>)</em>: '
                + '<strong>L\'oste <a href="#/world/lore/Bertoldo">Bertoldo</a> (da <em><a href="#/world/lore/Conte%20Ugo">Conte Ugo</a></em>)</strong></p>',
        );
    });

    it("draws code within a line as written, with no link nor emphasis in it", () => {
        expect(shown("Il master è `claudeCode:opus` e `[[Bertoldo]]`.")).toBe("<p>Il master è <code>claudeCode:opus</code> e <code>[[Bertoldo]]</code>.</p>");
        expect(shown("Usa `a_b_c` e `*x*`.")).toBe("<p>Usa <code>a_b_c</code> e <code>*x*</code>.</p>");
    });

    it("reads the links of a field's value, as a place's environment, with the same rules: never the brackets", () => {
        expect(html(InlineText({ text: "[[Bertoldo#Incontri]] di notte", link }))).toBe('<a href="#/world/lore/Bertoldo">Bertoldo › Incontri</a> di notte');
        expect(html(InlineText({ text: "[[Valle dell'Orsa#Incontri|tabella]], **buio**" }))).toBe("tabella, <strong>buio</strong>");
    });

    it("leaves out a picture embedded, and reads a page embedded as a link", () => {
        expect(shown("![[Bertoldo]] e ![[ritratto.png]] qui.")).toBe('<p><a href="#/world/lore/Bertoldo">Bertoldo</a> e  qui.</p>');
        expect(plainLine("![[ritratto.webp]]Il [[Bertoldo#Fato|suo fato]].")).toBe("Il suo fato.");
    });

    it("reads a secret as the engine does: at the text's own level, at most three spaces before its mark, any after", () => {
        expect(shown(">  [!secret] Doppio\n>  testo")).toBe("<aside><p>You found out · Doppio</p><p>testo</p></aside>");
        expect(shown("> Una citazione\n> > [!secret] Falso\n> > testo")).toBe("<blockquote><p>Una citazione</p><blockquote><p>[!secret] Falso testo</p></blockquote></blockquote>");
        expect(shown("    > [!secret] Rientrato")).toBe("<p>> [!secret] Rientrato</p>");
        expect(shown("> [!secret]")).toBe("<aside><p>You found out</p></aside>");
    });

    it("says who found out a secret, by name, when not all the player characters did; you when they all did (VIEW-12, D-480 (7))", () => {
        const secretKnowers = (title: string): string[] | undefined => (title === "Verità" ? ["Mira"] : title === "Patto" ? ["Mira", "Bruna"] : undefined);
        expect(shown("> [!secret] Verità\n> testo", secretKnowers)).toBe("<aside><p>Mira found out · Verità</p><p>testo</p></aside>");
        expect(shown("> [!secret] Patto\n> testo", secretKnowers)).toBe("<aside><p>Mira and Bruna found out · Patto</p><p>testo</p></aside>");
        expect(shown("> [!secret] Altro\n> testo", secretKnowers)).toBe("<aside><p>You found out · Altro</p><p>testo</p></aside>");
    });

    it("never lets a fenced block swallow the text: it opens and closes on lines of its own, and one left open is shown as it is", () => {
        expect(shown("```map\nA B\n```\nUn villaggio sul fiume.")).toBe("<p>Un villaggio sul fiume.</p>");
        expect(shown("```rpg roll 1d20```\nTesto dopo.")).toBe("<p>```rpg roll 1d20``` Testo dopo.</p>");
        expect(shown("Prima.\n```\ncodice senza fine\n## Dopo")).toBe("<p>Prima.</p><pre>codice senza fine\n## Dopo</pre>");
        expect(plainLine("```map\nA B\n```\nUn villaggio sul fiume.")).toBe("Un villaggio sul fiume.");
    });

    it("goes on past a line that opens a list with its colon, as a closed card shows it", () => {
        expect(plainLine("Si cerca:\n\n- un uomo col cappuccio\n- a cavallo")).toBe("Si cerca: un uomo col cappuccio");
        expect(plainLine("Ricompensa:")).toBe("Ricompensa:");
    });

    it("leaves out a heading with nothing under it, and keeps the one over its sections", () => {
        expect(shown("## Vuota\n## Piena\ntesto")).toBe("<h4>Piena</h4><p>testo</p>");
        expect(shown("## Storia\n### Infanzia\ntesto\n### Vuota")).toBe("<h4>Storia</h4><h5>Infanzia</h5><p>testo</p>");
    });

    it("joins the lines of a page's paragraph, and keeps them where asked, as the master's words in the chat, in a quote too", () => {
        const said = "L'oste alza gli occhi.\n«Si chiude al tramonto» dice.\n\n1. Entri.\n2. Resti fuori.\n\n> Una voce,\n> poi niente.";
        expect(shown(said)).toBe("<p>L'oste alza gli occhi. «Si chiude al tramonto» dice.</p><ol><li>Entri.</li><li>Resti fuori.</li></ol><blockquote><p>Una voce, poi niente.</p></blockquote>");
        expect(html(Markdown({ text: said, lines: true })).replace(/^<div>|<\/div>$/g, "")).toBe(
            "<p>L'oste alza gli occhi.\n«Si chiude al tramonto» dice.</p><p>1. Entri.\n2. Resti fuori.</p><blockquote><p>Una voce,\npoi niente.</p></blockquote>",
        );
    });

    it("reads numbered lists, tasks and tables, a link's own bar never a cell's side, and starts a paragraph at each action written on its line in bold", () => {
        expect(shown("3. Entri.\n4. Resti.\n- Altro")).toBe("<ol><li>Entri.</li><li>Resti.</li></ol><ul><li>Altro</li></ul>");
        expect(shown("- [ ] Trovare [[Bertoldo]]\n- [x] Fuggire")).toBe('<ul><li><span></span>Trovare <a href="#/world/lore/Bertoldo">Bertoldo</a></li><li><span></span>Fuggire</li></ul>');
        expect(shown("| d4 | Chi |\n|---|:-:|\n| 1 | [[Bertoldo|bertoldo]] |")).toBe(
            '<div><table><thead><tr><th>d4</th><th>Chi</th></tr></thead><tbody><tr><td>1</td><td><a href="#/world/lore/Bertoldo">bertoldo</a></td></tr></tbody></table></div>',
        );
        expect(shown("**Morso.** Fa male.\n**Fuga.** Corre\nvia.")).toBe("<p><strong>Morso.</strong> Fa male.</p><p><strong>Fuga.</strong> Corre via.</p>");
    });

    it("takes for a table only rows under a header and its dashes, a row of dashes and a bar written \\| its cells' own", () => {
        expect(shown("|a destra| del pozzo |o a sinistra|")).toBe("<p>|a destra| del pozzo |o a sinistra|</p>");
        expect(shown("| A | B |\n|---|---|\n| - | - |\n| x \\| y | z |")).toBe("<div><table><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td>-</td><td>-</td></tr><tr><td>x | y</td><td>z</td></tr></tbody></table></div>");
    });

    it("keeps in its paragraph a number that a line of prose happens to start with", () => {
        expect(shown("Il conte morì nel\n30. Poi il silenzio, e\n1) una guerra.")).toBe("<p>Il conte morì nel 30. Poi il silenzio, e</p><ol><li>una guerra.</li></ol>");
    });

    it("keeps a chat's lines in their paragraph, one in bold too", () => {
        expect(html(Markdown({ text: "Hai due vie.\n**Il ponte.** Crolla.", lines: true })).replace(/^<div>|<\/div>$/g, "")).toBe("<p>Hai due vie.\n<strong>Il ponte.</strong> Crolla.</p>");
    });

    it("reads each secret of a quote as the engine does, one after another or under a quote's own words", () => {
        const pieces = { secret: (title: string, body: ComponentChildren): ComponentChildren[] => [`(${title}) `, body] };
        const text = "> Una scritta.\n> [!secret] Chi\n> Ugo.\n> [!secret] Dove\n> Nel pozzo.";
        expect(html(Markdown({ text, pieces })).replace(/^<div>|<\/div>$/g, "")).toBe("<blockquote><p>Una scritta.</p></blockquote>(Chi) <p>Ugo.</p>(Dove) <p>Nel pozzo.</p>");
    });

    it("lets a print draw a link, the page's map and a secret its own way", () => {
        const pieces = {
            link: (target: string, words: string): string => `${words} <${target}>`,
            map: (): string => "la mappa",
            secret: (title: string, body: ComponentChildren): ComponentChildren[] => [`(${title}) `, body],
        };
        const text = "Vedi [[Bertoldo#Fato|lui]].\n\n```map\n#.#\n```\n\n> [!secret] Chi è\n> Il [[Conte Ugo]].";
        expect(html(Markdown({ text, pieces })).replace(/^<div>|<\/div>$/g, "")).toBe("<p>Vedi lui <Bertoldo#Fato>.</p>la mappa(Chi è) <p>Il Conte Ugo <Conte Ugo>.</p>");
        expect(shown("```map\n#.#\n```")).toBe("");
    });

    it("lets a place draw parts of a line its own way, in bold and italics too, which around one such part alone are left out", () => {
        const own = (words: string): (string | { drawn: ComponentChildren; })[] =>
            words.split(/(\[die\]|\[none\])/).filter((part) => part !== "").map((part) => (part === "[die]" ? { drawn: "⚄" } : part === "[none]" ? { drawn: null } : part));
        const drawn = (text: string): string => html(Markdown({ text, own })).replace(/^<div>|<\/div>$/g, "");
        expect(drawn("She rolls [die] and waits.")).toBe("<p>She rolls ⚄ and waits.</p>");
        expect(drawn("**[die]** and *[die]* and ***[die]***")).toBe("<p>⚄ and ⚄ and ⚄</p>");
        expect(drawn("**a [die] in bold**")).toBe("<p><strong>a ⚄ in bold</strong></p>");
        // A part that draws nothing leaves nothing, nor its bold.
        expect(drawn("Nothing here **[none]**.")).toBe("<p>Nothing here .</p>");
        expect(drawn("- an item [die]\n\n> quoted [die]")).toBe("<ul><li>an item ⚄</li></ul><blockquote><p>quoted ⚄</p></blockquote>");
        // With no such place, the words as they are.
        expect(shown("She rolls [die].")).toBe("<p>She rolls [die].</p>");
    });
});

/** The text as the page draws it, its tags and the addresses of its links, without classes. */
function shown(text: string, secretKnowers?: (title: string) => string[] | undefined): string
{
    const page = html(Markdown({ text, link, ...(secretKnowers === undefined ? {} : { secretKnowers }) }));
    return page.replace(/^<div>|<\/div>$/g, "");
}

function html(node: ComponentChildren): string
{
    if (node === null || node === undefined || typeof node === "boolean") {
        return "";
    }

    if (typeof node === "string" || typeof node === "number" || typeof node === "bigint") {
        return String(node);
    }

    if (Array.isArray(node)) {
        return node.map(html).join("");
    }

    const element = node as VNode<{ href?: string; children?: ComponentChildren; }>;

    if (typeof element.type === "function") {
        return html((element.type as (props: object) => ComponentChildren)(element.props));
    }

    const href = element.props.href === undefined ? "" : ` href="${element.props.href}"`;
    return `<${String(element.type)}${href}>${html(element.props.children)}</${String(element.type)}>`;
}
