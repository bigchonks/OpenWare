// @vitest-environment node
// jsdom's TextEncoder makes bytes that are no Uint8Array of these tests.

import { createFakePlatform } from "@openware/tool-sdk/testing";
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { documentPackage, presentation } from "../../model/document.ts";
import { readPart, relatedPart } from "../../model/package.ts";
import { findChild, type XmlElement } from "../../model/xml.ts";

let tool: ReturnType<typeof createSession>;

const theme = (master = 1) => tool.state().presentation.masters[master - 1]?.theme;

/** The root element of the first master's theme part. */
function themeRoot(): XmlElement {
	const [pack, master] = [documentPackage(), presentation()?.masters[0]];
	if (pack === null || master === undefined) throw new Error("There is no slide master");
	return readPart(pack, relatedPart(pack, master.path, "theme") ?? "");
}

async function refuses(command: string, ...wrong: readonly Record<string, unknown>[]) {
	const before = documentPackage();
	for (const args of wrong) {
		await expect(tool.run(command, args), JSON.stringify(args)).rejects.toThrow();
		expect(documentPackage()).toBe(before);
	}
}

beforeEach(async () => {
	tool = createSession();
	await tool.run("file.new");
});

describe("design.colours", () => {
	it("gives the theme a scheme's colours alone, as one step", async () => {
		await tool.run("design.colours", { scheme: "Greyscale" });
		expect(theme()).toMatchObject({ name: "Openware", colourScheme: "Greyscale", effects: "Flat" });
		expect(theme()?.colours).toMatchObject({ dark2: "#212121", followedHyperlink: "#9E9E9E" });
		expect(tool.state().history.undo).toHaveLength(1);
		expect(tool.state().history.undo[0]).toBe("Colours");
		const before = documentPackage();
		await tool.run("design.colours", { scheme: "Greyscale" });
		expect(documentPackage()).toBe(before);
	});

	it("puts each colour in its own place in a variant with moved accents", async () => {
		await tool.run("design.variant", { variant: 4 });
		await tool.run("design.colours", { scheme: "Harbor" });
		expect(theme()?.colours.accent1).toBe("#1D4E89");
		expect(presentation()?.masters[0]?.theme.variant).toBe(2);
		await tool.run("design.variant", { variant: 3 });
		expect(theme()?.colours.accent1).toBe("#00A6A6");
	});

	it("changes the master selected in Slide Master view", async () => {
		await tool.run("slide.new");
		await tool.run("design.theme", { theme: "Ember", slides: "selected" });
		await tool.run("view.slide-master");
		await tool.run("master.select", { master: 1 });
		await tool.run("design.colours", { scheme: "Prism" });
		expect([theme(1)?.colourScheme, theme(2)?.colourScheme]).toEqual(["Prism", "Ember"]);
	});

	it("waits for another view than Outline View", async () => {
		await tool.run("view.outline");
		expect(tool.state().disabled).toEqual(
			expect.arrayContaining(["design.colours", "design.fonts", "design.effects"]),
		);
	});
});

it("changes the lines and effects of a theme, and keeps its fills", async () => {
	const fills = () => findChild(themeRoot(), "a:themeElements/a:fmtScheme/a:fillStyleLst");
	const before = fills();
	await tool.run("shape.draw", { shape: "Rectangle", x: 100, y: 100, width: 100, height: 60 });
	await tool.run("shape.style", { style: "Intense Effect - Accent 1" });
	const shape = () => presentation()?.slides[0]?.objects.at(-1);
	expect(shape()?.bevel).toBeNull();
	await tool.run("design.effects", { scheme: "Raised" });
	expect(shape()?.bevel).toMatchObject({ width: 6, height: 6 });
	await tool.run("design.effects", { scheme: "Glow" });
	expect(shape()?.bevel).toBeNull();
	expect(shape()?.effects.glow?.radius).toBe(5);
	expect(fills()).toEqual(before);
	const formats = findChild(themeRoot(), "a:themeElements/a:fmtScheme");
	expect(formats?.children.map((each) => (typeof each === "string" ? each : each.name))).toEqual([
		"a:fillStyleLst",
		"a:lnStyleLst",
		"a:effectStyleLst",
		"a:bgFillStyleLst",
	]);
});

describe("schemes of a person's own", () => {
	it("are listed in the order they were saved, and replaced by one of the same name", async () => {
		await tool.run("design.create-theme-colours", {
			name: " Navy ",
			colours: { accent1: "#000080" },
		});
		await tool.run("design.create-theme-colours");
		await tool.run("design.create-theme-colours", {
			name: "Navy",
			colours: { accent2: "#ff0000" },
		});
		expect(tool.state().customColourSchemes).toEqual(["Navy", "Custom 1"]);
		await tool.run("design.colours", { scheme: "Openware" });
		await tool.run("design.colours", { scheme: "Navy" });
		expect(theme()?.colours).toMatchObject({ accent1: "#000080", accent2: "#FF0000" });
	});

	it("stay when the change is undone, and go with the session", async () => {
		await tool.run("design.create-theme-fonts", { headingFont: "Lato", name: "Mono" });
		await tool.run("edit.undo");
		expect(theme()?.fonts).toEqual({ heading: "Inter", body: "Inter" });
		expect(tool.state().customFontSchemes).toEqual(["Mono"]);
		expect(createSession().state().customFontSchemes).toEqual([]);
	});

	it("come back with the Openware session", async () => {
		const { openware } = createFakePlatform({ capabilities: ["session.state", "storage.scratch"] });
		const session = await createSession(openware);
		await session.run("file.new");
		await session.run("design.create-theme-colours", { name: "Navy" });
		await session.run("design.create-theme-fonts", { name: "Mono", bodyFont: "Lato" });
		const again = await createSession(openware);
		expect(again.state().customColourSchemes).toEqual(["Navy"]);
		await again.run("design.fonts", { scheme: "Openware" });
		await again.run("design.fonts", { scheme: "Mono" });
		expect(again.state().presentation.masters[0]?.theme.fonts.body).toBe("Lato");
	});
});

it("answers bad arguments with a problem and changes nothing", async () => {
	const names = [{ name: " " }, { name: 3 }, { name: "x".repeat(256) }, { name: "a\nb" }];
	await refuses("design.colours", {}, { scheme: "Nowhere" }, { scheme: 3 });
	await refuses("design.fonts", {}, { scheme: "Greyscale" });
	await refuses("design.effects", {}, { scheme: "flat" }, { scheme: null });
	await refuses(
		"design.create-theme-colours",
		...names,
		{ name: "Greyscale" },
		{ colours: [] },
		{ colours: "#000000" },
		{ colours: { accent7: "#000000" } },
		{ colours: { accent1: "red" } },
	);
	await refuses(
		"design.create-theme-fonts",
		...names,
		{ name: "Harbor" },
		{ headingFont: "Nothing" },
		{ bodyFont: 1 },
	);
	expect(tool.state().customColourSchemes).toEqual([]);
	expect(tool.state().customFontSchemes).toEqual([]);
});
