/** An SVG file cut at its svg element's start tag. */
interface SvgRoot {
	/** What comes before the tag's attributes, with the element's name. */
	readonly before: string;
	readonly attributes: string;
	/** What comes after the tag's attributes. */
	readonly after: string;
}

/** The size in pixels of an SVG picture that gives none, as browsers draw it. */
const USUAL = { width: 300, height: 150 };

/** The CSS pixels in the units that lengths have. */
const UNITS: Readonly<Record<string, number>> = {
	px: 1,
	pt: 4 / 3,
	pc: 16,
	in: 96,
	cm: 96 / 2.54,
	mm: 96 / 25.4,
};

const LENGTH = /^\s*\+?(\d*\.?\d+(?:e[+-]?\d+)?)\s*(px|pt|pc|in|cm|mm)?\s*$/i;

const INSTRUCTION = String.raw`<\?[^>]*>`;
// Ends at the first end there is, so that a file of many comments is read in one go.
const COMMENT = String.raw`<!--(?:(?!-->)[\s\S])*-->`;
const DOCTYPE = String.raw`<!DOCTYPE(?:[^>[]|\[[^\]]*\])*>`;
/** What may come before the svg element, and the start of it. */
const START = new RegExp(
	String.raw`^(?:\s|${INSTRUCTION}|${COMMENT}|${DOCTYPE})*<(?:\w+:)?svg(?=[\s>/])`,
);

/** How much of a file is read to find the svg element. */
const MOST_BEFORE = 65_536;
const ATTRIBUTES = /^(?:[^>"']|"[^"]*"|'[^']*')*/;

/** Whether a file holds an SVG picture, told by its first element. */
export function isSvg(bytes: Uint8Array): boolean {
	return START.test(new TextDecoder().decode(bytes.subarray(0, MOST_BEFORE)));
}

function rootOf(bytes: Uint8Array): SvgRoot {
	const text = new TextDecoder().decode(bytes);
	const [before] = START.exec(text) ?? [];
	if (before === undefined) throw new Error("The file has no svg element");
	const rest = text.slice(before.length);
	const [tag = ""] = ATTRIBUTES.exec(rest) ?? [];
	const attributes = tag.endsWith("/") ? tag.slice(0, -1) : tag;
	return { before, attributes, after: rest.slice(attributes.length) };
}

function attributeOf({ attributes }: SvgRoot, name: string): string | undefined {
	const [, double, single] =
		new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(attributes) ?? [];
	return double ?? single;
}

/** A length in CSS pixels, or undefined for none and for a share of the room the picture gets. */
function pixelsOf(length: string | undefined): number | undefined {
	const [, number = "", unit = "px"] = LENGTH.exec(length ?? "") ?? [];
	const pixels = Number.parseFloat(number) * (UNITS[unit.toLowerCase()] ?? 1);
	return pixels > 0 && Number.isFinite(pixels) ? pixels : undefined;
}

function sizeOf(root: SvgRoot): { width: number; height: number } {
	const box = (attributeOf(root, "viewBox") ?? "").trim().split(/[\s,]+/);
	const inside = { width: pixelsOf(box[2]), height: pixelsOf(box[3]) };
	const usual =
		inside.width !== undefined && inside.height !== undefined
			? { width: inside.width, height: inside.height }
			: USUAL;
	const width = pixelsOf(attributeOf(root, "width"));
	const height = pixelsOf(attributeOf(root, "height"));
	// A picture that gives one side alone keeps the shape of its view box.
	return {
		width: width ?? (height === undefined ? usual.width : (height * usual.width) / usual.height),
		height: height ?? (width === undefined ? usual.height : (width * usual.height) / usual.width),
	};
}

/** The width and height of an SVG picture in CSS pixels. Throws when the file is none. */
export function svgSize(bytes: Uint8Array): { width: number; height: number } {
	return sizeOf(rootOf(bytes));
}

/** An SVG picture whose svg element gives its width and height in pixels, as not every browser draws one without on a canvas. */
export function sizedSvg(bytes: Uint8Array): Uint8Array {
	const root = rootOf(bytes);
	const { width, height } = sizeOf(root);
	const others = root.attributes.replace(/(^|\s)(?:width|height)\s*=\s*(?:"[^"]*"|'[^']*')/g, "$1");
	const sized = `${root.before} width="${width}" height="${height}" ${others}${root.after}`;
	return new TextEncoder().encode(sized);
}
