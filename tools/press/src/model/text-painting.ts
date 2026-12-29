import { KEPT_OF_PARAGRAPH } from "./apply-style.ts";
import { bringContent } from "./bring-content.ts";
import { changeParagraphs, changeProperties, type ParagraphChange } from "./change-paragraphs.ts";
import { formatChanges, typingAt } from "./format-text.ts";
import { type OpenDocument, openDocument } from "./open-document.ts";
import type { OfficePackage } from "./package.ts";
import { paragraphAt } from "./places.ts";
import {
	type Properties,
	propertiesOf,
	withOnly,
	withoutProperties,
	withProperty,
} from "./properties.ts";
import { isEmpty, type Selection } from "./selection.ts";
import type { ParagraphBlock } from "./stories.ts";
import type { FormatChange } from "./text-formatting.ts";
import { isWhole, piecesOf, selectedParts, type TextPart } from "./text-parts.ts";
import { clearedText } from "./text-properties.ts";
import { element, findChild, withChildren, type XmlElement } from "./xml.ts";

/** The formatting picked up from text. */
export interface PickedText {
	/** The document it was picked up in, whose styles and lists it names. */
	readonly origin: OpenDocument;
	/** A w:pPr with the character formatting that the text shows in its w:rPr and, from a whole paragraph, that one's style and formatting. */
	readonly formatting: XmlElement;
	readonly hasParagraph: boolean;
}

const OFF = { "w:val": "0" };
const NONE = { "w:val": "none" };
const USUAL_FONT = "Times New Roman";

/** The properties that are formatting of characters, each with the attributes that say the same as leaving it out of every style. */
const UNSET: Readonly<Record<string, Readonly<Record<string, string>>>> = {
	"w:rFonts": { "w:ascii": USUAL_FONT, "w:hAnsi": USUAL_FONT, "w:cs": USUAL_FONT },
	"w:b": OFF,
	"w:bCs": OFF,
	"w:i": OFF,
	"w:iCs": OFF,
	"w:caps": OFF,
	"w:smallCaps": OFF,
	"w:strike": OFF,
	"w:dstrike": OFF,
	"w:outline": OFF,
	"w:shadow": OFF,
	"w:emboss": OFF,
	"w:imprint": OFF,
	"w:vanish": OFF,
	"w:color": { "w:val": "auto" },
	"w:spacing": OFF,
	"w:w": { "w:val": "100" },
	"w:kern": OFF,
	"w:position": OFF,
	"w:sz": { "w:val": "20" },
	"w:szCs": { "w:val": "20" },
	"w:u": NONE,
	"w:effect": NONE,
	"w:bdr": { "w:val": "nil" },
	"w:shd": { "w:val": "clear", "w:color": "auto", "w:fill": "auto" },
	"w:vertAlign": { "w:val": "baseline" },
	"w:em": NONE,
};

/** Whether a property is formatting that is picked up. Those of later versions, such as w14:glow, are effects. */
function isFormatting(name: string): boolean {
	return Object.hasOwn(UNSET, name) || name.startsWith("w14:");
}

function unset(name: string): XmlElement | undefined {
	const attributes = UNSET[name];
	return attributes && element(name, attributes);
}

function isSame(one: XmlElement | undefined, other: XmlElement | undefined): boolean {
	const written = (each: XmlElement | undefined) =>
		JSON.stringify([Object.entries(each?.attributes ?? {}).sort(), each?.children]);
	return written(one) === written(other);
}

/** The character properties in force on text of a paragraph whose own are `own`. */
function propertiesInForce(
	{ looks }: OpenDocument,
	block: ParagraphBlock,
	own: XmlElement | undefined,
): Properties {
	const { styleId } = looks.paragraph(block);
	return looks.styles.text(propertiesOf(own), { table: block.story.tableStyle, style: styleId });
}

// Picking up

function isCursor(selected: Selection): boolean {
	return selected.kind === "text" && isEmpty(selected);
}

/** The paragraph that the text at the start of a selection, or at the cursor, is in, and its own properties. */
function textAtStart(document: OpenDocument, selected: Selection, parts: readonly TextPart[]) {
	if (selected.kind === "text" && isEmpty(selected)) return typingAt(document, selected);
	const [part] = parts;
	if (part === undefined) return undefined;
	const [piece] = piecesOf(document.looks, part);
	const own =
		piece === undefined
			? findChild(part.paragraph.element, "w:pPr/w:rPr")
			: findChild(piece.run, "w:rPr");
	return { block: part.paragraph, own };
}

/** Picks up the formatting of the text that is selected or at the cursor, or returns undefined where there is none. */
export function pickText(document: OpenDocument, selected: Selection): PickedText | undefined {
	const parts = selectedParts(document, selected);
	const start = textAtStart(document, selected, parts);
	if (start === undefined) return undefined;
	const shown = propertiesInForce(document, start.block, start.own);
	const text = [...shown.values()].filter(({ name }) => isFormatting(name));
	const whole = isCursor(selected) ? undefined : parts.find(isWhole);
	const own = findChild(whole?.paragraph.element, "w:pPr") ?? element("w:pPr");
	const paragraph = withoutProperties(own, ...KEPT_OF_PARAGRAPH);
	return {
		origin: document,
		formatting: withProperty(paragraph, element("w:rPr", {}, text)),
		hasParagraph: whole !== undefined,
	};
}

// Giving

/** Text's own properties once it shows the picked ones, leaving out what its styles give already. */
function withPicked(own: XmlElement, picked: Properties, styled: Properties): XmlElement {
	const names = new Set([...picked.keys(), ...styled.keys()].filter(isFormatting));
	const needed = [...names].flatMap((name) => {
		const wanted = picked.get(name) ?? unset(name);
		const isGiven = isSame(wanted, styled.get(name) ?? unset(name));
		return wanted === undefined || isGiven ? [] : [wanted];
	});
	return needed.reduce(withProperty, own);
}

/** What giving it the picked character formatting makes of the text of a paragraph. The marks of notes stay as they are. */
function paintText(
	document: OpenDocument,
	block: ParagraphBlock,
	picked: Properties,
): FormatChange {
	const { styles } = document.looks;
	return ({ own }) => {
		const style = styles.nameOf(findChild(own, "w:rStyle")?.attributes["w:val"]);
		if (style === "Footnote Reference" || style === "Endnote Reference") return own;
		const cleared = clearedText(styles, { own });
		const named = withOnly(cleared, ["w:rStyle"]);
		return withPicked(cleared, picked, propertiesInForce(document, block, named));
	};
}

/** What giving it the picked style and formatting makes of a paragraph. */
function paintParagraph(formatting: XmlElement): ParagraphChange {
	const properties = [...propertiesOf(formatting).values()].filter(({ name }) => name !== "w:rPr");
	return (paragraph) =>
		changeProperties(paragraph, (own) =>
			properties.reduce(withProperty, withOnly(own, KEPT_OF_PARAGRAPH)),
		);
}

/** The paragraphs that a selection touches. */
function touchedParagraphs(document: OpenDocument, selected: Selection): ParagraphBlock[] {
	if (selected.kind === "text" && isEmpty(selected)) {
		return [paragraphAt(document, { in: selected.in, ...selected.head })];
	}
	return [...new Set(selectedParts(document, selected).map(({ paragraph }) => paragraph))];
}

/** The document's package with the picked formatting given to the selected text, or to the word the cursor is in. Undefined where nothing takes it. */
export function textPainted(
	document: OpenDocument,
	selected: Selection,
	{ origin, formatting, hasParagraph }: PickedText,
): OfficePackage | undefined {
	const touched = touchedParagraphs(document, selected);
	const takesText = selectedParts(document, selected).length > 0;
	const [first] = touched;
	if (first === undefined || !(takesText || hasParagraph)) return undefined;
	const holder = element("w:p", {}, [formatting]);
	const { pack, elements } = bringContent(document, first.story, origin, [holder]);
	const brought = findChild(elements[0], "w:pPr") ?? withChildren(formatting, []);
	const change = paintParagraph(brought);
	const changes = hasParagraph ? touched.map((block) => [block, change] as const) : [];
	const styled = openDocument(changeParagraphs({ pack }, new Map(changes)));
	const picked = propertiesOf(findChild(brought, "w:rPr"));
	const parts = Map.groupBy(selectedParts(styled, selected), ({ paragraph }) => paragraph);
	const painted = [...parts].flatMap(([block, each]) => [
		...formatChanges(styled, each, paintText(styled, block, picked)),
	]);
	return changeParagraphs(styled, new Map(painted));
}
