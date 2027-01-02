// @vitest-environment node
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { currentSlide } from "../../model/document.ts";
import { writeXml } from "../../model/xml.ts";

let tool: ReturnType<typeof createSession>;

beforeEach(async () => {
	tool = createSession();
	await tool.run("file.new");
});

const THEME = "ppt/theme/theme1.xml";

const drawn = () => tool.state().slides[0]?.objects.at(-1);

/** The element of the object drawn last. */
function drawnXml(): string {
	const source = currentSlide()?.objects.at(-1)?.source;
	return source === undefined ? "" : strFromU8(writeXml(source));
}

async function draw(shape: string, y = 100): Promise<void> {
	await tool.run("shape.draw", { shape, x: 100, y, toX: 300, toY: y + 60 });
}

async function savedFile() {
	const { name, bytes } = await tool.save();
	const files = unzipSync(bytes);
	const path = Object.keys(files).find((each) => /^ppt\/theme\/theme\d+\.xml$/.test(each)) ?? THEME;
	return { name, files, path, theme: strFromU8(files[path] ?? new Uint8Array()) };
}

describe("shape.set-default", () => {
	it("gives new shapes the fill, outline, effects and text of the selected one", async () => {
		await draw("Oval");
		await tool.run("shape.fill", { colour: "Accent 3" });
		await tool.run("shape.line", { width: 6 });
		await tool.run("text.edit", { object: drawn()?.name });
		await tool.run("text.type", { text: "Big" });
		await tool.run("select.none");
		await tool.run("text.font-size", { size: 40 });
		await tool.run("paragraph.align-right");
		await tool.run("shape.set-default");
		expect(tool.state().history.undo[0]).toBe("Set as Default Shape");
		await tool.open([await tool.save()]);
		await draw("Rectangle", 300);
		expect(drawn()).toMatchObject({
			fill: { colour: { theme: "Accent 3" } },
			line: { width: 6 },
			text: { paragraphs: [{ end: { size: 40 } }] },
		});
		expect(drawnXml()).toContain('<a:pPr algn="r"/>');
		expect(drawnXml()).toContain('prst="rect"');
	});

	it("is taken back by Undo", async () => {
		await draw("Oval");
		const before = drawn()?.fill;
		await tool.run("shape.fill", { colour: "Accent 3" });
		await tool.run("shape.set-default");
		await tool.run("edit.undo");
		await draw("Rectangle", 300);
		expect(drawn()?.fill).toEqual(before);
	});

	it("keeps the other defaults, and replaces the one before", async () => {
		await draw("Line");
		await tool.run("shape.line", { width: 3 });
		await tool.run("shape.set-default");
		for (const colour of ["Accent 3", "Accent 4"]) {
			await draw("Oval");
			await tool.run("shape.fill", { colour });
			await tool.run("shape.set-default");
		}
		const { theme } = await savedFile();
		expect(theme.match(/<a:(spDef|lnDef)>/g)).toEqual(["<a:spDef>", "<a:lnDef>"]);
		expect(theme).toContain('val="accent4"');
		expect(theme).not.toContain('<a:spDef><a:spPr><a:solidFill><a:schemeClr val="accent3"');
	});

	it("keeps the arrows a line is chosen with", async () => {
		await draw("Line");
		await tool.run("shape.line", { width: 3 });
		await tool.run("shape.set-default");
		await draw("Line Arrow", 300);
		expect(drawnXml()).toMatch(/<a:ln w="38100"><a:tailEnd type="triangle"\/><\/a:ln>/);
	});

	it("gives open shapes the outline alone, and none that hides them", async () => {
		await draw("Oval");
		await tool.run("shape.fill", { colour: "Accent 3" });
		await tool.run("shape.line", { width: 6 });
		await tool.run("shape.set-default");
		await draw("Left Bracket", 300);
		expect(drawn()).toMatchObject({ fill: { kind: "none" }, line: { width: 6 } });
		await tool.run("object.select", { objects: ["Oval 3"] });
		await tool.run("shape.no-outline");
		await tool.run("shape.set-default");
		await tool.run("shape.draw-path", {
			shape: "Curve",
			points: [
				[10, 10],
				[50, 90],
				[90, 10],
			],
		});
		expect(drawn()).toMatchObject({ fill: { kind: "none" }, line: { kind: "solid" } });
		await draw("Rectangle", 300);
		expect(drawn()?.line.kind).toBe("none");
	});

	it("takes from a placeholder what its layout gives it", async () => {
		await tool.run("object.select", { objects: ["Title 1"] });
		await tool.run("shape.set-default");
		await draw("Rectangle", 300);
		const title = tool.state().slides[0]?.objects[0];
		expect(drawn()).toMatchObject({ fill: { kind: "none" }, line: { kind: "none" } });
		expect(drawn()?.text?.paragraphs[0]?.end).toEqual(title?.text?.paragraphs[0]?.end);
	});

	it("keeps the picture that fills the default", async () => {
		await draw("Oval");
		await tool.run("shape.fill-texture", { texture: "Canvas" });
		await tool.run("shape.set-default");
		await tool.run("edit.delete");
		await tool.open([await tool.save()]);
		await draw("Rectangle", 300);
		expect(drawn()?.fill.kind).toBe("picture");
		const { files } = await savedFile();
		expect(Object.keys(files).filter((path) => path.startsWith("ppt/media/"))).toHaveLength(1);
	});

	it("waits for one shape or line to be selected", async () => {
		const isOff = (command: string) => tool.state().disabled.includes(command);
		await draw("Oval");
		await draw("Oval", 300);
		expect(isOff("shape.set-default")).toBe(false);
		expect(isOff("shape.set-default-text-box")).toBe(true);
		await tool.run("object.select", { objects: ["Oval 3", "Oval 4"] });
		expect(isOff("shape.set-default")).toBe(true);
		await tool.run("select.none");
		expect(isOff("shape.set-default")).toBe(true);
	});
});

describe("shape.set-default-text-box", () => {
	it("formats drawn and pasted text boxes, which wrap as they are drawn", async () => {
		await tool.run("shape.draw", { shape: "Text Box", x: 100, y: 100 });
		await tool.run("text.type", { text: "A" });
		await tool.run("select.none");
		await tool.run("shape.fill", { colour: "Accent 3" });
		await tool.run("text.bold");
		expect(tool.state().disabled).toContain("shape.set-default");
		await tool.run("shape.set-default-text-box");
		await draw("Text Box", 300);
		await tool.run("text.type", { text: "B" });
		expect(drawn()).toMatchObject({
			width: 200,
			fill: { colour: { theme: "Accent 3" } },
			text: { paragraphs: [{ runs: [{ text: "B", bold: true }] }] },
		});
		expect(drawnXml()).toContain('wrap="square"');
		await tool.run("select.none");
		await tool.run("edit.paste", { text: "Pasted" });
		expect(drawn()).toMatchObject({
			fill: { colour: { theme: "Accent 3" } },
			text: { paragraphs: [{ runs: [{ text: "Pasted", bold: true }] }] },
		});
		await draw("Rectangle", 300);
		expect(drawn()?.fill.colour?.theme).toBe("Accent 1");
	});
});

describe("a theme's own defaults", () => {
	it("are followed as far as they go", async () => {
		const { name, files, path, theme } = await savedFile();
		const level = '<a:defPPr algn="r"><a:defRPr sz="3200" b="1"/></a:defPPr>';
		const shape = `<a:spDef><a:spPr/><a:bodyPr/><a:lstStyle>${level}</a:lstStyle></a:spDef>`;
		files[path] = strToU8(
			theme.replace("<a:objectDefaults/>", `<a:objectDefaults>${shape}</a:objectDefaults>`),
		);
		await tool.open([{ name, bytes: zipSync(files) }]);
		await draw("Rectangle");
		expect(drawn()).toMatchObject({
			fill: { colour: { theme: "Accent 1" } },
			text: { paragraphs: [{ end: { size: 32, bold: true } }] },
		});
		expect(drawnXml()).toContain('anchor="ctr"');
	});
});
