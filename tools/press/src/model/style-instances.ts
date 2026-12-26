import type { PressRange } from "@openware/tool-sdk/headless";
import { isBlank, type OpenDocument } from "./open-document.ts";
import { type Passage, passagesOf } from "./passages.ts";
import { lengthOf } from "./places.ts";
import type { ParagraphBlock } from "./stories.ts";
import type { StyleEntry } from "./styles.ts";

/** The places that use a style: how many there are, and their ranges, those next to each other as one. */
export interface StyleInstances {
	readonly count: number;
	readonly ranges: readonly PressRange[];
}

/** Ranges that become one with those they touch, and how many instances each is of. */
interface Joined {
	readonly range: PressRange;
	readonly count: number;
}

/** The names that a style's instances go by: that of their paragraphs' style, and that of their text's. */
interface InstanceNames {
	readonly paragraph: string | undefined;
	readonly text: string | undefined;
}

function namesOf({ looks }: OpenDocument, { name, type, link }: StyleEntry): InstanceNames {
	if (type === "character") return { paragraph: undefined, text: name };
	return { paragraph: name, text: looks.styles.nameOf(link) };
}

/** All of a paragraph, with its mark where the paragraph `next` follows it, which `isJoined` tells to be in the style too. */
function wholeRange(
	block: ParagraphBlock,
	next: ParagraphBlock | undefined,
	isJoined: boolean,
): PressRange {
	const { story, number } = block;
	const start = { in: story.where, paragraph: number, start: 0 };
	const toItsEnd = { ...start, to: number, end: lengthOf(block) };
	if (next === undefined) return toItsEnd;
	// A range to the start of an empty last paragraph takes that one too.
	const takesNext = next === story.blocks.at(-1) && lengthOf(next) === 0;
	return takesNext && !isJoined ? toItsEnd : { ...start, to: next.number, end: 0 };
}

/** The stretches of a paragraph's text in a character style. */
function textRanges({ looks }: OpenDocument, block: ParagraphBlock, name: string): PressRange[] {
	const pieces = looks
		.paragraph(block)
		.pieces.filter(({ style, text }) => style === name && text !== "");
	const { story, number } = block;
	return pieces.map(({ start, text }) => ({
		...{ in: story.where, paragraph: number, start },
		...{ to: number, end: start + text.length },
	}));
}

/** The ranges of a passage that use a style, in the order of the text. */
function rangesIn(
	document: OpenDocument,
	{ paragraphs }: Passage,
	names: InstanceNames,
): PressRange[] {
	const isIn = (block: ParagraphBlock | undefined) =>
		block !== undefined && document.looks.paragraph(block).style === names.paragraph;
	return paragraphs.flatMap((block, at) => {
		const next = paragraphs[at + 1];
		if (isIn(block)) return [wholeRange(block, next, isIn(next))];
		return names.text === undefined ? [] : textRanges(document, block, names.text);
	});
}

function isEmptyRange({ paragraph, start, to, end }: PressRange): boolean {
	return paragraph === to && start === end;
}

/** The ranges of a passage with those that touch as one. */
function joined(ranges: readonly PressRange[]): Joined[] {
	const all: Joined[] = [];
	for (const range of ranges) {
		const last = all.at(-1);
		const touches = last?.range.to === range.paragraph && last.range.end === range.start;
		if (last === undefined || !touches) {
			all.push({ range, count: 1 });
			continue;
		}
		const { to, end } = range;
		// Text of one paragraph goes on; a paragraph is an instance of its own.
		const count = range.start === 0 ? last.count + 1 : last.count;
		all.splice(-1, 1, { range: { ...last.range, to, end }, count });
	}
	return all;
}

/** The places of the document that use a style: whole paragraphs for a paragraph style, text for a character style, and both for a linked one. An empty paragraph that no range can hold counts only where there is nothing else. */
export function styleInstances(document: OpenDocument, style: StyleEntry): StyleInstances {
	const names = namesOf(document, style);
	const all = passagesOf(document)
		.filter(({ paragraphs: [first] }) => first !== undefined && !isBlank(first.story))
		.flatMap((passage) => joined(rangesIn(document, passage, names)));
	const filled = all.filter(({ range }) => !isEmptyRange(range));
	const kept = filled.length > 0 ? filled : all.slice(0, 1);
	return {
		count: kept.reduce((sum, { count }) => sum + count, 0),
		ranges: kept.map(({ range }) => range),
	};
}
