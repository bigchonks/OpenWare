import type { CopiedPart } from "./copied.ts";
import { contentOf } from "./inline.ts";
import { readPart } from "./package.ts";
import { NO_PROPERTIES, paragraphWith } from "./paragraph-parts.ts";
import { childElements, findChild, type XmlElement } from "./xml.ts";

/** The copied blocks: objects in one paragraph, and cells without the paragraph after their table. */
export function copiedBlocks({ kind, document: { pack, main } }: CopiedPart): XmlElement[] {
	const body = findChild(readPart(pack, main), "w:body");
	const blocks = childElements(body).filter(({ name }) => name !== "w:sectPr");
	if (kind === "cells") return blocks.slice(0, 1);
	if (kind === "text") return blocks;
	return [paragraphWith({}, NO_PROPERTIES, blocks.flatMap(contentOf))];
}
