import { PDFDocument } from "pdf-lib";
import { expect, it } from "vitest";
import { createSession } from "../../headless.ts";

it("puts a copy of each selected page right after it", async () => {
	const doc = await PDFDocument.create();
	doc.addPage([200, 100]);
	doc.addPage([400, 100]);
	const tool = createSession();
	await tool.open([{ name: "wide.pdf", bytes: await doc.save() }]);
	await tool.run("pages.select-all");
	await tool.run("pages.duplicate");
	expect(tool.state().pages.map((page) => page.name)).toEqual([
		"wide.pdf page 1",
		"wide.pdf page 1 copy",
		"wide.pdf page 2",
		"wide.pdf page 2 copy",
	]);
	const output = await PDFDocument.load((await tool.save()).bytes);
	expect(output.getPages().map((page) => page.getWidth())).toEqual([200, 200, 400, 400]);
});
