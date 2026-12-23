import { type ColourName, robotColours, type ThemeModeName } from "./schema.ts";

/** A theme as read, its files checked and its derived colours filled in. */
export interface Theme
{
    name: string;
    /** Its version, as a theme installed on its own gives it. */
    version?: string;
    /** The folder it was read from: its files are served from there. */
    folder: string;
    fonts: ThemeFont[];
    /** The family of each of the page's three faces it changes. */
    textFont?: string;
    titleFont?: string;
    storyFont?: string;
    /** The size of the story's letters as a share of the page's own, where the theme gives one. */
    storySize?: number;
    /** The face of the big numbers: the text's, or the titles'. */
    numberFont: "text" | "title";
    /** A card's corner in pixels; the page's other corners follow it. */
    corners?: number;
    titleCase?: "as-written" | "capitals" | "small-capitals";
    /** The titles' letter spacing, in em. */
    titleSpacing?: number;
    /** A second line inside the cards, drawn as an outline that takes no room. */
    innerLine?: "none" | "solid" | "dashed" | "dotted";
    /** The picture in a card's lower corner, a file of the folder drawn in one colour. */
    ornament?: string;
    /** The cards' corners cut, notched or scooped instead of round, as far as `corners` says. */
    cardCorner?: "round" | "cut" | "notch" | "scoop";
    /** A texture under the cards, an SVG drawn in each mode's grain colour, faint under the card's own colour. */
    cardTexture?: ThemeTexture;
    /** The shape of the buttons of words, and of the chosen tab. */
    buttonShape?: Shape;
    tabShape?: "underline" | Shape;
    /** The shape of what is measured, a counter's bar or track, and of the marks of what is counted, each slanted as a parallelogram where asked. */
    barShape?: "rounded" | "square" | "slanted";
    pipShape?: "round" | "square" | "slanted";
    /** The shadows of whatever lifts: soft as the page's, sharp, none, or a glow. */
    shadows?: "soft" | "sharp" | "none" | "glow";
    /** The paper of the maps and of the documents found, the same in both modes. */
    papers: { maps?: string; documents?: string; };
    /** The portraits' shape and a frame drawn inside their edge. */
    portraitShape?: "round" | "rounded" | "square" | "cut";
    portraitFrame?: "none" | "thin" | "thick" | "double";
    /** A style sheet of its own, a file of the folder, which the page adds over its rules in a layer of its own, unchecked. */
    style?: string;
    /** A picture of the page dressed by the theme in each mode, files of the folder, PNG, JPEG or WebP, which Settings and the Packages page show. */
    preview?: ThemePreview;
    /** The lines of each icon it draws, by name: the d of its paths, on a grid of 24. */
    icons: Record<string, string>;
    modes: Record<ThemeModeName, ThemeMode>;
    /** Its variants of colours that pass the checks, the first the one shown until the player chooses; none for a theme that gives none. */
    variants: ThemeVariant[];
}

/** The pictures of the page dressed by a theme in each mode, the same file for both when it gives one; the page shows the one of its mode, or the other. */
export interface ThemePreview
{
    light?: string;
    dark?: string;
}

/** A variant of a theme: the theme with some colours of its own over each mode's, the others derived anew; its id is its name made safe for an attribute. */
export interface ThemeVariant
{
    id: string;
    name: string;
    modes: Record<ThemeModeName, ThemeMode>;
}

/** A face of the theme: its family, its file in the folder, its weights as CSS reads them. */
export interface ThemeFont
{
    family: string;
    file: string;
    weight: string;
}

/** What a theme gives for one of the two looks. */
export interface ThemeMode
{
    /** Every colour of the page, those it left out derived. */
    colours: Record<ColourName, string>;
    titleGlow?: string;
    cardEdge: string;
    barEdge?: string;
    pageTexture?: ThemeTexture;
    barTexture?: ThemeTexture;
    /** A picture at the end of the top, beside the campaign's name, under no words. */
    headPicture?: ThemeTexture;
    /** The colour the cards' texture is drawn in. */
    cardGrain: string;
    /** The colour of the shadows, when not the page's. */
    shadow?: string;
    /** The colour of the portraits' frame. */
    portraitFrame: string;
    /** The colour of the counters' bars and marks on the sheet, when the mode gives one: else the allies' for a bar, the accent for marks. */
    bar?: string;
    /** The inks the mode's pictures are drawn in, where it gives them: the page's texture, the top's, the head's picture and its second ink. */
    pageInk?: string;
    barInk?: string;
    headInk?: string;
    headInk2?: string;
    /** Where the mode gives its maps their own colours, every custom property the maps read, by its name without the dashes, worked out of them. */
    maps?: Record<string, string>;
    /** The robot's colours the mode gives, by the name of their hook without the dashes. */
    robot?: Partial<Record<(typeof robotColours)[number], string>>;
}

export type ModePictures = Pick<ThemeMode, "pageTexture" | "barTexture" | "headPicture">;

/** The shapes of a button or a tab: the page's rounded corners, square, a pill, or cut. */
type Shape = "rounded" | "square" | "pill" | "cut";

/** A picture under the page or the top, repeated or covering it. */
export interface ThemeTexture
{
    picture: string;
    fit: "tile" | "cover";
}
