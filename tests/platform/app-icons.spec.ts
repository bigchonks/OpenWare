import { readdirSync, readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { expectPicture } from "./drawings.ts";

// Every project has an icon: a drawing for the sites, and a picture of it for the desktop programs,
// which have no web engine to draw it with. After a change to a drawing, OPENWARE_DRAW_ICONS=1 makes
// the pictures again (docs/guides/new-app.md).

const FOLDER = new URL("../../apps/shell/public/app-icons/", import.meta.url);
const SIDE = 256;

const listed = readFileSync(new URL("../../product/projects.yaml", import.meta.url), "utf8");
const projects = [...listed.matchAll(/^ {2}- id: ([a-z0-9-]+)$/gm)].map(([, id]) => id as string);

test.skip(({ browserName }) => browserName !== "chromium", "one engine draws the pictures");

test("every project has a drawing and a picture, and nothing else has", () => {
	const wanted = projects.flatMap((id) => [`${id}.png`, `${id}.svg`]).sort();
	expect(projects.length).toBeGreaterThan(2);
	expect(readdirSync(FOLDER).sort()).toEqual(wanted);
});

for (const id of projects) {
	test(`the picture of ${id} is its drawing`, async ({ page }) => {
		const from = new URL(`${id}.svg`, FOLDER);
		const to = new URL(`${id}.png`, FOLDER);
		const pixels = await expectPicture(page, { from, to, side: SIDE });
		expect(pixels[3], "the corner is clear").toBe(0);
	});
}
