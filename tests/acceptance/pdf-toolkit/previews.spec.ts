import { expect, test } from "@openware/e2e";
import type { Locator, Page } from "@playwright/test";
import { button, openPdf, pageTile, type Tool } from "./support.ts";

const BANDS = 5;
const PICTURE_WAIT = { timeout: 15_000 };

/** A tile's picture: its size, its PNG, and the share of dark pixels in each fifth of it, by row
 * and by column. A thin margin is left out, so a border around the picture does not count. */
interface Picture {
	width: number;
	height: number;
	png: Buffer;
	rows: number[];
	columns: number[];
	light: number;
}

interface Pixels {
	width: number;
	height: number;
	luminance: number[];
}

/** Runs in the browser: the luminance of each pixel of a PNG, row by row. */
async function decode(bytes: number[]): Promise<Pixels> {
	const bitmap = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: "image/png" }));
	const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
	const context = canvas.getContext("2d");
	if (context === null) throw new Error("No 2D context");
	context.drawImage(bitmap, 0, 0);
	const { data } = context.getImageData(0, 0, bitmap.width, bitmap.height);
	const luminance: number[] = [];
	for (let at = 0; at < data.length; at += 4) {
		const [red = 0, green = 0, blue = 0] = data.subarray(at, at + 3);
		luminance.push(0.2126 * red + 0.7152 * green + 0.0722 * blue);
	}
	return { width: bitmap.width, height: bitmap.height, luminance };
}

function count(bands: number[], position: number): void {
	const at = Math.floor(position);
	bands[at] = (bands[at] ?? 0) + 1;
}

/** The share of dark pixels in each fifth of the picture, by row and by column, and the share of
 * light ones, leaving out a thin margin. */
function ink({ width, height, luminance }: Pixels): Pick<Picture, "rows" | "columns" | "light"> {
	const insetX = Math.ceil(width * 0.06);
	const insetY = Math.ceil(height * 0.06);
	const innerWidth = width - 2 * insetX;
	const innerHeight = height - 2 * insetY;
	const rows = new Array<number>(BANDS).fill(0);
	const columns = new Array<number>(BANDS).fill(0);
	let light = 0;
	for (let y = insetY; y < height - insetY; y++) {
		for (let x = insetX; x < width - insetX; x++) {
			const value = luminance[y * width + x] ?? 255;
			if (value > 200) light++;
			if (value < 128) {
				count(rows, ((y - insetY) * BANDS) / innerHeight);
				count(columns, ((x - insetX) * BANDS) / innerWidth);
			}
		}
	}
	const cells = innerWidth * innerHeight;
	return {
		rows: rows.map((dark) => (dark * BANDS) / cells),
		columns: columns.map((dark) => (dark * BANDS) / cells),
		light: light / cells,
	};
}

async function picture(page: Page, tile: Locator): Promise<Picture> {
	const image = tile.locator("img, canvas").first();
	const box = await image.boundingBox();
	if (box === null) throw new Error("The tile shows no picture (an img or canvas element)");
	const png = await image.screenshot();
	const pixels = await page.evaluate(decode, [...png]);
	return { width: box.width, height: box.height, png, ...ink(pixels) };
}

/** Why `found` is not a white page with a line of text along `side`, or null when it is. */
function problem(found: Picture, side: "top" | "right"): string | null {
	const bands = side === "top" ? found.rows : found.columns;
	const near = side === "top" ? bands[0] : bands[BANDS - 1];
	const far = side === "top" ? bands.slice(2) : bands.slice(0, BANDS - 2);
	if (found.light < 0.85) return `the picture is not a white page (${found.light} of it is light)`;
	if (near === 0) return `the picture shows no text near the ${side}`;
	if (far.some((share) => share > 0.002)) return `the picture has marks far from the ${side}`;
	return null;
}

async function expectPage(page: Page, tile: Locator, side: "top" | "right"): Promise<Picture> {
	let found: Picture | undefined;
	await expect
		.poll(async () => {
			found = await picture(page, tile);
			return problem(found, side);
		}, PICTURE_WAIT)
		.toBeNull();
	if (found === undefined) throw new Error("No picture was read");
	return found;
}

function slider(tool: Tool): Locator {
	return tool.getByRole("slider", { name: "Thumbnail size", exact: true });
}

test("pdf.previews.pages", async ({ page }) => {
	const tool = await openPdf(page);
	const pictures: Picture[] = [];
	for (const number of [1, 2, 3]) {
		const found = await expectPage(page, pageTile(tool, `alpha.pdf page ${number}`), "top");
		expect(found.width, `page ${number}'s picture width`).toBeGreaterThanOrEqual(120);
		expect(found.height).toBeGreaterThan(found.width);
		pictures.push(found);
	}
	expect(pictures[0]?.png.equals(pictures[1]?.png ?? Buffer.alloc(0))).toBe(false);
});

test("pdf.previews.rotate", async ({ page }) => {
	const tool = await openPdf(page);
	const tile = pageTile(tool, "alpha.pdf page 1");
	await expectPage(page, tile, "top");
	await tile.click();
	await button(tool, "Rotate right").click();
	const turned = await expectPage(page, tile, "right");
	expect(turned.width).toBeGreaterThan(turned.height);
});

test("pdf.previews.size", async ({ page }) => {
	const tool = await openPdf(page);
	const tile = pageTile(tool, "alpha.pdf page 1");
	const before = await expectPage(page, tile, "top");
	await slider(tool).focus();
	await slider(tool).press("End");
	await expect
		.poll(async () => (await picture(page, tile)).width, PICTURE_WAIT)
		.toBeGreaterThan(before.width);
	await expectPage(page, tile, "top");
});
