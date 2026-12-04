import type { NativeLocator } from "@openware/e2e/native";
import {
	type App,
	choose,
	dragAcross,
	expect,
	expectSelection,
	importEach,
	type Picture,
	picture,
	pixel,
	setControl,
	setControls,
	test,
} from "./support.ts";

function timeline(app: App): NativeLocator {
	return app.getByRole("region", { name: /^Timeline, / });
}

const samePixels = (a: Picture, b: Picture): boolean =>
	a.data.length === b.data.length && a.data.every((value, i) => value === b.data[i]);

/** A picture once two in a row are the same. */
async function settledPicture(locator: NativeLocator): Promise<Picture> {
	let current: Picture | undefined;
	await expect
		.poll(async () => {
			const last = current;
			current = await picture(locator);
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
async function quarterNoteGrid(app: App): Promise<void> {
	await choose(app, "View", "Timeline", "Beats and Measures");
	await setControls(app.getByRole("toolbar", { name: "Snapping" }), {
		Snap: true,
		"Snap to": "1/4",
	});
}

test("audio.beats.grid", async ({ app }) => {
	await importEach(app, "gap.wav");
	const seconds = await settledPicture(timeline(app));
	await quarterNoteGrid(app);
	const beats = await settledPicture(timeline(app));
	await dragAcross(app, { track: "gap", from: 0.6, to: 2.4 });
	expect([beats.width, beats.height]).toEqual([seconds.width, seconds.height]);
	expect(changedShare(seconds, beats), "the share of the ruler relabelled").toBeGreaterThan(0.005);
	await expectSelection(app, 0.5, 2.5);
});

test("audio.beats.tempo", async ({ app }) => {
	await importEach(app, "gap.wav");
	await quarterNoteGrid(app);
	await setControl(app.getByRole("toolbar", { name: "Time Signature" }), "Tempo", 60);
	await dragAcross(app, { track: "gap", from: 0.6, to: 2.4 });
	await expectSelection(app, 1, 2);
});
