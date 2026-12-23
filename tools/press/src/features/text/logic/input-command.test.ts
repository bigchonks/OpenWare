import { describe, expect, it } from "vitest";
import { inputCommand } from "./input-command.ts";

describe("inputCommand", () => {
	it("types text and starts paragraphs", () => {
		expect(inputCommand("insertText", "é")).toEqual({ command: "text.type", args: { text: "é" } });
		expect(inputCommand("insertParagraph", null)?.args).toEqual({ text: "\n" });
	});

	it("deletes as an on-screen keyboard asks", () => {
		expect(inputCommand("deleteWordBackward", null)).toEqual({
			command: "text.delete",
			args: { what: "word-before" },
		});
	});

	it("leaves out what Press has no command for", () => {
		expect(inputCommand("formatBold", null)).toBeUndefined();
		expect(inputCommand("insertText", null)).toBeUndefined();
	});
});
