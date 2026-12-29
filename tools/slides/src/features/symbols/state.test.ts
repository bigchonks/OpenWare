// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { currentSlide, selectInNotes } from "../../model/document.ts";
import { codeOf, fontCharacters, symbolOf } from "./state.ts";

let tool: ReturnType<typeof createSession>;

beforeEach(async () => {
	tool = createSession();
	await tool.run("file.new");
	await tool.run("text.edit", { object: "Title 1" });
	await tool.run("text.type", { text: "one two" });
});

const runs = () =>
	currentSlide()?.objects[0]?.text?.paragraphs[0]?.runs.map(({ text, font }) => [text, font]);
const title = () => (runs() ?? []).map(([text]) => text).join("");

describe("insert.symbol", () => {
	it("types over the selected text as one step, which Undo takes back", async () => {
		await tool.run("text.select", { start: 4, end: 7 });
		await tool.run("insert.symbol", { character: "20ac" });
		expect(title()).toBe("one €");
		expect(tool.state().history.undo[0]).toBe("Symbol");
		await tool.run("edit.undo");
		expect(title()).toBe("one two");
	});

	it("sets the character alone in a font, inside a word too, and goes on in the text's own", async () => {
		await tool.run("text.select", { start: 1, end: 1 });
		await tool.run("insert.symbol", { character: "1F16A", font: "Lato" });
		await tool.run("text.type", { text: "x" });
		expect(runs()).toEqual([
			["o", "Inter"],
			["🅪", "Lato"],
			["xne two", "Inter"],
		]);
		await tool.run("edit.undo");
		await tool.run("edit.undo");
		expect(runs()).toEqual([["one two", "Inter"]]);
	});

	it("remembers the last 20 symbols, each once, the latest first", async () => {
		const codes = Array.from({ length: 22 }, (_, index) => String(161 + index)).filter(
			(code) => code !== "173",
		);
		for (const character of [...codes, "177"]) {
			await tool.run("insert.symbol", { character, from: "ASCII (decimal)" });
		}
		const recent = tool.state().recentSymbols;
		expect(recent).toHaveLength(20);
		expect(recent.slice(0, 2)).toEqual(["±", "¶"]);
		expect(new Set(recent).size).toBe(20);
		expect(createSession().state().recentSymbols).toEqual([]);
	});

	it("types into the notes, in a font too", async () => {
		await tool.run("slide.notes", { text: "Speak up" });
		selectInNotes({ start: 5, end: 8 });
		await tool.run("insert.symbol", { character: "B1", from: "ASCII (hex)", font: "Lato" });
		await tool.run("insert.symbol", { character: "2192" });
		expect(currentSlide()?.notes).toBe("Speak±→");
		expect(title()).toBe("one two");
	});

	it("refuses what is no character and changes nothing", async () => {
		const wrong = [
			{},
			{ character: 8364 },
			{ character: "" },
			{ character: "0" },
			{ character: "D800" },
			{ character: "FFFFFFFFFF" },
			{ character: "256", from: "ASCII (decimal)" },
			{ character: "129", from: "ASCII (decimal)" },
			{ character: "20AC", from: "ASCII (hex)" },
			{ character: "20AC", from: "EBCDIC" },
			{ character: "20AC", font: 7 },
		];
		for (const args of wrong) await expect(tool.run("insert.symbol", args)).rejects.toThrow();
		expect(title()).toBe("one two");
		expect(tool.state().recentSymbols).toEqual([]);
	});

	it("is disabled unless text is edited", async () => {
		await tool.run("select.none");
		expect(tool.state().disabled).toContain("insert.symbol");
	});

	it("opens its dialog with the usual settings and shows those typed", async () => {
		const command = "insert.symbol";
		expect(await tool.run("dialog.settings", { command })).toEqual({
			character: "0021",
			from: "Unicode (hex)",
			font: "(normal text)",
		});
		const settings = { character: "177", from: "ASCII (decimal)", font: "Lato" };
		expect(await tool.run("dialog.settings", { command, settings })).toEqual(settings);
	});
});

it("reads the codes of each system and gives them back", () => {
	expect(symbolOf(" 128 ", "ASCII (decimal)")).toBe("€");
	expect(codeOf("€", "ASCII (hex)")).toBe("80");
	expect(codeOf("€", "Unicode (hex)")).toBe("20AC");
	expect(codeOf("→", "ASCII (decimal)")).toBeUndefined();
	expect(symbolOf("00A0", "Unicode (hex)")).toBe("\u00a0");
});

it("lists the characters of a font in order, without controls", async () => {
	const characters = await fontCharacters("Lato");
	expect(characters[0]).toBe(" ");
	expect(characters).toContain("€");
	expect(characters).not.toContain("→");
});
