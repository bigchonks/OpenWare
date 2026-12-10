import { PDFDocument } from "pdf-lib";
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";

const ROTATE = ["pages.rotate-left", "pages.rotate-right"];

async function twoPages(): Promise<Uint8Array> {
	const pdf = await PDFDocument.create();
	pdf.addPage([100, 200]);
	pdf.addPage([300, 400]);
	return pdf.save();
}

async function savedRotations(tool: ReturnType<typeof createSession>): Promise<number[]> {
	const saved = await PDFDocument.load((await tool.save()).bytes);
	return saved.getPages().map((page) => page.getRotation().angle);
}

describe("rotate commands", () => {
	let tool = createSession();

	beforeEach(async () => {
		tool = createSession();
		await tool.open([{ name: "two.pdf", bytes: await twoPages() }]);
	});

	it("is disabled and changes nothing while no page is selected", async () => {
		expect(tool.state().disabled).toEqual(expect.arrayContaining(ROTATE));
		await tool.run("pages.rotate-right");
		expect(tool.state().pages.map((page) => page.rotation)).toEqual([0, 0]);
	});

	it("turns only the selected page clockwise and saves the rotation", async () => {
		await tool.run("pages.select", { position: 2 });
		expect(tool.state().disabled).not.toContain("pages.rotate-right");
		await tool.run("pages.rotate-right");
		expect(tool.state().pages.map((page) => page.rotation)).toEqual([0, 90]);
		expect(await savedRotations(tool)).toEqual([0, 90]);
	});

	it("turns every selected page counterclockwise, wrapping past a full turn", async () => {
		await tool.run("pages.select-all");
		await tool.run("pages.rotate-left");
		await tool.run("pages.rotate-left");
		expect(await savedRotations(tool)).toEqual([180, 180]);
	});
});
