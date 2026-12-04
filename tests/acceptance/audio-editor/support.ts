import { expect, fixtureFile, openTool } from "@openware/e2e";
import { type Audio, decodeAudio } from "@openware/e2e/audio";
import { downloadBytes, type ZipEntry, zipEntries } from "@openware/e2e/documents";
import type { FrameLocator, Locator, Page } from "@playwright/test";

export const PROJECT = "audio-editor";
// Longer than the 10 second action timeout, so a missing control fails on its click, whose error
// names the control, before the wait for the file chooser or download gives up.
const EVENT_WAIT = { timeout: 30_000 };

export type Tool = FrameLocator;
type Scope = Tool | Locator;

/** Opens the audio editor with an empty project. */
export async function openEditor(page: Page): Promise<Tool> {
	return openTool(page, PROJECT);
}

// Controls

export function button(scope: Scope, name: string): Locator {
	return scope.getByRole("button", { name, exact: true });
}

export function dialog(tool: Tool, name: string): Locator {
	return tool.getByRole("dialog", { name, exact: true });
}

/** A visible menu item by name, whether plain, a check box item or a radio item. */
export function menuItem(tool: Tool, name: string): Locator {
	const options = { name, exact: true };
	return tool
		.getByRole("menuitem", options)
		.or(tool.getByRole("menuitemcheckbox", options))
		.or(tool.getByRole("menuitemradio", options));
}

/** Opens the menu bar menu `menu`, then each submenu in `path`, and returns the last item unclicked. */
export async function openMenuPath(tool: Tool, menu: string, ...path: string[]): Promise<Locator> {
	await button(tool, menu).click();
	const names = [...path];
	const last = names.pop();
	if (last === undefined) throw new Error("openMenuPath needs at least one item");
	for (const name of names) await menuItem(tool, name).click();
	return menuItem(tool, last);
}

/** Chooses an item from the menu bar, such as choose(tool, "Edit", "Remove Special", "Trim Audio"). */
export async function choose(tool: Tool, menu: string, ...path: string[]): Promise<void> {
	await (await openMenuPath(tool, menu, ...path)).click();
}

/** Clicks `control` and answers the file chooser it opens with files from product/fixtures. */
export async function chooseFiles(page: Page, control: Locator, names: string[]): Promise<void> {
	const [chooser] = await Promise.all([
		page.waitForEvent("filechooser", EVENT_WAIT),
		control.click(),
	]);
	await chooser.setFiles(names.map((name) => fixtureFile(PROJECT, name)));
}

/** Chooses `names` in the file chooser that the menu path opens, such as File > Import > Audio. */
export async function chooseFilesFromMenu(
	page: Page,
	tool: Tool,
	names: string[],
	[menu, ...path]: [string, ...string[]],
): Promise<void> {
	await chooseFiles(page, await openMenuPath(tool, menu, ...path), names);
}

/** Imports audio files with File > Import > Audio and waits for their tracks. */
export async function importAudio(page: Page, tool: Tool, ...names: string[]): Promise<void> {
	const before = (await trackNames(tool)).length;
	await chooseFilesFromMenu(page, tool, names, ["File", "Import", "Audio"]);
	await expect.poll(async () => (await trackNames(tool)).length).toBe(before + names.length);
}

/** Opens the editor and imports `names`, each as its own import, as a given like "tone.wav is imported" means. */
export async function openWith(page: Page, ...names: string[]): Promise<Tool> {
	const tool = await openEditor(page);
	for (const name of names) await importAudio(page, tool, name);
	return tool;
}

// Tracks, clips and labels

export function trackArea(tool: Tool): Locator {
	return tool.getByRole("region", { name: "Track area", exact: true });
}

/** A track's group by name; `index` picks among tracks that share a name, in project order. */
export function track(tool: Tool, name: string, index = 0): Locator {
	return trackArea(tool).getByRole("group", { name, exact: true }).nth(index);
}

/** A button in a track's control panel, such as Mute; the track's own name button when `name` is the track's. */
export function trackButton(tool: Tool, trackName: string, name: string, index = 0): Locator {
	return button(track(tool, trackName, index), name);
}

/** Opens a track's Track menu and chooses each item in `path`. */
export async function chooseFromTrackMenu(
	tool: Tool,
	trackName: string,
	path: string[],
	index = 0,
): Promise<void> {
	await trackButton(tool, trackName, "Track menu", index).click();
	for (const name of path) await menuItem(tool, name).click();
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

async function groupNames(scope: Locator): Promise<string[]> {
	const groups = scope.getByRole("group");
	const names: string[] = [];
	for (let i = 0; i < (await groups.count()); i++) {
		names.push(
			(await groups.nth(i).getAttribute("aria-label")) ?? (await accessibleName(groups.nth(i))),
		);
	}
	return names;
}

async function accessibleName(locator: Locator): Promise<string> {
	return locator.evaluate((element) => {
		const labelledBy = element.getAttribute("aria-labelledby");
		if (labelledBy !== null) {
			return labelledBy
				.split(/\s+/)
				.map((id) => element.ownerDocument.getElementById(id)?.textContent ?? "")
				.join(" ")
				.trim();
		}
		return element.getAttribute("aria-label") ?? element.textContent?.trim() ?? "";
	});
}

/** The names of every track, in project order. */
export async function trackNames(tool: Tool): Promise<string[]> {
	const area = trackArea(tool);
	if ((await area.count()) === 0) return [];
	return (await groupNames(area)).filter((name) => parseSpan(name) === undefined);
}

/** The clips or labels of a track, as spans, in time order. */
export async function spans(tool: Tool, trackName: string, index = 0): Promise<Span[]> {
	return (await groupNames(track(tool, trackName, index)))
		.map(parseSpan)
		.filter((span): span is Span => span !== undefined)
		.sort((a, b) => a.start - b.start);
}

/** Expects a track to hold exactly these clips or labels, by name such as "tone, 0.000 to 0.250 s". */
export async function expectSpans(
	tool: Tool,
	trackName: string,
	names: string[],
	index = 0,
): Promise<void> {
	await expect
		.poll(async () =>
			(await spans(tool, trackName, index)).map(({ name, start, end }) =>
				start === end
					? `${name}, ${start.toFixed(3)} s`
					: `${name}, ${start.toFixed(3)} to ${end.toFixed(3)} s`,
			),
		)
		.toEqual(names);
}

/** Expects the project's tracks to be exactly `names`, in order. */
export async function expectTracks(tool: Tool, names: string[]): Promise<void> {
	await expect.poll(() => trackNames(tool)).toEqual(names);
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
export async function visibleRange(tool: Tool): Promise<[number, number]> {
	const timeline = tool.getByRole("region", { name: /^Timeline, / });
	const name = (await timeline.getAttribute("aria-label")) ?? (await accessibleName(timeline));
	const match = /Timeline, ([\d.]+) to ([\d.]+) s/.exec(name);
	if (match === null) throw new Error(`cannot read the Timeline's range from "${name}"`);
	return [Number(match[1]), Number(match[2])];
}

export async function expectVisibleRange(
	tool: Tool,
	start: number,
	end: number,
	tolerance = 0.0005,
): Promise<void> {
	await expect
		.poll(async () => {
			const [from, to] = await visibleRange(tool);
			return Math.abs(from - start) <= tolerance && Math.abs(to - end) <= tolerance;
		})
		.toBe(true);
}

export function waveform(tool: Tool, trackName: string, index = 0): Locator {
	return track(tool, trackName, index).getByRole("region", { name: "Waveform", exact: true });
}

export type Height = "middle" | "upper" | "top" | number;

/** The page coordinates of a time on a track's content, at a height: upper is the clip's upper edge band. */
export async function pointAt(
	tool: Tool,
	content: Locator,
	seconds: number,
	height: Height = "middle",
): Promise<{ x: number; y: number }> {
	const box = await content.boundingBox();
	if (box === null) throw new Error("the track content is not visible");
	const [start, end] = await visibleRange(tool);
	const fraction =
		height === "middle" ? 0.5 : height === "upper" ? 0.08 : height === "top" ? 0.02 : height;
	return {
		x: box.x + (box.width * (seconds - start)) / (end - start),
		y: box.y + box.height * fraction,
	};
}

type Modifier = "Alt" | "Control" | "ControlOrMeta" | "Meta" | "Shift";

/** Drags across a track's waveform from one time to another, holding `modifiers`. */
export interface Pointer {
	/** The track whose waveform is pointed at, unless `content` names another area. */
	track: string;
	/** Picks among tracks that share a name, in project order. */
	index?: number;
	height?: Height;
	modifiers?: Modifier[];
	/** Another area of the track to point at, such as its Spectrogram or a time track's group. */
	content?: Locator;
}

function contentOf(tool: Tool, pointer: Pointer): Locator {
	return pointer.content ?? waveform(tool, pointer.track, pointer.index);
}

/** Drags across a track's waveform from one time to another, such as dragAcross(page, tool, { track: "tone", from: 0.25, to: 0.75 }). */
export async function dragAcross(
	page: Page,
	tool: Tool,
	pointer: Pointer & { from: number; to: number },
): Promise<void> {
	const content = contentOf(tool, pointer);
	const start = await pointAt(tool, content, pointer.from, pointer.height);
	const end = await pointAt(tool, content, pointer.to, pointer.height);
	await drag(page, start, end, pointer.modifiers);
}

/** Presses the mouse at `start`, moves to `end` in steps and releases, holding `modifiers`. */
export async function drag(
	page: Page,
	start: { x: number; y: number },
	end: { x: number; y: number },
	modifiers: Modifier[] = [],
): Promise<void> {
	for (const key of modifiers) await page.keyboard.down(key);
	await page.mouse.move(start.x, start.y);
	await page.mouse.down();
	await page.mouse.move(end.x, end.y, { steps: 12 });
	await page.mouse.up();
	for (const key of modifiers) await page.keyboard.up(key);
}

/** Clicks a track's waveform at a time. */
export async function clickAt(
	page: Page,
	tool: Tool,
	pointer: Pointer & { at: number; clickCount?: number; button?: "left" | "right" },
): Promise<void> {
	const { x, y } = await pointAt(tool, contentOf(tool, pointer), pointer.at, pointer.height);
	for (const key of pointer.modifiers ?? []) await page.keyboard.down(key);
	await page.mouse.click(x, y, {
		clickCount: pointer.clickCount ?? 1,
		button: pointer.button ?? "left",
	});
	for (const key of pointer.modifiers ?? []) await page.keyboard.up(key);
}

// Selection

export function selectionField(tool: Tool, name: string): Locator {
	return tool.getByRole("textbox", { name, exact: true });
}

export async function readSelection(tool: Tool): Promise<[number, number]> {
	return [
		parseTime(await selectionField(tool, "Selection start").inputValue()),
		parseTime(await selectionField(tool, "Selection end").inputValue()),
	];
}

/** Types a time into a Selection toolbar field and presses Enter. */
export async function typeTime(tool: Tool, field: string, seconds: number): Promise<void> {
	const box = selectionField(tool, field);
	await box.fill(String(seconds));
	await box.press("Enter");
}

/** Selects `start` to `end` on a track the way the criteria's givens mean: a click, then typed times. */
export async function selectTime(
	page: Page,
	tool: Tool,
	selection: { track: string; start: number; end: number; index?: number },
): Promise<void> {
	const { track: name, start, end, index = 0 } = selection;
	await clickAt(page, tool, { track: name, at: start, index });
	await typeTime(tool, "Selection start", start);
	await typeTime(tool, "Selection end", end);
	await expectSelection(tool, start, end);
}

/** Puts the cursor at a time on a track, selecting that track. */
export async function setCursor(
	page: Page,
	tool: Tool,
	cursor: { track: string; at: number; index?: number },
): Promise<void> {
	await selectTime(page, tool, {
		track: cursor.track,
		start: cursor.at,
		end: cursor.at,
		index: cursor.index ?? 0,
	});
}

/** Selects every track from the project's start to its end with Select > All. */
export async function selectAll(tool: Tool): Promise<void> {
	await choose(tool, "Select", "All");
}

/** Expects the Selection toolbar to read `start` and `end`, to the millisecond or within `tolerance`. */
export async function expectSelection(
	tool: Tool,
	start: number,
	end: number,
	tolerance = 0.0005,
): Promise<void> {
	await expect
		.poll(async () => {
			const [from, to] = await readSelection(tool);
			return Math.abs(from - start) <= tolerance && Math.abs(to - end) <= tolerance;
		})
		.toBe(true);
}

/** Expects a selection set with the mouse: within 1 % of the visible time range, as "about" means. */
export async function expectSelectionAbout(tool: Tool, start: number, end: number): Promise<void> {
	const [from, to] = await visibleRange(tool);
	await expectSelection(tool, start, end, (to - from) / 100);
}

// Keyboard, status and play head

/** Moves the keyboard focus into the tool without changing the selection, by clicking the status bar. */
export async function focusTool(tool: Tool): Promise<void> {
	await statusBar(tool).click();
}

/** Presses keys with the focus in the tool, such as press(page, tool, "ControlOrMeta+K"). */
export async function press(page: Page, tool: Tool, ...keys: string[]): Promise<void> {
	await focusTool(tool);
	for (const key of keys) await page.keyboard.press(key);
}

export function statusBar(tool: Tool): Locator {
	return tool.getByRole("status", { name: "Status", exact: true });
}

export async function expectStatus(
	tool: Tool,
	text: "Stopped." | "Playing." | "Paused." | "Recording.",
): Promise<void> {
	await expect(statusBar(tool)).toContainText(text);
}

/** The play head's position, or the cursor's while stopped, from the Time toolbar. */
export async function audioPosition(tool: Tool): Promise<number> {
	return parseTime(
		(await tool.getByRole("status", { name: "Audio position", exact: true }).textContent()) ?? "",
	);
}

// Files the tool saves

export interface SavedFile {
	name: string;
	bytes: Uint8Array;
}

/** Runs `action` and returns the file it saves. */
export async function savedAfter(page: Page, action: () => Promise<void>): Promise<SavedFile> {
	const [download] = await Promise.all([page.waitForEvent("download", EVENT_WAIT), action()]);
	return { name: download.suggestedFilename(), bytes: await downloadBytes(download) };
}

/** Counts saved files from now on, so a test can show that nothing was saved. */
export function countSaves(page: Page): () => number {
	let count = 0;
	page.on("download", () => {
		count++;
	});
	return () => count;
}

export function zip(file: SavedFile): ZipEntry[] {
	return zipEntries(file.bytes);
}

export const text = (file: SavedFile): string => new TextDecoder().decode(file.bytes);

// Dialog settings

export type Setting = string | number | boolean;

async function present(locator: Locator): Promise<boolean> {
	return (await locator.count()) > 0;
}

/** Sets one named control in `scope`: a spinbutton or textbox is typed into, a combobox chosen, a checkbox set, a radio checked. */
export async function setControl(scope: Locator, name: string, value: Setting): Promise<void> {
	const options = { name, exact: true };
	const numeric = scope.getByRole("spinbutton", options);
	const textbox = scope.getByRole("textbox", options);
	const combobox = scope.getByRole("combobox", options);
	if (typeof value === "boolean") {
		const checkbox = scope.getByRole("checkbox", options);
		if (await present(checkbox)) return checkbox.first().setChecked(value);
		return scope.getByRole("radio", options).first().check();
	}
	for (const box of [numeric, textbox]) {
		if (await present(box)) {
			await box.first().fill(String(value));
			await box.first().press("Tab");
			return;
		}
	}
	if (await present(combobox)) return chooseOption(scope, combobox.first(), String(value));
	const radio = scope.getByRole("radio", { name: String(value), exact: true });
	if (await present(radio)) return radio.first().check();
	throw new Error(`no control named ${name} to set to ${value}`);
}

/** Chooses an option in a combobox, native select or custom. */
export async function chooseOption(
	scope: Locator,
	combobox: Locator,
	label: string,
): Promise<void> {
	if ((await combobox.evaluate((element) => element.tagName)) === "SELECT") {
		await combobox.selectOption({ label });
		return;
	}
	await combobox.click();
	await scope.locator("xpath=/html").getByRole("option", { name: label, exact: true }).click();
}

export async function setControls(
	scope: Locator,
	settings: Record<string, Setting>,
): Promise<void> {
	for (const [name, value] of Object.entries(settings)) await setControl(scope, name, value);
}

/**
 * Opens an effect, generator or analyzer from its menu path, sets `settings` in its dialog and presses
 * `action`. For example applyEffect(tool, ["Effect", "Volume and Compression", "Amplify"], { "Amplification (dB)": 6 }).
 */
export async function applyEffect(
	tool: Tool,
	path: [string, ...string[]],
	settings: Record<string, Setting> = {},
	action = "Apply",
): Promise<void> {
	const [menu, ...items] = path;
	await choose(tool, menu, ...items);
	const window = dialog(tool, items.at(-1) as string);
	await expect(window).toBeVisible();
	await setControls(window, settings);
	await button(window, action).click();
	await expect(window).toBeHidden();
}

/** Opens a generator from the Generate menu, sets `settings` and presses Generate. */
export async function generate(
	tool: Tool,
	name: string,
	settings: Record<string, Setting> = {},
): Promise<void> {
	await applyEffect(tool, ["Generate", name], settings, "Generate");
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
	/** Further settings in the Export Audio dialog, by control name. */
	settings?: Record<string, Setting>;
}

/** Opens File > Export Audio, sets `options`, presses Export and returns the saved file. */
export async function exportFile(
	page: Page,
	tool: Tool,
	options: ExportOptions = {},
): Promise<SavedFile> {
	await choose(tool, "File", "Export Audio");
	const window = dialog(tool, "Export Audio");
	await expect(window).toBeVisible();
	const settings: Record<string, Setting> = {};
	if (options.format !== undefined) settings.Format = options.format;
	if (options.fileName !== undefined) settings["File name"] = options.fileName;
	if (options.channels !== undefined) settings[options.channels] = true;
	if (options.sampleRate !== undefined) settings["Sample rate"] = options.sampleRate;
	if (options.encoding !== undefined) settings.Encoding = options.encoding;
	if (options.range !== undefined) settings[options.range] = true;
	if (options.trimBlank !== undefined)
		settings["Trim blank space before first clip"] = options.trimBlank;
	await setControls(window, { ...settings, ...options.settings });
	return savedAfter(page, () => button(window, "Export").click());
}

/** Exports and decodes the saved audio. */
export async function exportAudio(
	page: Page,
	tool: Tool,
	options: ExportOptions = {},
): Promise<Audio> {
	return decodeAudio((await exportFile(page, tool, options)).bytes);
}

/** A fixture decoded, to compare exports with. */
export async function fixtureAudio(name: string): Promise<Audio> {
	return decodeAudio(new Uint8Array(fixtureFile(PROJECT, name).buffer));
}

// Numbers

/** Expects `actual` within `tolerance` of `expected`, naming what was measured when it is not. */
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

/** The spec's tolerances: lengths within 2 ms, levels within 0.1 dB, frequencies within 1 %, and "about". */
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

/** A locator's pixels, from a screenshot decoded in the browser. */
export async function picture(page: Page, locator: Locator): Promise<Picture> {
	const png = await locator.screenshot();
	return page.evaluate(async (bytes) => {
		const bitmap = await createImageBitmap(
			new Blob([new Uint8Array(bytes)], { type: "image/png" }),
		);
		const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
		const context = canvas.getContext("2d");
		if (context === null) throw new Error("No 2D context");
		context.drawImage(bitmap, 0, 0);
		const { data } = context.getImageData(0, 0, bitmap.width, bitmap.height);
		return { width: bitmap.width, height: bitmap.height, data: Array.from(data) };
	}, Array.from(png));
}

export function pixel(image: Picture, x: number, y: number): [number, number, number] {
	const at = (y * image.width + x) * 4;
	return [image.data[at] ?? 0, image.data[at + 1] ?? 0, image.data[at + 2] ?? 0];
}

const distance = (a: number[], b: number[]) =>
	Math.hypot(...a.map((value, i) => value - (b[i] ?? 0)));

/** The most common colour in a picture, taken as its background. */
export function background(image: Picture): [number, number, number] {
	const counts = new Map<string, number>();
	for (let at = 0; at < image.data.length; at += 4) {
		const key = image.data.slice(at, at + 3).join(",");
		counts.set(key, (counts.get(key) ?? 0) + 1);
	}
	const [best] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0] ?? ["0,0,0"];
	return best.split(",").map(Number) as [number, number, number];
}

/**
 * For each column, how far the drawn waveform reaches above and below the middle, as a share of
 * half the height: 0 for a flat line at the centre, 1 for the edges.
 */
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

/** True when some pixel of the picture is within `tolerance` of `colour`. */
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

/** A theme token's colour as the tool resolves it, such as themeColour(tool, "danger"). */
export async function themeColour(tool: Tool, token: string): Promise<[number, number, number]> {
	return tool.locator(":root").evaluate((root, name) => {
		const probe = root.ownerDocument.createElement("span");
		probe.style.color = `var(--openware-${name})`;
		root.ownerDocument.body.append(probe);
		const match = /(\d+), (\d+), (\d+)/.exec(getComputedStyle(probe).color);
		probe.remove();
		return [Number(match?.[1] ?? 0), Number(match?.[2] ?? 0), Number(match?.[3] ?? 0)] as [
			number,
			number,
			number,
		];
	}, token);
}

/** The row, counted from the bottom as a share of the height, whose pixels are brightest on average. */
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
