import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";

// Every project has an icon: a drawing for the sites, and a picture of it for the desktop programs,
// which have no web engine to draw it with. After a change to a drawing, OPENWARE_DRAW_ICONS=1 makes
// the pictures again (docs/guides/new-app.md).

const FOLDER = new URL("../../apps/shell/public/app-icons/", import.meta.url);
const SIDE = 256;
/** How far a channel may be off, on average, as another version of the engine draws it. */
const SLACK = 2;

const listed = readFileSync(new URL("../../product/projects.yaml", import.meta.url), "utf8");
const projects = [...listed.matchAll(/^ {2}- id: ([a-z0-9-]+)$/gm)].map(([, id]) => id as string);
const address = (type: string, data: Buffer) => `data:${type};base64,${data.toString("base64")}`;
const drawing = (id: string) => readFileSync(new URL(`${id}.svg`, FOLDER));

test.skip(({ browserName }) => browserName !== "chromium", "one engine draws the pictures");

/** The pixels of an image drawn as large as the pictures are, and the PNG file of them. */
async function drawn(page: Page, source: string) {
	return await page.evaluate(
		async ({ source, side }) => {
			const image = new Image(side, side);
			image.src = source;
			await image.decode();
			const canvas = document.createElement("canvas");
			canvas.width = side;
			canvas.height = side;
			const context = canvas.getContext("2d");
			context?.drawImage(image, 0, 0, side, side);
			const pixels = [...(context?.getImageData(0, 0, side, side).data ?? [])];
			return { pixels, file: canvas.toDataURL("image/png").replace(/^.*,/, "") };
		},
		{ source, side: SIDE },
	);
}

test("every project has a drawing and a picture, and nothing else has", () => {
	const wanted = projects.flatMap((id) => [`${id}.png`, `${id}.svg`]).sort();
	expect(projects.length).toBeGreaterThan(3);
	expect(readdirSync(FOLDER).sort()).toEqual(wanted);
});

for (const id of projects) {
	test(`the picture of ${id} is its drawing`, async ({ page }) => {
		const { pixels, file } = await drawn(page, address("image/svg+xml", drawing(id)));
		const picture = new URL(`${id}.png`, FOLDER);
		if (process.env.OPENWARE_DRAW_ICONS) writeFileSync(picture, Buffer.from(file, "base64"));
		const kept = await drawn(page, address("image/png", readFileSync(picture)));
		const off = pixels.reduce(
			(sum, value, at) => sum + Math.abs(value - (kept.pixels[at] ?? 0)),
			0,
		);
		expect(off / pixels.length).toBeLessThan(SLACK);
		expect(pixels[3], "the corner is clear").toBe(0);
	});
}
