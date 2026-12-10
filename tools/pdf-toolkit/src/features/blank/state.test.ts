import { PDFDocument } from "pdf-lib";
import { expect, it } from "vitest";
import { createSession } from "../../headless.ts";

it("numbers blank pages per document and gives each the size of the page before it", async () => {
	const file = await PDFDocument.create();
	file.addPage([150, 250]);
	file.addPage([350, 450]);
	const tool = createSession();
	await tool.open([{ name: "sizes.pdf", bytes: await file.save() }]);
	await tool.run("pages.select", { position: 2 });
	await tool.run("pages.insert-blank");
	await tool.run("pages.insert-blank");
	const labels = tool.state().pages.map((page) => page.name);
	expect(labels).toEqual(["sizes.pdf page 1", "sizes.pdf page 2", "Blank page 2", "Blank page 1"]);
	const saved = await PDFDocument.load((await tool.save()).bytes);
	expect(saved.getPage(3).getSize()).toEqual({ width: 350, height: 450 });
});
