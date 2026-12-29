import type { CoverArea, CoverDesign, CoverShape, CoverText, PageSize } from "./cover-designs.ts";
import { promptText } from "./header-designs.ts";
import type { ShapeColour } from "./shape-paint.ts";
import { colourHex } from "./text-colour.ts";
import type { Theme } from "./theme.ts";
import { element, type XmlElement, xmlText } from "./xml.ts";

/** The page that samples show, in points, and how much smaller they are than that. */
const PAGE: PageSize = { width: 595, height: 842 };
const SCALE = 0.16;
const MARGIN = 72;

/** How much larger than in the document the texts are, so that they can be made out. */
const ENLARGED = 1.2;

/** The part of a line of text above its foot, and its whole height, in sizes of the text. */
const LETTERS = { above: 1, height: 1.3 };

const ANCHORS = {
	left: { x: MARGIN, anchor: "start" },
	center: { x: PAGE.width / 2, anchor: "middle" },
	right: { x: PAGE.width - MARGIN, anchor: "end" },
} as const;

/** The theme colours that shapes name, as the picker names them. */
const PICKED: Readonly<Record<ShapeColour["scheme"], string>> = {
	accent1: "Accent 1",
	accent2: "Accent 2",
	bg1: "Background 1",
	tx1: "Text 1",
};

function outlineOf(id: CoverShape["id"], { left, top, width, height }: CoverArea): string {
	const [right, bottom] = [left + width, top + height];
	const start = id === "rectangle" ? `${left},${top} ` : "";
	return `${start}${right},${top} ${right},${bottom} ${left},${bottom}`;
}

function shapeMark({ id, fill, line, areaOn }: CoverShape, theme: Theme): XmlElement {
	const hex = (colour: ShapeColour | undefined) =>
		colour === undefined ? "none" : colourHex(PICKED[colour.scheme], theme);
	return element("polygon", {
		points: outlineOf(id, areaOn(PAGE)),
		fill: hex(fill ?? undefined),
		stroke: hex(line?.colour),
		// An outline as thin as it is in the document would hardly show.
		"stroke-width": line === null ? undefined : line.width * 2,
	});
}

function textMarks(text: CoverText, top: number, theme: Theme): XmlElement[] {
	const { field, size, align, bold, italic, rule } = text;
	const { x, anchor } = ANCHORS[align];
	const font = theme.fonts[field === "title" ? "heading" : "body"];
	const letters = element(
		"text",
		{
			...{ x, y: top + size * LETTERS.above, "text-anchor": anchor },
			...{ fill: colourHex(text.colour, theme), "font-size": size * ENLARGED },
			"font-family": `${font}, sans-serif`,
			"font-weight": bold ? "bold" : "normal",
			"font-style": italic ? "italic" : "normal",
		},
		[promptText(field).replace(/[[\]]/g, "")],
	);
	const lines = (rule?.sides ?? []).map((side) =>
		element("rect", {
			...{ x: MARGIN, width: PAGE.width - 2 * MARGIN, height: 4 },
			y: side === "top" ? top - 8 : top + size * LETTERS.height + 4,
			fill: colourHex(rule?.colour ?? "Text 1", theme),
		}),
	);
	return [letters, ...lines];
}

/** The address of a picture that draws a cover page with a theme. */
export function coverSample({ shape, texts }: CoverDesign, theme: Theme): string {
	const marks = shape === undefined ? [] : [shapeMark(shape, theme)];
	let top = MARGIN;
	for (const text of texts) {
		top += text.above;
		marks.push(...textMarks(text, top, theme));
		top += text.size * LETTERS.height;
	}
	const paper = element("rect", { ...PAGE, fill: "#FFFFFF" });
	const size = { width: PAGE.width * SCALE, height: PAGE.height * SCALE };
	const box = { xmlns: "http://www.w3.org/2000/svg", viewBox: `0 0 ${PAGE.width} ${PAGE.height}` };
	const picture = xmlText(element("svg", { ...box, ...size }, [paper, ...marks]));
	return `data:image/svg+xml,${encodeURIComponent(picture)}`;
}
