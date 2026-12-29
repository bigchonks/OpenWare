import { batch, createSignal } from "solid-js";
import { bodyHeadings, headingLevel, headingPart } from "./headings.ts";
import type { OpenDocument } from "./open-document.ts";
import { isCell, sameWhere, tableAround, type Where } from "./places.ts";
import { type Block, type ParagraphBlock, paragraphsWithin } from "./stories.ts";
import { view } from "./view.ts";
import type { XmlElement } from "./xml.ts";

// Which headings are collapsed. It is how the document is looked at, and no part of it.

/**
 * How far what is under a heading shows: only the lower headings down to this level. 0 shows
 * nothing, as under a collapsed heading, and infinity all of it with the text.
 */
type Reach = number;

export const NOTHING: Reach = 0;
export const EVERYTHING: Reach = Number.POSITIVE_INFINITY;

/** How far what is under each heading shows, by the heading's w:p, without those under which everything does. */
type Folds = ReadonlyMap<XmlElement, Reach>;

const [folds, setFolds] = createSignal<Folds>(new Map());

/** How far what stands before the first heading shows in Outline view. Other views show it all. */
const [openingReach, setOpeningReach] = createSignal(EVERYTHING);

export { folds, openingReach };

/** Shows a document that was just opened, with the headings collapsed that its file says so of. */
export function openFolds(document: OpenDocument): void {
	const collapsed = bodyHeadings(document).filter(
		({ paragraph }) => document.looks.paragraph(paragraph).look.collapsed,
	);
	batch(() => {
		setFolds(new Map(collapsed.map(({ paragraph }) => [paragraph.element, NOTHING])));
		setOpeningReach(EVERYTHING);
	});
}

function bodyElements({ body }: OpenDocument): Set<XmlElement> {
	return new Set(body.paragraphs.map(({ element }) => element));
}

/** Keeps the headings of a document collapsed as it changes. Those that the change made anew are told by their order among all that it did. */
export function carryFolds(before: OpenDocument, after: OpenDocument): void {
	if (folds().size === 0) return;
	const [old, now] = [bodyElements(before), bodyElements(after)];
	const made = [...now].filter((element) => !old.has(element));
	const gone = [...old].filter((element) => !now.has(element));
	const remade = new Map(gone.map((element, at) => [element, made[at]]));
	const carried = [...folds()].flatMap(([element, reach]) => {
		const next = now.has(element) ? element : remade.get(element);
		return next === undefined ? [] : [[next, reach] as const];
	});
	setFolds(new Map(carried));
}

/** Has what is under a heading show as far as told. */
export function foldHeading({ element }: ParagraphBlock, reach: Reach): void {
	const next = new Map(folds());
	if (reach === EVERYTHING) next.delete(element);
	else next.set(element, reach);
	setFolds(next);
}

/** Has every heading and the start of the document show as far as told, those headings left out showing everything. */
export function foldAll(next: Folds, opening: Reach): void {
	batch(() => {
		setFolds(next);
		setOpeningReach(opening);
	});
}

/** A heading above a place in the text, or the document itself, and how far what is under it shows. */
interface Above {
	readonly level: number;
	readonly reach: Reach;
	/** Whether it is itself hidden. */
	readonly isFolded: boolean;
}

/** A block, with the paragraphs in it for a table. */
function allOf(block: Block): Block[] {
	return block.kind === "table"
		? [block, ...paragraphsWithin({ ...block.story, blocks: [block] })]
		: [block];
}

function readFolded(document: OpenDocument, opening: Reach): ReadonlySet<Block> {
	const folded = new Set<Block>();
	const root: Above = { level: 0, reach: opening, isFolded: false };
	let above: readonly Above[] = [root];
	for (const block of document.body.blocks) {
		const level = headingLevel(document, block);
		above = above.filter((each) => each.level < level);
		const nearest = above.at(-1) ?? root;
		const isFolded = nearest.isFolded || level > nearest.reach;
		if (isFolded) for (const each of allOf(block)) folded.add(each);
		if (!Number.isFinite(level)) continue;
		above = [...above, { level, reach: folds().get(block.element) ?? EVERYTHING, isFolded }];
	}
	return folded;
}

const NONE: ReadonlySet<Block> = new Set();

const known = new WeakMap<
	OpenDocument,
	{ readonly folds: Folds; readonly opening: Reach; readonly folded: ReadonlySet<Block> }
>();

/** The paragraphs and tables of a document's body that do not show, those in its tables among them, with `opening` telling how far what is before the first heading does. */
export function foldedBlocks(document: OpenDocument, opening = EVERYTHING): ReadonlySet<Block> {
	if (folds().size === 0 && opening === EVERYTHING) return NONE;
	const last = known.get(document);
	if (last?.folds === folds() && last.opening === opening) return last.folded;
	const folded = readFolded(document, opening);
	known.set(document, { folds: folds(), opening, folded });
	return folded;
}

/** The blocks of a document's body that the view which is shown hides. */
export function hiddenBlocks(document: OpenDocument): ReadonlySet<Block> {
	return foldedBlocks(document, view() === "outline" ? openingReach() : EVERYTHING);
}

/** The block of a text that a paragraph is, or whose cells it is in, or undefined for one in another text. */
export function blockAround(
	document: OpenDocument,
	paragraph: ParagraphBlock,
	where: Where,
): Block | undefined {
	let block: Block = paragraph;
	while (!sameWhere(block.story.where, where)) {
		if (!isCell(block.story.where)) return undefined;
		block = tableAround(document, block.story.where);
	}
	return block;
}

/** The hidden blocks that follow one right after it, which are all under it where it is a heading. */
export function hiddenAfter(folded: ReadonlySet<Block>, block: Block): readonly Block[] {
	const { blocks } = block.story;
	const after = blocks.slice(blocks.indexOf(block) + 1);
	const end = after.findIndex((each) => !folded.has(each));
	return end < 0 ? after : after.slice(0, end);
}

/** Has everything that hides a block of the body show it: the headings it is under, or the start of the document before them. */
export function revealBlock(document: OpenDocument, block: Block): void {
	const over = bodyHeadings(document).filter(({ paragraph }) =>
		headingPart(document, paragraph).slice(1).includes(block),
	);
	const next = new Map(folds());
	for (const { paragraph } of over) next.delete(paragraph.element);
	foldAll(next, over.length === 0 ? EVERYTHING : openingReach());
}

/** The last paragraph before a hidden one that shows, which is the heading that it is under, or undefined where none is. */
export function shownBefore(
	document: OpenDocument,
	folded: ReadonlySet<Block>,
	paragraph: ParagraphBlock,
): ParagraphBlock | undefined {
	const { blocks } = document.body;
	const block = blockAround(document, paragraph, null);
	const before = block === undefined ? [] : blocks.slice(0, blocks.indexOf(block));
	const shown = before.findLast((each) => !folded.has(each));
	return shown?.kind === "paragraph" ? shown : undefined;
}
