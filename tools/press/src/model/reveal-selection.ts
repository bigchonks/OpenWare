import { currentDocument, select } from "./document.ts";
import { blockAround, hiddenBlocks, revealBlock, shownBefore } from "./folding.ts";
import { selectedParagraphs } from "./format-paragraphs.ts";
import { cursorAt } from "./selection.ts";
import type { ParagraphBlock } from "./stories.ts";

/** The first selected paragraph where none of those selected shows, or undefined where one does. */
function hiddenParagraph(): ParagraphBlock | undefined {
	const hidden = hiddenBlocks(currentDocument());
	if (hidden.size === 0) return undefined;
	const paragraphs = selectedParagraphs();
	return paragraphs.every((each) => hidden.has(each)) ? paragraphs[0] : undefined;
}

/** Expands the headings that hide all that is selected, as after a search for text that is under one. */
export function revealSelection(): void {
	const paragraph = hiddenParagraph();
	if (paragraph === undefined) return;
	const document = currentDocument();
	const block = blockAround(document, paragraph, null);
	if (block !== undefined) revealBlock(document, block);
}

/** Takes the cursor out of text that was just hidden, to the heading that this is under or else to the first text that shows. */
export function leaveHidden(): void {
	const paragraph = hiddenParagraph();
	if (paragraph === undefined) return;
	const document = currentDocument();
	const hidden = hiddenBlocks(document);
	const first = document.body.paragraphs.find((each) => !hidden.has(each));
	const shown = shownBefore(document, hidden, paragraph) ?? first;
	if (shown !== undefined) select(cursorAt({ in: null, paragraph: shown.number, offset: 0 }));
}
