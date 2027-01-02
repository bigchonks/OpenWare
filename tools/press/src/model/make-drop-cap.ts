import type { PressDropCap } from "@openware/tool-sdk/headless";
import { type DropCap, plainContent } from "./drop-cap.ts";
import { formatStretch, joinRuns, type PropertiesChange, splitSpans } from "./edit-inline.ts";
import { faceFor } from "./fonts.ts";
import { listProperty } from "./indents.ts";
import { DROP_CAP, readElements } from "./inline.ts";
import { lineMeasure } from "./lines.ts";
import type { ParagraphData } from "./looks.ts";
import type { OpenDocument } from "./open-document.ts";
import { paragraphWith, propertiesIn } from "./paragraph-parts.ts";
import { propertiesOf, withOnly, withoutProperties, withProperty } from "./properties.ts";
import type { ParagraphBlock } from "./stories.ts";
import type { TextLook } from "./text-look.ts";
import { withFont, withSize } from "./text-properties.ts";
import { twipsOf } from "./units.ts";
import { childElements, element, findChild, type XmlElement } from "./xml.ts";

/** What a drop cap is made with. */
export interface DropCapSettings {
	readonly position: PressDropCap["position"];
	/** Its font as text.font takes it, or undefined for that of the paragraph. */
	readonly font: string | undefined;
	/** How many lines high it is. */
	readonly lines: number;
	/** The space between it and the text, in points. */
	readonly distance: number;
}

const WRITTEN_POSITIONS = {
	dropped: { "w:dropCap": "drop", "w:hAnchor": "text" },
	"in-margin": { "w:dropCap": "margin", "w:hAnchor": "page" },
} as const;

/** What a drop cap sets of its letters, which they lose with it. */
const SIZING = ["w:rFonts", "w:position", "w:sz", "w:szCs"];
/** What the paragraph that a file keeps the letters in has of the paragraph's own properties. */
const SHARED = ["w:pStyle", "w:bidi", "w:spacing", "w:ind"];

const MOST_SIZE = 1638;

/** How much of a line that is exactly some points high is above its baseline. */
const ABOVE_BASELINE = 0.8;

/** What a paragraph holds without its drop cap, the letters in the font and size of the text after them. */
function plainText({ element: paragraph }: ParagraphBlock, cap: DropCap | undefined) {
	const plain = plainContent(paragraph);
	if (cap === undefined) return plain;
	const after = plain.pieces.find(({ start, run }) => start >= cap.end && run !== undefined);
	const sizing = childElements(
		withOnly(findChild(after?.run, "w:rPr") ?? element("w:rPr"), SIZING),
	);
	const change: PropertiesChange = (own = element("w:rPr")) => {
		const next = sizing.reduce(withProperty, withoutProperties(own, ...SIZING));
		return next.children.length === 0 ? undefined : next;
	};
	return readElements(joinRuns(formatStretch(plain.spans, { from: 0, to: cap.end }, change)));
}

/** A paragraph without its drop cap, whose letters are text like the rest again. */
export function withoutDropCap(block: ParagraphBlock, { dropCap }: ParagraphData): XmlElement {
	const content = plainText(block, dropCap).spans.map((span) => span.element);
	return paragraphWith(block.element.attributes, propertiesIn(block.element), content);
}

/** How large the letters are and how far they go down to fill some lines: from the top of the first one's capitals to the baseline of the last. */
function measureLetters(
	lines: number,
	{
		letters,
		text,
		paragraph,
	}: Record<"letters" | "text", TextLook> & {
		paragraph: ParagraphData["look"];
	},
) {
	const { height, baseline } = lineMeasure(text, paragraph);
	const above = (lines - 1) * height;
	const size = (above + faceFor(text).capHeight * text.size) / faceFor(letters).capHeight;
	const whole = lines * height;
	return {
		size: Math.min(MOST_SIZE, Math.max(1, Math.round(size * 2) / 2)),
		height: whole,
		lowered: above + baseline - whole * ABOVE_BASELINE,
	};
}

/** The properties of the paragraph that a file keeps the letters in, as high as the lines beside them. */
function letterProperties(
	own: XmlElement,
	{ position, lines, distance }: DropCapSettings,
	height: number,
): XmlElement {
	const frame = element("w:framePr", {
		...WRITTEN_POSITIONS[position],
		"w:lines": lines,
		"w:hSpace": distance === 0 ? undefined : twipsOf(distance),
		"w:wrap": "around",
		"w:vAnchor": "text",
	});
	const spacing = {
		...findChild(own, "w:spacing")?.attributes,
		...{ "w:after": 0, "w:line": twipsOf(height), "w:lineRule": "exact" },
	};
	const {
		"w:firstLine": _,
		"w:hanging": __,
		...indent
	} = findChild(own, "w:ind")?.attributes ?? {};
	return [
		element("w:keepNext"),
		frame,
		element("w:spacing", spacing),
		element("w:ind", { ...indent, "w:firstLine": 0 }),
		element("w:textAlignment", { "w:val": "baseline" }),
	].reduce(withProperty, withOnly(own, SHARED));
}

/** A paragraph with its text up to an offset as its drop cap, in place of the one it has. */
export function withDropCap(
	document: OpenDocument,
	block: ParagraphBlock,
	end: number,
	settings: DropCapSettings,
): XmlElement {
	const { looks } = document;
	const data = looks.paragraph(block);
	const { spans, pieces } = plainText(block, data.dropCap);
	const inFont = (own: XmlElement = element("w:rPr")) =>
		settings.font === undefined ? own : withFont({ own }, settings.font);
	const lookOf = (own: XmlElement | undefined) => looks.textIn(block, propertiesOf(own));
	const rest = pieces.find(({ start, run }) => start >= end && run !== undefined);
	const { size, height, lowered } = measureLetters(settings.lines, {
		letters: lookOf(inFont(findChild(pieces[0]?.run, "w:rPr"))),
		text: rest === undefined ? data.mark : lookOf(findChild(rest.run, "w:rPr")),
		paragraph: data.look,
	});
	const position = element("w:position", { "w:val": Math.round(-lowered * 2) });
	const change: PropertiesChange = (own) =>
		withProperty(withSize({ own: inFont(own) }, size), position);
	const [letters, after] = splitSpans(spans, end);
	const enlarged = formatStretch(readElements(letters).spans, { from: 0, to: end }, change);
	const own = propertiesIn(block.element);
	const framed = letterProperties(own, settings, height);
	const properties = data.list === undefined ? framed : withProperty(framed, listProperty("0", 0));
	const holder = element(DROP_CAP, {}, [properties, ...enlarged]);
	return paragraphWith(block.element.attributes, own, [holder, ...after]);
}
