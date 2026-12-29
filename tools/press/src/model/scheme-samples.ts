import type { PressThemeColours } from "@openware/tool-sdk/headless";
import type { EffectScheme } from "./effect-formats.ts";

/** The colours of a scheme that its sample shows. */
const MAIN_COLOURS = [
	...(["dark2", "light2", "accent1", "accent2"] as const),
	...(["accent3", "accent4", "accent5", "accent6"] as const),
];

/** The width of a colour in the sample of a scheme, and its height, in pixels. */
const SWATCH = { width: 12, height: 24 };

/** The size of the sample of effects, in pixels. */
const EFFECT = { width: 96, height: 60 };

function pictureAddress(size: { width: number; height: number }, marks: readonly string[]): string {
	const root = `<svg xmlns="http://www.w3.org/2000/svg" width="${size.width}" height="${size.height}">`;
	return `data:image/svg+xml,${encodeURIComponent(`${root}${marks.join("")}</svg>`)}`;
}

/** The address of a picture that draws a colour scheme as its eight main colours. */
export function colourSample(colours: PressThemeColours): string {
	const { width, height } = SWATCH;
	const swatches = MAIN_COLOURS.map(
		(key, at) =>
			`<rect x="${at * width}" width="${width}" height="${height}" fill="${colours[key]}"/>`,
	);
	return pictureAddress({ width: width * MAIN_COLOURS.length, height }, swatches);
}

const ACCENTS = ["accent1", "accent2", "accent3", "accent4", "accent5", "accent6"] as const;

/** The backgrounds of a scheme with the text that stands on each. */
const SHEETS = [
	["light1", "dark1"],
	["dark2", "light2"],
	["light2", "dark2"],
	["dark1", "light1"],
] as const;

/** The size of one background in the sample that the dialog for a scheme shows, in pixels. */
const SHEET = { width: 192, height: 104 };

/** One background of a scheme with text, a link, a followed link and the accents on it. */
function sheetMarks(colours: PressThemeColours, at: number): string {
	const [background, text] = SHEETS[at] ?? SHEETS[0];
	const top = at * SHEET.height;
	const letters = (left: number, key: keyof PressThemeColours, look: string) =>
		`<text x="${left}" y="${top + 44}" fill="${colours[key]}" ${look}>Aa</text>`;
	const accents = ACCENTS.map(
		(key, place) =>
			`<rect x="${16 + place * 27}" y="${top + 64}" width="24" height="20" fill="${colours[key]}"/>`,
	);
	const link = 'font-size="24" text-decoration="underline"';
	return [
		`<rect y="${top}" width="${SHEET.width}" height="${SHEET.height}" fill="${colours[background]}"/>`,
		letters(16, text, 'font-size="32"'),
		letters(84, "hyperlink", link),
		letters(136, "followedHyperlink", link),
		...accents,
	].join("");
}

/** The address of a picture that draws all the colours of a scheme in use. */
export function schemeSample(colours: PressThemeColours): string {
	const marks = SHEETS.map((_, at) => sheetMarks(colours, at));
	const sheets = `<g font-family="sans-serif">${marks.join("")}</g>`;
	return pictureAddress({ width: SHEET.width, height: SHEET.height * SHEETS.length }, [sheets]);
}

/** The shape that the samples of effects are drawn with. */
const SHAPE = `x="26" y="14" width="44" height="24" rx="3"`;

const SHADOW = `<filter id="shadow" x="-50%" y="-50%" width="200%" height="200%">
<feDropShadow dx="0" dy="4" stdDeviation="2.5" flood-opacity="0.5"/></filter>`;
const BLUR = `<filter id="blur" x="-50%" y="-50%" width="200%" height="200%">
<feGaussianBlur stdDeviation="3"/></filter>`;
const BEVEL = `<linearGradient id="bevel" x2="0" y2="1">
<stop stop-color="white" stop-opacity="0.8"/><stop offset="0.35" stop-color="white" stop-opacity="0"/>
<stop offset="0.65" stop-opacity="0"/><stop offset="1" stop-opacity="0.6"/></linearGradient>`;
const FADE = `<linearGradient id="fade" x2="0" y2="1">
<stop stop-color="white" stop-opacity="0.5"/><stop offset="0.8" stop-color="white"/></linearGradient>`;

/** What each scheme draws behind the shape and over it, given its colour. */
const EFFECT_MARKS: Readonly<
	Record<EffectScheme, (colour: string) => { behind?: string; over?: string }>
> = {
	Flat: () => ({}),
	"Bold Lines": () => ({ over: `<rect ${SHAPE} fill="none" stroke="black" stroke-width="4"/>` }),
	"Subtle Shadow": (colour) => ({
		behind: `${SHADOW}<rect ${SHAPE} fill="${colour}" filter="url(#shadow)"/>`,
	}),
	Raised: () => ({ over: `${BEVEL}<rect ${SHAPE} fill="url(#bevel)"/>` }),
	Glow: (colour) => ({
		behind: `${BLUR}<rect ${SHAPE} fill="${colour}" stroke="${colour}" stroke-width="10" filter="url(#blur)"/>`,
	}),
	Reflection: (colour) => ({
		behind: `${FADE}<rect x="26" y="39" width="44" height="20" rx="3" fill="${colour}"/>
<rect x="25" y="38" width="46" height="22" fill="url(#fade)"/>`,
	}),
};

/** The address of a picture that draws a shape in a colour with the effects of a scheme. */
export function effectSample(effects: EffectScheme, colour: string): string {
	const { behind = "", over = "" } = EFFECT_MARKS[effects](colour);
	const page = `<rect width="${EFFECT.width}" height="${EFFECT.height}" fill="white"/>`;
	const shape = `<rect ${SHAPE} fill="${colour}" stroke="black" stroke-opacity="0.4"/>`;
	return pictureAddress(EFFECT, [page, behind, shape, over]);
}
