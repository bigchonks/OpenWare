import type { Theme } from "./theme.ts";

/** The size of a sample page, in pixels. */
const WIDTH = 96;
const HEIGHT = 68;

/** How far what is on it is from its left and right edges. */
const MARGIN = 8;
const ROOM = WIDTH - 2 * MARGIN;

/** The lines that stand for text: how far down each is, and the part of the room that it takes. */
const LINES = [
	[33, 1],
	[40, 0.94],
	[47, 0.6],
] as const;

const ACCENTS = ["accent1", "accent2", "accent3", "accent4", "accent5", "accent6"] as const;

/** The accents stand in a row at the foot of the page. */
const ACCENT = { top: 54, height: 7, gap: 2 };

/** Letters of a font of the theme, as they start a page in it. */
const LETTERS = "Aa";

function rectangle(
	{ left, top, width, height }: { left: number; top: number; width: number; height: number },
	colour: string,
): string {
	return `<rect x="${left}" y="${top}" width="${width}" height="${height}" fill="${colour}"/>`;
}

function letters(left: number, size: number, font: string, colour: string): string {
	// A picture has no fonts but the system's, so one with serifs is told from one without.
	const usual = /Serif|Playfair|Merriweather|Caladea/.test(font) ? "serif" : "sans-serif";
	const look = `font-family="${font}, ${usual}" font-size="${size}" fill="${colour}"`;
	return `<text x="${left}" y="25" ${look}>${LETTERS}</text>`;
}

/** The address of a picture that draws a page in a theme: letters in its fonts, lines of text and its accents. */
export function themeSample({ colours, fonts }: Theme): string {
	const lines = LINES.map(([top, share]) =>
		rectangle({ left: MARGIN, top, width: ROOM * share, height: 2 }, colours.dark2),
	);
	const width = (ROOM - ACCENT.gap * (ACCENTS.length - 1)) / ACCENTS.length;
	const accents = ACCENTS.map((accent, at) => {
		const left = MARGIN + at * (width + ACCENT.gap);
		return rectangle({ left, top: ACCENT.top, width, height: ACCENT.height }, colours[accent]);
	});
	const markup = [
		`<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}">`,
		rectangle({ left: 0, top: 0, width: WIDTH, height: HEIGHT }, "#FFFFFF"),
		letters(MARGIN, 20, fonts.heading, colours.accent1),
		letters(WIDTH / 2, 13, fonts.body, colours.dark1),
		...[...lines, ...accents, "</svg>"],
	];
	return `data:image/svg+xml,${encodeURIComponent(markup.join(""))}`;
}
