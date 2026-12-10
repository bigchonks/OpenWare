import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";

describe("previews.size", () => {
	it("grows each page's picture with the slider, keeping the page's shape", async () => {
		const pdf = await PDFDocument.create();
		pdf.addPage([300, 600]);
		const tool = createSession();
		await tool.open([{ name: "tall.pdf", bytes: await pdf.save() }]);
		const { value, max } = tool.state().thumbnailSize;
		expect(tool.state().pages[0]?.picture).toEqual({ width: value / 2, height: value });
		await tool.run("previews.size", { size: max });
		expect(tool.state().thumbnailSize.value).toBe(max);
		expect(tool.state().pages[0]?.picture).toEqual({ width: max / 2, height: max });
	});

	it("rejects a size outside the slider's range", async () => {
		const tool = createSession();
		const { min } = tool.state().thumbnailSize;
		await expect(tool.run("previews.size", { size: min - 1 })).rejects.toThrow();
		expect(tool.state().thumbnailSize.value).toBeGreaterThanOrEqual(min);
	});
});
