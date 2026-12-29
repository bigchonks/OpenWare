// @vitest-environment node
import { expect, it } from "vitest";
import { waitsIn } from "./waits-in.ts";

it("keeps the commands of a slide's objects for the views with a slide editor", () => {
	expect(waitsIn("normal", "object.select")).toBe(false);
	expect(waitsIn("outline", "shape.choose")).toBe(false);
	expect(waitsIn("slide-sorter", "shape.choose")).toBe(true);
	expect(waitsIn("notes-page", "select.all")).toBe(true);
	expect(waitsIn("notes-page", "text.bold")).toBe(false);
	expect(waitsIn("slide-sorter", "slide.duplicate")).toBe(false);
});

it("leaves only the masters, views and files on in Slide Master view", () => {
	for (const command of ["save", "file.new", "view.normal", "master.close"]) {
		expect(waitsIn("slide-master", command), command).toBe(false);
	}
	for (const command of ["slide.new", "text.bold", "shape.draw", "show.from-current"]) {
		expect(waitsIn("slide-master", command), command).toBe(true);
	}
});

it("leaves only moving, views and files on in Reading View", () => {
	for (const command of ["save", "file.new", "view.normal", "show.next", "slide.select"]) {
		expect(waitsIn("reading", command), command).toBe(false);
	}
	for (const command of ["slide.new", "slide.notes", "text.bold", "shape.draw"]) {
		expect(waitsIn("reading", command), command).toBe(true);
	}
});

it("keeps what gives a slide a title for the views with a slide editor", () => {
	expect(waitsIn("normal", "review.add-slide-title")).toBe(false);
	expect(waitsIn("notes-page", "review.add-hidden-slide-title")).toBe(true);
	expect(waitsIn("notes-page", "review.check-accessibility")).toBe(false);
	expect(waitsIn("slide-sorter", "review.check-accessibility")).toBe(true);
	expect(waitsIn("slide-master", "review.check-accessibility")).toBe(true);
});

it("keeps a theme's schemes from Outline View alone, and leaves them on for the masters", () => {
	for (const command of ["design.colours", "design.fonts", "design.create-theme-fonts"]) {
		expect(waitsIn("outline", command), command).toBe(true);
		expect(waitsIn("slide-master", command), command).toBe(false);
		expect(waitsIn("notes-page", command), command).toBe(false);
	}
	expect(waitsIn("outline", "design.theme")).toBe(false);
	expect(waitsIn("slide-master", "design.theme")).toBe(true);
});

it("leaves backgrounds on for the masters", () => {
	for (const command of ["design.background-fill", "design.reset-background"]) {
		expect(waitsIn("slide-master", command), command).toBe(false);
		expect(waitsIn("reading", command), command).toBe(true);
	}
});
