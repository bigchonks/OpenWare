import type { ParagraphChange } from "./change-paragraphs.ts";
import { putAt } from "./insert-runs.ts";
import type { AnchoredDrawing } from "./open-document.ts";
import type { ParagraphBlock } from "./stories.ts";
import { withoutElement } from "./without-element.ts";
import type { XmlElement } from "./xml.ts";

/** Runs that come into a paragraph, at an offset of it once others have left. */
interface Arrival {
	readonly block: ParagraphBlock;
	readonly offset: number;
	readonly runs: readonly XmlElement[];
}

/** The changes to the paragraphs that objects leave and that runs come into, for changeParagraphs. */
export function carryDrawings(
	leaving: readonly AnchoredDrawing[],
	arriving: readonly Arrival[],
): Map<ParagraphBlock, ParagraphChange> {
	const steps = [
		...leaving.map(({ paragraph, element }) => ({
			block: paragraph,
			change: (own: XmlElement) => withoutElement(own, element) ?? own,
		})),
		...arriving.map(({ block, offset, runs }) => ({ block, change: putAt(offset, runs) })),
	];
	// Views read the document in documents of their own, whose paragraphs share only their elements.
	const byParagraph = Map.groupBy(steps, ({ block }) => block.element);
	return new Map(
		[...byParagraph.values()].flatMap((each) => {
			const [first] = each;
			const change = (own: XmlElement) => each.reduce((changed, step) => step.change(changed), own);
			return first === undefined ? [] : [[first.block, change] as const];
		}),
	);
}
