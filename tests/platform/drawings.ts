import { readFileSync, writeFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";

/** How far a channel may be off, on average, as another version of the engine draws it. */
const SLACK = 2;

const address = (type: string, data: Buffer) => `data:${type};base64,${data.toString("base64")}`;

export interface Drawing {
	/** The SVG file. */
	from: URL;
	/** The picture of it: a PNG file, or bare pixels when its name ends in `.rgba`. */
	to: URL;
	side: number;
	/** How much of the side is left clear all around, on a ground of this colour. */
	ground?: { color: string; clear: number } | undefined;
}

/** The pixels of an image drawn as large as the picture is, and the PNG file of them. */
async function drawn(page: Page, source: string, { side, ground }: Omit<Drawing, "from" | "to">) {
	return await page.evaluate(
		async ({ source, side, ground }) => {
			const image = new Image(side, side);
			image.src = source;
			await image.decode();
			const canvas = document.createElement("canvas");
			canvas.width = side;
			canvas.height = side;
			const context = canvas.getContext("2d");
			if (!context) throw new Error("no canvas");
			const clear = Math.round(side * (ground?.clear ?? 0));
			if (ground) {
				context.fillStyle = ground.color;
				context.fillRect(0, 0, side, side);
			}
			context.drawImage(image, clear, clear, side - 2 * clear, side - 2 * clear);
			const pixels = [...context.getImageData(0, 0, side, side).data];
			return { pixels, file: canvas.toDataURL("image/png").replace(/^.*,/, "") };
		},
		{ source, side, ground },
	);
}

/**
 * Expects the picture to show its drawing, and returns its pixels. With OPENWARE_DRAW_ICONS=1 the
 * picture is made again first.
 */
export async function expectPicture(page: Page, { from, to, side, ground }: Drawing) {
	const svg = address("image/svg+xml", readFileSync(from));
	const { pixels, file } = await drawn(page, svg, { side, ground });
	const bare = to.pathname.endsWith(".rgba");
	if (process.env.OPENWARE_DRAW_ICONS)
		writeFileSync(to, bare ? Buffer.from(pixels) : Buffer.from(file, "base64"));
	const kept = bare
		? [...readFileSync(to)]
		: (await drawn(page, address("image/png", readFileSync(to)), { side })).pixels;
	expect(kept.length).toBe(pixels.length);
	const off = pixels.reduce((sum, value, at) => sum + Math.abs(value - (kept[at] ?? 0)), 0);
	expect(off / pixels.length).toBeLessThan(SLACK);
	return pixels;
}
