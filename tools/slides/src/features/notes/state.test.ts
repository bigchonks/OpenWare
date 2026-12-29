// @vitest-environment node
import { beforeEach, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { currentSlide, notesSelection, selectInNotes } from "../../model/document.ts";
import { selectedNotes, typeNotes } from "./state.ts";

let session: ReturnType<typeof createSession>;

beforeEach(async () => {
	session = createSession();
	await session.run("file.new");
	selectInNotes({ start: 0, end: 0 });
});

it("types over the selected notes and puts the text cursor after what was typed", () => {
	typeNotes(session, "Welcome alll");
	expect(notesSelection()).toEqual({ start: 12, end: 12 });
	typeNotes(session, "", { start: 11, end: 12 });
	expect(currentSlide()?.notes).toBe("Welcome all");
	expect(notesSelection()).toEqual({ start: 11, end: 11 });
	typeNotes(session, "\n");
	typeNotes(session, "Then");
	expect(currentSlide()?.notes).toBe("Welcome all\nThen");
	selectInNotes({ start: 0, end: 7 });
	expect(selectedNotes()).toBe("Welcome");
	typeNotes(session, "Hello");
	expect(currentSlide()?.notes).toBe("Hello all\nThen");
	expect(notesSelection()).toEqual({ start: 5, end: 5 });
});

it("keeps the text cursor within notes that a command makes shorter", async () => {
	typeNotes(session, "Welcome");
	await session.run("slide.notes", { text: "Hi" });
	expect(notesSelection()).toEqual({ start: 2, end: 2 });
	expect(() => session.state()).not.toThrow();
});

it("refuses a slide that is not there and notes that are no text, and changes nothing", async () => {
	typeNotes(session, "Welcome");
	await expect(session.run("slide.notes", { text: "x", slide: 2 })).rejects.toThrow();
	await expect(session.run("slide.notes", { text: 5 })).rejects.toThrow();
	await expect(session.run("slide.notes")).rejects.toThrow();
	expect(currentSlide()?.notes).toBe("Welcome");
});
