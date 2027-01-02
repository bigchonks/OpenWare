import { t } from "../text.ts";
import { KEPT_OF_PARAGRAPH } from "./apply-style.ts";
import { currentDocument, selection } from "./document.ts";
import { selectedParagraphs } from "./format-paragraphs.ts";
import { typingAt } from "./format-text.ts";
import { withIndent } from "./indents.ts";
import type { OpenDocument } from "./open-document.ts";
import type { StyleFormat } from "./own-format.ts";
import { writtenIndent } from "./paragraph-look.ts";
import { propertiesOf, withoutProperties } from "./properties.ts";
import { isEmpty } from "./selection.ts";
import type { ParagraphBlock } from "./stories.ts";
import type { TextLook } from "./text-look.ts";
import { piecesOf, selectedParts } from "./text-parts.ts";
import { KEPT_FORMATTING } from "./text-properties.ts";
import { element, findChild, type XmlElement } from "./xml.ts";

/** The formatting at the cursor, or that of the first paragraph and text selected. */
export interface CursorFormat {
	readonly block: ParagraphBlock;
	/** The name of the paragraph's style. */
	readonly style: string;
	/** The name of the character style of the text, if it has one. */
	readonly textStyle: string | undefined;
	/** How the text looks. */
	readonly look: TextLook;
	/** What the paragraph and the text set beside their styles, as a style can set it. */
	readonly own: StyleFormat;
}

/** The own properties, a w:rPr, of the first text selected, or of what is typed next at the cursor. */
function textAt(document: OpenDocument, block: ParagraphBlock): XmlElement {
	const none = element("w:rPr");
	const selected = selection();
	if (selected.kind === "text" && isEmpty(selected))
		return typingAt(document, selected).own ?? none;
	const [part] = selectedParts(document, selected);
	const [piece] = part === undefined ? [] : piecesOf(document.looks, part);
	const holder = piece === undefined ? findChild(block.element, "w:pPr") : piece.run;
	return findChild(holder, "w:rPr") ?? none;
}

/** A paragraph's own formatting, with the indents of its list, which would give way to those of a style. */
function paragraphOf({ looks }: OpenDocument, block: ParagraphBlock): XmlElement {
	const own = findChild(block.element, "w:pPr") ?? element("w:pPr");
	const formatting = withoutProperties(own, "w:pStyle", ...KEPT_OF_PARAGRAPH);
	const { list, look } = looks.paragraph(block);
	const isListed = list !== undefined && findChild(own, "w:numPr") !== undefined;
	return isListed ? withIndent(formatting, writtenIndent(look)) : formatting;
}

/** The formatting that a style is made from or updated with. */
export function cursorFormat(): CursorFormat {
	const document = currentDocument();
	const { looks } = document;
	const [block] = selectedParagraphs();
	if (block === undefined) throw new Error(t("problem.select-text"));
	const text = textAt(document, block);
	const textStyle = looks.styles.nameOf(findChild(text, "w:rStyle")?.attributes["w:val"]);
	return {
		block,
		style: looks.paragraph(block).style,
		textStyle,
		look: looks.textIn(block, propertiesOf(text)),
		own: {
			paragraph: paragraphOf(document, block),
			text: withoutProperties(text, "w:rStyle", ...KEPT_FORMATTING),
		},
	};
}
