import { FILLED_ROUND, type LibraryBullet, LOWER_BULLETS } from "./bullet-library.ts";
import type { ListFormat } from "./format-lists.ts";
import { labelElements, newLevel } from "./new-list.ts";
import { bulletLabel, type ListLevel } from "./numbering.ts";
import { element, type XmlElement } from "./xml.ts";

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

/** The format whose label is a bullet: hollow round, square and round ones follow it in turn on the levels below. */
export function bulletFormat(
	label: readonly XmlElement[],
	isIn: (level: ListLevel) => boolean,
): ListFormat {
	return {
		labelAt: () => label,
		lowerLevel(at) {
			const lower = LOWER_BULLETS[(at - 1) % LOWER_BULLETS.length] ?? FILLED_ROUND;
			return newLevel(at, bulletElements(libraryParts(lower)));
		},
		isIn,
	};
}

/** What tells a level's bullet from the document's others: its character, and for a picture which one too. Undefined for a number. */
export function bulletKey(level: ListLevel): string | undefined {
	const label = bulletLabel(level);
	return level.picture === undefined ? label : `${label}${level.picture.id}`;
}

/** The format that gives paragraphs a bullet of the library. */
export function libraryFormat(bullet: LibraryBullet): ListFormat {
	const label = bulletElements(libraryParts(bullet));
	return bulletFormat(label, (level) => bulletKey(level) === bullet.label);
}

/** The format that gives paragraphs the bullet that a level of the document has. */
export function levelFormat(source: ListLevel): ListFormat {
	const label = labelElements(source.element);
	return bulletFormat(label, (level) => bulletKey(level) === bulletKey(source));
}
