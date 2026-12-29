// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";

let tool: ReturnType<typeof createSession>;

beforeEach(async () => {
	tool = createSession();
	await tool.run("file.new");
	await tool.run("text.edit", { object: "Title 1" });
});

const runs = () =>
	(tool.state().slides[0]?.objects[0]?.text?.paragraphs ?? []).flatMap((each) => each.runs);
/** The buttons that read as pressed of those that switch formatting on and off, without the text's alignment. */
const pressedToggles = () =>
	tool.state().pressed.filter((name) => !["Align Left", "Centre"].includes(name));
const boldness = () => runs().map((run) => [run.text, run.bold]);

describe("the font commands", () => {
	it("gives text typed next the formatting set at a cursor outside a word", async () => {
		await tool.run("text.type", { text: "One " });
		await tool.run("text.bold");
		expect(boldness()).toEqual([["One ", false]]);
		expect(pressedToggles()).toEqual(["Bold"]);
		await tool.run("text.font-size", { size: 20 });
		expect(tool.state().fontBoxes.size).toBe(20);
		await tool.run("text.type", { text: "two" });
		await tool.run("text.type", { text: "!" });
		expect(boldness()).toEqual([
			["One ", false],
			["two!", true],
		]);
		expect(runs().map((run) => run.size)).toEqual([60, 20]);
	});

	it("forgets the formatting set at the cursor once the cursor moves", async () => {
		await tool.run("text.type", { text: "One " });
		await tool.run("text.bold");
		await tool.run("text.move", { direction: "back" });
		expect(pressedToggles()).toEqual([]);
	});

	it("formats an empty placeholder for what is typed into it", async () => {
		await tool.run("select.none");
		await tool.run("text.italic");
		expect(pressedToggles()).toEqual(["Italic"]);
		await tool.run("text.edit", { object: "Title 1" });
		await tool.run("text.type", { text: "Plan" });
		expect(runs().map((run) => run.italic)).toEqual([true]);
	});

	it("shows nothing in the boxes where the text differs, and steps each size by itself", async () => {
		await tool.run("text.type", { text: "Big small" });
		await tool.run("text.select", { start: 4, end: 9 });
		await tool.run("text.font", { font: "Lato" });
		await tool.run("text.font-size", { size: 100 });
		await tool.run("text.select", { start: 0, end: 9 });
		expect(tool.state().fontBoxes).toEqual({ font: "", size: null });
		await tool.run("text.increase-size");
		expect(runs().map((run) => run.size)).toEqual([66, 110]);
	});

	it("joins text again that ends up formatted alike", async () => {
		await tool.run("text.type", { text: "Big small" });
		await tool.run("text.select", { start: 4, end: 9 });
		await tool.run("text.bold", { on: true });
		expect(runs()).toHaveLength(2);
		await tool.run("text.select", { start: 0, end: 9 });
		await tool.run("text.bold");
		expect(boldness()).toEqual([["Big small", true]]);
	});

	it("follows the theme's fonts and colours, and gives a colour up for Automatic", async () => {
		await tool.run("text.type", { text: "Plan" });
		await tool.run("select.none");
		await tool.run("text.font", { font: "Lato" });
		await tool.run("text.font", { font: "+Body" });
		expect(runs()[0]?.font).toBe("Inter");
		const usual = runs()[0]?.colour;
		await tool.run("text.font-colour", { colour: "Accent 2, Lighter 40%" });
		expect(runs()[0]?.colour.theme).toBe("Accent 2, Lighter 40%");
		await tool.run("text.font-colour", { colour: "Automatic" });
		expect(runs()[0]?.colour).toEqual(usual);
		await tool.run("text.font-colour");
		expect(runs()[0]?.colour.theme).toBe("Accent 2, Lighter 40%");
	});

	it("remembers the colours given by value, the latest first", async () => {
		await tool.run("text.type", { text: "Plan" });
		for (const colour of ["#112233", "#abcdef", "Red", "#112233"]) {
			await tool.run("text.font-colour", { colour });
		}
		expect(tool.state().recentColours).toEqual(["#112233", "#ABCDEF"]);
		expect(createSession().state().recentColours).toEqual([]);
	});

	it("answers bad arguments with a problem and changes nothing", async () => {
		await tool.run("text.type", { text: "Plan" });
		await tool.run("select.none");
		const { problem: _, ...before } = tool.state();
		const calls: [string, Record<string, unknown>][] = [
			["text.font", {}],
			["text.font", { font: "" }],
			["text.font", { font: "x".repeat(10_000) }],
			["text.font", { font: "a\u0001" }],
			["text.font-size", {}],
			["text.font-size", { size: Number.NaN }],
			["text.font-size", { size: 0.9 }],
			["text.bold", { on: 1 }],
			["text.font-colour", { colour: "" }],
			["text.font-colour", { colour: "Accent 9" }],
			["text.font-colour", { colour: "Accent 1, Lighter 400%" }],
			["text.font-colour", { colour: "#112233", transparency: 101 }],
		];
		for (const [command, args] of calls) {
			await expect(tool.run(command, args), JSON.stringify(args).slice(0, 80)).rejects.toThrow();
			const { problem, ...after } = tool.state();
			expect(problem, command).toBeTruthy();
			expect(after).toEqual(before);
		}
	});
});
