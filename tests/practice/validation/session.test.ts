import { expect, test } from "vitest";
import type { PdfState } from "../../../packages/tool-sdk/src/headless/index.ts";
import { platformOf, reopen, scratchReferences } from "../../harness/validation.ts";
import { emptyToolkit, makeDocument, openDocument, type Pdf, random, savePdf } from "./support.ts";

// A session is reopened as the shell's sessions sidebar does it: a new session whose platform
// starts with the state the last one saved, and on the same device with the same scratch files.

/** The pages as the Pages list shows them: each one's name and rotation. */
const shown = (tool: Pdf) => tool.state().pages.map(({ name, rotation }) => ({ name, rotation }));

test("pdf.session.save", async () => {
	const values = random("pdf.session.save");
	const document = makeDocument(values);
	const tool = await emptyToolkit();
	await tool.open([document.file]);
	const opened = await platformOf(tool);
	expect(opened.saves.at(-1)?.title, "the title after opening").toBe(document.file.name);

	await tool.run("pages.select", { position: values.int(1, document.pages) });
	const selected = await platformOf(tool);
	await tool.run("pages.rotate-right");
	const rotated = await platformOf(tool);
	expect(rotated.saves.length, "a save after the rotation").toBeGreaterThan(selected.saves.length);
	expect(rotated.state, "the rotation changed the saved state").not.toEqual(selected.state);
	expect(rotated.saves.at(-1)?.title, "the title after the rotation").toBe(document.file.name);
	expect(scratchReferences(rotated, document.file), "a scratch path holding the file").not.toEqual(
		[],
	);
	const json = JSON.stringify(rotated.state);
	const header = Buffer.from(document.file.bytes.subarray(0, 30)).toString("base64");
	expect(json.includes("%PDF") || json.includes(header), "the file's bytes in the state").toBe(
		false,
	);
});

test("pdf.session.restore", async () => {
	const values = random("pdf.session.restore");
	const open = makeDocument(values, { pages: values.int(2, 4) });
	const added = makeDocument(values, { pages: values.int(1, 3), taken: [open.word] });
	const total = open.pages + added.pages;
	const tool = await openDocument(open);
	await tool.run("file.add-pdfs", { files: [added.file] });
	await tool.run("pages.move", { from: total, to: 1, side: "before" });
	await tool.run("pages.select", { position: values.int(1, total) });
	await tool.run("pages.rotate-right");
	const pages = shown(tool);
	const saved = await savePdf(tool);

	const again = await reopen<PdfState>(tool);
	expect(again.state().problem).toBeNull();
	expect(again.state().name).toBe(open.file.name);
	expect(shown(again)).toEqual(pages);
	const restored = await savePdf(again);
	const content = (summary: typeof saved) =>
		summary.pages.map(({ text, rotation }) => ({ text, rotation }));
	expect(content(restored)).toEqual(content(saved));
});

test("pdf.session.missing", async () => {
	const document = makeDocument(random("pdf.session.missing"));
	const tool = await openDocument(document);
	const elsewhere = await reopen<PdfState>(tool, { scratch: {} });
	expect(elsewhere.state().problem ?? "").toContain(document.file.name);
});
