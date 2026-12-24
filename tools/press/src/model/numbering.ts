import type { PressListItem } from "@openware/tool-sdk/headless";
import { bulletCharacter } from "./bullet-library.ts";
import { type Properties, propertiesOf } from "./properties.ts";
import {
	childElements,
	childrenNamed,
	findChild,
	numberAttribute,
	type XmlElement,
} from "./xml.ts";

/** A picture that lists have as their bullet. */
export interface PictureBullet {
	/** Its w:numPicBulletId. */
	readonly id: string;
	/** The path of the picture. */
	readonly image: string;
	/** Its width as a share of its height. */
	readonly ratio: number;
}

/** One of the nine levels of a list. */
export interface ListLevel {
	/** Its w:lvl. */
	readonly element: XmlElement;
	/** Its w:numFmt, such as bullet or decimal. */
	readonly format: string;
	/** Its w:lvlText, such as %1. or a bullet's character. */
	readonly text: string;
	readonly start: number;
	/** The id of the paragraph style that is in it. */
	readonly style: string | undefined;
	readonly paragraph: Properties;
	/** The character properties of its label. */
	readonly label: Properties;
	/** Its w:lvlJc: which side of the label its place is on. */
	readonly align: string;
	readonly picture: PictureBullet | undefined;
	/** Whether the numbers of the levels above read as decimal ones. */
	readonly legal: boolean;
	/** The number its w:num starts it at, once. */
	readonly restart: number | undefined;
}

/** What w:numPr names: a list by its w:numId, and one of its levels from 0. */
export interface ListPlace {
	readonly list: string;
	readonly level: number;
}

/** The lists of a document. */
export interface Lists {
	/** The list and level that paragraph properties in force name, or undefined for none. */
	placeIn(properties: Properties, style: string | undefined): ListPlace | undefined;
	levelAt(place: ListPlace): ListLevel | undefined;
	/** The levels of all its lists, used or not. */
	levels(): ListLevel[];
	/** The labels of the document's lists, counted from its start. */
	counter(): (place: ListPlace) => PressListItem;
}

/** The most times wider than high that a picture bullet is drawn. */
export const MOST_RATIO = 20;

const ROMAN: readonly (readonly [number, string])[] = [
	[1000, "m"],
	[900, "cm"],
	[500, "d"],
	[400, "cd"],
	[100, "c"],
	[90, "xc"],
	[50, "l"],
	[40, "xl"],
	[10, "x"],
	[9, "ix"],
	[5, "v"],
	[4, "iv"],
	[1, "i"],
];

const LETTERS = "abcdefghijklmnopqrstuvwxyz";

/** The largest number written in letters or Roman numerals, whose length grows with it. */
const MOST_LETTERED = 5000;

function roman(value: number): string {
	let left = value;
	let written = "";
	for (const [size, letters] of ROMAN) {
		written += letters.repeat(Math.floor(left / size));
		left %= size;
	}
	return written;
}

/** a to z, then aa, bb and so on. */
function letters(value: number): string {
	return (LETTERS[(value - 1) % LETTERS.length] ?? "").repeat(Math.ceil(value / LETTERS.length));
}

/** A number as a list's w:numFmt writes it; formats not known here read as decimal. */
function numberText(value: number, format: string): string {
	if (format === "none") return "";
	if (format === "decimalZero") return String(value).padStart(2, "0");
	const write = /Roman$/.test(format) ? roman : letters;
	if (!/(Roman|Letter)$/.test(format) || value < 1 || value > MOST_LETTERED) return String(value);
	return format.startsWith("upper") ? write(value).toUpperCase() : write(value);
}

/** The first element named `name` inside another, however deep. */
function findInside(parent: XmlElement, name: string): XmlElement | undefined {
	for (const child of childElements(parent)) {
		const found = child.name === name ? child : findInside(child, name);
		if (found !== undefined) return found;
	}
	return undefined;
}

/** The width of a picture bullet's shape as a share of its height, 1 where it does not tell. */
function shapeRatio(bullet: XmlElement): number {
	const style = findInside(bullet, "v:shape")?.attributes.style ?? "";
	const [, width = ""] = /(?:^|;)\s*width:\s*([\d.]+)/.exec(style) ?? [];
	const [, height = ""] = /(?:^|;)\s*height:\s*([\d.]+)/.exec(style) ?? [];
	const extent = findInside(bullet, "wp:extent");
	const ratio =
		extent === undefined
			? Number.parseFloat(width) / Number.parseFloat(height)
			: numberAttribute(extent, "cx", 1) / numberAttribute(extent, "cy", 1);
	return ratio > 0 && ratio <= MOST_RATIO ? ratio : 1;
}

/** The picture bullets of a numbering part by their ids, `images` being the paths of its pictures by theirs. */
function readPictures(
	root: XmlElement | undefined,
	images: ReadonlyMap<string, string>,
): ReadonlyMap<string, PictureBullet> {
	const bullets = childrenNamed(root, "w:numPicBullet").flatMap((bullet) => {
		const id = bullet.attributes["w:numPicBulletId"] ?? "";
		const relation =
			findInside(bullet, "v:imagedata")?.attributes["r:id"] ??
			findInside(bullet, "a:blip")?.attributes["r:embed"];
		const image = images.get(relation ?? "") ?? "";
		return [[id, { id, image, ratio: shapeRatio(bullet) }] as const];
	});
	return new Map(bullets);
}

/** The bullet that a level names, which may be missing in a file, or undefined for one of text. */
function pictureOf(id: string | undefined, pictures: ReadonlyMap<string, PictureBullet>) {
	return id === undefined ? undefined : (pictures.get(id) ?? { id, image: "", ratio: 1 });
}

/** What the levels of all lists are read with. */
interface LevelSource {
	readonly abstracts: ReadonlyMap<string, XmlElement>;
	readonly pictures: ReadonlyMap<string, PictureBullet>;
}

function readLevel(
	level: XmlElement,
	restart: number | undefined,
	{ pictures }: LevelSource,
): ListLevel {
	const value = (name: string) => findChild(level, name)?.attributes["w:val"];
	return {
		element: level,
		format: value("w:numFmt") ?? "decimal",
		text: value("w:lvlText") ?? "",
		start: numberAttribute(findChild(level, "w:start"), "w:val", 0),
		style: value("w:pStyle"),
		paragraph: propertiesOf(findChild(level, "w:pPr")),
		label: propertiesOf(findChild(level, "w:rPr")),
		align: value("w:lvlJc") ?? "left",
		picture: pictureOf(value("w:lvlPicBulletId"), pictures),
		legal: findChild(level, "w:isLgl") !== undefined,
		restart,
	};
}

/** The levels of a w:num: its w:abstractNum's, with its own in place of those it overrides. */
function readLevels(
	num: XmlElement,
	abstract: XmlElement | undefined,
	source: LevelSource,
): ListLevel[] {
	const overrides = new Map(
		childrenNamed(num, "w:lvlOverride").map((each) => [each.attributes["w:ilvl"], each]),
	);
	return childrenNamed(abstract, "w:lvl").map((level) => {
		const override = overrides.get(level.attributes["w:ilvl"]);
		const start = findChild(override, "w:startOverride");
		const restart = start === undefined ? undefined : numberAttribute(start, "w:val", 1);
		return readLevel(findChild(override, "w:lvl") ?? level, restart, source);
	});
}

/** The character that a level's bullet reads as, an object's for a picture, or undefined for a number. */
export function bulletLabel({ picture, format, label, text }: ListLevel): string | undefined {
	if (picture !== undefined) return "\uFFFC";
	if (format !== "bullet") return undefined;
	return bulletCharacter(label.get("w:rFonts")?.attributes["w:ascii"], text);
}

function labelText(
	levels: readonly ListLevel[],
	at: number,
	counts: readonly (number | undefined)[],
): string {
	const level = levels[at];
	if (level === undefined) return "";
	const bullet = bulletLabel(level);
	if (bullet !== undefined) return bullet;
	return level.text.replace(/%([1-9])/g, (_, digit: string) => {
		const index = Number(digit) - 1;
		const shown = levels[index];
		const format = level.legal ? "decimal" : (shown?.format ?? "decimal");
		return numberText(counts[index] ?? shown?.start ?? 1, format);
	});
}

function valueAt(properties: XmlElement | undefined, name: string): string | undefined {
	return findChild(properties, name)?.attributes["w:val"];
}

/** A list as its w:num describes it. */
interface ReadList {
	/** The w:abstractNum it shares its numbers with other lists through. */
	readonly abstract: string;
	readonly levels: readonly ListLevel[];
}

/** Counts through lists: those of one w:abstractNum share their numbers, but where a w:num starts its own. */
class ListCounter {
	private readonly lists: ReadonlyMap<string, ReadList>;
	private readonly counts = new Map<string, (number | undefined)[]>();
	private readonly restarted = new Set<string>();

	constructor(lists: ReadonlyMap<string, ReadList>) {
		this.lists = lists;
	}

	next({ list, level: at }: ListPlace): PressListItem {
		const { abstract, levels } = this.lists.get(list) ?? { abstract: "", levels: [] };
		const reached = (this.counts.get(abstract) ?? []).slice(0, at + 1);
		const before = reached[at];
		const following = before === undefined ? (levels[at]?.start ?? 1) : before + 1;
		reached[at] = this.takeRestart({ list, level: at }, levels[at]) ?? following;
		this.counts.set(abstract, reached);
		return { label: labelText(levels, at, reached), level: at + 1 };
	}

	/** The number a list starts a level at, the first time it is asked for. */
	private takeRestart({ list, level }: ListPlace, read: ListLevel | undefined): number | undefined {
		const key = `${list} ${level}`;
		if (this.restarted.has(key)) return undefined;
		this.restarted.add(key);
		return read?.restart;
	}
}

function readList(num: XmlElement, source: LevelSource): ReadList {
	const abstract = valueAt(num, "w:abstractNumId") ?? "";
	return { abstract, levels: readLevels(num, source.abstracts.get(abstract), source) };
}

function placeInLists(
	lists: ReadonlyMap<string, ReadList>,
	properties: Properties,
	style: string | undefined,
): ListPlace | undefined {
	const named = properties.get("w:numPr");
	const list = valueAt(named, "w:numId") ?? "0";
	if (list === "0") return undefined;
	const linked = lists.get(list)?.levels.findIndex((level) => level.style === style) ?? 0;
	const level = Number.parseInt(valueAt(named, "w:ilvl") ?? "", 10);
	const at = Number.isNaN(level) ? linked : level;
	return { list, level: Math.min(8, Math.max(0, at)) };
}

/** Reads the root of a document's numbering part, `images` being the paths of its pictures by their relationships' ids; without one it has no lists. */
export function readLists(
	root: XmlElement | undefined,
	images: ReadonlyMap<string, string>,
): Lists {
	const abstracts = new Map(
		childrenNamed(root, "w:abstractNum").map((each) => [
			each.attributes["w:abstractNumId"] ?? "",
			each,
		]),
	);
	const source = { abstracts, pictures: readPictures(root, images) };
	const lists = new Map(
		childrenNamed(root, "w:num").map((num) => [
			num.attributes["w:numId"] ?? "",
			readList(num, source),
		]),
	);
	return {
		placeIn: (properties, style) => placeInLists(lists, properties, style),
		levelAt: ({ list, level }) => lists.get(list)?.levels[level],
		levels: () => [...lists.values()].flatMap(({ levels }) => levels),
		counter() {
			const counting = new ListCounter(lists);
			return (place) => counting.next(place);
		},
	};
}
