import { t } from "../text.ts";
import type { Change } from "./edit-text.ts";
import { blockAround, hiddenAfter } from "./folding.ts";
import type { OpenDocument } from "./open-document.ts";
import { storyAt } from "./places.ts";
import type { TextSelection } from "./selection.ts";
import { type BlockUnit, cutsField, paragraphsSorted } from "./sort-paragraphs.ts";
import type { Block, ParagraphBlock } from "./stories.ts";

/** The selected paragraphs, and which way they go: down, or with -1 up. */
interface BlockMove {
	readonly selected: TextSelection;
	readonly paragraphs: readonly ParagraphBlock[];
	readonly step: 1 | -1;
	/** The blocks that are hidden under collapsed headings. */
	readonly folded: ReadonlySet<Block>;
}

function unitOf(blocks: readonly Block[]): BlockUnit | undefined {
	const [first, ...others] = blocks;
	return first && [first, ...others];
}

/** The selected blocks with all between them and what is hidden under the last one. */
function movedUnit(document: OpenDocument, move: BlockMove): BlockUnit | undefined {
	const { selected, paragraphs, folded } = move;
	const chosen = new Set(paragraphs.map((each) => blockAround(document, each, selected.in)));
	const { blocks } = storyAt(document, selected.in);
	const from = blocks.findIndex((block) => chosen.has(block));
	const last = blocks.findLast((block) => chosen.has(block));
	if (last === undefined) return undefined;
	return unitOf([...blocks.slice(from, blocks.indexOf(last) + 1), ...hiddenAfter(folded, last)]);
}

/** The block that shows next to some moving ones, with what is hidden under it. Undefined at the end of the text. */
function passedUnit(moved: BlockUnit, { step, folded }: BlockMove): BlockUnit | undefined {
	const { blocks } = moved[0].story;
	const start = blocks.indexOf(moved[0]);
	const next = blocks[start + moved.length];
	const shown = step === 1 ? next : blocks.slice(0, start).findLast((block) => !folded.has(block));
	return shown && unitOf([shown, ...hiddenAfter(folded, shown)]);
}

/** A selection of text whose paragraphs have moved some further down. */
function shifted(selected: TextSelection, by: number): TextSelection {
	const { anchor, head, others } = selected;
	const moved = {
		...selected,
		anchor: { ...anchor, paragraph: anchor.paragraph + by },
		head: { ...head, paragraph: head.paragraph + by },
	};
	if (others === undefined) return moved;
	const ranges = others.map((each) => ({
		...each,
		paragraph: each.paragraph + by,
		to: each.to + by,
	}));
	return { ...moved, others: ranges };
}

/** Moves the selected paragraphs past the one that shows next to them, a collapsed heading with all that is under it. Undefined at the end of the text. */
export function blocksMoved(document: OpenDocument, move: BlockMove): Change | undefined {
	const moved = movedUnit(document, move);
	const passed = moved && passedUnit(moved, move);
	if (moved === undefined || passed === undefined) return undefined;
	if (cutsField(moved) || cutsField(passed)) throw new Error(t("problem.move-field"));
	const { selected, step } = move;
	const units = step === 1 ? [moved, passed] : [passed, moved];
	const { pack } = paragraphsSorted(document, units, { order: [1, 0], selected });
	const count = passed.filter((block) => block.kind === "paragraph").length;
	return { pack, selection: shifted(selected, step * count) };
}
