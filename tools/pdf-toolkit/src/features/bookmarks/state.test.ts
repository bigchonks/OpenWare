import { PDFDocument } from "pdf-lib";
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { readOutline } from "./logic/read-outline.ts";
import { writeOutline } from "./logic/write-outline.ts";

/** A two-page PDF with the bookmarks Intro on page 1 and End on page 2. */
async function bookletFile() {
	const pdf = await PDFDocument.create();
	pdf.addPage([100, 100]);
	pdf.addPage([100, 100]);
	writeOutline(pdf, [
		{ title: "Intro", index: 0 },
		{ title: "End", index: 1 },
	]);
	return { name: "booklet.pdf", bytes: await pdf.save() };
}

describe("bookmarks", () => {
	let tool = createSession();

	async function savedOutline() {
		const saved = await PDFDocument.load((await tool.save()).bytes);
		return readOutline(saved).map(({ title, index }) => `${title} ${index + 1}`);
	}

	beforeEach(async () => {
		tool = createSession();
		await tool.open([await bookletFile()]);
	});

	it("can only add or delete once a page or a bookmark is chosen", () => {
		expect(tool.state().disabled).toEqual(
			expect.arrayContaining(["bookmarks.add", "bookmarks.rename", "bookmarks.delete"]),
		);
	});

	it("goes to a bookmark by its position, selecting its page alone", async () => {
		await tool.run("pages.select-all");
		await tool.run("bookmarks.go-to", { bookmark: 2 });
		expect(tool.state().selected).toEqual([2]);
		expect(tool.state().disabled).not.toContain("bookmarks.delete");
		await expect(tool.run("bookmarks.go-to", { bookmark: 3 })).rejects.toThrow("position 3");
	});

	it("adds a bookmark after the others on the first selected page and names it", async () => {
		await tool.run("pages.select", { position: 1 });
		await tool.run("bookmarks.add");
		expect(tool.state().bookmarks).toEqual(["Intro", "Page 1", "End"]);
		await tool.run("bookmarks.rename", { title: "Contents" });
		expect(await savedOutline()).toEqual(["Intro 1", "Contents 1", "End 2"]);
	});

	it("keeps the old title when the new one is blank", async () => {
		await tool.run("bookmarks.go-to", { bookmark: 1 });
		await tool.run("bookmarks.rename", { title: "  " });
		expect(tool.state().bookmarks).toEqual(["Intro", "End"]);
	});

	it("deletes the chosen bookmark from the list and the saved PDF", async () => {
		await tool.run("bookmarks.go-to", { bookmark: 1 });
		await tool.run("bookmarks.delete");
		expect(tool.state().bookmarks).toEqual(["End"]);
		expect(tool.state().disabled).toContain("bookmarks.delete");
		expect(await savedOutline()).toEqual(["End 2"]);
	});

	it("cannot delete a chosen bookmark once its page is gone", async () => {
		await tool.run("bookmarks.go-to", { bookmark: 2 });
		await tool.run("pages.delete");
		expect(tool.state().bookmarks).toEqual(["Intro"]);
		expect(tool.state().disabled).toContain("bookmarks.delete");
	});
});
