import { PDFDocument } from "pdf-lib";
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";

async function threePages(): Promise<Uint8Array> {
	const pdf = await PDFDocument.create();
	for (const width of [100, 200, 300]) pdf.addPage([width, 400]);
	return pdf.save();
}

function order(tool: ReturnType<typeof createSession>): string {
	return tool
		.state()
		.pages.map((page) => page.name.at(-1))
		.join("");
}

async function savedWidths(tool: ReturnType<typeof createSession>): Promise<number[]> {
	const saved = await PDFDocument.load((await tool.save()).bytes);
	return saved.getPages().map((page) => page.getWidth());
}

describe("arrange commands", () => {
	let tool = createSession();

	beforeEach(async () => {
		tool = createSession();
		await tool.open([{ name: "three.pdf", bytes: await threePages() }]);
	});

	it("moves an unselected page alone before the page it is dropped on", async () => {
		await tool.run("pages.select", { position: 1 });
		await tool.run("pages.move", { from: 3, to: 2, side: "before" });
		expect(order(tool)).toBe("132");
		expect(await savedWidths(tool)).toEqual([100, 300, 200]);
	});

	it("moves every selected page with a selected one, keeping their order", async () => {
		await tool.run("pages.select", { position: 1 });
		await tool.run("pages.select", { position: 2, mode: "toggle" });
		await tool.run("pages.move", { from: 2, to: 3, side: "after" });
		expect(order(tool)).toBe("312");
	});

	it("rejects a side other than before or after", async () => {
		await expect(tool.run("pages.move", { from: 1, to: 2, side: "above" })).rejects.toThrow();
		expect(order(tool)).toBe("123");
	});

	it("moves the focused page one place at a time, keeping the focus on it", async () => {
		expect(tool.state().disabled).toContain("pages.move-later");
		await tool.run("pages.focus", { position: 2 });
		await tool.run("pages.move-later");
		await tool.run("pages.move-later");
		expect(order(tool)).toBe("132");
		expect(tool.state().focused).toBe(3);
		await tool.run("pages.move-earlier");
		expect(order(tool)).toBe("123");
		expect(tool.state().focused).toBe(2);
	});
});
