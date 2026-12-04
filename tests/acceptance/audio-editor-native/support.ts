import { execFile } from "node:child_process";
import { mkdir, readdir, readFile, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { type Audio, decodeAudio } from "@openware/e2e/audio";
import {
	expect,
	fixturePath,
	input,
	type Modifier,
	type NativeApp,
	type NativeLocator,
	type Role,
	test,
} from "@openware/e2e/native";

export { expect, test };
export const PROJECT = "audio-editor-native";
export type App = NativeApp;
type Scope = NativeApp | NativeLocator;

const run = promisify(execFile);
/** A pause for the window manager and the app to settle after an input. */
export const settle = (ms = 300) => new Promise((resolve) => setTimeout(resolve, ms));

// Controls

export function button(scope: Scope, name: string): NativeLocator {
	return scope.getByRole("button", { name });
}

export function dialog(app: App, name: string): NativeLocator {
	return app.getByRole("dialog", { name });
}

/** A menu item by name, whether plain, a check box item or a radio item. */
export function menuItem(app: App, name: string): NativeLocator {
	return app.getByRole(["menuitem", "menuitemcheckbox", "menuitemradio"], { name });
}

/** Opens the menu bar menu `menu`, then each submenu in `path`, and returns the last item unclicked. */
export async function openMenuPath(
	app: App,
	menu: string,
	...path: string[]
): Promise<NativeLocator> {
	await button(app, menu).click();
	const names = [...path];
	const last = names.pop();
	if (last === undefined) throw new Error("openMenuPath needs at least one item");
	for (const name of names) await menuItem(app, name).click();
	return menuItem(app, last);
}

/** Chooses an item from the menu bar, such as choose(app, "Edit", "Remove Special", "Trim Audio"). */
export async function choose(app: App, menu: string, ...path: string[]): Promise<void> {
	await (await openMenuPath(app, menu, ...path)).click();
}

// The system's file dialogs

async function fileDialog(app: App): Promise<NativeLocator> {
	const chooser = app.getByRole("filechooser").first();
	await chooser.waitFor("visible", 15_000);
	await chooser.click({ position: { x: 20, y: 6 } });
	await settle();
	return chooser;
}

/** Types a path into the open file dialog's location field. */
async function typeLocation(path: string): Promise<void> {
	await input.press("ControlOrMeta+L");
	await settle();
	await input.press("ControlOrMeta+A");
	await input.type(path);
	await settle();
}

/** Chooses fixture files in the system's open dialog that the app has opened. */
export async function chooseFiles(app: App, names: string[]): Promise<void> {
	await choosePaths(
		app,
		names.map((name) => fixturePath(PROJECT, name)),
	);
}

/** Chooses files by path, such as a project the test saved, in the system's open dialog. Several
 * files must share a folder. */
export async function choosePaths(app: App, paths: string[]): Promise<void> {
	const chooser = await fileDialog(app);
	const names = paths.map((path) => path.split("/").at(-1) ?? path);
	const [first] = paths;
	if (first === undefined) throw new Error("choosePaths needs a file");
	if (paths.length === 1) {
		await typeLocation(first);
		await input.press("Enter");
	} else {
		await typeLocation(`${dirname(first)}/`);
		await input.press("Enter");
		await settle(1000);
		for (const [index, name] of names.entries()) {
			const modifiers: Modifier[] = index === 0 ? [] : ["Control"];
			await chooser.getByRole("cell", { name }).first().click({ modifiers });
			await settle();
		}
		await button(chooser, "Open").click();
	}
	await chooser.waitFor("detached", 15_000);
}

/** Answers the system's save dialog that the app has opened with `path`. */
export async function saveInDialog(app: App, path: string): Promise<void> {
	const chooser = await fileDialog(app);
	await input.press("ControlOrMeta+A");
	await input.type(path);
	await settle();
	await input.press("Enter");
	await chooser.waitFor("detached", 15_000);
}

/** A folder for this test's saved files. */
export async function outputFolder(name = "saved"): Promise<string> {
	const folder = test.info().outputPath(name);
	await mkdir(folder, { recursive: true });
	return folder;
}

export interface SavedFile {
	name: string;
	path: string;
	bytes: Uint8Array;
}

/** Waits until a file appears in `folder` that was not in `before`, and stops growing. */
export async function newFile(
	folder: string,
	before: Set<string>,
	timeout = 30_000,
): Promise<SavedFile> {
	const deadline = Date.now() + timeout;
	for (;;) {
		const fresh = (await readdir(folder)).filter((name) => !before.has(name));
		if (fresh.length > 0) {
			const name = fresh.sort()[0] as string;
			const path = join(folder, name);
			let size = -1;
			while (size !== (await stat(path)).size) {
				size = (await stat(path)).size;
				await settle(200);
			}
			return { name, path, bytes: new Uint8Array(await readFile(path)) };
		}
		if (Date.now() > deadline) throw new Error(`no file was saved in ${folder}`);
		await settle(200);
	}
}

/** Runs `action`, which opens the system's save dialog, saves as `name` in a new folder and returns the file. */
export async function savedThroughDialog(
	app: App,
	name: string,
	action: () => Promise<void>,
): Promise<SavedFile> {
	const folder = await outputFolder(`save-${Date.now()}`);
	await action();
	await saveInDialog(app, join(folder, name));
	return newFile(folder, new Set());
}

/** Imports audio files with File > Import > Audio and waits for their tracks. */
export async function importAudio(app: App, ...names: string[]): Promise<void> {
	const before = (await trackNames(app)).length;
	await choose(app, "File", "Import", "Audio");
	await chooseFiles(app, names);
	await expect.poll(async () => (await trackNames(app)).length).toBe(before + names.length);
}

/** Imports `names`, each as its own import, as a given like "tone.wav is imported" means. */
export async function importEach(app: App, ...names: string[]): Promise<void> {
	for (const name of names) await importAudio(app, name);
}

// Tracks, clips and labels

export function trackArea(app: App): NativeLocator {
	return app.getByRole("region", { name: "Track area" });
}

/** A track's group by name; `index` picks among tracks that share a name, in project order. */
export function track(app: App, name: string, index = 0): NativeLocator {
	return trackArea(app).getByRole("group", { name }).nth(index);
}

export function trackButton(app: App, trackName: string, name: string, index = 0): NativeLocator {
	return button(track(app, trackName, index), name);
}

export async function chooseFromTrackMenu(
	app: App,
	trackName: string,
	path: string[],
	index = 0,
): Promise<void> {
	await trackButton(app, trackName, "Track menu", index).click();
	for (const name of path) await menuItem(app, name).click();
}

const SPAN_NAME = /^(.*), (\d+\.\d{3})(?: to (\d+\.\d{3}))? s$/;

export interface Span {
	name: string;
	start: number;
	end: number;
}

/** Splits a clip or label name such as "tone, 0.000 to 1.000 s" or "Intro, 0.200 s". */
export function parseSpan(accessibleName: string): Span | undefined {
	const match = SPAN_NAME.exec(accessibleName);
	if (match === null) return undefined;
	const [, name = "", start = "0", end] = match;
	return { name, start: Number(start), end: Number(end ?? start) };
}

/** The names of every track, in project order. */
export async function trackNames(app: App): Promise<string[]> {
	const area = trackArea(app);
	if ((await area.count()) === 0) return [];
	return (await area.getByRole("group").names()).filter((name) => parseSpan(name) === undefined);
}

/** The clips or labels of a track, as spans, in time order. */
export async function spans(app: App, trackName: string, index = 0): Promise<Span[]> {
	return (await track(app, trackName, index).getByRole("group").names())
		.map(parseSpan)
		.filter((span): span is Span => span !== undefined)
		.sort((a, b) => a.start - b.start);
}

const spanName = ({ name, start, end }: Span) =>
	start === end
		? `${name}, ${start.toFixed(3)} s`
		: `${name}, ${start.toFixed(3)} to ${end.toFixed(3)} s`;

/** Expects a track to hold exactly these clips or labels, by name such as "tone, 0.000 to 0.250 s". */
export async function expectSpans(
	app: App,
	trackName: string,
	names: string[],
	index = 0,
): Promise<void> {
	await expect.poll(async () => (await spans(app, trackName, index)).map(spanName)).toEqual(names);
}

export async function expectTracks(app: App, names: string[]): Promise<void> {
	await expect.poll(() => trackNames(app)).toEqual(names);
}

// Time, the timeline and the mouse

/** Seconds from a time shown as hh:mm:ss.mmm or a plain number of seconds. */
export function parseTime(text: string): number {
	const match = /(\d+):(\d{2}):(\d{2}(?:\.\d+)?)/.exec(text);
	if (match === null) return Number.parseFloat(text);
	const [, hours = "0", minutes = "0", seconds = "0"] = match;
	return Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds);
}

/** The times at the left and right edges of the track area, from the Timeline's name. */
export async function visibleRange(app: App): Promise<[number, number]> {
	const name = await app.getByRole("region", { name: /^Timeline, / }).name();
	const match = /Timeline, ([\d.]+) to ([\d.]+) s/.exec(name);
	if (match === null) throw new Error(`cannot read the Timeline's range from "${name}"`);
	return [Number(match[1]), Number(match[2])];
}

export async function expectVisibleRange(
	app: App,
	start: number,
	end: number,
	tolerance = 0.0005,
): Promise<void> {
	await expect
		.poll(async () => {
			const [from, to] = await visibleRange(app);
			return Math.abs(from - start) <= tolerance && Math.abs(to - end) <= tolerance;
		})
		.toBe(true);
}

export function waveform(app: App, trackName: string, index = 0): NativeLocator {
	return track(app, trackName, index).getByRole("region", { name: "Waveform" });
}

export type Height = "middle" | "upper" | "top" | number;

/** The screen coordinates of a time on a track's content, at a height: upper is the clip's upper edge band. */
export async function pointAt(
	app: App,
	content: NativeLocator,
	seconds: number,
	height: Height = "middle",
): Promise<{ x: number; y: number }> {
	const box = await content.boundingBox();
	const [start, end] = await visibleRange(app);
	const fraction =
		height === "middle" ? 0.5 : height === "upper" ? 0.08 : height === "top" ? 0.02 : height;
	return {
		x: box.x + (box.width * (seconds - start)) / (end - start),
		y: box.y + box.height * fraction,
	};
}

export interface Pointer {
	/** The track whose waveform is pointed at, unless `content` names another area. */
	track: string;
	index?: number;
	height?: Height;
	modifiers?: Modifier[];
	/** Another area to point at, such as a track's Spectrogram or a time track's group. */
	content?: NativeLocator;
}

const contentOf = (app: App, pointer: Pointer) =>
	pointer.content ?? waveform(app, pointer.track, pointer.index);

/** Drags across a track's waveform from one time to another, such as dragAcross(app, { track: "tone", from: 0.25, to: 0.75 }). */
export async function dragAcross(
	app: App,
	pointer: Pointer & { from: number; to: number },
): Promise<void> {
	const content = contentOf(app, pointer);
	const start = await pointAt(app, content, pointer.from, pointer.height);
	const end = await pointAt(app, content, pointer.to, pointer.height);
	await input.drag(start, end, pointer.modifiers);
	await settle();
}

export async function clickAt(
	app: App,
	pointer: Pointer & { at: number; clickCount?: number; button?: "left" | "right" },
): Promise<void> {
	const point = await pointAt(app, contentOf(app, pointer), pointer.at, pointer.height);
	const options = {
		clickCount: pointer.clickCount ?? 1,
		button: pointer.button ?? "left",
		modifiers: pointer.modifiers ?? [],
	} as const;
	await input.click(point, options);
	await settle();
}

// Selection

export function selectionField(app: App, name: string): NativeLocator {
	return app.getByRole("textbox", { name });
}

export async function readSelection(app: App): Promise<[number, number]> {
	return [
		parseTime(await selectionField(app, "Selection start").text()),
		parseTime(await selectionField(app, "Selection end").text()),
	];
}

export async function typeTime(app: App, field: string, seconds: number): Promise<void> {
	await selectionField(app, field).fill(String(seconds));
	await settle();
}

/** Selects `start` to `end` on a track the way the criteria's givens mean: a click, then typed times. */
export async function selectTime(
	app: App,
	selection: { track: string; start: number; end: number; index?: number },
): Promise<void> {
	const { track: name, start, end, index = 0 } = selection;
	await clickAt(app, { track: name, at: start, index });
	await typeTime(app, "Selection start", start);
	await typeTime(app, "Selection end", end);
	await expectSelection(app, start, end);
}

export async function setCursor(
	app: App,
	cursor: { track: string; at: number; index?: number },
): Promise<void> {
	await selectTime(app, {
		track: cursor.track,
		start: cursor.at,
		end: cursor.at,
		index: cursor.index ?? 0,
	});
}

export async function selectAll(app: App): Promise<void> {
	await choose(app, "Select", "All");
}

export async function expectSelection(
	app: App,
	start: number,
	end: number,
	tolerance = 0.0005,
): Promise<void> {
	await expect
		.poll(async () => {
			const [from, to] = await readSelection(app);
			return Math.abs(from - start) <= tolerance && Math.abs(to - end) <= tolerance;
		})
		.toBe(true);
}

/** Expects a selection set with the mouse: within 1 % of the visible time range, as "about" means. */
export async function expectSelectionAbout(app: App, start: number, end: number): Promise<void> {
	const [from, to] = await visibleRange(app);
	await expectSelection(app, start, end, (to - from) / 100);
}

// Keyboard, status and play head

export function statusBar(app: App): NativeLocator {
	return app.getByRole("status", { name: "Status" });
}

/** Moves the keyboard focus into the main window without changing the selection, by clicking the status bar. */
export async function focusTool(app: App): Promise<void> {
	await statusBar(app).click();
	await settle(150);
}

/** Presses keys with the focus in the main window, such as press(app, "ControlOrMeta+K"). */
export async function press(app: App, ...keys: string[]): Promise<void> {
	await focusTool(app);
	for (const key of keys) {
		await input.press(key);
		await settle(150);
	}
}

/** The status bar's text, its accessible description. */
export async function statusText(app: App): Promise<string> {
	return statusBar(app).text();
}

export async function expectStatus(
	app: App,
	text: "Stopped." | "Playing." | "Paused." | "Recording.",
): Promise<void> {
	await expect.poll(() => statusText(app)).toContain(text);
}

export async function audioPosition(app: App): Promise<number> {
	return parseTime(await app.getByRole("status", { name: "Audio position" }).text());
}

// Dialog settings

export type Setting = string | number | boolean;

/** Sets one named control in `scope`: a spinbutton or textbox is typed into, a combobox chosen, a checkbox set, a radio clicked. */
export async function setControl(
	scope: NativeLocator,
	name: string,
	value: Setting,
): Promise<void> {
	if (typeof value === "boolean") {
		const checkbox = scope.getByRole("checkbox", { name });
		if ((await checkbox.count()) > 0) return checkbox.first().setChecked(value);
		if (value) await scope.getByRole("radio", { name }).first().click();
		return;
	}
	const field = scope.getByRole(["spinbutton", "textbox"], { name });
	if ((await field.count()) > 0) {
		await field.first().fill(String(value), "Tab");
		await settle();
		return;
	}
	const combobox = scope.getByRole("combobox", { name });
	if ((await combobox.count()) > 0) {
		await combobox.first().click();
		await settle();
		await scope
			.getByRole(["option", "menuitem", "menuitemradio", "listitem"], { name: String(value) })
			.first()
			.click();
		await settle();
		return;
	}
	const radio = scope.getByRole("radio", { name: String(value) });
	if ((await radio.count()) > 0) return radio.first().click();
	throw new Error(`no control named ${name} to set to ${value}`);
}

export async function setControls(
	scope: NativeLocator,
	settings: Record<string, Setting>,
): Promise<void> {
	for (const [name, value] of Object.entries(settings)) await setControl(scope, name, value);
}

/** Opens an effect, generator or analyzer from its menu path, sets `settings` and presses `action`. */
export async function applyEffect(
	app: App,
	path: [string, ...string[]],
	settings: Record<string, Setting> = {},
	action = "Apply",
): Promise<void> {
	const [menu, ...items] = path;
	await choose(app, menu, ...items);
	const window = dialog(app, items.at(-1) as string);
	await window.waitFor("visible");
	await setControls(window, settings);
	await button(window, action).click();
	await window.waitFor("detached");
}

export async function generate(
	app: App,
	name: string,
	settings: Record<string, Setting> = {},
): Promise<void> {
	await applyEffect(app, ["Generate", name], settings, "Generate");
}

// Export

export interface ExportOptions {
	fileName?: string;
	format?: string;
	channels?: "Mono" | "Stereo";
	sampleRate?: string;
	encoding?: string;
	range?: "Entire project" | "Current selection" | "Multiple files";
	trimBlank?: boolean;
	settings?: Record<string, Setting>;
}

/** Opens File > Export Audio, saves into a new folder with `options` and returns the files it wrote. */
export async function exportFiles(app: App, options: ExportOptions = {}): Promise<SavedFile[]> {
	const folder = await outputFolder(`export-${Date.now()}`);
	await choose(app, "File", "Export Audio");
	const window = dialog(app, "Export Audio");
	await window.waitFor("visible");
	const settings: Record<string, Setting> = { Folder: folder };
	if (options.format !== undefined) settings.Format = options.format;
	if (options.fileName !== undefined) settings["File name"] = options.fileName;
	if (options.channels !== undefined) settings[options.channels] = true;
	if (options.sampleRate !== undefined) settings["Sample rate"] = options.sampleRate;
	if (options.encoding !== undefined) settings.Encoding = options.encoding;
	if (options.range !== undefined) settings[options.range] = true;
	if (options.trimBlank !== undefined)
		settings["Trim blank space before first clip"] = options.trimBlank;
	await setControls(window, { ...settings, ...options.settings });
	await button(window, "Export").click();
	const first = await newFile(folder, new Set());
	await window.waitFor("detached");
	const names = (await readdir(folder)).sort();
	return Promise.all(
		names.map(async (name) => ({
			name,
			path: join(folder, name),
			bytes: new Uint8Array(await readFile(join(folder, name))),
		})),
	).then((files) => (files.length > 0 ? files : [first]));
}

/** Exports with `options` and returns the one file saved. */
export async function exportFile(app: App, options: ExportOptions = {}): Promise<SavedFile> {
	const [file] = await exportFiles(app, options);
	if (file === undefined) throw new Error("the export saved no file");
	return file;
}

export async function exportAudio(app: App, options: ExportOptions = {}): Promise<Audio> {
	return decodeAudio((await exportFile(app, options)).bytes);
}

export async function fixtureAudio(name: string): Promise<Audio> {
	return decodeAudio(new Uint8Array(await readFile(fixturePath(PROJECT, name))));
}

export const text = (file: SavedFile): string => new TextDecoder().decode(file.bytes);

// Numbers

export function expectNear(
	actual: number,
	expected: number,
	tolerance: number,
	what = "value",
): void {
	expect(
		Math.abs(actual - expected),
		`${what} was ${actual}, expected ${expected} ± ${tolerance}`,
	).toBeLessThanOrEqual(tolerance);
}

export const TOLERANCE = {
	length: 0.002,
	level: 0.1,
	frequency: 0.01,
	aboutLength: 0.02,
	aboutFrequency: 0.02,
	aboutLevel: 1,
} as const;

// Pictures

export interface Picture {
	width: number;
	height: number;
	/** RGBA bytes, row by row. */
	data: number[];
}

/** The pixels of an object's box on the screen, grabbed from the display. */
export async function picture(locator: NativeLocator): Promise<Picture> {
	const box = await locator.boundingBox();
	const [x, y, width, height] = [box.x, box.y, box.width, box.height].map(Math.round) as [
		number,
		number,
		number,
		number,
	];
	const { stdout } = await run(
		"import",
		["-window", "root", "-crop", `${width}x${height}+${x}+${y}`, "-depth", "8", "rgb:-"],
		{ encoding: "buffer", maxBuffer: 64 * 1024 * 1024 },
	);
	const data: number[] = [];
	for (let at = 0; at + 2 < stdout.length; at += 3)
		data.push(stdout[at] ?? 0, stdout[at + 1] ?? 0, stdout[at + 2] ?? 0, 255);
	return { width, height, data };
}

export function pixel(image: Picture, x: number, y: number): [number, number, number] {
	const at = (y * image.width + x) * 4;
	return [image.data[at] ?? 0, image.data[at + 1] ?? 0, image.data[at + 2] ?? 0];
}

const distance = (a: number[], b: number[]) =>
	Math.hypot(...a.map((value, i) => value - (b[i] ?? 0)));

export function background(image: Picture): [number, number, number] {
	const counts = new Map<string, number>();
	for (let at = 0; at < image.data.length; at += 4) {
		const key = image.data.slice(at, at + 3).join(",");
		counts.set(key, (counts.get(key) ?? 0) + 1);
	}
	const [best] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0] ?? ["0,0,0"];
	return best.split(",").map(Number) as [number, number, number];
}

/** For each column, how far the drawn waveform reaches above and below the middle, as a share of half the height. */
export function reach(image: Picture, threshold = 60): { above: number; below: number }[] {
	const back = background(image);
	const middle = image.height / 2;
	const columns: { above: number; below: number }[] = [];
	for (let x = 0; x < image.width; x++) {
		let top = middle;
		let bottom = middle;
		for (let y = 0; y < image.height; y++) {
			if (distance(pixel(image, x, y), back) > threshold) {
				top = Math.min(top, y);
				bottom = Math.max(bottom, y);
			}
		}
		columns.push({ above: (middle - top) / middle, below: (bottom - middle) / middle });
	}
	return columns;
}

export function hasColour(
	image: Picture,
	colour: [number, number, number],
	tolerance = 40,
): boolean {
	for (let at = 0; at < image.data.length; at += 4) {
		if (distance(image.data.slice(at, at + 3), colour) <= tolerance) return true;
	}
	return false;
}

const THEME = join(import.meta.dirname, "../../../packages/tool-sdk/styles/theme.json");

/** A theme token's colour in both themes, from Openware's theme file, as native tools read it. */
export async function themeColours(token: string): Promise<[number, number, number][]> {
	const themes = JSON.parse(await readFile(THEME, "utf8")) as Record<
		string,
		Record<string, string>
	>;
	return Object.values(themes).map((tokens) => {
		const hex = (tokens[token] ?? "#000000").replace("#", "");
		return [0, 2, 4].map((at) => Number.parseInt(hex.slice(at, at + 2), 16)) as [
			number,
			number,
			number,
		];
	});
}

export function brightestRowFromBottom(image: Picture): number {
	let best = 0;
	let bestLevel = -1;
	for (let y = 0; y < image.height; y++) {
		let sum = 0;
		for (let x = 0; x < image.width; x++) sum += pixel(image, x, y).reduce((a, b) => a + b, 0);
		if (sum > bestLevel) {
			bestLevel = sum;
			best = y;
		}
	}
	return (image.height - 1 - best) / image.height;
}

export { fixturePath, input, type Modifier, type NativeLocator, type Role };
