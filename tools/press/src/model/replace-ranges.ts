import type { PressRange } from "@openware/tool-sdk/headless";
import { changeParagraphs } from "./change-paragraphs.ts";
import { typedOver, typingProperties, withHeadersKept } from "./edit-text.ts";
import { type OpenDocument, openDocument } from "./open-document.ts";
import type { OfficePackage } from "./package.ts";
import { blocksBetween, storyAt, type Where } from "./places.ts";
import type { Block, Story } from "./stories.ts";
import type { XmlElement } from "./xml.ts";

/** A range of the text and what takes its place, each "\n" in that starting a paragraph. */
export interface Replacement {
	readonly range: PressRange;
	readonly text: string;
}

type Changed = Map<Block, readonly XmlElement[]>;

/** A block as the replacements after it have left it. */
function currentBlock(changed: Changed, block: Block): Block {
	const [element] = changed.get(block) ?? [];
	return element === undefined ? block : { ...block, element };
}

/** Puts what a replacement makes of its blocks among the changes, before what later ones have put after its last block. */
function putReplaced(
	changed: Changed,
	touched: readonly Block[],
	replaced: readonly (readonly XmlElement[])[],
): void {
	const following = touched.slice(-1).flatMap((last) => changed.get(last)?.slice(1) ?? []);
	for (const [at, block] of touched.entries()) changed.set(block, replaced[at] ?? []);
	for (const last of touched.slice(-1)) {
		changed.set(last, [...(changed.get(last) ?? []), ...following]);
	}
}

/** What takes the place of each block that some replacements in one text touch. They come in the order of the text and do not overlap. */
function changedBlocks(
	document: OpenDocument,
	story: Story,
	replacements: readonly Replacement[],
): [Block, readonly XmlElement[]][] {
	const changed: Changed = new Map();
	// From the last one back, so that the offsets of those before it still hold.
	for (const { range, text } of replacements.toReversed()) {
		const { start, end } = range;
		const touched = blocksBetween(story, range);
		const blocks = touched.map((block) => currentBlock(changed, block));
		const properties = typingProperties(story, range);
		const { replaced } = typedOver(document, { blocks, start, end }, text, properties);
		putReplaced(changed, touched, replaced);
	}
	return [...changed];
}

/** Replaces ranges of texts none of which stands in a paragraph of another. */
function replaceApart(document: OpenDocument, replacements: readonly Replacement[]): OfficePackage {
	const byStory = Map.groupBy(replacements, ({ range }) => storyAt(document, range.in));
	const changes = [...byStory].flatMap(([story, each]) =>
		changedBlocks(document, story, each).map(
			([block, elements]) => [block, () => elements] as const,
		),
	);
	return changeParagraphs(document, new Map(changes));
}

/** The name of the object whose text a text is or stands in, or undefined outside of objects. */
function objectAround(where: Where): string | undefined {
	if (where === null) return undefined;
	if ("object" in where) return where.object;
	return "table" in where ? objectAround(where.in ?? null) : undefined;
}

/**
 * The document's package with text in place of several ranges, given in reading order. The texts
 * of objects come first, the innermost before the others, as their paragraphs stand in others.
 */
export function replaceRanges(
	document: OpenDocument,
	replacements: readonly Replacement[],
): OfficePackage {
	const kept = replacements.reduce((each, { range }) => withHeadersKept(each, range), document);
	const groups = Map.groupBy(replacements, ({ range }) => objectAround(range.in));
	const outside = groups.get(undefined) ?? [];
	groups.delete(undefined);
	return [...[...groups.values()].reverse(), outside].reduce(
		(pack, each) => (each.length === 0 ? pack : replaceApart(openDocument(pack), each)),
		kept.pack,
	);
}
