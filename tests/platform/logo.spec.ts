import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { expectPicture } from "./drawings.ts";

// Openware's logo is one drawing, docs/brand/logo.svg. The sites hold copies of it, and pictures for
// browser tabs, phones and the desktop app's window, which OPENWARE_DRAW_ICONS=1 makes again.

const file = (path: string) => new URL(`../../${path}`, import.meta.url);
const LOGO = file("docs/brand/logo.svg");

const PICTURES = [
	{ path: "apps/shell/public/favicon.png", side: 64 },
	{ path: "apps/subnet-site/public/favicon.png", side: 64 },
	{ path: "apps/desktop/assets/logo-128.rgba", side: 128 },
	{
		// A phone puts this on its home screen as a full square and rounds the corners itself.
		path: "apps/shell/public/apple-touch-icon.png",
		side: 180,
		ground: { color: "#0c0d12", clear: 0.08 },
	},
];

test.skip(({ browserName }) => browserName !== "chromium", "one engine draws the pictures");

for (const path of ["apps/shell/src/assets/logo.svg", "apps/subnet-site/src/logo.svg"])
	test(`${path} is the logo`, () => {
		expect(readFileSync(file(path), "utf8")).toBe(readFileSync(LOGO, "utf8"));
	});

for (const { path, ...picture } of PICTURES)
	test(`${path} shows the logo`, async ({ page }) => {
		await expectPicture(page, { from: LOGO, to: file(path), ...picture });
	});
