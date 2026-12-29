import { ensurePart } from "./ensure-part.ts";
import type { ListLevel, ListPlace } from "./numbering.ts";
import { type OfficePackage, readPart, withPart } from "./package.ts";
import { withoutProperties, withProperty } from "./properties.ts";
import { twipsOf } from "./units.ts";
import { childElements, childrenNamed, element, withChildren, type XmlElement } from "./xml.ts";

/** What a command makes of the bullets or numbers of paragraphs. */
export interface ListFormat {
	/** The elements of a w:lvl that make its label at a level from 0, such as w:numFmt and w:lvlText. */
	labelAt(level: number): readonly XmlElement[];
	/** A level of a new list with it, a w:lvl, below the first and one that has another label. */
	lowerLevel(level: number): XmlElement;
	/** Whether a level has this format already: its items stay as they are, and paragraphs beside them join their list. */
	isIn(level: ListLevel): boolean;
}

/** What tells the lists of a numbering part, its w:num elements, apart. */
const LIST_IDS = { name: "w:num", attribute: "w:numId", from: 1 };

/** How many levels a list has. */
const LEVELS = 9;
/** How much further in each level of a new list has its text, and how far its label stands before that, in points. */
const LEVEL_STEP = 36;
const HANGING = 18;

/** The indents that the first level of a new list gives its paragraphs, in points. */
export const FIRST_LEVEL_INDENT = { left: LEVEL_STEP, firstLine: -HANGING };

/** The order the schema gives the children of w:numbering. */
const ORDER = ["w:numPicBullet", "w:abstractNum", "w:num", "w:numIdMacAtCleanup"];

/** The elements of a w:lvl that make its label look and read as it does. */
const LABEL_ELEMENTS = [
	"w:numFmt",
	"mc:AlternateContent",
	"w:isLgl",
	"w:lvlText",
	"w:lvlPicBulletId",
	"w:lvlJc",
	"w:rPr",
] as const;

/** The elements of a level that make its label look and read as it does. */
export function labelElements(level: XmlElement): XmlElement[] {
	const names: readonly string[] = LABEL_ELEMENTS;
	return childElements(level).filter(({ name }) => names.includes(name));
}

/** A level, a w:lvl, with another label. */
export function withLabel(level: XmlElement, label: readonly XmlElement[]): XmlElement {
	return label.reduce(withProperty, withoutProperties(level, ...LABEL_ELEMENTS));
}

/** A level of a new list with its label, which hangs `hanging` points before the text. */
export function newLevel(
	at: number,
	label: readonly XmlElement[],
	hanging: number = HANGING,
): XmlElement {
	const indent = { "w:left": twipsOf(LEVEL_STEP * (at + 1)), "w:hanging": twipsOf(hanging) };
	const level = element("w:lvl", { "w:ilvl": at }, [
		element("w:start", { "w:val": 1 }),
		element("w:pPr", {}, [element("w:ind", indent)]),
	]);
	return withLabel(level, label);
}

/** The levels of a new list whose first level, and each that `depths` names, has the format's label. */
export function newLevels(format: ListFormat, depths: ReadonlySet<number>): XmlElement[] {
	return Array.from({ length: LEVELS }, (_, at) =>
		at === 0 || depths.has(at) ? newLevel(at, format.labelAt(at)) : format.lowerLevel(at),
	);
}

/** The root of a numbering part with one more of what it holds, at the end of those of its kind. */
export function withListElement(root: XmlElement, added: XmlElement): XmlElement {
	const children = childElements(root);
	const rank = ORDER.indexOf(added.name);
	const after = children.findIndex(({ name }) => ORDER.indexOf(name) > rank);
	const at = after < 0 ? children.length : after;
	return withChildren(root, [...children.slice(0, at), added, ...children.slice(at)]);
}

/** The smallest number from `from` that none of a numbering part's elements named `name` has as its id. */
export function freeListId(
	root: XmlElement,
	{ name, attribute, from }: { name: string; attribute: string; from: number },
): number {
	const taken = new Set(childrenNamed(root, name).map((each) => each.attributes[attribute]));
	let id = from;
	while (taken.has(String(id))) id += 1;
	return id;
}

/** A package with a list added to it, and the list's w:numId. */
interface AddedList {
	readonly pack: OfficePackage;
	readonly list: string;
}

/** The package with a new list of nine levels, and its w:numId. */
export function addList(
	pack: OfficePackage,
	main: string,
	levels: readonly XmlElement[],
): AddedList {
	const { pack: holder, path } = ensurePart(pack, main, "numbering");
	const root = readPart(holder, path);
	const abstract = freeListId(root, {
		name: "w:abstractNum",
		attribute: "w:abstractNumId",
		from: 0,
	});
	const list = freeListId(root, LIST_IDS);
	const described = element("w:abstractNum", { "w:abstractNumId": abstract }, [
		element("w:multiLevelType", { "w:val": "hybridMultilevel" }),
		...levels,
	]);
	const named = element("w:num", { "w:numId": list }, [
		element("w:abstractNumId", { "w:val": abstract }),
	]);
	const added = withListElement(withListElement(root, described), named);
	return { pack: withPart(holder, path, added), list: String(list) };
}

/** What a list like `num` that starts one of its levels at a number holds: the levels that `num` has of its own, but no other start. */
function startedParts(num: XmlElement | undefined, level: number, start: number): XmlElement[] {
	const levels = childrenNamed(num, "w:lvlOverride").map((each) =>
		withoutProperties(each, "w:startOverride"),
	);
	const own =
		levels.find((each) => each.attributes["w:ilvl"] === String(level)) ??
		element("w:lvlOverride", { "w:ilvl": level });
	const others = levels.filter((each) => each !== own && each.children.length > 0);
	const started = element("w:startOverride", { "w:val": start });
	return [
		...childrenNamed(num, "w:abstractNumId"),
		...others,
		withChildren(own, [started, ...childElements(own)]),
	];
}

/** The package with a list that looks and counts as the one at a place, but starts that level at a number of its own. */
export function addStartedList(
	pack: OfficePackage,
	main: string,
	{ list, level }: ListPlace,
	start: number,
): AddedList {
	const { pack: holder, path } = ensurePart(pack, main, "numbering");
	const root = readPart(holder, path);
	const id = freeListId(root, LIST_IDS);
	const like = childrenNamed(root, "w:num").find((each) => each.attributes["w:numId"] === list);
	const added = element("w:num", { "w:numId": id }, startedParts(like, level, start));
	return { pack: withPart(holder, path, withListElement(root, added)), list: String(id) };
}

/** A list, a w:num, with a level of its own in place of the one it shares with others. */
function withOwnLevel(num: XmlElement, level: XmlElement): XmlElement {
	const at = level.attributes["w:ilvl"];
	const children = childElements(num);
	const isOverride = ({ name, attributes }: XmlElement) =>
		name === "w:lvlOverride" && attributes["w:ilvl"] === at;
	const before = children.find(isOverride) ?? element("w:lvlOverride", { "w:ilvl": at });
	const others = children.filter((each) => each !== before);
	const kept = childElements(before).filter(({ name }) => name !== "w:lvl");
	return withChildren(num, [...others, withChildren(before, [...kept, level])]);
}

/** The package with another level at a place in one of its lists, whose items stay in it. */
export function replaceLevel(
	pack: OfficePackage,
	main: string,
	{ list, level: at }: ListPlace,
	level: XmlElement,
): OfficePackage {
	const { pack: holder, path } = ensurePart(pack, main, "numbering");
	const root = readPart(holder, path);
	const own = { ...level, attributes: { ...level.attributes, "w:ilvl": String(at) } };
	const children = childElements(root).map((each) =>
		each.name === "w:num" && each.attributes["w:numId"] === list ? withOwnLevel(each, own) : each,
	);
	return withPart(holder, path, withChildren(root, children));
}
