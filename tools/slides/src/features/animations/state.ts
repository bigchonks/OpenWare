import type { SlidesPreview } from "@openware/tool-sdk/headless";
import {
	type ChosenEffect,
	canPlayApart,
	withDelay,
	withDuration,
	withEffect,
	withOptions,
	withStart,
} from "../../model/animate-objects.ts";
import { animatedObject } from "../../model/animated-object.ts";
import { choice, finiteNumber, givenChoice, givenText } from "../../model/arguments.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { commandDialog } from "../../model/command-dialog.ts";
import { idOf } from "../../model/copy-objects.ts";
import { changeSlides, currentSlide, documentPackage } from "../../model/document.ts";
import { drawnState } from "../../model/drawn-state.ts";
import {
	dialogChoices,
	EFFECT_CLASSES,
	type EffectChoice,
	type EffectClass,
	menuEffects,
	namedEffect,
} from "../../model/effect-gallery.ts";
import { type Effect, effectsOf, TEXT_SEQUENCES, type TextSequence } from "../../model/effects.ts";
import { selectedObjects } from "../../model/object-selection.ts";
import type { DrawnObject } from "../../model/objects.ts";
import { readPart, withPart } from "../../model/package.ts";
import { effectsPreview, startEffectsPreview } from "../../model/preview.ts";
import { type SlideEffect, slideEffects } from "../../model/slide-effects.ts";
import { START_NAMES } from "../../model/start-names.ts";
import { switchTaskPane } from "../../model/task-pane.ts";
import type { XmlElement } from "../../model/xml.ts";
import { t } from "../../text.ts";
import { withChosenOption } from "./logic/with-chosen-option.ts";

/** The shortest and the longest time that an effect can last, in seconds, and the longest that it can wait. */
export const DURATIONS = { least: 0.01, most: 59 } as const;
export const DELAYS = { least: 0, most: 59 } as const;

/** The dialogs with every effect of a class. */
export const effectDialogs: Readonly<Record<EffectClass, ReturnType<typeof commandDialog>>> = {
	entrance: commandDialog(),
	emphasis: commandDialog(),
	exit: commandDialog(),
};

/** The selected objects that can have effects: those of the slide itself, as one inside a group moves with the group. */
function animatedObjects(): DrawnObject[] {
	const onSlide = new Set(currentSlide()?.objects);
	return selectedObjects().filter((object) => onSlide.has(object));
}

/** The effects of the selected objects, in the order they play. */
function selectedEffects(): SlideEffect[] {
	const ids = new Set(animatedObjects().map(idOf));
	const effects = currentSlide()?.effects ?? [];
	return slideEffects(effects.filter(({ target }) => ids.has(target)));
}

/** Changes the animation of the current slide, whose root element `change` gives anew. */
function changeAnimation(change: (root: XmlElement) => XmlElement): void {
	const [pack, slide] = [documentPackage(), currentSlide()];
	if (pack === null || slide === undefined) return;
	changeSlides(withPart(pack, slide.path, change(readPart(pack, slide.path))));
}

/** Whether the selected objects all have text, which some effects need. */
function haveText(): boolean {
	return animatedObjects().every((object) => canPlayApart(animatedObject(object)));
}

/** The effect that the arguments of animation.apply name, or null for None. Throws when there is none that the selected objects can have. */
function givenEffect(args: Arguments): EffectChoice | null {
	const name = givenText(args, "effect");
	const kind = choice(args, "class", { choices: [...EFFECT_CLASSES, "path"], usual: undefined });
	if (name === "None") return null;
	const found = kind === undefined || kind === "path" ? undefined : namedEffect(kind, name);
	if (found === undefined) throw new Error(t("problem.no-effect", { name: name.slice(0, 80) }));
	if (found.effect.isForText && !haveText()) throw new Error(t("problem.effect-for-text"));
	return found;
}

function applyEffect(args: Arguments): void {
	const effect = givenEffect(args);
	if (effect === null && selectedEffects().length === 0) return;
	const objects = animatedObjects().map(animatedObject);
	changeAnimation((root) => withEffect(root, objects, effect));
}

/** The options that Effect Options offers for an effect, in their lists, without the sequences of its text. */
function optionLists({ effect }: SlideEffect): readonly (readonly string[])[] {
	return effect?.options ?? [];
}

/** Whether the text of a selected object with an effect can play apart from it. */
function offersSequences({ target, effect }: SlideEffect): boolean {
	const object = animatedObjects().find((each) => idOf(each) === target);
	return object !== undefined && effect !== undefined && canPlayApart(animatedObject(object));
}

/** Sets an option of an effect, or how its text plays. Gives the same effect where it has no such option. */
function withOption(before: ChosenEffect, option: string): ChosenEffect {
	const { effect, chosen } = before;
	const sequence = TEXT_SEQUENCES.find((each) => each === option);
	if (sequence !== undefined) return { ...before, sequence };
	if (!effect.options.flat().includes(option)) return before;
	const { options, usual } = effect;
	return { ...before, chosen: withChosenOption(options, { chosen, usual }, option) };
}

function applyOption(args: Arguments): void {
	const effects = selectedEffects();
	const sequences = effects.some(offersSequences) ? TEXT_SEQUENCES : [];
	const options = new Set([...effects.flatMap((each) => optionLists(each).flat()), ...sequences]);
	const option = givenChoice(args, "option", [...options]);
	const objects = animatedObjects().map(animatedObject);
	changeAnimation((root) =>
		objects.reduce(
			(current, object) => withOptions(current, object, (before) => withOption(before, option)),
			root,
		),
	);
}

/** When an effect starts that the menu calls `name`. */
function startNamed(name: string): Effect["start"] {
	const starts = ["click", "with", "after"] as const;
	return starts.find((start) => START_NAMES[start] === name) ?? "click";
}

function applyStart(args: Arguments): void {
	const start = startNamed(givenChoice(args, "start", Object.values(START_NAMES)));
	const objects = animatedObjects().map(animatedObject);
	changeAnimation((root) => withStart(root, objects, start));
}

/** The number of seconds that an argument gives, within bounds. Throws when it holds anything else. */
function givenSeconds(args: Arguments, { least, most }: { least: number; most: number }): number {
	const seconds = finiteNumber(args, "seconds");
	if (seconds >= least && seconds <= most) return seconds;
	throw new Error(t("problem.range", { name: "seconds", least, most }));
}

/** The ids of the selected objects. */
function selectedIds(): ReadonlySet<string> {
	return new Set(animatedObjects().map(idOf));
}

function applyDuration(args: Arguments): void {
	const seconds = givenSeconds(args, DURATIONS);
	if (!hasLastingEffect()) throw new Error(t("problem.no-effect-duration"));
	changeAnimation((root) => withDuration(root, selectedIds(), seconds));
}

function applyDelay(args: Arguments): void {
	const seconds = givenSeconds(args, DELAYS);
	changeAnimation((root) => withDelay(root, selectedIds(), seconds));
}

/** Whether a selected effect takes any time, which Appear and Disappear do not. */
export function hasLastingEffect(): boolean {
	return selectedEffects().some(({ first }) => first.duration > 0);
}

/** Plays the effects of the current slide in the slide editor. */
function preview(): void {
	startEffectsPreview(currentSlide()?.effects ?? []);
}

/** The effects that the slide editor plays as the session's state tells them, or null while none play. */
export function previewState(): SlidesPreview | null {
	const playing = effectsPreview();
	if (playing === null) return null;
	const { slide, looksOf } = playing;
	const objects = slide.objects.map((object) => drawnState(object, looksOf(object)));
	return { kind: "effects", transition: null, objects };
}

/** Plays an effect on the selected objects in the slide editor, without giving it to them. */
export function previewChoice(chosen: EffectChoice): void {
	const [pack, slide] = [documentPackage(), currentSlide()];
	if (pack === null || slide === undefined) return;
	const root = withEffect(
		readPart(pack, slide.path),
		animatedObjects().map(animatedObject),
		chosen,
	);
	const ids = selectedIds();
	startEffectsPreview(effectsOf(root).filter(({ target }) => ids.has(target)));
}

/** What a list of the menu shows of a choice: whether it is the one the first selected object has, and whether it cannot be chosen. */
interface ShownChoice {
	readonly name: string;
	readonly isChosen: boolean;
	readonly isDisabled: boolean;
}

/** The effects that the menu of a class lists. */
export function animationChoices(kind: EffectClass): ShownChoice[] {
	const shown = selectedEffects()[0]?.effect;
	const isWithText = haveText();
	return menuEffects(kind).map((effect) => ({
		name: effect.name,
		isChosen: effect === shown,
		isDisabled: effect.isForText && !isWithText,
	}));
}

/** The effects that the dialog of a class offers for the selected objects, in their groups. */
export function offeredEffects(kind: EffectClass): ReturnType<typeof dialogChoices> {
	const isWithText = haveText();
	return dialogChoices(kind).filter(({ effect }) => isWithText || !effect.isForText);
}

/** Whether objects are selected that have no effect. */
export function isWithoutEffect(): boolean {
	return animatedObjects().length > 0 && selectedEffects().length === 0;
}

/** The options of the first selected effect, those of its text after its own. */
export function animationOptions(): {
	name: string;
	isChosen: boolean;
}[] {
	const [shown] = selectedEffects();
	if (shown === undefined) return [];
	const own = optionLists(shown)
		.flat()
		.map((name) => ({ name, isChosen: shown.chosen.includes(name) }));
	const sequences: readonly TextSequence[] = offersSequences(shown) ? TEXT_SEQUENCES : [];
	return [
		...own,
		...sequences.map((name) => ({
			name,
			isChosen: name === shown.first.sequence,
		})),
	];
}

/** When the first selected effect starts, how long it waits and how long it lasts, or undefined without one. */
export function shownTiming():
	| { start: (typeof START_NAMES)[keyof typeof START_NAMES]; delay: number; duration: number }
	| undefined {
	const [shown] = selectedEffects();
	if (shown === undefined) return undefined;
	const { start, delay, duration } = shown.first;
	return { start: START_NAMES[start], delay, duration };
}

/** A command on the selected effects, disabled while there are none. */
function onEffects(run: Command["run"]): Command {
	return { run, disabled: () => selectedEffects().length === 0 };
}

export const commands: Commands = {
	"animation.apply": { run: applyEffect, disabled: () => animatedObjects().length === 0 },
	"animation.effect-option": {
		run: applyOption,
		disabled: () => animationOptions().length === 0,
	},
	"animation.start": onEffects(applyStart),
	"animation.duration": onEffects(applyDuration),
	"animation.delay": onEffects(applyDelay),
	"animation.preview": {
		run: preview,
		disabled: () => (currentSlide()?.effects.length ?? 0) === 0,
		// It changes nothing that Repeat could do again.
		repeats: () => null,
	},
	"animation.pane": { run: (args) => switchTaskPane("animation-pane", args) },
};
