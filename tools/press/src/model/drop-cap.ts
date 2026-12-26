import type { PressDropCap } from "@openware/tool-sdk/headless";
import { DROP_CAP, OBJECT, readElements, readInline } from "./inline.ts";
import { type OfficePackage, readPart, withPart } from "./package.ts";
import { NO_PROPERTIES, paragraphWith, propertiesIn } from "./paragraph-parts.ts";
import { withoutProperties, withProperty } from "./properties.ts";
import { paragraphsWithin, type Story } from "./stories.ts";
import { pointsFromTwips } from "./units.ts";
import { changeInside, withNodes } from "./with-nodes.ts";
import { childElements, findChild, numberAttribute, type XmlElement, type XmlNode } from "./xml.ts";

// A file keeps the letters of a drop cap in a paragraph of their own, whose w:framePr puts them
// beside the next one. An open document has them in that next paragraph, held by DROP_CAP.

/** The large letters that a paragraph starts with. */
export interface DropCap extends PressDropCap {
	/** The offset after the last of them. */
	readonly end: number;
	/** The space between them and the text, in points. */
	readonly distance: number;
}

/** The most lines a drop cap takes, and the most points it stands from the text. */
export const MOST_DROPPED = 10;
export const MOST_DISTANCE = 1584;

/** The positions of drop caps by what w:dropCap writes for them. */
const POSITIONS: ReadonlyMap<string, PressDropCap["position"]> = new Map([
	["drop", "dropped"],
	["margin", "in-margin"],
]);

/** The elements that hold blocks of the text around them. */
const BLOCK_HOLDERS = new Set(["w:sdt", "w:sdtContent", "w:customXml"]);

/** Whether a drop cap can hold a text: letters, without the tabs, breaks and objects that take a place in the line. */
export function isDroppable(text: string): boolean {
	return text !== "" && !/[\t\v\f]/.test(text) && !text.includes(OBJECT);
}

function between(value: number, least: number, most: number): number {
	return Math.min(most, Math.max(least, value));
}

/** What the paragraph properties of the letters say of them, or undefined where they are those of no drop cap. */
function readFrame(properties: XmlElement | undefined) {
	const frame = findChild(properties, "w:framePr");
	const position = POSITIONS.get(frame?.attributes["w:dropCap"] ?? "");
	if (position === undefined) return undefined;
	const distance = pointsFromTwips(numberAttribute(frame, "w:hSpace", 0));
	return {
		position,
		lines: between(Math.floor(numberAttribute(frame, "w:lines", 1)), 1, MOST_DROPPED),
		distance: between(distance, 0, MOST_DISTANCE),
	};
}

/** The element that holds the drop cap a paragraph starts with, or undefined where it starts with other text. */
function holderIn(paragraph: XmlElement): XmlElement | undefined {
	const { spans } = readInline(paragraph);
	const first = spans.find(({ start, end }) => start < end);
	return first?.element.name === DROP_CAP ? first.element : undefined;
}

/** The drop cap of a paragraph, or undefined for one without. */
export function dropCapOf(paragraph: XmlElement): DropCap | undefined {
	const { holdsDropCap } = readInline(paragraph);
	const holder = holdsDropCap ? holderIn(paragraph) : undefined;
	const frame = readFrame(findChild(holder, "w:pPr"));
	if (holder === undefined || frame === undefined) return undefined;
	const { text } = readInline(holder);
	return isDroppable(text) ? { ...frame, text, end: text.length } : undefined;
}

// Opening

/** Whether a paragraph of a file holds nothing but the letters of a drop cap. */
function isLetters(block: XmlElement): boolean {
	if (block.name !== "w:p" || readFrame(findChild(block, "w:pPr")) === undefined) return false;
	const endsSection = findChild(block, "w:pPr/w:sectPr") !== undefined;
	return !endsSection && isDroppable(readInline(block).text);
}

/** A paragraph with the letters of the one before it at its start. */
function joined(letters: XmlElement, { attributes, children }: XmlElement): XmlElement {
	const holder: XmlElement = { ...letters, name: DROP_CAP };
	const own = children.filter((each) => typeof each !== "string" && each.name === "w:pPr");
	const content = children.filter((each) => !own.includes(each));
	return { name: "w:p", attributes, children: [...own, holder, ...content] };
}

/** An element that holds blocks with the letters of each drop cap in the paragraph they stand beside. */
function joinedInside(parent: XmlElement): XmlElement {
	const blocks: XmlNode[] = [];
	for (const child of childElements(parent)) {
		const last = blocks.at(-1);
		const isBeside = child.name === "w:p" && last !== undefined && typeof last !== "string";
		if (isBeside && isLetters(last) && !isLetters(child)) {
			blocks[blocks.length - 1] = joined(last, child);
		} else blocks.push(BLOCK_HOLDERS.has(child.name) ? joinedInside(child) : child);
	}
	return withNodes(parent, blocks);
}

/** The body of a package's main part changed, or the package itself where it stays the same. */
function changeBody(
	pack: OfficePackage,
	main: string,
	change: (body: XmlElement) => XmlElement,
): OfficePackage {
	const root = readPart(pack, main);
	const changed = changeInside(root, (child) => (child.name === "w:body" ? change(child) : child));
	return changed === root ? pack : withPart(pack, main, changed);
}

/** A package as it is worked on: the letters of each drop cap in the paragraph they start. */
export function withDropCapsJoined(pack: OfficePackage, main: string): OfficePackage {
	return changeBody(pack, main, joinedInside);
}

// Saving

/** The properties of the paragraph of the letters, in the style that the rest is in now. */
function letterProperties(holder: XmlElement, rest: XmlElement): XmlElement {
	const style = findChild(rest, "w:pStyle");
	const own = withoutProperties(findChild(holder, "w:pPr") ?? NO_PROPERTIES, "w:pStyle");
	return style === undefined ? own : withProperty(own, style);
}

/** The paragraphs that a file has for one: its drop cap's, with the marks before the letters, and that of the rest. */
function split(paragraph: XmlElement): XmlElement[] {
	const holder = dropCapOf(paragraph) && holderIn(paragraph);
	if (holder === undefined) return [paragraph];
	const own = propertiesIn(paragraph);
	const content = childElements(paragraph).filter((each) => each !== findChild(paragraph, "w:pPr"));
	const before = content.slice(0, content.indexOf(holder));
	const isAnchor = ({ name }: XmlElement) => name === "w:r";
	const letters = [...before.filter((each) => !isAnchor(each)), ...lettersOf(holder)];
	const rest = [...before.filter(isAnchor), ...content.slice(before.length + 1)];
	return [
		paragraphWith(holder.attributes, letterProperties(holder, own), letters),
		paragraphWith(paragraph.attributes, own, rest),
	];
}

function splitInside(parent: XmlElement): XmlElement {
	const blocks = childElements(parent).flatMap((child) => {
		if (child.name === "w:p") return split(child);
		return BLOCK_HOLDERS.has(child.name) ? [splitInside(child)] : [child];
	});
	return withNodes(parent, blocks);
}

/** The letters that a drop cap's element holds. */
function lettersOf(holder: XmlElement): XmlElement[] {
	return childElements(holder).filter(({ name }) => name !== "w:pPr");
}

/** An element with the letters of the drop caps in it as plain parts of what is around them. */
function withoutDropCaps(parent: XmlElement): XmlElement {
	const children = parent.children.flatMap((child): XmlNode[] => {
		if (typeof child === "string") return [child];
		const inside = withoutDropCaps(child);
		return inside.name === DROP_CAP ? lettersOf(inside) : [inside];
	});
	return withNodes(parent, children);
}

/** A package of the document as a file has it: each drop cap in a paragraph of its own, and its letters plain where they came to stand elsewhere, as in the middle of a text. */
export function withDropCapsSplit(
	{ main, stories }: { readonly main: string; readonly stories: readonly Story[] },
	pack: OfficePackage,
): OfficePackage {
	const holding = stories
		.filter((story) =>
			paragraphsWithin(story).some(({ element }) => readInline(element).holdsDropCap),
		)
		.map(({ part }) => part);
	return [...new Set(holding)].reduce((plain, part) => {
		const parted = part === main ? changeBody(plain, main, splitInside) : plain;
		return withPart(parted, part, withoutDropCaps(readPart(parted, part)));
	}, pack);
}

/** What a paragraph holds without its drop cap, whose letters start it. */
export function plainContent(paragraph: XmlElement) {
	const plain = withoutDropCaps(paragraph);
	return readElements(childElements(plain).filter(({ name }) => name !== "w:pPr"));
}
