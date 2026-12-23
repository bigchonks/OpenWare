import { expect } from "vitest";
import type { Random } from "../../harness/seed.ts";
import {
	dialogSettings,
	type MadeDeck,
	type MadeShape,
	makeDeck,
	objectNamed,
	placeholderFrame,
	type ShapeSpec,
	type Slides,
	TOLERANCE,
	writePptx,
} from "./support.ts";

// What the arrange tests (slides.shape-effects to slides.default-shape) share: frames and the
// smart guides they line up with, decks whose shapes lie clear of each other's guides, drawing on
// a blank slide, saved attributes in EMU and 60,000ths of a degree, and dialog settings. What
// Press's tests check the same way is in tests/harness/office/.

export {
	colourOf,
	defaultFill,
	expectAttribute,
	expectScheme,
	isBlack,
	numberIn,
} from "../../harness/office/look.ts";

export const EMU_PER_POINT = 12_700;
/** Saved lengths within 0.1 pt and angles within 0.1 degree. */
export const EMU = TOLERANCE.length * EMU_PER_POINT;
export const ANGLE = 6_000;

export interface Frame {
	readonly left: number;
	readonly top: number;
	readonly width: number;
	readonly height: number;
}

export const SLIDE: Frame = { left: 0, top: 0, width: 960, height: 540 };
const [titleLeft, titleTop, titleWidth, titleHeight] = placeholderFrame("Title Only", 0);
/** Slide 3's Title 1, which takes the Title Only layout's frame. */
export const TITLE: Frame = {
	left: titleLeft,
	top: titleTop,
	width: titleWidth,
	height: titleHeight,
};

export function centre(frame: Frame): { x: number; y: number } {
	return { x: frame.left + frame.width / 2, y: frame.top + frame.height / 2 };
}

export function moved(frame: Frame, dx: number, dy: number): Frame {
	return { ...frame, left: frame.left + dx, top: frame.top + dy };
}

function lines(frame: Frame, axis: "x" | "y"): number[] {
	const [start, size] = axis === "x" ? [frame.left, frame.width] : [frame.top, frame.height];
	return [start, start + size / 2, start + size];
}

/** Whether every edge and centre of `frame` on `axis` lies on, or more than 8 pt from, every edge and centre of `others`: no smart guide can pull it. */
export function clearOf(frame: Frame, others: readonly Frame[], axis: "x" | "y"): boolean {
	const near = others.flatMap((other) => lines(other, axis));
	return lines(frame, axis).every((line) =>
		near.every((other) => Math.abs(line - other) < 1e-9 || Math.abs(line - other) > 8),
	);
}

function onSlide(frame: Frame): boolean {
	return (
		frame.left >= 0 &&
		frame.top >= 0 &&
		frame.left + frame.width <= SLIDE.width &&
		frame.top + frame.height <= SLIDE.height
	);
}

/** A move along `axis` of 10 to 200 pt either way that keeps `frame` on the slide and clear of the guides of `others`. */
export function clearMove(
	values: Random,
	frame: Frame,
	others: readonly Frame[],
	axis: "x" | "y",
): number {
	for (let tries = 0; tries < 10_000; tries++) {
		const move = values.int(10, 200) * values.pick([-1, 1]);
		const to = axis === "x" ? moved(frame, move, 0) : moved(frame, 0, move);
		if (onSlide(to) && clearOf(to, others, axis)) return move;
	}
	throw new Error(`No move along ${axis} keeps the frame clear of the guides`);
}

/** A frame `make` draws from the run's values that lies on the slide and clear of the guides of `others` on `axes`, after at most `tries` draws. */
export function findClear(
	others: readonly Frame[],
	make: () => Frame,
	axes: readonly ("x" | "y")[],
	tries: number,
): Frame | undefined {
	for (let made = 0; made < tries; made++) {
		const frame = make();
		if (onSlide(frame) && axes.every((axis) => clearOf(frame, others, axis))) return frame;
	}
	return undefined;
}

/** As findClear, on both axes unless given; throws when no frame is found. */
export function clearFrame(
	others: readonly Frame[],
	make: () => Frame,
	axes: readonly ("x" | "y")[] = ["x", "y"],
): Frame {
	const found = findClear(others, make, axes, 10_000);
	if (found === undefined) throw new Error("No frame lies clear of the guides");
	return found;
}

/**
 * A deck made as makeDeck makes it, with two shapes on slide 3 that lie clear of the guides of each
 * other, Title 1 and the slide on both axes, so a drag or a resize that ends clear of them too is
 * never pulled by a smart guide. The shapes reach down to `lowest` pt at most, 520 unless given.
 */
export function guideDeck(values: Random, lowest = 520): MadeDeck {
	const deck = makeDeck(values);
	const column = 880 / 2;
	const placed: Frame[] = [];
	const shapes = deck.shapes.map((shape, index): MadeShape => {
		for (let tries = 0; tries < 10_000; tries++) {
			const width = values.int(Math.round(column * 0.4), Math.round(column * 0.8));
			const height = values.int(60, 160);
			const frame = {
				left: 40 + Math.round(index * column) + values.int(4, Math.floor(column - width - 4)),
				top: values.int(150, lowest - height),
				width,
				height,
			};
			const others = [SLIDE, TITLE, ...placed];
			if (clearOf(frame, others, "x") && clearOf(frame, others, "y")) {
				placed.push(frame);
				return { ...shape, ...frame };
			}
		}
		throw new Error("No place for a shape clear of the guides");
	});
	const [first, second, third] = deck.spec.slides;
	if (first === undefined || second === undefined || third === undefined)
		throw new Error("makeDeck makes three slides");
	const slide3 = shapes.map(({ text, ...shape }): ShapeSpec => (text ? { ...shape, text } : shape));
	const spec = { slides: [first, second, { ...third, shapes: slide3 }] };
	return { ...deck, spec, shapes, file: { name: deck.file.name, bytes: writePptx(spec) } };
}

/** The shapes of a made deck, which has at least `count`. */
export function shapesOf(deck: MadeDeck, count: number): MadeShape[] {
	if (deck.shapes.length < count) throw new Error(`The deck has ${count} shapes`);
	return deck.shapes.slice(0, count);
}

// Drawing

/** Draws a shape from the gallery as a drag from `from` to `to`, or a click at `from`, and returns the new object's name, which is selected. */
export async function draw(
	tool: Slides,
	shape: string,
	from: readonly [number, number],
	to?: readonly [number, number],
): Promise<string> {
	const [x, y] = from;
	await tool.run(
		"shape.draw",
		to === undefined ? { shape, x, y } : { shape, x, y, toX: to[0], toY: to[1] },
	);
	return tool.state().selection.objects[0] ?? "";
}

/** Draws `frame` as a drag from its top-left to its bottom-right corner and returns the new object's name. */
export function drawFrame(tool: Slides, shape: string, frame: Frame): Promise<string> {
	return draw(
		tool,
		shape,
		[frame.left, frame.top],
		[frame.left + frame.width, frame.top + frame.height],
	);
}

/** On a blank slide, draws a Rectangle and to its right an Oval, at places drawn from `values`, and returns their names. */
export async function drawPair(tool: Slides, values: Random): Promise<[string, string]> {
	const rectangle = {
		left: values.int(40, 200),
		top: values.int(40, 250),
		width: values.int(60, 160),
		height: values.int(60, 160),
	};
	const oval = {
		left: rectangle.left + rectangle.width + values.int(20, 120),
		top: values.int(40, 250),
		width: values.int(60, 160),
		height: values.int(60, 160),
	};
	return [await drawFrame(tool, "Rectangle", rectangle), await drawFrame(tool, "Oval", oval)];
}

/** Expects an angle in degrees to be `expected` within `tolerance`, counting a whole turn as none, so 359.9 is near 0. */
export function expectAngle(
	actual: number | undefined,
	expected: number,
	tolerance: number,
	label: string,
): void {
	expect(actual, label).toBeDefined();
	const apart = (((((actual ?? Number.NaN) - expected) % 360) + 540) % 360) - 180;
	expect(
		Math.abs(apart),
		`${label}: ${actual}, not ${expected} within ${tolerance}`,
	).toBeLessThanOrEqual(tolerance);
}

/** The frame the state gives the object named `name` on the current slide. */
export function frameOf(tool: Slides, name: string): Frame {
	const { left, top, width, height } = objectNamed(tool, name);
	return { left, top, width, height };
}

/** The frame that bounds `frames`. */
export function bounds(frames: readonly Frame[]): Frame {
	const left = Math.min(...frames.map((frame) => frame.left));
	const top = Math.min(...frames.map((frame) => frame.top));
	const right = Math.max(...frames.map((frame) => frame.left + frame.width));
	const bottom = Math.max(...frames.map((frame) => frame.top + frame.height));
	return { left, top, width: right - left, height: bottom - top };
}

// The Selection pane

/** The names the Selection pane lists, from the top. */
export function paneNames(tool: Slides): string[] {
	return tool.state().selectionPane.map((item) => item.name);
}

// Dialog settings

type SettingValue = number | string | boolean;

/** A setting as the spec lists it: the value its dialog opens with, and a number's range or a choice's options. */
export interface Setting {
	readonly default: SettingValue;
	readonly min?: number;
	readonly max?: number;
	readonly options?: readonly string[];
}

function anotherValue(setting: Setting): SettingValue {
	if (typeof setting.default === "boolean") return !setting.default;
	const option = setting.options?.find((each) => each !== setting.default);
	if (option !== undefined) return option;
	return setting.default === setting.max ? (setting.min ?? 0) : (setting.max ?? 0);
}

function shows(actual: unknown, expected: SettingValue): boolean {
	if (typeof actual === "number" && typeof expected === "number") {
		return Math.abs(actual - expected) <= 1e-6 * Math.max(1, Math.abs(expected));
	}
	return String(actual) === String(expected);
}

/** Expects the dialog of `command` to open with each setting at its default, and to show another value each allows once typed in. */
export async function expectSettings(
	tool: Slides,
	command: string,
	settings: Readonly<Record<string, Setting>>,
): Promise<void> {
	const opened = await dialogSettings(tool, command);
	for (const [name, setting] of Object.entries(settings)) {
		expect(
			shows(opened[name], setting.default),
			`${command} opens with ${name} at ${JSON.stringify(opened[name])}, not ${JSON.stringify(setting.default)}`,
		).toBe(true);
		const value = anotherValue(setting);
		const typed = await dialogSettings(tool, command, { [name]: value });
		expect(
			shows(typed[name], value),
			`${command} shows ${name} at ${JSON.stringify(typed[name])} after it is set to ${JSON.stringify(value)}`,
		).toBe(true);
	}
}
