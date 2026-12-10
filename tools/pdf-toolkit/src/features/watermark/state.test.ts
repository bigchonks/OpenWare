import { PDFDocument } from "pdf-lib";
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";

async function savedStreams(tool: ReturnType<typeof createSession>): Promise<number[]> {
	const pdf = await PDFDocument.load((await tool.save()).bytes);
	return pdf.getPages().map((page) => page.node.normalizedEntries().Contents?.size() ?? 0);
}

describe("document.watermark", () => {
	let tool = createSession();

	beforeEach(async () => {
		tool = createSession();
		const original = await PDFDocument.create();
		for (const width of [100, 200]) original.addPage([width, 300]);
		await tool.open([{ name: "two.pdf", bytes: await original.save() }]);
	});

	it("asks for text when there is none and stamps nothing", async () => {
		await expect(tool.run("document.watermark", { text: "  " })).rejects.toThrow(/text/);
		expect(tool.state().problem).toMatch(/watermark text/);
		expect(await savedStreams(tool)).toEqual([0, 0]);
	});

	it("stamps every page once text is given, and clears the alert", async () => {
		await tool.run("document.watermark", { text: "" }).catch(() => undefined);
		await tool.run("document.watermark", { text: "DRAFT" });
		expect(tool.state().problem).toBeNull();
		expect((await savedStreams(tool)).every((count) => count > 0)).toBe(true);
	});
});
