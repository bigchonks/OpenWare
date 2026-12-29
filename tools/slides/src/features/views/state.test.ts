// @vitest-environment node
import { beforeEach, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { currentPosition, documentPackage } from "../../model/document.ts";
import { savedView, view, withSavedView } from "../../model/view.ts";
import { hasNotesPane, shownParts } from "../../model/window-parts.ts";
import { isAtEnd } from "./state.ts";

let session: ReturnType<typeof createSession>;

beforeEach(async () => {
	session = createSession();
	await session.run("file.new");
	await session.run("slide.new");
	await session.run("slide.new");
	await session.run("slide.select", { slide: 1 });
});

it("shows the parts of each view", async () => {
	expect(shownParts()).toContain("thumbnails");
	expect(hasNotesPane()).toBe(true);
	await session.run("view.slide-sorter");
	expect(shownParts()).toEqual(["menu-bar", "toolbar-row", "slide-sorter", "status-bar"]);
	await session.run("view.outline");
	expect(shownParts()).toContain("outline");
});

it("plays the slides that are not hidden, then the end screen, then returns to Normal view", async () => {
	await session.run("slide.select", { slide: 2 });
	await session.run("slide.hide");
	await session.run("slide.select", { slide: 1 });
	await session.run("view.reading");
	await session.run("show.previous");
	expect(currentPosition()).toBe(1);
	await session.run("show.next");
	expect(currentPosition()).toBe(3);
	await session.run("show.next");
	expect(isAtEnd()).toBe(true);
	await session.run("show.previous");
	expect([isAtEnd(), currentPosition()]).toEqual([false, 3]);
	await session.run("show.next");
	await session.run("show.next");
	expect(view()).toBe("normal");
});

it("keeps the view when Reading View is asked for wrongly, and ends it only while it shows", async () => {
	await expect(session.run("view.reading", { on: "yes" })).rejects.toThrow();
	expect(view()).toBe("normal");
	await session.run("view.slide-sorter");
	await session.run("view.reading", { on: false });
	expect(view()).toBe("slide-sorter");
});

it("remembers in the file which view shows, but not Reading View", () => {
	const pack = documentPackage();
	if (pack === null) throw new Error("No presentation is open");
	expect(savedView(withSavedView(pack, "notes-page"))).toBe("notes-page");
	expect(savedView(withSavedView(pack, "reading"))).toBe("normal");
});
