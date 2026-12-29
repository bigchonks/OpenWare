// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { selectedPictures } from "../../model/object-selection.ts";

let tool: ReturnType<typeof createSession>;

/** The start of a PNG file of 400 x 300 pixels, which gives its size: 300 x 225 pt. */
function photo() {
	const bytes = new Uint8Array(24);
	bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
	const view = new DataView(bytes.buffer);
	view.setUint32(16, 400);
	view.setUint32(20, 300);
	return { name: "photo.png", bytes };
}

const picture = () => tool.state().slides[0]?.objects.at(-1);
const crop = () => selectedPictures()[0]?.crop;
const isCropping = () => picture()?.picture?.cropping;
const settings = async () =>
	(await tool.run("dialog.settings", { command: "picture.crop-position" })) as Record<
		string,
		number
	>;

beforeEach(async () => {
	tool = createSession();
	await tool.run("file.new");
	await tool.run("insert.pictures", { files: [photo()] });
});

describe("picture.crop-mode", () => {
	it("turns on and off, and ends when something else is selected", async () => {
		await tool.run("picture.crop-mode");
		expect(isCropping()).toBe(true);
		await tool.run("picture.crop-mode");
		expect(isCropping()).toBe(false);
		await tool.run("picture.crop-mode", { on: true });
		await tool.run("select.none");
		await tool.run("object.select", { objects: [picture()?.name] });
		expect(isCropping()).toBe(false);
	});

	it("goes on when a crop is undone, and is no step itself", async () => {
		await tool.run("picture.crop-mode", { on: true });
		await tool.run("picture.crop", { left: 30 });
		expect(tool.state().history.undo[0]).toBe("Crop");
		await tool.run("edit.undo");
		expect(picture()?.width).toBeCloseTo(300);
		expect(isCropping()).toBe(true);
		expect(tool.state().history.undo[0]).toBe("Insert Picture");
	});
});

describe("picture.crop", () => {
	it("crops the opposite side of the image of a flipped picture", async () => {
		await tool.run("arrange.flip-horizontal");
		await tool.run("picture.crop", { left: 75 });
		expect(picture()).toMatchObject({ left: 405, width: 225 });
		expect(crop()).toEqual({ left: 0, top: 0, right: 0.25, bottom: 0 });
	});

	it("leaves the image of a turned picture where it is", async () => {
		await tool.run("arrange.rotate-right");
		await tool.run("picture.crop", { left: 100 });
		// Turned a quarter, its left edge is at the top, so its middle moves down.
		const { left = 0, top = 0, width = 0, height = 0 } = picture() ?? {};
		expect(left + width / 2).toBeCloseTo(480);
		expect(top + height / 2).toBeCloseTo(320);
	});

	it.each([{}, { left: 300 }, { right: Number.NaN }, { top: "1" }, { left: -1e300 }])(
		"takes no %j",
		async (args) => {
			await expect(tool.run("picture.crop", args)).rejects.toThrow();
			expect(picture()).toMatchObject({ width: 300, height: 225 });
			expect(tool.state().problem).not.toBeNull();
		},
	);
});

describe("picture.crop-to-shape", () => {
	it("takes no line, text box or unknown shape", async () => {
		for (const shape of ["Line", "Text Box", "Blob", 3, undefined]) {
			await expect(tool.run("picture.crop-to-shape", { shape })).rejects.toThrow();
		}
		expect(selectedPictures()[0]?.geometry.preset).toBe("rect");
	});
});

describe("picture.crop-position", () => {
	it("scales the image about its middle and moves it from the frame's middle", async () => {
		await tool.run("picture.crop-position", { pictureWidth: 600, offsetY: 20 });
		expect(picture()).toMatchObject({ left: 330, top: 157.5, width: 300, height: 225 });
		expect(crop()?.left).toBeCloseTo(0.25);
		expect(crop()?.right).toBeCloseTo(0.25);
		expect((await settings()).offsetY).toBeCloseTo(20, 1);
	});

	it("moves the picture with its frame", async () => {
		await tool.run("picture.crop", { left: 75 });
		await tool.run("picture.crop-position", { cropLeft: 10, cropTop: 20 });
		expect(picture()).toMatchObject({ left: 10, top: 20, width: 225 });
		expect(crop()?.left).toBeCloseTo(0.25);
	});

	it("puts a turned frame where it is asked to be", async () => {
		await tool.run("arrange.rotate-right");
		await tool.run("picture.crop-position", { cropWidth: 200, cropLeft: 50, cropTop: 60 });
		const { cropWidth, cropLeft, cropTop } = await settings();
		expect(cropWidth).toBeCloseTo(200);
		expect(cropLeft).toBeCloseTo(50);
		expect(cropTop).toBeCloseTo(60);
	});
});

it("waits for one picture alone to be selected", async () => {
	await tool.run("insert.pictures", { files: [photo(), photo()] });
	expect(tool.state().disabled).toContain("picture.crop");
	expect(tool.state().disabled).not.toContain("picture.crop-to-shape");
	await tool.run("select.none");
	expect(tool.state().disabled).toContain("picture.crop-to-shape");
});
