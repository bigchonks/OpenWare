import { PDFDocument } from "pdf-lib";
import { expect, it } from "vitest";
import { createSession } from "../../headless.ts";

/** The start of a JPEG 30 high and 40 wide: enough for pdf-lib to embed it. */
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0, 11, 8, 0, 30, 0, 40, 1]);

it("starts a document with the first image, as a page of its shape, and names one it cannot read", async () => {
	const tool = createSession();
	const unreadable = { name: "b.png", bytes: Uint8Array.of(0x89) };
	await tool.run("file.add-images", { files: [{ name: "a.jpg", bytes: JPEG }, unreadable] });
	expect(tool.state().pages.map((page) => page.name)).toEqual(["a.jpg page 1"]);
	expect(tool.state().problem).toContain("b.png");
	const saved = await PDFDocument.load((await tool.save()).bytes);
	expect(saved.getPage(0).getSize()).toEqual({ width: 40, height: 30 });
});
