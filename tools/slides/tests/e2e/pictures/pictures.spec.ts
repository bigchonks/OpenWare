import { expect, fixtureFile, test } from "@openware/e2e";
import type { FileChooser, FrameLocator, Page } from "@playwright/test";

type Files = Parameters<FileChooser["setFiles"]>[0];
type Payload = { name: string; mimeType: string; buffer: Buffer };

const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const editor = (tool: FrameLocator) => tool.getByRole("region", { name: "Slide editor" });
const object = (tool: FrameLocator, name: string) =>
	editor(tool).getByRole("group", { name, exact: true });

/** Runs `ask`, which opens the file picker, and chooses files in it. */
async function choose(page: Page, ask: () => Promise<void>, files: Files): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await ask();
	await (await chooser).setFiles(files);
}

async function insert(page: Page, tool: FrameLocator, files: Files): Promise<void> {
	await choose(page, () => button(tool, "Insert Picture").click(), files);
}

/** Checks how many times wider than high an object shows. */
async function expectShape(tool: FrameLocator, name: string, shape: number): Promise<void> {
	await expect(object(tool, name)).toBeVisible();
	const bounds = await object(tool, name).boundingBox();
	expect((bounds?.width ?? 0) / (bounds?.height ?? 1)).toBeCloseTo(shape, 1);
}

/** The pixels of the image that a picture shows, once the browser has read it. */
function shownPixels(tool: FrameLocator, name: string): Promise<number[]> {
	return object(tool, name)
		.locator("image")
		.evaluate(async (element) => {
			const image = new Image();
			image.src = element.getAttribute("href") ?? "";
			await image.decode();
			return [image.naturalWidth, image.naturalHeight];
		});
}

/** A BMP picture of 4 x 2 pixels, 24 bits each. */
function bmp(): Payload {
	const buffer = Buffer.alloc(54 + 24, 0x80);
	buffer.fill(0, 0, 54);
	buffer.write("BM");
	buffer.writeUInt32LE(buffer.length, 2);
	buffer.writeUInt32LE(54, 10);
	buffer.writeUInt32LE(40, 14);
	buffer.writeInt32LE(4, 18);
	buffer.writeInt32LE(2, 22);
	buffer.writeUInt16LE(1, 26);
	buffer.writeUInt16LE(24, 28);
	return { name: "old.bmp", mimeType: "image/bmp", buffer };
}

/** A WebP picture of one pixel. */
const WEBP: Payload = {
	name: "dot.webp",
	mimeType: "image/webp",
	buffer: Buffer.from("UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==", "base64"),
};

/** A photo of 200 x 100 pixels that is to be shown turned a quarter, as phones store one held upright. */
async function turnedPhoto(page: Page): Promise<Payload> {
	const plain = await page.evaluate(() => {
		const canvas = document.createElement("canvas");
		canvas.width = 200;
		canvas.height = 100;
		canvas.getContext("2d")?.fillRect(0, 0, 100, 100);
		return canvas.toDataURL("image/jpeg").split(",")[1] ?? "";
	});
	const photo = Buffer.from(plain, "base64");
	const exif = Buffer.from(
		"ffe100224578696600004d4d002a00000008000101120003000000010006000000000000",
		"hex",
	);
	const buffer = Buffer.concat([photo.subarray(0, 2), exif, photo.subarray(2)]);
	return { name: "phone.jpg", mimeType: "image/jpeg", buffer };
}

test("inserts pictures, changes one and resets its size from the menus", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("slides");
	await expect(button(tool, "Picture")).toHaveCount(0);
	const ask = async () => {
		await button(tool, "Insert").click();
		await item(tool, "Pictures").click();
	};
	await choose(page, ask, [fixtureFile("slides", "photo.png"), fixtureFile("slides", "logo.svg")]);
	await expectShape(tool, "Picture 3", 4 / 3);
	await expectShape(tool, "Picture 4", 2);
	await button(tool, "Picture").click();
	await expect(item(tool, "Change Picture")).toBeDisabled();
	await page.keyboard.press("Escape");

	await object(tool, "Picture 3").click({ position: { x: 5, y: 5 } });
	const change = async () => {
		await button(tool, "Picture").click();
		await item(tool, "Change Picture").click();
	};
	await choose(page, change, fixtureFile("slides", "logo.svg"));
	await expectShape(tool, "Picture 3", 2);
	const before = await object(tool, "Picture 3").boundingBox();
	await button(tool, "Picture").click();
	await item(tool, "Reset Picture").click();
	await item(tool, "Reset Picture & Size").click();
	await expect
		.poll(async () => (await object(tool, "Picture 3").boundingBox())?.width)
		.toBeCloseTo((before?.width ?? 0) / 2, 0);
});

test("reads BMP and WebP pictures, and shows a phone's photo upright", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("slides");
	await insert(page, tool, [bmp(), WEBP]);
	await expect(object(tool, "Picture 3")).toBeVisible();
	expect(await shownPixels(tool, "Picture 3")).toEqual([4, 2]);
	expect(await shownPixels(tool, "Picture 4")).toEqual([1, 1]);
	await insert(page, tool, await turnedPhoto(page));
	await expectShape(tool, "Picture 5", 0.5);
	expect(await shownPixels(tool, "Picture 5")).toEqual([100, 200]);
});

test("names a file that is no picture, or a damaged one", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await insert(page, tool, fixtureFile("slides", "notes.txt"));
	await expect(tool.getByRole("alert")).toContainText("notes.txt");
	const buffer = bmp().buffer.subarray(0, 30);
	await insert(page, tool, { name: "torn.bmp", mimeType: "image/bmp", buffer });
	await expect(tool.getByRole("alert")).toContainText("torn.bmp");
	await expect(editor(tool).locator("image")).toHaveCount(0);
});

test("puts a picture in a placeholder with its icon, and opens the picture's menu", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("slides");
	await button(tool, "New Slide").click();
	const place = object(tool, "Content Placeholder 2");
	const icon = place.getByRole("button", { name: "Pictures", exact: true });
	await choose(page, () => icon.click(), fixtureFile("slides", "photo.png"));
	await expectShape(tool, "Picture 3", 4 / 3);
	await expect(place).toHaveCount(0);

	await page.keyboard.press("Escape");
	await object(tool, "Picture 3").click({ button: "right" });
	const menu = tool.getByRole("menu", { name: "Object", exact: true });
	await expect(menu.getByRole("menuitem")).toHaveText([
		/^Cut/,
		/^Copy/,
		/^Paste/,
		"Change Picture",
		"Crop",
		"Picture Border",
		"Group",
		"Bring to Front",
		"Send to Back",
		"Link",
		"Save as Picture",
		"Alt Text",
		"Size and Position",
		"Format Picture",
		"New Comment",
	]);
	await expect(menu).toBeInViewport({ ratio: 1 });
});
