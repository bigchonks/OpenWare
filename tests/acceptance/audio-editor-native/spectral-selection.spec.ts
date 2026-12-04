import type { NativeLocator } from "@openware/e2e/native";
import {
	type App,
	button,
	choose,
	chooseFromTrackMenu,
	dialog,
	expect,
	expectNear,
	importEach,
	type Picture,
	picture,
	pixel,
	press,
	selectAll,
	setControl,
	setControls,
	settle,
	TOLERANCE,
	test,
	track,
} from "./support.ts";

const LOW = "Low frequency";
const HIGH = "High frequency";
// The typed criterion's settings: the Linear scale from 0 to 8,000 Hz.
const MAX_HZ = 8000;
const ROW_TOLERANCE = 0.02;

/** Where a frequency sits on that spectrogram, as a share of its height from the bottom. */
const heightOf = (hz: number): number => hz / MAX_HZ;

function spectrogram(app: App): NativeLocator {
	return track(app, "chord").getByRole("region", { name: "Spectrogram" });
}

function frequencyField(app: App, name: string): NativeLocator {
	return app.getByRole("textbox", { name });
}

async function typeFrequency(app: App, name: string, hz: number): Promise<void> {
	await frequencyField(app, name).fill(String(hz));
	await settle();
}

/** A frequency field's value in Hz, read from text such as 5000, 5,000 Hz or 5 kHz. */
async function readHz(app: App, name: string): Promise<number> {
	const text = await frequencyField(app, name).text();
	const value = Number.parseFloat(text.replace(/[\s,](?=\d)/g, ""));
	return /kHz/i.test(text) ? value * 1000 : value;
}

/** Imports chord.wav in Spectrogram view with all of it selected. */
async function chordInSpectrogram(app: App): Promise<void> {
	await importEach(app, "chord.wav");
	await chooseFromTrackMenu(app, "chord", ["Spectrogram"]);
	await selectAll(app);
}

/** Sets the chord track's spectrogram to the Linear scale from 0 to 8,000 Hz. */
async function linearScale(app: App): Promise<void> {
	await chooseFromTrackMenu(app, "chord", ["Spectrogram Settings"]);
	const settings = dialog(app, "Spectrogram Settings");
	await settings.waitFor("visible");
	await setControls(settings, {
		Scale: "Linear",
		"Min Frequency (Hz)": 0,
		"Max Frequency (Hz)": MAX_HZ,
	});
	await button(settings, "OK").click();
	await settings.waitFor("detached");
}

async function selectBand(app: App, low: number, high: number): Promise<void> {
	await choose(app, "View", "Toolbars", "Spectral Selection Toolbar");
	await typeFrequency(app, LOW, low);
	await typeFrequency(app, HIGH, high);
}

const distance = (a: number[], b: number[]): number =>
	Math.hypot(...a.map((value, i) => value - (b[i] ?? 0)));

const samePixels = (a: Picture, b: Picture): boolean =>
	a.data.length === b.data.length && a.data.every((value, i) => value === b.data[i]);

/** A picture once two in a row are the same and it is not one plain colour. */
async function settledPicture(locator: NativeLocator): Promise<Picture> {
	let current: Picture | undefined;
	await expect
		.poll(async () => {
			const last = current;
			current = await picture(locator);
			const { data } = current;
			const plain = data.every((value, i) => value === data[i % 4]);
			return !plain && last !== undefined && samePixels(last, current);
		})
		.toBe(true);
	if (current === undefined) throw new Error("no picture was taken");
	return current;
}

/** The rows, as shares of the height from the bottom, where a fifth or more of the pixels changed. */
function changedRows(before: Picture, after: Picture): number[] {
	const rows: number[] = [];
	for (let y = 0; y < after.height; y++) {
		let changed = 0;
		for (let x = 0; x < after.width; x++) {
			if (distance(pixel(before, x, y), pixel(after, x, y)) > 30) changed++;
		}
		if (changed >= after.width / 5) rows.push((after.height - 1 - y) / after.height);
	}
	return rows;
}

test("audio.spectral-selection.typed", async ({ app }) => {
	await chordInSpectrogram(app);
	await linearScale(app);
	await selectBand(app, 1000, 4000);
	const banded = await settledPicture(spectrogram(app));
	await choose(app, "Select", "None");
	const plain = await settledPicture(spectrogram(app));
	expect([banded.width, banded.height]).toEqual([plain.width, plain.height]);
	const rows = changedRows(plain, banded);
	expect(rows.length, "rows that show the selection band").toBeGreaterThan(0);
	expectNear(Math.min(...rows), heightOf(1000), ROW_TOLERANCE, "the band's lowest row");
	expectNear(Math.max(...rows), heightOf(4000), ROW_TOLERANCE, "the band's highest row");
});

test("audio.spectral-selection.toggle", async ({ app }) => {
	await chordInSpectrogram(app);
	await selectBand(app, 50, 200);
	await press(app, "q");
	await expect.poll(() => frequencyField(app, LOW).text()).toBe("");
	await expect.poll(() => frequencyField(app, HIGH).text()).toBe("");
	await press(app, "q");
	await expect.poll(() => readHz(app, LOW)).toBeCloseTo(50, 0);
	await expect.poll(() => readHz(app, HIGH)).toBeCloseTo(200, 0);
});

test("audio.spectral-selection.peak", async ({ app }) => {
	await chordInSpectrogram(app);
	await selectBand(app, 50, 200);
	const toolbar = app.getByRole("toolbar", { name: "Spectral Selection" });
	await setControl(toolbar, "Spectral selection mode", "Center frequency and Width");
	await choose(app, "Select", "Spectral", "Next Higher Peak Frequency");
	await expect
		.poll(async () => Math.abs((await readHz(app, "Center frequency")) - 5000), {
			message: "distance of the center frequency from 5000 Hz",
		})
		.toBeLessThanOrEqual(5000 * TOLERANCE.aboutFrequency);
});
