import { bringContent } from "./bring-content.ts";
import type { Brought } from "./bring-relations.ts";
import type { CopiedPart } from "./copied.ts";
import { copiedBlocks } from "./copied-blocks.ts";
import { contentOf } from "./inline.ts";
import { withLookKept } from "./kept-look.ts";
import { type LookAround, mergedParagraph, plainBlocks, withEmphasisAlone } from "./merged-look.ts";
import { type OpenDocument, openDocument } from "./open-document.ts";
import { paragraphWith } from "./paragraph-parts.ts";
import type { PasteMode } from "./paste-mode.ts";
import type { Story } from "./stories.ts";

/** Where a copy goes, and how it is made to look there. */
interface CopyTarget {
	readonly document: OpenDocument;
	readonly story: Story;
	readonly around: LookAround;
	readonly mode: PasteMode;
}

/** Whether all that is copied goes on in the paragraph that it is put in. */
function goesInside({ kind, endsInMark, document }: CopiedPart): boolean {
	return kind === "text" && !endsInMark && document.body.blocks.length === 1;
}

function mergedCopy(part: CopiedPart, { document, story, around }: CopyTarget): Brought {
	const blocks = withEmphasisAlone(part.document, copiedBlocks(part));
	const { pack, elements } = bringContent(document, story, part.document, blocks);
	const isInside = goesInside(part);
	const plain = plainBlocks(part.document);
	const merged = elements.map((each, at) =>
		each.name === "w:p" && (isInside || plain[at]) ? mergedParagraph(each, around) : each,
	);
	return { pack, elements: merged };
}

function keptCopy(part: CopiedPart, { document, story, around }: CopyTarget): Brought {
	const blocks = copiedBlocks(part);
	const { pack, elements } = bringContent(document, story, part.document, blocks);
	const placed = goesInside(part)
		? elements.map((each) => paragraphWith(each.attributes, around.paragraph, contentOf(each)))
		: elements;
	return { pack, elements: withLookKept(part.document, openDocument(pack), placed) };
}

/** What was copied, made ready to stand in a text of a document in the way that a mode has it. */
export function broughtCopy(part: CopiedPart, target: CopyTarget): Brought {
	if (part.kind !== "objects") {
		if (target.mode === "Merge Formatting") return mergedCopy(part, target);
		if (target.mode === "Keep Source Formatting") return keptCopy(part, target);
	}
	return bringContent(target.document, target.story, part.document, copiedBlocks(part));
}
