import { EVERYTHING, NOTHING } from "./folding.ts";
import { bodyHeadings } from "./headings.ts";
import type { OpenDocument } from "./open-document.ts";
import type { XmlElement } from "./xml.ts";

/** How far what is under each heading shows, by its w:p, and what is before the first one. */
interface LevelFolds {
	readonly folds: ReadonlyMap<XmlElement, number>;
	readonly opening: number;
}

/** What to collapse for the headings down to a level to show and nothing else. Headings above the first of these hide what is under them. */
export function levelFolds(document: OpenDocument, lowest: number): LevelFolds {
	const headings = bodyHeadings(document);
	const folds = new Map<XmlElement, number>();
	let isUnderShown = false;
	for (const { paragraph, level } of headings) {
		if (level < lowest) folds.set(paragraph.element, lowest);
		else if (level === lowest || !isUnderShown) folds.set(paragraph.element, NOTHING);
		isUnderShown ||= level <= lowest;
	}
	return { folds, opening: headings.length === 0 ? EVERYTHING : lowest };
}
