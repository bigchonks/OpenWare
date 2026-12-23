import { expect } from "vitest";
import type {
	SlidesDrawnObject,
	SlidesEffect,
	SlidesPreview,
	SlidesShow,
	SlidesShowStroke,
} from "../../../packages/tool-sdk/src/headless/index.ts";
import {
	descendants,
	dialogSettings,
	find,
	findAll,
	type MadeDeck,
	type MadeShape,
	makeDeck,
	type Pptx,
	type PptxAnimation,
	type random,
	type Slides,
	selectObjects,
	slideAt,
	type XmlElement,
} from "./support.ts";

// What the tests of part G (transitions, animations and the show, slides.transitions to
// slides.zoom-links) share beyond support.ts: time passing with show.wait, the running show and
// the preview as they draw the slide, effects as the Animation Pane lists them, dialogs' defaults,
// and the saved motion paths, show settings and custom shows.

export type Values = ReturnType<typeof random>;

/** The sounds the Timing dialog's Sound lists after No Sound and Stop Previous Sound. */
export const SOUNDS = [
	"Applause",
	"Bomb",
	"Breeze",
	"Camera",
	"Cash Register",
	"Chime",
	"Click",
	"Coin",
	"Drum Roll",
	"Explosion",
	"Hammer",
	"Laser",
	"Push",
	"Suction",
	"Typewriter",
	"Voltage",
	"Whoosh",
	"Wind",
] as const;

/** An effect as animation.apply and animation.add take it. */
export interface EffectChoice {
	readonly class: "entrance" | "emphasis" | "exit" | "path";
	readonly effect: string;
}

export const FADE: EffectChoice = { class: "entrance", effect: "Fade" };
export const FLY_IN: EffectChoice = { class: "entrance", effect: "Fly In" };
export const SPIN: EffectChoice = { class: "emphasis", effect: "Spin" };

/** A deck shaped like deck.pptx made from `values`, with its Box and Circle: slide 3's two shapes. */
export function madeDeck(
	values: Values,
	options: { readonly slides?: number } = {},
): { deck: MadeDeck; box: MadeShape; circle: MadeShape } {
	const deck = makeDeck(values, options);
	const [box, circle] = deck.shapes;
	if (box === undefined || circle === undefined) throw new Error("A made deck has two shapes");
	return { deck, box, circle };
}

/** A whole number of `step`s from `min` to `max`, such as a time in eighths of a second, exact in binary. */
export function steps(values: Values, [min, max]: readonly [number, number], step: number): number {
	return values.int(Math.ceil(min / step), Math.floor(max / step)) * step;
}

/** Makes `slide` current, selects `object` and gives it `choice` in place of its effects. */
export async function effectOn(
	tool: Slides,
	slide: number,
	object: string,
	choice: EffectChoice,
): Promise<void> {
	await selectObjects(tool, slide, object);
	await tool.run("animation.apply", { ...choice });
}

/** Lets `seconds` pass, as show.wait does: the only way the show's and the previews' time moves. */
export async function wait(tool: Slides, seconds: number): Promise<void> {
	await tool.run("show.wait", { seconds });
}

/** The running show; throws when none runs. */
export function showOf(tool: Slides): SlidesShow {
	const show = tool.state().show;
	if (show === null) throw new Error("No slide show runs");
	return show;
}

/** What the slide editor previews now; throws when nothing plays. */
export function previewOf(tool: Slides): SlidesPreview {
	const preview = tool.state().preview;
	if (preview === null) throw new Error("Nothing plays in the slide editor");
	return preview;
}

/** The object named `name` among drawn objects; throws when it is not there. */
export function drawnIn(objects: readonly SlidesDrawnObject[], name: string): SlidesDrawnObject {
	const found = objects.find((object) => object.name === name);
	if (found === undefined) {
		throw new Error(`${name} is not drawn; ${objects.map((object) => object.name).join(", ")} are`);
	}
	return found;
}

/** The object named `name` as the running show draws it now. */
export function drawn(tool: Slides, name: string): SlidesDrawnObject {
	return drawnIn(showOf(tool).objects, name);
}

/** The running show's ink strokes on the slide at `position`. */
export function inkOn(tool: Slides, position: number): SlidesShowStroke[] {
	return showOf(tool).ink.filter((stroke) => stroke.slide === position);
}

/** The effects of the slide at `position`, in its order. */
export function effectsOf(tool: Slides, position: number): readonly SlidesEffect[] {
	return slideAt(tool, position).effects;
}

/** The objects of the slide at `position` that animate, by name, each with its effects. */
export function effectsByObject(tool: Slides, position: number): Record<string, string[]> {
	const named: Record<string, string[]> = {};
	for (const each of effectsOf(tool, position)) {
		named[each.object] = [...(named[each.object] ?? []), each.effect];
	}
	return named;
}

/** The effects as the Animation Pane's list names them: <object>: <effect>. */
export function paneNames(effects: readonly SlidesEffect[]): string[] {
	return effects.map((each) => `${each.object}: ${each.effect}`);
}

/** A time of whole seconds as the Timer and the Recording toolbar read it, h:mm:ss, such as 0:00:05. */
export function clock(seconds: number): string {
	const whole = Math.floor(seconds);
	const minutes = Math.floor(whole / 60) % 60;
	const pad = (value: number) => String(value).padStart(2, "0");
	return `${Math.floor(whole / 3600)}:${pad(minutes)}:${pad(whole % 60)}`;
}

/** Whether a dialog's value shows `expected`: a number within a millionth, anything else as it reads. */
function shows(actual: unknown, expected: unknown): boolean {
	if (typeof actual === "number" && typeof expected === "number") {
		return Math.abs(actual - expected) <= 1e-6 * Math.max(1, Math.abs(expected));
	}
	return String(actual) === String(expected);
}

/**
 * A settings criterion: `command`'s dialog opens with `defaults`, and each group of `changes`,
 * typed into it on its own, shows the values typed (dialog.settings). A group holds one setting,
 * or one with the setting that enables it, such as From with Show slides From.
 */
export async function expectDialog(
	tool: Slides,
	command: string,
	defaults: Readonly<Record<string, unknown>>,
	changes: readonly Readonly<Record<string, unknown>>[],
): Promise<void> {
	const opened = await dialogSettings(tool, command);
	for (const [name, value] of Object.entries(defaults)) {
		const label = `${command} opens with ${name} at ${JSON.stringify(opened[name])}, not ${JSON.stringify(value)}`;
		expect(shows(opened[name], value), label).toBe(true);
	}
	for (const group of changes) {
		const typed = await dialogSettings(tool, command, group);
		for (const [name, value] of Object.entries(group)) {
			const label = `${command} shows ${name} at ${JSON.stringify(typed[name])} once ${JSON.stringify(group)} is typed`;
			expect(shows(typed[name], value), label).toBe(true);
		}
	}
}

// Saved files

/** A saved effect's motion path (p:animMotion's path) in points: its points, ends of segments, and whether it closes. */
export interface MotionPath {
	readonly points: readonly (readonly [number, number])[];
	readonly closed: boolean;
}

/** Numbers, exponents included (PowerPoint writes 4.16667E-6), and the path commands, E ending the path. */
const PATH_TOKENS = /[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?|[MLCZEmlcz]/g;

/** A path's commands, each with the numbers after it. */
function pathSegments(path: string): { command: string; numbers: number[] }[] {
	const segments: { command: string; numbers: number[] }[] = [];
	for (const token of path.match(PATH_TOKENS) ?? []) {
		if (/^[A-Za-z]$/.test(token)) segments.push({ command: token, numbers: [] });
		else segments.at(-1)?.numbers.push(Number(token));
	}
	return segments;
}

/**
 * The path of a saved motion path effect, read from its p:animMotion's path, whose numbers are
 * shares of the slide's width and height: each segment's end in points (`size`), relative moves
 * (m, l, c) added to the point before. Throws when the effect has no p:animMotion.
 */
export function motionPath(
	animation: PptxAnimation | undefined,
	size: { readonly width: number; readonly height: number },
): MotionPath {
	const path = descendants(animation?.xml, "p:animMotion")[0]?.attributes.path;
	if (path === undefined) throw new Error("The effect has no p:animMotion with a path");
	const segments = pathSegments(path);
	const points: (readonly [number, number])[] = [];
	let at: readonly [number, number] = [0, 0];
	for (const { command, numbers } of segments) {
		const group = /^[Cc]$/.test(command) ? 6 : 2;
		for (let index = 0; index + group <= numbers.length; index += group) {
			const [x = 0, y = 0] = numbers.slice(index + group - 2, index + group);
			at = command === command.toLowerCase() ? [at[0] + x, at[1] + y] : [x, y];
			points.push(at);
		}
	}
	return {
		points: points.map(([x, y]) => [x * size.width, y * size.height] as const),
		closed: segments.some((segment) => /^[Zz]$/.test(segment.command)),
	};
}

/** The saved presentation's show settings: presProps.xml's p:showPr, or undefined when it has none. */
export function showSettings(pptx: Pptx): XmlElement | undefined {
	const path = pptx.related(pptx.main, "presProps");
	return path === undefined ? undefined : find(pptx.xml(path), "p:showPr");
}

/** The saved presentation's custom shows (p:custShowLst): each name and its slides' positions from 1. */
export function savedCustomShows(pptx: Pptx): { name: string; slides: number[] }[] {
	const list = find(pptx.xml(pptx.main), "p:custShowLst");
	const position = (id: string) => {
		const target = pptx.relationships(pptx.main).find((each) => each.id === id)?.target;
		return pptx.slides.findIndex((slide) => slide.path === target) + 1;
	};
	return findAll(list, "p:custShow").map((show) => ({
		name: show.attributes.name ?? "",
		slides: findAll(show, "p:sldLst/p:sld").map((each) => position(each.attributes["r:id"] ?? "")),
	}));
}

/** True for an attribute that reads as on: 1 or true. */
export function on(value: string | undefined): boolean {
	return value === "1" || value === "true";
}

/** True for the bytes of a WAV file: a RIFF file of type WAVE. */
export function isWav(bytes: Uint8Array): boolean {
	const text = (start: number) => new TextDecoder().decode(bytes.slice(start, start + 4));
	return text(0) === "RIFF" && text(8) === "WAVE";
}
