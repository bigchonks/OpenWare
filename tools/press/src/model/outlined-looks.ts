import { headingLevel } from "./headings.ts";
import type { Looks, ParagraphData } from "./looks.ts";
import type { OpenDocument } from "./open-document.ts";
import type { OutlineSettings } from "./outline-settings.ts";
import type { ParagraphLook } from "./paragraph-look.ts";
import { remembered } from "./remembered.ts";
import type { Block } from "./stories.ts";
import { readTextLook, type TextLook } from "./text-look.ts";
import type { Theme } from "./theme.ts";

/** How Outline view shows the paragraphs. */
export interface OutlineFrame extends OutlineSettings {
	/** The lowest level of the headings that show before the first one shown under another, or infinity where the text there shows too. */
	readonly opening: number;
}

/** How much further in each level stands, and the room before it for the marker, in points. */
const LEVEL_STEP = 24;
export const MARKER_ROOM = 18;

/** How far the text of a list item stands behind its bullet or number, in points. */
const LABEL_ROOM = 24;

/** The space after each paragraph, in points. */
const SPACE_AFTER = 4;

/** The size of text that shows without its formatting, in points. */
const PLAIN_SIZE = 11;

/** How many levels in each block of the body stands: a heading by its level, and what is under it one more. */
function readDepths(document: OpenDocument): ReadonlyMap<Block, number> {
	const depths = new Map<Block, number>();
	let under = 0;
	for (const block of document.body.blocks) {
		const level = headingLevel(document, block);
		if (Number.isFinite(level)) under = level;
		depths.set(block, Number.isFinite(level) ? level - 1 : under);
	}
	return depths;
}

const depthsOf = remembered(readDepths);

/** How far in the marker of a paragraph stands, in points, or undefined for one that is not in the body itself. */
export function markerLeft(document: OpenDocument, block: Block): number | undefined {
	const depth = depthsOf(document).get(block);
	return depth === undefined ? undefined : depth * LEVEL_STEP;
}

function outlinedLook(look: ParagraphLook, depth: number, isListed: boolean): ParagraphLook {
	const hanging = isListed ? LABEL_ROOM : 0;
	return {
		...look,
		align: "left",
		indent: {
			left: MARKER_ROOM + depth * LEVEL_STEP + hanging,
			right: 0,
			firstLine: hanging === 0 ? 0 : -hanging,
		},
		spacing: { before: 0, after: SPACE_AFTER, line: { rule: "multiple", value: 1 } },
		tabs: [],
		contextualSpacing: false,
	};
}

/** Text in the plain font, hidden and checked as it was. */
function plainLook({ hidden, proofing }: TextLook, theme: Theme): TextLook {
	const usual = readTextLook(new Map(), theme);
	return { ...usual, font: theme.fonts.body, size: PLAIN_SIZE, hidden, proofing };
}

function withPlainText(data: ParagraphData, theme: Theme): ParagraphData {
	return {
		...data,
		pieces: data.pieces.map((piece) => ({ ...piece, look: plainLook(piece.look, theme) })),
		mark: plainLook(data.mark, theme),
		label: plainLook(data.label, theme),
	};
}

/** How a paragraph was made to look last, so that its lines are broken anew only once that changes. */
const known = new WeakMap<ParagraphData, { readonly key: string; readonly data: ParagraphData }>();

/** A paragraph as Outline view shows it, `depth` levels in, or where it is for one in a table or an object. */
function outlined(
	data: ParagraphData,
	depth: number | undefined,
	{ textFormatting, theme }: { readonly textFormatting: boolean; readonly theme: Theme },
): ParagraphData {
	const key = `${depth} ${textFormatting}`;
	const last = known.get(data);
	if (last?.key === key) return last.data;
	const shown = textFormatting ? data : withPlainText(data, theme);
	const isListed = data.list !== undefined;
	const placed =
		depth === undefined
			? shown
			: {
					...shown,
					look: outlinedLook(data.look, depth, isListed),
					frame: undefined,
					dropCap: undefined,
				};
	known.set(data, { key, data: placed });
	return placed;
}

/** What gives a document's text its look in Outline view: every paragraph indented by its level alone. */
export function outlinedLooks(
	document: OpenDocument,
	{ textFormatting }: Pick<OutlineFrame, "textFormatting">,
): Looks {
	const { looks } = document;
	const { theme, styles, lists } = looks;
	const depths = depthsOf(document);
	return {
		...{ theme, styles, lists },
		paragraph: (block) =>
			outlined(looks.paragraph(block), depths.get(block), { textFormatting, theme }),
		textIn: (block, own) => looks.textIn(block, own),
		propertiesIn: (block, own) => looks.propertiesIn(block, own),
		drawing: (element, part) => looks.drawing(element, part),
	};
}
