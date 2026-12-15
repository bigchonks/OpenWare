import { expect, test } from "vitest";
import { makeDocument, numbers, openDocument, random, savePdf } from "./support.ts";

const ROTATE = ["pages.rotate-left", "pages.rotate-right"];

test("pdf.rotate.selected", async () => {
	const values = random("pdf.rotate.selected");
	const document = makeDocument(values);
	const turned = values.int(1, document.pages);
	const tool = await openDocument(document);
	expect(tool.state().disabled).toEqual(expect.arrayContaining(ROTATE));
	await tool.run("pages.select", { position: turned });
	for (const command of ROTATE) expect(tool.state().disabled).not.toContain(command);
	await tool.run("pages.rotate-right");
	const saved = await savePdf(tool);
	expect(saved.pages.map((page) => page.rotation)).toEqual(
		numbers(document.pages).map((page) => (page === turned ? 90 : 0)),
	);
});

test("pdf.rotate.all", async () => {
	const document = makeDocument(random("pdf.rotate.all"));
	const tool = await openDocument(document);
	await tool.run("pages.select-all");
	await tool.run("pages.rotate-left");
	const saved = await savePdf(tool);
	expect(saved.pages.map((page) => page.rotation)).toEqual(numbers(document.pages).map(() => 270));
});
