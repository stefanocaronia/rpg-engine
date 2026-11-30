// What the page does before its first drawing, a script of its own in the head, no module: the player's preferences the computer keeps for every device
// (D-605), which /prefs.js gave just before, taken into this browser's copy; then the mode the player picked and the game's style as this browser last showed
// it, its theme's values, its variant of colours, the system's free style and the theme's own sheet, so that a page read again is never drawn in the page's
// own look first. The page's code takes them over when it starts (shell/system-style.ts, which says what the boot leaves it), and brings them up to date when
// the server answers.
(() => {
    const kept = (key: string): string | undefined => {
        try {
            return localStorage.getItem(key) ?? undefined;
        } catch {
            return undefined;
        }
    };

    // The computer's preferences over this browser's: a choice made on another device shows from the first frame.
    try {
        Object.entries(window.rpgEnginePrefs?.prefs ?? {}).forEach(([key, value]) => localStorage.setItem(key, value));
    } catch {
        // No storage: the page's code takes them when it starts.
    }

    const root = document.documentElement;
    const mode = kept("rpg-engine.theme");
    root.dataset.theme = mode === "light" || mode === "dark" ? mode : matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    let shown: Record<string, unknown> = {};

    try {
        const read: unknown = JSON.parse(kept("rpg-engine.style-shown") ?? "{}");
        shown = typeof read === "object" && read !== null ? read as Record<string, unknown> : {};
    } catch {
        // Nothing kept that reads: the page's own look, until the server answers.
    }

    const text = (name: string): string => (typeof shown[name] === "string" ? shown[name] : "");

    if (text("css") === "" && text("free") === "") {
        return;
    }

    try {
        const sheets = [text("css"), text("free")].map((css) => {
            const sheet = new CSSStyleSheet();
            sheet.replaceSync(css);
            return sheet;
        });
        document.adoptedStyleSheets = [...document.adoptedStyleSheets, ...sheets];
        window.rpgEngineBoot = { sheets };

        if (text("variant") !== "") {
            root.dataset.themeVariant = text("variant");
        }

        // The theme's faces are asked for at once, never waited for: the text shows in the page's face until they come.
        for (const face of text("css").matchAll(/@font-face \{[^}]*src: url\("([^"]+)"\)/g)) {
            const link = document.createElement("link");
            link.rel = "preload";
            link.as = "font";
            link.crossOrigin = "anonymous";
            link.href = face[1];
            document.head.append(link);
        }

        // The theme's own sheet, which Settings never show.
        if (text("own") !== "" && !/^#\/settings(\/|$)/.test(window.location.hash)) {
            const own = document.createElement("link");
            own.rel = "stylesheet";
            own.href = text("own");
            document.head.append(own);
            window.rpgEngineBoot.own = own;
        }
    } catch {
        // A browser that adopts no sheet: the page's code shows the style when it starts.
    }
})();
