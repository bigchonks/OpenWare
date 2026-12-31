import { expect, it } from "vitest";
import { consentFor } from "./consent.ts";

const kind = (command: string, own: boolean, args?: Record<string, unknown>) =>
	consentFor({ command, ...(args === undefined ? {} : { args }) }, own)?.kind;

it("always asks before work leaves the app", () => {
	for (const own of [true, false]) {
		expect(kind("file.print", own)).toBe("leave");
		expect(kind("file.send-to", own)).toBe("leave");
	}
});

it("asks before content of the person's own document goes, and not in one the assistant made", () => {
	for (const command of ["text.delete", "slide.delete", "edit.cut"]) {
		expect(kind(command, false), command).toBe("remove");
		expect(kind(command, true), command).toBeUndefined();
	}
	for (const command of ["file.new", "file.open"]) expect(kind(command, false)).toBe("replace");
	expect(kind("file.new", false, { unsaved: "discard" })).toBe("discard");
});

it("does not ask before what adds or changes", () => {
	for (const command of ["text.type", "slide.new", "text.bold", "table.insert", "pages.move"])
		expect(kind(command, false), command).toBeUndefined();
});
