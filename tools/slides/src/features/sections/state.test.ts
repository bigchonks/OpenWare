// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";

let tool: ReturnType<typeof createSession>;

/** The sections, each as its name and the titles of its slides. */
const held = () => {
	const { sections, slides } = tool.state();
	return sections.map(({ name, slides: positions }) => [
		name,
		positions.map((position) => slides[position - 1]?.name).join(""),
	]);
};

/** A presentation of the slides A to E, in the sections One, holding A and B, Two, holding C and D, and Three, holding E. */
beforeEach(async () => {
	tool = createSession();
	await tool.run("file.new");
	for (const [index, title] of ["A", "B", "C", "D", "E"].entries()) {
		if (index > 0) await tool.run("slide.new", { layout: "Title Only" });
		await tool.run("text.edit", { object: "Title 1" });
		await tool.run("text.type", { text: title });
	}
	for (const [slide, name] of [
		[1, "One"],
		[3, "Two"],
		[5, "Three"],
	] as const) {
		await tool.run("slide.select", { slide });
		await tool.run("section.add", { name });
	}
});

describe("the sections", () => {
	it("splits a section at the slide, and keeps one that this empties", async () => {
		expect(held()).toEqual([
			["One", "AB"],
			["Two", "CD"],
			["Three", "E"],
		]);
		await tool.run("section.add");
		expect(held().slice(2)).toEqual([
			["Three", ""],
			["Untitled Section", "E"],
		]);
	});

	it("puts a new slide and a copy in the section of the slide before them", async () => {
		await tool.run("slide.select", { slide: 2 });
		await tool.run("slide.duplicate");
		await tool.run("slide.new");
		expect(held().map(([, titles]) => titles)).toEqual(["ABBSlide 4", "CD", "E"]);
	});

	it("moves a slide to a section beside it only once it leaves its own", async () => {
		await tool.run("slide.select", { slide: 4 });
		await tool.run("slide.move-up");
		expect(held().map(([, titles]) => titles)).toEqual(["AB", "DC", "E"]);
		await tool.run("slide.move-up");
		expect(held().map(([, titles]) => titles)).toEqual(["ADB", "C", "E"]);
		await tool.run("slide.move-to-end");
		expect(held().map(([, titles]) => titles)).toEqual(["AB", "C", "ED"]);
		await tool.run("slide.move", { to: 3 });
		expect(held().map(([, titles]) => titles)).toEqual(["AB", "DC", "E"]);
	});

	it("removes slides from their sections, and keeps those left without any", async () => {
		await tool.run("slide.delete");
		expect(held()).toEqual([
			["One", "AB"],
			["Two", "CD"],
			["Three", ""],
		]);
		await tool.run("section.remove-with-slides", { section: 3 });
		await tool.run("section.remove-with-slides", { section: 1 });
		expect(held()).toEqual([["Two", "CD"]]);
	});

	it("moves a section several places, as one step", async () => {
		await tool.run("section.move-up", { section: 3, places: 2 });
		expect(held().map(([name]) => name)).toEqual(["Three", "One", "Two"]);
		await tool.run("section.move-up", { section: 1 });
		await tool.run("edit.undo");
		expect(held().map(([name]) => name)).toEqual(["One", "Two", "Three"]);
	});

	it("keeps the sections in the file, and collapses them only on the screen", async () => {
		const before = held();
		await tool.run("section.collapse", { section: 2 });
		expect(tool.state().sections.map(({ collapsed }) => collapsed)).toEqual([false, true, false]);
		await tool.open([await tool.save()]);
		expect(held()).toEqual(before);
		expect(tool.state().sections.map(({ collapsed }) => collapsed)).toEqual([false, false, false]);
	});

	it("answers bad arguments with a problem and changes nothing", async () => {
		const before = held();
		const calls: [string, Record<string, unknown>][] = [
			["section.add", { name: " \n" }],
			["section.add", { name: 1 }],
			["section.rename", {}],
			["section.rename", { section: 4, name: "Four" }],
			["section.remove", { section: 0 }],
			["section.move-up", { section: 3, places: 1e9 }],
			["section.collapse", { on: "yes" }],
		];
		for (const [command, args] of calls) {
			await expect(tool.run(command, args), command).rejects.toThrow();
			expect(held()).toEqual(before);
		}
	});
});
