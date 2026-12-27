// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { documentPackage, slides } from "../../model/document.ts";
import { relationshipsOf } from "../../model/package.ts";
import { textureFile } from "../../model/textures.ts";
import { backgroundFill, setBackgroundColour } from "./state.ts";

const COMMAND = "design.background-fill";
const RED = "#FF0000";

let tool: ReturnType<typeof createSession>;

beforeEach(async () => {
	tool = createSession();
	await tool.run("file.new");
	await tool.run("slide.new");
	await tool.run("slide.new");
	await tool.run("slide.select-all");
});

const kinds = () => tool.state().slides.map(({ background }) => background.kind);
const hexes = () => tool.state().slides.map(({ background }) => background.colour?.hex);
const picture = () => ({ name: "paper.png", bytes: textureFile("Parchment") });
const settings = (typed = {}) => tool.run("dialog.settings", { command: COMMAND, settings: typed });

/** The paths of the pictures that the slides use. */
function pictures(): string[] {
	const pack = documentPackage();
	if (pack === null) return [];
	return slides().flatMap(({ path }) =>
		relationshipsOf(pack, path).flatMap(({ kind, target }) => (kind === "image" ? [target] : [])),
	);
}

describe("pictures", () => {
	it("shares one file among the slides, and lets it go with the last of them", async () => {
		await tool.run(COMMAND, { type: "picture", files: [picture()], transparency: 30 });
		expect(kinds()).toEqual(["picture", "picture", "picture"]);
		expect(pictures()).toHaveLength(3);
		expect(new Set(pictures()).size).toBe(1);
		const [path = ""] = pictures();
		await tool.run("design.reset-background");
		expect(kinds()).toEqual(["solid", "solid", "solid"]);
		expect(documentPackage()?.parts.has(path)).toBe(false);
	});

	it("changes how a picture lies without giving it again", async () => {
		await tool.run(COMMAND, { type: "texture", texture: "Papyrus" });
		expect(await settings()).toMatchObject({ type: "texture", tile: true, transparency: 0 });
		await tool.run(COMMAND, { type: "texture", tile: false, transparency: 40 });
		expect(backgroundFill.layoutShown()).toMatchObject({ tile: null, transparency: 40 });
		expect(await settings()).toMatchObject({ type: "picture", tile: false, transparency: 40 });
	});

	it("gives a slide the picture of its layout to change", async () => {
		await tool.run("slide.select", { slide: 2 });
		await tool.run("view.slide-master");
		await tool.run(COMMAND, { type: "picture", files: [picture()] });
		await tool.run("master.close");
		expect(kinds()).toEqual(["solid", "picture", "picture"]);
		await tool.run("slide.select", { slide: 2 });
		await tool.run(COMMAND, { type: "picture", transparency: 50 });
		expect(backgroundFill.layoutShown()?.transparency).toBe(50);
		await tool.run("slide.select", { slide: 3 });
		expect(backgroundFill.layoutShown()?.transparency).toBe(0);
	});
});

describe("Slide Master view", () => {
	it("fills the selected master, and resets layouts alone", async () => {
		await tool.run("view.slide-master");
		await tool.run("master.select", { master: 1 });
		await tool.run(COMMAND, { type: "solid", colour: RED });
		expect(tool.state().disabled).toContain("design.reset-background");
		await tool.run("master.select", { layout: "Title Slide" });
		await tool.run(COMMAND, { type: "solid", colour: "Accent 1" });
		expect(hexes()).toEqual(["#2563EB", RED, RED]);
		await tool.run("design.reset-background");
		expect(hexes()).toEqual([RED, RED, RED]);
	});
});

describe("settings", () => {
	it("keeps what is left out", async () => {
		await tool.run(COMMAND, { type: "solid", colour: RED, transparency: 20 });
		await tool.run(COMMAND, { colour: "#00FF00" });
		expect(backgroundFill.fill()?.colour).toMatchObject({ hex: "#00FF00", transparency: 20 });
		await tool.run(COMMAND, { type: "gradient", gradient: { kind: "linear", angle: 30 } });
		const stops = backgroundFill.currentGradient()?.stops;
		await tool.run(COMMAND, { gradient: { kind: "radial" } });
		expect(backgroundFill.currentGradient()).toMatchObject({ type: "radial", angle: null, stops });
		await tool.run(COMMAND, { type: "pattern", pattern: "Plaid", background: RED });
		await tool.run(COMMAND, { foreground: "Accent 2" });
		expect(await settings()).toMatchObject({
			type: "pattern",
			pattern: "Plaid",
			foreground: "Accent 2",
			background: "Red",
		});
	});

	it("is one step to undo for every slide", async () => {
		setBackgroundColour(tool, { colour: RED });
		expect(hexes()).toEqual([RED, RED, RED]);
		await tool.run("edit.undo");
		expect(hexes()).toEqual(["#FFFFFF", "#FFFFFF", "#FFFFFF"]);
	});

	it.each([
		{ type: "none" },
		{ type: 7 },
		{ type: "solid", colour: "Mud" },
		{ type: "solid", transparency: 101 },
		{ type: "gradient", gradient: "all" },
		{ type: "gradient", gradient: null },
		{ type: "gradient", gradient: { stops: [] } },
		{ type: "gradient", gradient: { angle: 1e9 } },
		{ type: "picture" },
		{ type: "picture", files: [{ name: "a.png", bytes: new Uint8Array(3) }] },
		{ type: "texture" },
		{ type: "texture", texture: "Mud" },
		{ type: "pattern", pattern: "Mud" },
	])("takes no %o", async (args) => {
		const before = documentPackage();
		await expect(tool.run(COMMAND, args)).rejects.toThrow();
		expect(tool.state().problem).not.toBeNull();
		expect(documentPackage()).toBe(before);
	});
});
