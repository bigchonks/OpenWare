import { expect, test } from "@openware/e2e";
import type { Locator, Page } from "@playwright/test";
import {
	choose,
	dragAcross,
	expectSelection,
	openWith,
	type Picture,
	picture,
	pixel,
	setControl,
	setControls,
	type Tool,
} from "./support.ts";

function timeline(tool: Tool): Locator {
	return tool.getByRole("region", { name: /^Timeline, / });
}

const samePixels = (a: Picture, b: Picture): boolean =>
	a.data.length === b.data.length && a.data.every((value, i) => value === b.data[i]);

/** A picture once two in a row are the same. */
async function settledPicture(page: Page, locator: Locator): Promise<Picture> {
	let current: Picture | undefined;
	await expect
		.poll(async () => {
			const last = current;
			current = await picture(page, locator);
			return last !== undefined && samePixels(last, current);
		})
		.toBe(true);
	if (current === undefined) throw new Error("no picture was taken");
	return current;
}

/** The share of pixels whose colour differs between two pictures of the same size. */
function changedShare(before: Picture, after: Picture): number {
	let changed = 0;
	for (let y = 0; y < after.height; y++) {
		for (let x = 0; x < after.width; x++) {
			const [a, b] = [pixel(before, x, y), pixel(after, x, y)];
			if (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > 40) changed++;
		}
	}
	return changed / (after.width * after.height);
}

/** Switches the Timeline to Beats and Measures and snaps to quarter notes. */
async function quarterNoteGrid(tool: Tool): Promise<void> {
	await choose(tool, "View", "Timeline", "Beats and Measures");
	await setControls(tool.getByRole("toolbar", { name: "Snapping", exact: true }), {
		Snap: true,
		"Snap to": "1/4",
	});
}

test("audio.beats.grid", async ({ page }) => {
	const tool = await openWith(page, "gap.wav");
	const seconds = await settledPicture(page, timeline(tool));
	await quarterNoteGrid(tool);
	const beats = await settledPicture(page, timeline(tool));
	await dragAcross(page, tool, { track: "gap", from: 0.6, to: 2.4 });
	expect([beats.width, beats.height]).toEqual([seconds.width, seconds.height]);
	expect(changedShare(seconds, beats), "the share of the ruler relabelled").toBeGreaterThan(0.005);
	await expectSelection(tool, 0.5, 2.5);
});

test("audio.beats.tempo", async ({ page }) => {
	const tool = await openWith(page, "gap.wav");
	await quarterNoteGrid(tool);
	await setControl(tool.getByRole("toolbar", { name: "Time Signature", exact: true }), "Tempo", 60);
	await dragAcross(page, tool, { track: "gap", from: 0.6, to: 2.4 });
	await expectSelection(tool, 1, 2);
});
