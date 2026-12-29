// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { selectedPictures } from "../../model/object-selection.ts";
import { readPackage, readPart, withPart, writePackage } from "../../model/package.ts";
import { addPicture } from "../../model/picture-file.ts";
import { pngFile } from "../../model/png-file.ts";
import {
	childElements,
	elementsNamed,
	findChild,
	replaceElement,
	withAttribute,
} from "../../model/xml.ts";
import { adjustmentPreview, adjustmentsShown, recolourShown } from "./state.ts";

let tool: ReturnType<typeof createSession>;

/** A picture of 4 x 2 pixels, red on its left half and blue on its right: 3 x 1.5 pt. */
function photo(name = "photo.png") {
	const row = [255, 0, 0, 255, 255, 0, 0, 255, 0, 0, 255, 255, 0, 0, 255, 255];
	const pixels = Uint8Array.from([...row, ...row]);
	return {
		name,
		bytes: pngFile({ width: 4, height: 2, colours: "red-green-blue-alpha", pixels }),
	};
}

const objects = () => tool.state().slides[0]?.objects ?? [];
const picture = () => objects().at(-1)?.picture;
const blip = () => findChild(selectedPictures()[0]?.source, "p:blipFill/a:blip");
const changes = () => childElements(blip()).map(({ name }) => name);

beforeEach(async () => {
	tool = createSession();
	await tool.run("file.new");
	await tool.run("insert.pictures", { files: [photo()] });
});

describe("the settings of a picture", () => {
	it("stay in the file, and change nothing else", async () => {
		await tool.run("picture.corrections", { sharpness: -12.5, contrast: 30 });
		await tool.run("picture.colour", { temperature: 8800 });
		await tool.run("picture.transparency", { transparency: 40 });
		const before = picture();
		await tool.open([await tool.save()]);
		expect(picture()).toEqual(before);
		expect(before).toMatchObject({
			sharpness: -12.5,
			brightness: 0,
			contrast: 30,
			saturation: 100,
			temperature: 8800,
			transparency: 40,
		});
	});

	it("change in every selected picture as one step, and show those of the one selected first", async () => {
		await tool.run("picture.corrections", { brightness: 20 });
		await tool.run("insert.pictures", { files: [photo("other.png")] });
		const [first = "", second = ""] = objects()
			.slice(-2)
			.map(({ name }) => name);
		await tool.run("object.select", { objects: [second, first] });
		expect(adjustmentsShown()?.brightness).toBe(0);
		await tool.run("picture.corrections", { contrast: 40 });
		expect(objects().slice(-2)).toMatchObject([
			{ picture: { brightness: 20, contrast: 40 } },
			{ picture: { brightness: 0, contrast: 40 } },
		]);
		await tool.run("edit.undo");
		expect(objects().slice(-2)).toMatchObject([
			{ picture: { contrast: 0 } },
			{ picture: { contrast: 0 } },
		]);
	});

	it("leave no trace once they are as for a new picture", async () => {
		await tool.run("picture.corrections", { brightness: 20 });
		await tool.run("picture.corrections", { brightness: 0 });
		expect(changes()).toEqual([]);
	});

	it("stay when the picture is changed for another", async () => {
		await tool.run("picture.colour", { saturation: 200 });
		await tool.run("picture.recolour", { recolour: "Sepia" });
		await tool.run("picture.change", { files: [photo("other.png")] });
		expect(picture()?.saturation).toBe(200);
		expect(recolourShown()).toBe("Sepia");
		const layer = findChild(blip(), "a:extLst/a:ext/a14:imgProps/a14:imgLayer");
		expect(layer?.attributes["r:embed"]).toBe(blip()?.attributes["r:embed"]);
	});

	it("show on a preview, which changes nothing", () => {
		expect(adjustmentPreview({ brightness: 20 })?.imageAdjustments.brightness).toBe(20);
		expect(picture()?.brightness).toBe(0);
	});
});

describe("picture.recolour", () => {
	it("shows the recolour of the gallery that a picture has", async () => {
		expect(recolourShown()).toBe("No Recolour");
		for (const recolour of ["Black and White: 25%", "Accent 2 Dark", "Background 2 Light"]) {
			await tool.run("picture.recolour", { recolour });
			expect(recolourShown()).toBe(recolour);
			expect(changes()).toHaveLength(1);
		}
		await tool.run("picture.recolour", { recolour: "No Recolour" });
		expect(changes()).toEqual([]);
	});

	it("takes the shades of any colour", async () => {
		await tool.run("picture.recolour", { recolour: "More Variations", colour: "#16A34A" });
		expect(changes()).toEqual(["a:duotone"]);
		expect(recolourShown()).toBeUndefined();
	});
});

describe("picture.set-transparent-colour", () => {
	it("finds the pixel of a flipped and cropped picture", async () => {
		await tool.run("arrange.flip-horizontal");
		const { left = 0, top = 0 } = objects().at(-1) ?? {};
		await tool.run("picture.set-transparent-colour", { x: left + 0.5, y: top + 0.5 });
		expect(selectedPictures()[0]?.imageAdjustments.clearColour).toBe("#0000FF");
	});

	it("comes before a recolour, and replaces the last colour", async () => {
		const { left = 0, top = 0 } = objects().at(-1) ?? {};
		await tool.run("picture.recolour", { recolour: "Greyscale" });
		await tool.run("picture.set-transparent-colour", { x: left + 0.5, y: top + 0.5 });
		await tool.run("picture.set-transparent-colour", { x: left + 2.5, y: top + 0.5 });
		expect(changes()).toEqual(["a:clrChange", "a:grayscl"]);
		expect(selectedPictures()[0]?.imageAdjustments.clearColour).toBe("#0000FF");
	});
});

describe("picture.format-pane", () => {
	const pane = () => [tool.state().taskPane, tool.state().taskPaneTab];

	it("opens at the Picture tab or another, and closes", async () => {
		await tool.run("picture.format-pane");
		expect(pane()).toEqual(["Format Picture", "Picture"]);
		await tool.run("picture.format-pane");
		expect(pane()).toEqual([null, null]);
		await tool.run("picture.format-pane", { on: true, tab: "Size & Properties" });
		expect(pane()).toEqual(["Format Picture", "Size & Properties"]);
		await tool.run("picture.format-pane", { on: false });
		expect(pane()).toEqual([null, null]);
	});
});

describe("bad input", () => {
	it.each([
		["picture.corrections", {}],
		["picture.corrections", { brightness: 150 }],
		["picture.corrections", { sharpness: Number.NaN, contrast: 10 }],
		["picture.colour", { saturation: 401 }],
		["picture.colour", { temperature: "4700" }],
		["picture.recolour", { recolour: "Purple" }],
		["picture.recolour", { recolour: "More Variations" }],
		["picture.set-transparent-colour", { x: 1, y: 1 }],
		["picture.set-transparent-colour", { x: 1e300, y: null }],
		["picture.transparency", { transparency: -1 }],
		["picture.format-pane", { tab: "Text" }],
	])("is a problem for %s with %j", async (command, args) => {
		await expect(tool.run(command, args)).rejects.toThrow();
		expect(tool.state().problem).not.toBeNull();
		expect(changes()).toEqual([]);
		expect(tool.state().taskPane).toBeNull();
	});
});

/** The presentation as PowerPoint writes it: the picture shows an image that has its corrections, with the original beside it. */
async function correctedFile() {
	const { name, bytes } = await tool.save();
	const pack = readPackage(bytes);
	const path = "ppt/slides/slide1.xml";
	const type = { extension: ".png", mediaType: "image/png" };
	const added = addPicture(pack, path, { file: photo("corrected.png"), type });
	const root = readPart(added.pack, path);
	const [shown] = elementsNamed(root, "a:blip");
	if (shown === undefined) throw new Error("The slide has no picture");
	const changed = replaceElement(root, shown, withAttribute(shown, "r:embed", added.id));
	return { name, bytes: writePackage(withPart(added.pack, path, changed)) };
}

describe("a picture whose image shows its corrections already", () => {
	const isCorrected = () => selectedPictures()[0]?.imageAdjustments.isCorrected;

	beforeEach(async () => {
		await tool.run("picture.corrections", { brightness: 20 });
		await tool.open([await correctedFile()]);
		await tool.run("object.select", { objects: [objects().at(-1)?.name] });
	});

	it("is drawn as it is, though the pane tells of them", () => {
		expect(isCorrected()).toBe(true);
		expect(picture()?.brightness).toBe(20);
	});

	it("goes back to its original image once they change, or it is reset", async () => {
		const corrected = blip()?.attributes["r:embed"];
		await tool.run("picture.corrections", { brightness: 40 });
		expect(isCorrected()).toBe(false);
		expect(blip()?.attributes["r:embed"]).not.toBe(corrected);
		await tool.run("edit.undo");
		await tool.run("picture.reset");
		expect(blip()?.attributes["r:embed"]).not.toBe(corrected);
		expect(picture()?.brightness).toBe(0);
	});
});
