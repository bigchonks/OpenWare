import { PDFDocument } from "pdf-lib";
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";

async function described(title: string, author: string) {
	const pdf = await PDFDocument.create();
	pdf.addPage([100, 100]);
	pdf.setTitle(title);
	pdf.setAuthor(author);
	return { name: "notes.pdf", bytes: await pdf.save() };
}

describe("document properties", () => {
	let tool = createSession();

	beforeEach(async () => {
		tool = createSession();
		await tool.open([await described("Notes", "Ada")]);
	});

	it("shows the opened document's title and author", () => {
		expect([tool.state().title, tool.state().author]).toEqual(["Notes", "Ada"]);
	});

	it("saves an edited author and keeps the title that was left out", async () => {
		await tool.run("metadata.set", { author: "Grace" });
		expect(tool.state().author).toBe("Grace");
		const saved = await PDFDocument.load((await tool.save()).bytes);
		expect([saved.getTitle(), saved.getAuthor()]).toEqual(["Notes", "Grace"]);
	});

	it("shows the properties of the next document opened", async () => {
		await tool.run("metadata.set", { title: "Draft" });
		await tool.open([await described("Plan", "Lin")]);
		expect([tool.state().title, tool.state().author]).toEqual(["Plan", "Lin"]);
	});
});
