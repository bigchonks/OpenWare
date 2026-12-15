import { expect, test } from "vitest";
import {
	linesOf,
	makeDocument,
	openDocument,
	pageNames,
	random,
	savePdf,
	texts,
	tilesOf,
} from "./support.ts";

test("pdf.interleave.alternate", async () => {
	const values = random("pdf.interleave.alternate");
	const open = makeDocument(values, { pages: values.int(2, 5) });
	const added = makeDocument(values, { pages: values.int(1, 5), taken: [open.word] });
	const tool = await openDocument(open);
	await tool.run("file.interleave", { file: added.file });
	const tiles: string[] = [];
	const lines: string[] = [];
	for (let page = 1; page <= Math.max(open.pages, added.pages); page++) {
		for (const document of [open, added]) {
			if (page > document.pages) continue;
			tiles.push(...tilesOf(document, page));
			lines.push(...linesOf(document, page));
		}
	}
	expect(pageNames(tool)).toEqual(tiles);
	expect(texts(await savePdf(tool))).toEqual(lines);
});
