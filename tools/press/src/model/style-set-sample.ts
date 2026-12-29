import { readBorder } from "./border.ts";
import { type ParagraphLook, readParagraphLook } from "./paragraph-look.ts";
import { type Properties, propertiesOf } from "./properties.ts";
import { readShading } from "./shading.ts";
import { readStyles } from "./styles.ts";
import { readTextLook, type TextLook } from "./text-look.ts";
import type { Theme } from "./theme.ts";
import { element, findChild, type XmlElement, xmlText } from "./xml.ts";

/** The size of a sample, how far what is on it is from its edges, and how much smaller than in the document it is. */
const WIDTH = 96;
const HEIGHT = 72;
const MARGIN = 8;
const SCALE = 0.5;

/** The styles that a sample shows, one below another. */
const SHOWN = ["Title", "Heading 1", "Heading 2"] as const;

/** A name for what each style is, in the language of the interface. */
export type SampleTexts = Readonly<Record<(typeof SHOWN)[number], string>>;

/** The lines that stand for text below the headings: the part of the room that each takes. */
const LINES = [1, 0.94, 0.6];
/** How thick these are, and how far apart at single spacing. */
const LINE = { height: 1.5, apart: 5 };

/** The height of a line of letters and of what of it is above their foot, in sizes. */
const LETTERS = { height: 1.25, above: 0.95 };

const ANCHORS = {
	centre: { x: WIDTH / 2, anchor: "middle" },
	right: { x: WIDTH - MARGIN, anchor: "end" },
	other: { x: MARGIN, anchor: "start" },
} as const;

/** A style as its sample draws it. */
interface ShownStyle {
	readonly text: string;
	readonly look: TextLook;
	readonly align: ParagraphLook["align"];
	readonly properties: Properties;
}

function rectangle(top: number, width: number, height: number, fill: string): XmlElement {
	return element("rect", { x: MARGIN, y: top, width, height, fill });
}

function letters({ text, look, align }: ShownStyle, baseline: number): XmlElement {
	const { x, anchor } = align === "centre" || align === "right" ? ANCHORS[align] : ANCHORS.other;
	const attributes = {
		...{ x, y: baseline, "text-anchor": anchor, fill: look.colour.hex },
		...{ "font-family": `${look.font}, sans-serif`, "font-size": look.size * SCALE },
		"font-weight": look.bold ? "bold" : "normal",
		"font-style": look.italic ? "italic" : "normal",
		"font-variant": look.capitals === "small" ? "small-caps" : "normal",
		"letter-spacing": look.spacing * SCALE,
	};
	return element("text", attributes, [look.capitals === "all" ? text.toUpperCase() : text]);
}

/** A style with what is behind it and the lines above and below it, from `top` down. */
function styleMarks(shown: ShownStyle, top: number, theme: Theme): XmlElement[] {
	const { look, properties } = shown;
	const room = WIDTH - 2 * MARGIN;
	const size = look.size * SCALE;
	const height = size * LETTERS.height;
	const fill = readShading(properties.get("w:shd"), theme)?.hex;
	const ruled = [
		["w:top", top],
		["w:bottom", top + height],
	] as const;
	const rules = ruled.flatMap(([side, at]) => {
		const border = readBorder(findChild(properties.get("w:pBdr"), side), theme);
		return border === null ? [] : [rectangle(at, room, border.width, border.colour)];
	});
	return [
		...(fill ? [rectangle(top, room, height, fill)] : []),
		letters(shown, top + size * LETTERS.above),
		...rules,
	];
}

/** The styles of a set that its sample shows. One that it does not have is left out. */
function shownStyles(root: XmlElement, theme: Theme, texts: SampleTexts): ShownStyle[] {
	const styles = readStyles(root);
	const none = propertiesOf(undefined);
	return SHOWN.flatMap((name) => {
		const id = styles.idNamed(name);
		if (id === undefined) return [];
		const own = propertiesOf(element("w:pPr", {}, [element("w:pStyle", { "w:val": id })]));
		const properties = styles.paragraph(own, { table: undefined, level: none });
		const look = readTextLook(styles.text(none, { table: undefined, style: id }), theme);
		return [{ text: texts[name], look, align: readParagraphLook(properties).align, properties }];
	});
}

/** The line spacing of the text of a set, in lines. */
function linesOf(root: XmlElement): number {
	const none = propertiesOf(undefined);
	const properties = readStyles(root).paragraph(none, { table: undefined, level: none });
	const { rule, value } = readParagraphLook(properties).spacing.line;
	return rule === "multiple" ? value : 1;
}

/** The address of a picture that draws the title, the headings and the text of a style set on white paper. */
export function styleSetSample(root: XmlElement, theme: Theme, texts: SampleTexts): string {
	const marks: XmlElement[] = [];
	let top = MARGIN / 2;
	for (const shown of shownStyles(root, theme, texts)) {
		marks.push(...styleMarks(shown, top, theme));
		top += shown.look.size * SCALE * LETTERS.height + 3;
	}
	const apart = LINE.apart * linesOf(root);
	const lines = LINES.map((share, at) =>
		rectangle(top + 2 + at * apart, (WIDTH - 2 * MARGIN) * share, LINE.height, theme.colours.dark2),
	);
	const size = { width: WIDTH, height: HEIGHT };
	const paper = element("rect", { ...size, fill: "#FFFFFF" });
	const svg = { xmlns: "http://www.w3.org/2000/svg", ...size };
	const picture = xmlText(element("svg", svg, [paper, ...marks, ...lines]));
	return `data:image/svg+xml,${encodeURIComponent(picture)}`;
}
