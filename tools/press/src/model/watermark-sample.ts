import type { WatermarkText } from "./read-watermark.ts";

/** The size of a sample page, in pixels. */
const WIDTH = 92;
const HEIGHT = 130;

/** The part of a sample page that its words are as long as, turned or level. */
const REACH = { Diagonal: 0.95, Horizontal: 0.85 } as const;

/** About how wide a capital letter is, in sizes of the text. */
const CHARACTER = 0.72;

/** The largest size of the words. */
const LARGEST = 26;

/** The address of a picture that draws words behind the text of a page, as a watermark does. */
export function watermarkSample({ text, layout, colour }: WatermarkText): string {
	const size = Math.min(LARGEST, (REACH[layout] * WIDTH) / (CHARACTER * text.length));
	const [x, y] = [WIDTH / 2, HEIGHT / 2];
	const turn = layout === "Diagonal" ? ` transform="rotate(-45 ${x} ${y})"` : "";
	const place = `x="${x}" y="${y}" text-anchor="middle" dominant-baseline="central"${turn}`;
	const font = `font-family="Carlito, Calibri, Arial, sans-serif" font-size="${size.toFixed(1)}"`;
	const markup = [
		`<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}">`,
		`<rect width="100%" height="100%" fill="white"/>`,
		`<text ${place} ${font} fill="${colour}">${text}</text>`,
		"</svg>",
	];
	return `data:image/svg+xml,${encodeURIComponent(markup.join(""))}`;
}
