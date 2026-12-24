import { FILLED_ROUND, type LibraryBullet, LOWER_BULLETS } from "./bullet-library.ts";
import type { ListFormat } from "./format-lists.ts";
import { labelElements, withLabel } from "./new-list.ts";
import { bulletLabel, type ListLevel } from "./numbering.ts";
import type { OpenDocument } from "./open-document.ts";
import { paragraphsWithin } from "./stories.ts";
import { twipsOf } from "./units.ts";
import { element, type XmlElement } from "./xml.ts";

/** How many levels a list has. */
const LEVELS = 9;
/** How much further in each level of a new list has its text, and how far its bullet stands before that, in points. */
const LEVEL_STEP = 36;
const HANGING = 18;

/** What the label of a level with a bullet is made of. */
export interface BulletParts {
	readonly text: string;
	/** Its character properties, a w:rPr. */
	readonly look: XmlElement;
	/** Its w:lvlJc. */
	readonly align: string;
	/** The w:numPicBulletId of the picture shown in place of the text. */
	readonly picture?: string | undefined;
}

/** The elements of a w:lvl that give it a bullet. */
export function bulletElements({ text, look, align, picture }: BulletParts): XmlElement[] {
	return [
		element("w:numFmt", { "w:val": "bullet" }),
		element("w:lvlText", { "w:val": text }),
		...(picture === undefined ? [] : [element("w:lvlPicBulletId", { "w:val": picture })]),
		element("w:lvlJc", { "w:val": align }),
		...(look.children.length === 0 ? [] : [look]),
	];
}

/** The parts of a bullet of the library. */
export function libraryParts({ font, text }: LibraryBullet): BulletParts {
	const fonts = { "w:ascii": font, "w:hAnsi": font, "w:hint": "default" };
	return { text, look: element("w:rPr", {}, [element("w:rFonts", fonts)]), align: "left" };
}

/** A level of a new list with its label. */
function newLevel(at: number, label: readonly XmlElement[]): XmlElement {
	const indent = { "w:left": twipsOf(LEVEL_STEP * (at + 1)), "w:hanging": twipsOf(HANGING) };
	const level = element("w:lvl", { "w:ilvl": at }, [
		element("w:start", { "w:val": 1 }),
		element("w:pPr", {}, [element("w:ind", indent)]),
	]);
	return withLabel(level, label);
}

/** The levels of a new list with a bullet: hollow round, square and round ones follow it in turn. */
export function bulletLevels(label: readonly XmlElement[]): XmlElement[] {
	return Array.from({ length: LEVELS }, (_, at) => {
		const lower = LOWER_BULLETS[(at - 1) % LOWER_BULLETS.length] ?? FILLED_ROUND;
		return newLevel(at, at === 0 ? label : bulletElements(libraryParts(lower)));
	});
}

/** What tells a level's bullet from the document's others: its character, and for a picture which one too. Undefined for a number. */
export function bulletKey(level: ListLevel): string | undefined {
	const label = bulletLabel(level);
	return level.picture === undefined ? label : `${label}${level.picture.id}`;
}

/** The format that gives paragraphs a bullet of the library. */
export function libraryFormat(bullet: LibraryBullet): ListFormat {
	const label = bulletElements(libraryParts(bullet));
	return {
		label,
		levels: bulletLevels(label),
		isIn: (level) => bulletKey(level) === bullet.label,
	};
}

/** The format that gives paragraphs the bullet that a level of the document has. */
export function levelFormat(source: ListLevel): ListFormat {
	const label = labelElements(source.element);
	return {
		label,
		levels: bulletLevels(label),
		isIn: (level) => bulletKey(level) === bulletKey(source),
	};
}

/** The levels whose bullets the document's paragraphs have, one for each bullet. */
export function usedBullets({ stories, looks }: OpenDocument): ListLevel[] {
	const found = new Map<string, ListLevel>();
	for (const block of stories.flatMap(paragraphsWithin)) {
		const { list } = looks.paragraph(block);
		const level = list && looks.lists.levelAt(list);
		if (level === undefined) continue;
		const key = bulletKey(level);
		if (key !== undefined && !found.has(key)) found.set(key, level);
	}
	return [...found.values()];
}
