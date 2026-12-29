// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { documentPackage, slides } from "../../model/document.ts";
import { relationshipsOf } from "../../model/package.ts";
import { linkKey } from "../../model/read-link.ts";

const ADDRESS = "https://example.com/one";

let tool: ReturnType<typeof createSession>;

/** Three slides, the first of them current, with the title one two three. */
beforeEach(async () => {
	tool = createSession();
	await tool.run("file.new");
	await tool.run("slide.new");
	await tool.run("slide.new");
	await tool.run("slide.select", { slide: 1 });
	await tool.run("text.edit", { object: "Title 1" });
	await tool.run("text.type", { text: "one two three" });
});

/** The runs of the title, each with whether it is drawn as a link. */
const runs = () =>
	tool
		.state()
		.slides[0]?.objects[0]?.text?.paragraphs[0]?.runs.map(({ text, underline }) => [
			text,
			underline !== "none",
		]);

/** Where the links of the first slide lead. */
const targets = () => {
	const [pack, path] = [documentPackage(), "ppt/slides/slide1.xml"];
	return relationshipsOf(pack ?? { parts: new Map() }, path)
		.filter(({ kind }) => kind === "hyperlink" || kind === "slide")
		.map(({ target }) => target);
};

/** Draws a rectangle on the current slide, which is selected after, and gives its name. */
async function drawBox(): Promise<string> {
	await tool.run("shape.choose", { shape: "Rectangle" });
	await tool.run("shape.draw", { x: 10, y: 300, toX: 110, toY: 360 });
	return tool.state().selection.objects[0] ?? "";
}

describe("insert.link", () => {
	it("links the word around the cursor as one step, which Undo takes back", async () => {
		await tool.run("text.select", { start: 5, end: 5 });
		await tool.run("insert.link", { address: ADDRESS });
		expect(runs()).toEqual([
			["one ", false],
			["two", true],
			[" three", false],
		]);
		expect(tool.state().history.undo[0]).toBe("Link");
		await tool.run("edit.undo");
		expect(runs()).toEqual([["one two three", false]]);
	});

	it("types what it leads to where there is no word, and what is typed next is no link", async () => {
		await tool.run("text.type", { text: " " });
		await tool.run("insert.link", { email: "me@example.com" });
		await tool.run("text.type", { text: "!" });
		expect(runs()).toEqual([
			["one two three ", false],
			["me@example.com", true],
			["!", false],
		]);
	});

	it("keeps only the relationships that links still use", async () => {
		await tool.run("text.select", { start: 4, end: 7 });
		await tool.run("insert.link", { address: ADDRESS });
		await tool.run("insert.link", { address: "example.org/a b" });
		expect(targets()).toEqual(["http://example.org/a%20b"]);
		await tool.run("edit.remove-link");
		expect(targets()).toEqual([]);
	});

	it("takes a port for no scheme, and runs no script", async () => {
		await tool.run("text.select", { start: 4, end: 7 });
		await tool.run("insert.link", { address: "example.com:8080" });
		expect(await tool.run("edit.open-link")).toBe("http://example.com:8080");
		await tool.run("insert.link", { address: "javascript:alert(1)" });
		expect(await tool.run("edit.open-link")).toBe("http://javascript:alert(1)");
	});

	it.each([
		{},
		{ address: "  " },
		{ slide: 9 },
		{ slide: "Any Slide" },
		{ email: "nobody" },
		{ address: ADDRESS, screenTip: 4 },
	])("tells what is wrong with %j and changes nothing", async (args) => {
		await tool.run("text.select", { start: 4, end: 7 });
		await expect(tool.run("insert.link", args)).rejects.toThrow();
		expect(runs()).toEqual([["one two three", false]]);
		expect(targets()).toEqual([]);
	});
});

describe("edit.open-link", () => {
	it("shows the slide that an object's link leads to", async () => {
		await drawBox();
		expect(tool.state().disabled).toContain("edit.open-link");
		await tool.run("insert.link", { slide: "Last Slide" });
		expect(await tool.run("edit.open-link")).toBe(3);
		expect(tool.state().current).toBe(3);
	});
});

describe("show.click", () => {
	it("follows the link of an object and of the text clicked in it", async () => {
		await tool.run("text.select", { start: 4, end: 7 });
		await tool.run("insert.link", { address: ADDRESS });
		const box = await drawBox();
		await tool.run("insert.link", { slide: 3 });
		await tool.run("show.from-current");
		const title = slides()[0]?.objects[0]?.text?.paragraphs[0];
		const link = title?.runs.find((run) => run.link !== null)?.link;
		if (!link) throw new Error("The title has no link");
		const key = linkKey(link);
		expect(await tool.run("show.click", { object: "Title 1", link: key })).toBe(ADDRESS);
		expect(tool.state().show?.slide).toBe(1);
		await tool.run("show.click", { object: box });
		expect(tool.state().show?.slide).toBe(3);
	});

	it("goes to the next slide that is not hidden", async () => {
		const box = await drawBox();
		await tool.run("insert.link", { slide: "Next Slide" });
		await tool.run("slide.select", { slide: 2 });
		await tool.run("slide.hide");
		await tool.run("show.from-beginning");
		await tool.run("show.click", { object: box });
		expect(tool.state().show?.slide).toBe(3);
	});
});
