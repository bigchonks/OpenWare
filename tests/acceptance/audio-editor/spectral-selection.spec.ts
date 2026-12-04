import { expect, test } from "@openware/e2e";
import type { Locator, Page } from "@playwright/test";
import {
	button,
	choose,
	chooseFromTrackMenu,
	dialog,
	expectNear,
	openWith,
	type Picture,
	picture,
	pixel,
	press,
	selectAll,
	setControl,
	setControls,
	TOLERANCE,
	type Tool,
	track,
} from "./support.ts";

const LOW = "Low frequency";
const HIGH = "High frequency";
// The typed criterion's settings: the Linear scale from 0 to 8,000 Hz.
const MAX_HZ = 8000;
const ROW_TOLERANCE = 0.02;

/** Where a frequency sits on that spectrogram, as a share of its height from the bottom. */
const heightOf = (hz: number): number => hz / MAX_HZ;

function spectrogram(tool: Tool): Locator {
	return track(tool, "chord").getByRole("region", { name: "Spectrogram", exact: true });
}

function frequencyField(tool: Tool, name: string): Locator {
	return tool.getByRole("textbox", { name, exact: true });
}

async function typeFrequency(tool: Tool, name: string, hz: number): Promise<void> {
	const box = frequencyField(tool, name);
	await box.fill(String(hz));
	await box.press("Enter");
}

/** A frequency field's value in Hz, read from text such as 5000, 5,000 Hz or 5 kHz. */
async function readHz(tool: Tool, name: string): Promise<number> {
	const text = await frequencyField(tool, name).inputValue();
	const value = Number.parseFloat(text.replace(/[\s,](?=\d)/g, ""));
	return /kHz/i.test(text) ? value * 1000 : value;
}

/** Imports chord.wav in Spectrogram view with all of it selected. */
async function chordInSpectrogram(page: Page): Promise<Tool> {
	const tool = await openWith(page, "chord.wav");
	await chooseFromTrackMenu(tool, "chord", ["Spectrogram"]);
	await selectAll(tool);
	return tool;
}

/** Sets the chord track's spectrogram to the Linear scale from 0 to 8,000 Hz. */
async function linearScale(tool: Tool): Promise<void> {
	await chooseFromTrackMenu(tool, "chord", ["Spectrogram Settings"]);
	const settings = dialog(tool, "Spectrogram Settings");
	await setControls(settings, {
		Scale: "Linear",
		"Min Frequency (Hz)": 0,
		"Max Frequency (Hz)": MAX_HZ,
	});
	await button(settings, "OK").click();
	await expect(settings).toBeHidden();
}

async function selectBand(tool: Tool, low: number, high: number): Promise<void> {
	await choose(tool, "View", "Toolbars", "Spectral Selection Toolbar");
	await typeFrequency(tool, LOW, low);
	await typeFrequency(tool, HIGH, high);
}

const distance = (a: number[], b: number[]): number =>
	Math.hypot(...a.map((value, i) => value - (b[i] ?? 0)));

const samePixels = (a: Picture, b: Picture): boolean =>
	a.data.length === b.data.length && a.data.every((value, i) => value === b.data[i]);

/** A picture once two in a row are the same and it is not one plain colour. */
async function settledPicture(page: Page, locator: Locator): Promise<Picture> {
	let current: Picture | undefined;
	await expect
		.poll(async () => {
			const last = current;
			current = await picture(page, locator);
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

test("audio.spectral-selection.typed", async ({ page }) => {
	const tool = await chordInSpectrogram(page);
	await linearScale(tool);
	await selectBand(tool, 1000, 4000);
	const banded = await settledPicture(page, spectrogram(tool));
	await choose(tool, "Select", "None");
	const plain = await settledPicture(page, spectrogram(tool));
	expect([banded.width, banded.height]).toEqual([plain.width, plain.height]);
	const rows = changedRows(plain, banded);
	expect(rows.length, "rows that show the selection band").toBeGreaterThan(0);
	expectNear(Math.min(...rows), heightOf(1000), ROW_TOLERANCE, "the band's lowest row");
	expectNear(Math.max(...rows), heightOf(4000), ROW_TOLERANCE, "the band's highest row");
});

test("audio.spectral-selection.toggle", async ({ page }) => {
	const tool = await chordInSpectrogram(page);
	await selectBand(tool, 50, 200);
	await press(page, tool, "q");
	await expect(frequencyField(tool, LOW)).toHaveValue("");
	await expect(frequencyField(tool, HIGH)).toHaveValue("");
	await press(page, tool, "q");
	await expect.poll(() => readHz(tool, LOW)).toBeCloseTo(50, 0);
	await expect.poll(() => readHz(tool, HIGH)).toBeCloseTo(200, 0);
});

test("audio.spectral-selection.peak", async ({ page }) => {
	const tool = await chordInSpectrogram(page);
	await selectBand(tool, 50, 200);
	const toolbar = tool.getByRole("toolbar", { name: "Spectral Selection", exact: true });
	await setControl(toolbar, "Spectral selection mode", "Center frequency and Width");
	await choose(tool, "Select", "Spectral", "Next Higher Peak Frequency");
	await expect
		.poll(async () => Math.abs((await readHz(tool, "Center frequency")) - 5000), {
			message: "distance of the center frequency from 5000 Hz",
		})
		.toBeLessThanOrEqual(5000 * TOLERANCE.aboutFrequency);
});
