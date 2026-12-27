import type { SlidesPreview } from "@openware/tool-sdk/headless";
import { givenText } from "../../model/arguments.ts";
import { changeTransition } from "../../model/change-transition.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import {
	changeSlides,
	currentSlide,
	documentPackage,
	presentation,
	slides,
} from "../../model/document.ts";
import { drawnState } from "../../model/drawn-state.ts";
import { objectLooks } from "../../model/object-looks.ts";
import { relationshipsOf } from "../../model/package.ts";
import type { DrawnSlide } from "../../model/presentation.ts";
import { startPreview, transitionPreview } from "../../model/preview.ts";
import { selectedPaths } from "../../model/selected-slides.ts";
import { onSlide } from "../../model/slide-command.ts";
import { type SlideTransition, withChoice } from "../../model/transition.ts";
import { copyTransition } from "../../model/transition-copies.ts";
import {
	optionGroups,
	TRANSITION_GROUPS,
	TRANSITION_NAMES,
	type TransitionChoice,
	type TransitionGroup,
	type TransitionName,
	type TransitionOption,
	transitionGroup,
	usualChoice,
	usualDuration,
} from "../../model/transition-gallery.ts";
import { loopsSound } from "../../model/transition-sound.ts";
import { findChild } from "../../model/xml.ts";
import { t } from "../../text.ts";
import { withOption } from "./logic/with-option.ts";

/** What the menu calls no transition. */
const NONE = "None";

/** The transition of the current slide that the menu lists, or undefined for none or another one. */
function currentChoice(): TransitionChoice | undefined {
	return currentSlide()?.transition.choice;
}

/** Whether the current slide has a transition, of the menu or not. */
function hasTransition(): boolean {
	return (currentSlide()?.transition.effect ?? null) !== null;
}

/** Changes the transitions of the selected slides as `change` tells, then plays that of the current one. */
function changeSelected(change: (transition: SlideTransition) => SlideTransition): void {
	const before = documentPackage();
	if (before === null) return;
	const selected = new Set(selectedPaths());
	const pack = slides()
		.filter(({ path }) => selected.has(path))
		.reduce(
			(current, { path, transition }) => changeTransition(current, path, change(transition)),
			before,
		);
	if (pack !== before) changeSlides(pack);
	startPreview();
}

function applyTransition(args: Arguments): void {
	const given = givenText(args, "transition");
	const name = TRANSITION_NAMES.find((each) => each === given);
	if (name === undefined && given !== NONE) {
		throw new Error(t("problem.no-transition", { name: given.slice(0, 80) }));
	}
	const choice = name === undefined ? null : usualChoice(name);
	const duration = name === undefined ? 0 : usualDuration(name);
	changeSelected((transition) => withChoice(transition, choice, duration));
}

/** The option of the current slide's transition that an argument names. Throws when it has none of that name. */
function givenOption(args: Arguments): TransitionOption {
	const given = givenText(args, "option");
	const choice = currentChoice();
	const options = choice === undefined ? [] : optionGroups(choice.name).flat();
	const option = options.find((each) => each === given);
	if (option !== undefined) return option;
	throw new Error(t("problem.choice", { name: "option", choices: options.join(", ") }));
}

function applyOption(args: Arguments): void {
	const option = givenOption(args);
	changeSelected((transition) => {
		const { choice, duration } = transition;
		const changed = choice && withOption(choice, optionGroups(choice.name), option);
		return changed === undefined ? transition : withChoice(transition, changed, duration);
	});
}

function applyToAll(): void {
	const [pack, slide] = [documentPackage(), currentSlide()];
	if (pack === null || slide === undefined) return;
	const others = slides().filter((each) => each !== slide);
	const changed = copyTransition(
		pack,
		slide.path,
		others.map(({ path }) => path),
	);
	if (changed !== pack) changeSlides(changed);
}

/** The effect options of the current slide's transition, and which of them are chosen. */
export function optionChoices(): { option: TransitionOption; isChosen: boolean }[] {
	const choice = currentChoice();
	if (choice === undefined) return [];
	return optionGroups(choice.name)
		.flat()
		.map((option) => ({ option, isChosen: choice.options.includes(option) }));
}

/** The transitions of the menu by submenu, and which one the current slide has. */
export function transitionChoices(): {
	group: TransitionGroup;
	transitions: { name: TransitionName; isChosen: boolean }[];
}[] {
	const chosen = currentChoice()?.name;
	return TRANSITION_GROUPS.map((group) => ({
		group,
		transitions: TRANSITION_NAMES.filter((name) => transitionGroup(name) === group).map((name) => ({
			name,
			isChosen: name === chosen,
		})),
	}));
}

/** What the current slide has of the transitions that no submenu lists: none, or one that another editor made. */
export function unlistedTransition(): "none" | "existing" | undefined {
	if (currentSlide() === undefined || currentChoice() !== undefined) return undefined;
	return hasTransition() ? "existing" : "none";
}

/** The slide whose transition into `slide` starts from it in the show, or undefined for the first one. */
export function slideBefore(slide: DrawnSlide): DrawnSlide | undefined {
	const all = slides();
	return all.slice(0, all.indexOf(slide)).findLast(({ hidden }) => !hidden);
}

/** The sound that the last transition started. */
let playing: HTMLAudioElement | null = null;

/** Stops the sound that a transition started. */
export function stopSound(): void {
	if (playing === null) return;
	playing.pause();
	URL.revokeObjectURL(playing.src);
	playing = null;
}

/** The bytes of the sound that a slide's transition starts, if its file holds one. */
function soundBytes({ path, transition }: DrawnSlide): Uint8Array | undefined {
	const pack = documentPackage();
	const id = findChild(transition.sound, "p:stSnd/p:snd")?.attributes["r:embed"];
	if (pack === null || id === undefined) return undefined;
	const target = relationshipsOf(pack, path).find((each) => each.id === id)?.target;
	const part = pack.parts.get(target ?? "");
	return part instanceof Uint8Array ? part : undefined;
}

/** Starts the sound of the transition into a slide in place of the one before, or only stops that where the transition says so. A sound that cannot be played is left out. */
export function playSound(slide: DrawnSlide): void {
	const { sound } = slide.transition;
	if (sound === undefined) return;
	stopSound();
	const bytes = soundBytes(slide);
	if (bytes === undefined) return;
	playing = new Audio(URL.createObjectURL(new Blob([bytes.slice()], { type: "audio/wav" })));
	playing.loop = loopsSound(sound);
	playing.play().catch(() => undefined);
}

/** The transition that the slide editor plays as the session's state tells it, or null while nothing plays. */
export function previewState(): SlidesPreview | null {
	const preview = transitionPreview();
	if (preview === null) return null;
	const size = presentation()?.size ?? { width: 0, height: 0 };
	const objects = preview.slide.objects.map((object) =>
		drawnState(object, objectLooks(object, [], size)),
	);
	return { kind: "transition", transition: preview.share, objects };
}

/** Plays the transition again, which changes nothing that Repeat could do. */
const preview: Command = {
	run: startPreview,
	disabled: () => !hasTransition(),
	repeats: () => null,
};

export const commands: Commands = {
	"transition.apply": onSlide(applyTransition),
	"transition.effect-option": {
		run: applyOption,
		disabled: () => optionChoices().length === 0,
	},
	"transition.apply-all": onSlide(applyToAll),
	"transition.preview": preview,
};
