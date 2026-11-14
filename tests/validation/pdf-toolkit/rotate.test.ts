import { expect, test } from "vitest";
import { openPdf, savePdf } from "./support.ts";

const ROTATE = ["pages.rotate-left", "pages.rotate-right"];

test("pdf.rotate.selected", async () => {
	const tool = await openPdf();
	expect(tool.state().disabled).toEqual(expect.arrayContaining(ROTATE));
	await tool.run("pages.select", { position: 2 });
	for (const command of ROTATE) expect(tool.state().disabled).not.toContain(command);
	await tool.run("pages.rotate-right");
	const saved = await savePdf(tool);
	expect(saved.pages.map((page) => page.rotation)).toEqual([0, 90, 0]);
});

test("pdf.rotate.all", async () => {
	const tool = await openPdf();
	await tool.run("pages.select-all");
	await tool.run("pages.rotate-left");
	const saved = await savePdf(tool);
	expect(saved.pages.map((page) => page.rotation)).toEqual([270, 270, 270]);
});
