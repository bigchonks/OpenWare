import { BODY_TEXT, LAST_LEVEL } from "./edit-headings.ts";
import { hiddenAfter } from "./folding.ts";
import { headingLevel } from "./headings.ts";
import type { OpenDocument } from "./open-document.ts";
import type { Block, ParagraphBlock } from "./stories.ts";

/** The paragraphs whose level changes, one level down or with -1 up. */
export interface LevelStep {
	readonly paragraphs: readonly ParagraphBlock[];
	readonly step: 1 | -1;
	/** The blocks that are hidden under collapsed headings. */
	readonly folded: ReadonlySet<Block>;
}

/** The levels that paragraphs get, each told by its paragraph. */
type Levels = Map<ParagraphBlock, number>;

function levelWithin(level: number): number {
	return Math.min(LAST_LEVEL, Math.max(1, level));
}

/** The last heading before a paragraph in its text. */
function headingBefore(document: OpenDocument, { story, number }: ParagraphBlock) {
	return story.paragraphs
		.slice(0, number - 1)
		.findLast((each) => Number.isFinite(headingLevel(document, each)));
}

/** The levels of a heading that moves one, with the headings hidden under it where that is collapsed. */
function headingLevels(
	document: OpenDocument,
	heading: ParagraphBlock,
	{ step, folded }: LevelStep,
): Levels {
	const levelOf = (block: ParagraphBlock) => document.looks.paragraph(block).look.outline;
	const own = levelOf(heading) ?? BODY_TEXT;
	const moved = levelWithin(own + step) - own;
	const levels: Levels = new Map();
	if (moved === 0) return levels;
	levels.set(heading, own + moved);
	for (const block of hiddenAfter(folded, heading)) {
		const level = block.kind === "paragraph" ? levelOf(block) : null;
		if (block.kind === "paragraph" && level !== null) levels.set(block, levelWithin(level + moved));
	}
	return levels;
}

/** The level that body text gets: that of the heading before it, or one below that. Undefined where this heading is itself one that moves, as the text stays under it. */
function textLevel(
	document: OpenDocument,
	paragraph: ParagraphBlock,
	{ paragraphs, step }: LevelStep,
): number | undefined {
	const heading = headingBefore(document, paragraph);
	if (heading === undefined) return 1;
	if (paragraphs.includes(heading)) return undefined;
	return levelWithin(headingLevel(document, heading) + (step === 1 ? 1 : 0));
}

/** The levels that paragraphs get as they move one, without those that stay on theirs. */
export function newLevels(document: OpenDocument, change: LevelStep): Levels {
	const levels: Levels = new Map();
	for (const paragraph of change.paragraphs) {
		if (document.looks.paragraph(paragraph).look.outline === null) {
			const level = textLevel(document, paragraph, change);
			if (level !== undefined) levels.set(paragraph, level);
			continue;
		}
		if (levels.has(paragraph)) continue;
		for (const [each, level] of headingLevels(document, paragraph, change)) levels.set(each, level);
	}
	return levels;
}
