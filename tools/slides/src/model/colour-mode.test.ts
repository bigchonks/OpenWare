// @vitest-environment node
import { beforeEach, expect, it } from "vitest";
import { createSession } from "../headless.ts";
import { inColourMode } from "./colour-mode.ts";
import { currentSlide } from "./document.ts";
import type { DrawnObject } from "./objects.ts";
import type { DrawnSlide } from "./presentation.ts";
import { childElements, withChildren } from "./xml.ts";

/** The slide with a setting of its own given to its shape, as bwMode names it. */
function slideWith(setting?: string): DrawnSlide {
	const slide = currentSlide();
	if (slide === undefined) throw new Error("There is a slide");
	const withSetting = (object: DrawnObject): DrawnObject => {
		const children = childElements(object.source).map((part) =>
			part.name === "p:spPr"
				? { ...part, attributes: { ...part.attributes, bwMode: setting ?? "auto" } }
				: part,
		);
		return { ...object, source: withChildren(object.source, children) };
	};
	return { ...slide, objects: slide.objects.slice(-1).map(withSetting) };
}

function drawn(mode: "greyscale" | "black-and-white", setting?: string) {
	const [object] = inColourMode(slideWith(setting), mode).objects;
	return { fill: object?.fill.colour?.hex, line: object?.line.colour?.hex, hidden: object?.hidden };
}

beforeEach(async () => {
	const session = createSession();
	await session.run("file.new");
	await session.run("shape.draw", { shape: "Rectangle", x: 0, y: 0, toX: 90, toY: 90 });
	await session.run("shape.fill", { colour: "#FF0000" });
	await session.run("shape.outline", { colour: "#0000FF" });
});

it("leaves a slide in colour as it is", () => {
	const slide = slideWith();
	expect(inColourMode(slide, "colour")).toBe(slide);
});

it("draws objects without a setting as the mode does", () => {
	expect(drawn("greyscale")).toEqual({ fill: "#4C4C4C", line: "#000000", hidden: false });
	expect(drawn("black-and-white")).toEqual({ fill: "#FFFFFF", line: "#000000", hidden: false });
});

it("draws an object by its own setting in both modes", () => {
	for (const mode of ["greyscale", "black-and-white"] as const) {
		expect(drawn(mode, "blackWhite")).toMatchObject({ fill: "#FFFFFF", line: "#000000" });
		expect(drawn(mode, "invGray")).toMatchObject({ fill: "#B3B3B3" });
		expect(drawn(mode, "hidden")).toMatchObject({ hidden: true });
	}
});

it("draws shadows and glows in grey, and none in black and white", async () => {
	const session = createSession();
	await session.run("file.new");
	await session.run("shape.draw", { shape: "Rectangle", x: 0, y: 0, toX: 90, toY: 90 });
	await session.run("shape.glow", { colour: "#FF0000", size: 5 });
	const glowIn = (mode: "greyscale" | "black-and-white") =>
		inColourMode(slideWith(), mode).objects[0]?.effects.glow;
	expect(glowIn("greyscale")?.colour.hex).toBe("#4C4C4C");
	expect(glowIn("black-and-white")).toBeNull();
});
