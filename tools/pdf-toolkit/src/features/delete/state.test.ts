import { PDFDocument } from "pdf-lib";
import { expect, it } from "vitest";
import { createSession } from "../../headless.ts";

it("removes only the selected pages, and is disabled with none selected", async () => {
	const source = await PDFDocument.create();
	for (const width of [110, 220, 330]) source.addPage([width, 500]);
	const tool = createSession();
	await tool.open([{ name: "three.pdf", bytes: await source.save() }]);
	expect(tool.state().disabled).toContain("pages.delete");
	await tool.run("pages.select", { position: 1 });
	await tool.run("pages.select", { position: 3, mode: "toggle" });
	await tool.run("pages.delete");
	expect(tool.state().pages.map((page) => page.name)).toEqual(["three.pdf page 2"]);
	expect(tool.state().selected).toEqual([]);
	const saved = await PDFDocument.load((await tool.save()).bytes);
	expect(saved.getPages().map((page) => page.getWidth())).toEqual([220]);
});
