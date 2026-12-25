import { createSignal } from "solid-js";
import { choice, optionalNumberFrom } from "../../model/arguments.ts";
import { sessionAsking } from "../../model/asking-session.ts";
import { withPageSetup } from "../../model/change-slide-size.ts";
import { type Arguments, type Command, type Commands, Question } from "../../model/command.ts";
import { commandDialog } from "../../model/command-dialog.ts";
import { changeSlides, documentPackage, presentation } from "../../model/document.ts";
import type { Presentation } from "../../model/presentation.ts";
import type { Session } from "../../model/session.ts";
import {
	hasPresetSize,
	type PresetName,
	presetNamed,
	presetOf,
	SLIDE_PRESETS,
} from "../../model/slide-presets.ts";
import { t } from "../../text.ts";
import { contentScale, type Fit, type SizeChange } from "./logic/content-scale.ts";

export type Orientation = "portrait" | "landscape";
export type SlidesFor = PresetName | "Custom";

/** What the Slide Size dialog sets. Lengths are in points. */
export interface SizeSettings {
	readonly slidesFor: SlidesFor;
	readonly width: number;
	readonly height: number;
	readonly numberFrom: number;
	readonly orientation: Orientation;
	readonly notesOrientation: Orientation;
}

type Sides = Pick<SizeSettings, "width" | "height">;

/** The settings that a person typed, or that a command is given. */
type TypedSettings = { readonly [Name in keyof SizeSettings]?: SizeSettings[Name] | undefined };

/** What Slides sized for lists, in order. */
const SIZES: readonly SlidesFor[] = [...SLIDE_PRESETS.map(({ name }) => name), "Custom"];
const ORIENTATIONS: readonly Orientation[] = ["portrait", "landscape"];
const FITS: readonly Fit[] = ["maximise", "ensure-fit"];

/** The shortest and longest side of slides, in points, and the last number that the first slide may have. */
export const LEAST_SIDE = 72;
export const MOST_SIDE = 4032;
export const MOST_NUMBER = 9999;

/** The sizes that Design > Slide Size offers by themselves. */
const STANDARD = { slidesFor: "On-screen Show (4:3)", width: 720, height: 540 } as const;
const WIDESCREEN = { slidesFor: "Widescreen", width: 960, height: 540 } as const;

function turned({ width, height }: Sides): Sides {
	return { width: height, height: width };
}

/** Which way a page lies. One that is square, or whose sides are not typed yet, lies as `usual`. */
function orientationOf({ width, height }: Sides, usual: Orientation): Orientation {
	if (width > height) return "landscape";
	return width < height ? "portrait" : usual;
}

function inOrientation(sides: Sides, orientation: Orientation): Sides {
	return orientationOf(sides, orientation) === orientation ? sides : turned(sides);
}

/** The settings that the open presentation has. */
export function sizeSettings(): SizeSettings {
	const open = presentation();
	const { width, height } = open?.size ?? WIDESCREEN;
	return {
		slidesFor: presetOf({ width, height }, open?.sizeType),
		width,
		height,
		numberFrom: open?.firstNumber ?? 1,
		orientation: orientationOf({ width, height }, "landscape"),
		notesOrientation: orientationOf(open?.notesSize ?? { width: 0, height: 0 }, "portrait"),
	};
}

/** What Slides sized for reads: a side that was typed makes it Custom, unless it is the named size's own. */
function sizedFor(before: SizeSettings, typed: TypedSettings, sides: Sides): SlidesFor {
	if (typed.width === undefined && typed.height === undefined) {
		return typed.slidesFor ?? before.slidesFor;
	}
	const preset = presetNamed(typed.slidesFor ?? "Custom");
	const isPreset = preset !== undefined && hasPresetSize(sides, preset);
	return isPreset ? (typed.slidesFor ?? "Custom") : "Custom";
}

/** The dialog's settings once `typed` is typed into it: a named size sets both sides, and another orientation swaps them. */
export function withTyped(before: SizeSettings, typed: TypedSettings): SizeSettings {
	const preset = typed.slidesFor === undefined ? undefined : presetNamed(typed.slidesFor);
	const chosen = preset === undefined ? before : inOrientation(preset, before.orientation);
	const sides = { width: typed.width ?? chosen.width, height: typed.height ?? chosen.height };
	const orientation = typed.orientation ?? orientationOf(sides, before.orientation);
	return {
		slidesFor: sizedFor(before, typed, sides),
		...inOrientation(sides, orientation),
		numberFrom: Math.round(typed.numberFrom ?? before.numberFrom),
		orientation,
		notesOrientation: typed.notesOrientation ?? before.notesOrientation,
	};
}

/** The settings that a command is given. Throws when one is none that the dialog takes. */
function givenSettings(args: Arguments): TypedSettings {
	const side = (name: "width" | "height") =>
		optionalNumberFrom(args, name, {
			label: t(`slide-size.${name}`),
			least: LEAST_SIDE,
			most: MOST_SIDE,
			problem: "problem.range-points",
		});
	return {
		slidesFor: choice(args, "slidesFor", { choices: SIZES, usual: undefined }),
		width: side("width"),
		height: side("height"),
		numberFrom: optionalNumberFrom(args, "numberFrom", {
			label: t("slide-size.number-from"),
			least: 0,
			most: MOST_NUMBER,
			problem: "problem.range",
		}),
		orientation: choice(args, "orientation", { choices: ORIENTATIONS, usual: undefined }),
		notesOrientation: choice(args, "notesOrientation", {
			choices: ORIENTATIONS,
			usual: undefined,
		}),
	};
}

/** How far the product of the two ratios may be below 1 for slides that are only turned, but for rounding. */
const TURNED = 0.999;

/** The one of the two ratios that changes the text of layouts less, or the smaller where both do as much, for slides that hold nothing to ask about. */
function lesserChange({ across, down }: SizeChange): number {
	const isLargerNearer = across * down < TURNED;
	return isLargerNearer ? Math.max(across, down) : Math.min(across, down);
}

/** How many times larger the content becomes on slides of another size. Throws the question of Scale Content when that has to be answered first. */
function askedScale(open: Presentation, { width, height }: Sides, fit: Fit | undefined): number {
	const change = { across: width / open.size.width, down: height / open.size.height };
	const scale = contentScale(change, fit);
	if (scale !== undefined) return scale;
	if (open.slides.some((slide) => slide.objects.length > 0)) {
		throw new Question(t("scale-content.question"));
	}
	return lesserChange(change);
}

function isSame(one: SizeSettings, other: SizeSettings): boolean {
	const names = Object.keys(one) as (keyof SizeSettings)[];
	return names.every((name) => one[name] === other[name]);
}

/** Gives the slides and notes pages the size and numbers that `settings` tells. */
function setUpPages(settings: SizeSettings, args: Arguments): void {
	const fit = choice(args, "fit", { choices: FITS, usual: undefined });
	const [pack, open] = [documentPackage(), presentation()];
	if (pack === null || open === null || isSame(settings, sizeSettings())) return;
	const size = { width: settings.width, height: settings.height };
	changeSlides(
		withPageSetup(pack, {
			size,
			type: presetNamed(settings.slidesFor)?.type,
			notesSize: inOrientation(open.notesSize, settings.notesOrientation),
			firstNumber: settings.numberFrom,
			contentScale: askedScale(open, size, fit),
		}),
	);
}

/** A command that sets up the pages, and so is disabled while no presentation is open. */
function onPages(settings: (args: Arguments) => SizeSettings): Command {
	return {
		run: (args) => setUpPages(settings(args), args),
		disabled: () => presentation() === null,
	};
}

function typedSettings(args: Arguments): SizeSettings {
	return withTyped(sizeSettings(), givenSettings(args));
}

export const commands: Commands = {
	"design.slide-size-standard": onPages(() => ({
		...sizeSettings(),
		...STANDARD,
		orientation: "landscape",
	})),
	"design.slide-size-widescreen": onPages(() => ({
		...sizeSettings(),
		...WIDESCREEN,
		orientation: "landscape",
	})),
	"design.slide-size": {
		...onPages(typedSettings),
		dialog: (typed) => ({ ...typedSettings(typed) }),
	},
};

/** The Slide Size dialog, which runs design.slide-size. */
export const slideSizeDialog = commandDialog();

/** The two sizes that the menu offers, each with whether the slides have it now. */
export function menuSizes() {
	const { width, height } = sizeSettings();
	const has = (sides: Sides) => width === sides.width && height === sides.height;
	return [
		{
			label: t("slide-size.standard"),
			command: "design.slide-size-standard",
			isCurrent: has(STANDARD),
		},
		{
			label: t("slide-size.widescreen"),
			command: "design.slide-size-widescreen",
			isCurrent: has(WIDESCREEN),
		},
	];
}

/** What goes on once Scale Content is answered, or null while it is closed. */
const [waiting, setWaiting] = createSignal<((fit: Fit) => void) | null>(null);

/** Whether the Scale Content dialog is open. */
export function isAskingScale(): boolean {
	return waiting() !== null;
}

/** The session for commands that change the slide size: one that has to know how to scale the content asks it in the Scale Content dialog, and runs once that is answered. */
export function scalingSession(session: Session): Session {
	return sessionAsking(session, (command, args) => {
		// The alert shows any problem that it meets.
		setWaiting(() => (fit) => void session.run(command, { ...args, fit }).catch(() => undefined));
	});
}

/** Closes Scale Content, and changes the size where a person chose how to scale the content. */
export function answerScale(fit: Fit | null): void {
	const proceed = waiting();
	setWaiting(null);
	if (fit !== null) proceed?.(fit);
}
