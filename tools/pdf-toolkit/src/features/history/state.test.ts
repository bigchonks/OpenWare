import { PDFDocument } from "pdf-lib";
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";

describe("history commands", () => {
	let tool = createSession();
	const names = () => tool.state().pages.map((page) => page.name);

	beforeEach(async () => {
		const pdf = await PDFDocument.create();
		pdf.addPage();
		pdf.addPage();
		tool = createSession();
		await tool.open([{ name: "pair.pdf", bytes: await pdf.save() }]);
		await tool.run("pages.select", { position: 1 });
		await tool.run("pages.delete");
	});

	it("undoes and redoes a deletion", async () => {
		expect(tool.state().disabled).toContain("history.redo");
		await tool.run("history.undo");
		expect(names()).toEqual(["pair.pdf page 1", "pair.pdf page 2"]);
		expect(tool.state().disabled).toContain("history.undo");
		await tool.run("history.redo");
		expect(names()).toEqual(["pair.pdf page 2"]);
	});

	it("forgets undone changes after a new change", async () => {
		await tool.run("history.undo");
		await tool.run("document.reverse");
		expect(tool.state().disabled).toContain("history.redo");
		expect(tool.state().disabled).not.toContain("history.undo");
	});
});
