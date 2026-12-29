// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createSession } from "../../headless.ts";
import { currentSlide, documentPackage, selectInNotes, slides } from "../../model/document.ts";
import { handoutFooters } from "../../model/handout-footers.ts";
import { plainText } from "../../model/text.ts";

let tool: ReturnType<typeof createSession>;

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ["Date"], now: new Date(2027, 0, 5, 14, 5, 9) });
	tool = createSession();
	await tool.run("file.new");
	await tool.run("slide.new", { layout: "Title and Content" });
	return () => vi.useRealTimers();
});

/** What the placeholders of a type read on each slide, or null on a slide without one. */
const shown = (type: string) =>
	slides().map(({ objects }) => {
		const found = objects.find(({ placeholder }) => placeholder === type);
		return found === undefined ? null : plainText(found.text);
	});

/** Saves the presentation and opens the file again. */
async function reopen(): Promise<void> {
	await tool.open([await tool.save({ format: "pptx" })]);
}

const UK = { language: "English (United Kingdom)" };

describe("insert.header-footer", () => {
	it("changes what shows, hides the rest, and is one step to undo", async () => {
		await tool.run("insert.header-footer", { slideNumber: true, footer: true, footerText: "One" });
		expect([shown("ftr"), shown("sldNum")]).toEqual([
			["One", "One"],
			["1", "2"],
		]);
		await tool.run("insert.header-footer", { footer: true, footerText: "Two" });
		expect([shown("ftr"), shown("sldNum")]).toEqual([
			["Two", "Two"],
			[null, null],
		]);
		expect(tool.state().history.undo[0]).toBe("Header & Footer");
		await tool.run("edit.undo");
		expect(shown("ftr")).toEqual(["One", "One"]);
	});

	it("gives new slides what it applied to all, and not what it applied to some", async () => {
		await tool.run("insert.header-footer", { slideNumber: true, apply: "selected" });
		await tool.run("slide.new");
		expect(shown("sldNum")).toEqual([null, "2", null]);
		await tool.run("insert.header-footer", { footer: true, footerText: "All", notOnTitle: true });
		await reopen();
		await tool.run("slide.new", { layout: "Title and Content" });
		await tool.run("slide.new", { layout: "Title Slide" });
		expect(shown("ftr")).toEqual([null, "All", null, "All", "All"]);
	});

	it("shows the date in a format, and the date of the day the file is opened", async () => {
		await tool.run("insert.header-footer", { dateTime: true, format: 3, ...UK });
		expect(shown("dt")).toEqual(["5 January 2027", "5 January 2027"]);
		const file = await tool.save({ format: "pptx" });
		vi.setSystemTime(new Date(2027, 1, 6));
		await tool.open([file]);
		expect(shown("dt")).toEqual(["6 February 2027", "6 February 2027"]);
		await tool.run("insert.header-footer", { dateTime: true, update: "fixed", ...UK });
		expect(shown("dt")).toEqual(["06/02/2027", "06/02/2027"]);
	});

	it("answers wrong settings with a problem and changes nothing", async () => {
		const before = documentPackage();
		for (const wrong of [
			{ format: 1e9 },
			{ format: null },
			{ footerText: 4 },
			{ slideNumber: "yes" },
			{ apply: "some" },
			{ language: "Klingon" },
		]) {
			await expect(tool.run("insert.header-footer", wrong)).rejects.toThrow();
		}
		expect(documentPackage()).toBe(before);
	});
});

describe("insert.header-footer-notes", () => {
	it("sets notes pages, those of new slides and handouts", async () => {
		await tool.run("insert.header-footer-notes", { header: true, headerText: "Draft" });
		await tool.run("slide.new");
		await tool.run("slide.notes", { text: "Say this" });
		expect(tool.state().slides.map(({ notesHeaderFooter }) => notesHeaderFooter)).toEqual(
			["1", "2", "3"].map((pageNumber) => ({
				header: "Draft",
				date: null,
				footer: null,
				pageNumber,
			})),
		);
		await reopen();
		const pack = documentPackage();
		const texts = pack && handoutFooters(pack, 7).map(({ text }) => plainText(text));
		expect(texts).toEqual(["Draft", "7"]);
		await tool.run("insert.header-footer-notes", { pageNumber: false });
		expect(tool.state().slides[0]?.notesHeaderFooter.pageNumber).toBeNull();
	});
});

describe("insert.date-time and insert.slide-number", () => {
	const title = () => plainText(currentSlide()?.objects[0]?.text ?? null);

	it("need a text cursor", async () => {
		for (const command of ["insert.date-time", "insert.slide-number"]) {
			await expect(tool.run(command)).rejects.toThrow("Click in an object's text first.");
		}
	});

	it("type over the selected text, and what is typed next follows", async () => {
		await tool.run("text.edit", { object: "Title 1" });
		await tool.run("text.type", { text: "Page x" });
		await tool.run("text.select", { start: 5, end: 6 });
		await tool.run("insert.slide-number");
		await tool.run("text.type", { text: ", " });
		await tool.run("insert.date-time", { format: 10, update: true });
		expect(title()).toBe("Page 2, 14:05");
	});

	it("go into the notes being edited", async () => {
		await tool.run("slide.notes", { text: "On " });
		selectInNotes({ start: 3, end: 3 });
		await tool.run("insert.date-time", { format: 8, language: "English (United States)" });
		await tool.run("insert.slide-number");
		expect(tool.state().slides[1]?.notes).toBe("On 1/5/2027 2:05 PM2");
	});
});
