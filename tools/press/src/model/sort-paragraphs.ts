import { t } from "../text.ts";
import type { Change } from "./edit-text.ts";
import { headingText } from "./headings.ts";
import { type OpenDocument, openDocument } from "./open-document.ts";
import { withPart } from "./package.ts";
import { NO_PROPERTIES, paragraphWith, propertiesIn, withSectionOf } from "./paragraph-parts.ts";
import { lengthOf, storyAt } from "./places.ts";
import { isEmpty, type Selection } from "./selection.ts";
import type { TextSource } from "./sort-source.ts";
import { type Block, type ParagraphBlock, replaceBlocks, type Story } from "./stories.ts";
import { wholeFields } from "./whole-fields.ts";
import { childElements, type XmlElement } from "./xml.ts";

/** What moves as one while text is sorted: a paragraph, and with a heading all that is under it. */
export type SortedBlocks = readonly [ParagraphBlock, ...Block[]];

/** The outline level of a block that is a heading with text. */
function headingLevel({ looks }: OpenDocument, block: Block): number | undefined {
	if (block.kind === "table" || headingText(block) === "") return undefined;
	return looks.paragraph(block).look.outline ?? undefined;
}

/** Each heading of the highest level among some paragraphs with all that is under it, or nothing without a heading. */
export function headingsWithText(
	document: OpenDocument,
	{ story, paragraphs }: TextSource,
): SortedBlocks[] {
	const levelOf = (block: Block) => headingLevel(document, block) ?? Number.POSITIVE_INFINITY;
	const highest = paragraphs.reduce(
		(least, block) => Math.min(least, levelOf(block)),
		Number.POSITIVE_INFINITY,
	);
	if (!Number.isFinite(highest)) return [];
	return paragraphs
		.filter((block) => levelOf(block) === highest)
		.map((heading) => {
			const under = story.blocks.slice(story.blocks.indexOf(heading) + 1);
			const end = under.findIndex((block) => levelOf(block) <= highest);
			return [heading, ...under.slice(0, end < 0 ? under.length : end)];
		});
}

/** Whether a field begins or ends outside of some blocks that would move without the rest of it. */
function cutsField(blocks: SortedBlocks): boolean {
	const elements = blocks.map((block) => block.element);
	return wholeFields(elements).some((whole, index) => whole !== elements[index]);
}

/** The properties of a block that is a paragraph, which hold the end of a section where one ends with it. */
function propertiesOf(block: Block | undefined): XmlElement {
	return block?.kind === "paragraph" ? propertiesIn(block.element) : NO_PROPERTIES;
}

function endsSection(block: Block | undefined): boolean {
	return childElements(propertiesOf(block)).some(({ name }) => name === "w:sectPr");
}

/** The elements of blocks that move to where others stood. A section that ended there goes on ending there, and a text ends in a paragraph. */
function movedElements(story: Story, moved: SortedBlocks, stood: SortedBlocks): XmlElement[] {
	const elements = moved.map((block) => block.element);
	const [last, before] = [moved.at(-1), stood.at(-1)];
	const isLast = before === story.blocks.at(-1);
	if (last?.kind === "table" && (isLast || endsSection(before))) {
		const own = withSectionOf(NO_PROPERTIES, propertiesOf(before));
		return [...elements, paragraphWith({}, own, [])];
	}
	if (last === undefined || (!endsSection(last) && !endsSection(before))) return elements;
	const own = withSectionOf(propertiesOf(last), propertiesOf(before));
	const content = childElements(last.element).filter(({ name }) => name !== "w:pPr");
	return [...elements.slice(0, -1), paragraphWith(last.element.attributes, own, content)];
}

/** What stands in the place of each of the blocks that are sorted. */
class Rearranged {
	/** The elements that stand in the place of each block. */
	readonly changes = new Map<XmlElement, readonly XmlElement[]>();
	/** What each block is once it is moved. */
	private readonly moved = new Map<Block, XmlElement>();

	constructor(story: Story, units: readonly SortedBlocks[], order: readonly number[]) {
		for (const [at, stood] of units.entries()) {
			const unit = units[order[at] ?? at] ?? stood;
			const elements = movedElements(story, unit, stood);
			for (const block of stood) this.changes.set(block.element, []);
			this.changes.set(stood[0].element, elements);
			for (const [index, block] of unit.entries()) {
				this.moved.set(block, elements[index] ?? block.element);
			}
		}
	}

	/** The paragraphs of the changed text that some were before. */
	after(story: Story, blocks: readonly (Block | undefined)[]): ParagraphBlock[] {
		const elements = new Set(
			blocks.map((block) => block && (this.moved.get(block) ?? block.element)),
		);
		return story.paragraphs.filter(({ element }) => elements.has(element));
	}
}

/** What is selected once text is sorted: all that was sorted, or the cursor where it was in its paragraph. */
function selectionAfter(
	{ before, after }: { before: Story; after: Story },
	units: readonly SortedBlocks[],
	{ rearranged, selected }: { rearranged: Rearranged; selected: Selection },
): Selection {
	if (selected.kind !== "text") return selected;
	if (isEmpty(selected)) {
		const [paragraph] = rearranged.after(after, [before.paragraphs[selected.head.paragraph - 1]]);
		if (paragraph === undefined) return selected;
		const spot = { ...selected.head, paragraph: paragraph.number };
		return { ...selected, anchor: spot, head: spot };
	}
	const sorted = rearranged.after(after, units.flat());
	const [first, last] = [sorted[0], sorted.at(-1)];
	if (first === undefined || last === undefined) return selected;
	return {
		kind: "text",
		in: after.where,
		anchor: { paragraph: first.number, offset: 0 },
		head: { paragraph: last.number, offset: lengthOf(last) },
	};
}

/** Puts paragraphs, or headings with all under them, in another order, given by their indexes. Tables between them stay. */
export function paragraphsSorted(
	document: OpenDocument,
	units: readonly SortedBlocks[],
	{ order, selected }: { order: readonly number[]; selected: Selection },
): Change {
	const story = units[0]?.[0].story ?? document.body;
	if (units.some(cutsField)) throw new Error(t("problem.sort-field"));
	const rearranged = new Rearranged(story, units, order);
	const pack = withPart(document.pack, story.part, replaceBlocks(story, rearranged.changes));
	const after = storyAt(openDocument(pack), story.where);
	const texts = { before: story, after };
	return { pack, selection: selectionAfter(texts, units, { rearranged, selected }) };
}
