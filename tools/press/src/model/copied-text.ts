import type { Copied, CopiedPart } from "./copied.ts";
import { layOut } from "./layout.ts";
import { option } from "./options.ts";
import { NO_MARKS } from "./shown-marks.ts";
import { blockText } from "./state.ts";

/** The text of copied paragraphs, each with its bullet or number before it. Undefined where none is a list item. */
function listedText({ document }: CopiedPart): string | undefined {
	const layout = layOut(document, NO_MARKS);
	const lines = document.body.blocks.map((block) => {
		const label = block.kind === "paragraph" ? layout.labelOf(block) : undefined;
		return { label, text: blockText(block) };
	});
	if (lines.every(({ label }) => label === undefined)) return undefined;
	return lines
		.map(({ label, text }) => (label === undefined ? text : `${label}\t${text}`))
		.join("\n");
}

/** What a copy is with Keep Text Only: its text, as the options have it with the bullets and numbers of whole list items. Objects have no text and stay what they are. */
export function textAlone(copy: Copied): Copied {
	const { part, text } = copy;
	if (part === undefined || part.kind === "objects") return copy;
	const isInside = !part.endsInMark && part.document.body.blocks.length === 1;
	const isListed = option("pasteKeepLists") && part.kind === "text" && !isInside;
	const listed = isListed ? listedText(part) : undefined;
	if (listed === undefined) return { text };
	const isEnded = part.endsInMark && !listed.endsWith("\n");
	return { text: isEnded ? `${listed}\n` : listed };
}
