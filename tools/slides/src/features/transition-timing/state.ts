import type { Openware } from "@openware/tool-sdk";
import { choice, optionalFlag, optionalNumberFrom } from "../../model/arguments.ts";
import { changeTransition } from "../../model/change-transition.ts";
import type { Arguments, Commands } from "../../model/command.ts";
import { commandDialog } from "../../model/command-dialog.ts";
import {
	changeSlides,
	currentSlide,
	documentPackage,
	isSelected,
	slides,
} from "../../model/document.ts";
import type { OfficePackage } from "../../model/package.ts";
import type { DrawnSlide } from "../../model/presentation.ts";
import { withoutUnusedParts } from "../../model/remove-slides.ts";
import { onSlide } from "../../model/slide-command.ts";
import { SOUND_NAMES, soundFile } from "../../model/sounds.ts";
import { LONGEST_TRANSITION, LONGEST_WAIT } from "../../model/transition.ts";
import {
	embedSound,
	loopsSound,
	NO_SOUND,
	type Sound,
	STOP_SOUND,
	STOPPING,
	soundName,
	startsSound,
	withLoop,
} from "../../model/transition-sound.ts";
import { withoutUnusedRelationships } from "../../model/unused-relationships.ts";
import { isWaveFile } from "../../model/wave-file.ts";
import type { XmlElement } from "../../model/xml.ts";
import { t } from "../../text.ts";

/** The shortest that a transition lasts, in seconds. */
export const SHORTEST_TRANSITION = 0.01;

/** What the Timing dialog offers for the sound besides a file. */
export const SOUND_CHOICES = [NO_SOUND, STOP_SOUND, ...SOUND_NAMES] as const;

export type SoundChoice = (typeof SOUND_CHOICES)[number];

/** The settings of the Timing dialog, as it shows them. */
export interface Timing {
	readonly duration: number;
	/** What the sound is called: one that the dialog offers, or a file's name. */
	readonly sound: string;
	readonly loop: boolean;
	readonly onMouseClick: boolean;
	/** The seconds after which the slide goes on by itself, or false when it does not. */
	readonly after: number | false;
}

/** The settings that a person changed in the dialog. */
export interface TypedTiming extends Partial<Omit<Timing, "sound">> {
	readonly sound?: SoundChoice;
	readonly files?: readonly Sound[];
}

/** The settings that a command gives. Those it leaves out are undefined. */
interface AskedTiming {
	readonly duration: number | undefined;
	readonly sound: typeof NO_SOUND | typeof STOP_SOUND | Sound | undefined;
	readonly loop: boolean | undefined;
	readonly onMouseClick: boolean | undefined;
	readonly after: number | false | undefined;
}

/** The kinds of relationship that a transition has: the one to its sound. */
const SOUND_KINDS: ReadonlySet<string> = new Set(["audio"]);

/** The dialog that sets the timing of the selected slides. */
export const timingDialog = commandDialog();

/** The WAV file that the argument files holds. Throws when it holds anything else. */
function givenFile(files: unknown): Sound {
	const [file]: readonly (Partial<Sound> | null | undefined)[] = Array.isArray(files) ? files : [];
	const { name, bytes } = file ?? {};
	if (typeof name !== "string" || !(bytes instanceof Uint8Array)) {
		throw new Error(t("problem.no-wave-file"));
	}
	if (!isWaveFile(bytes)) throw new Error(t("problem.wave-file", { file: name }));
	return { name, bytes };
}

function askedSound(args: Arguments): AskedTiming["sound"] {
	const name = choice(args, "sound", { choices: SOUND_CHOICES, usual: undefined });
	if (args.files !== undefined) return givenFile(args.files);
	if (name === undefined || name === NO_SOUND || name === STOP_SOUND) return name;
	return { name, bytes: soundFile(name) };
}

function askedAfter(args: Arguments): AskedTiming["after"] {
	if (args.after === false) return false;
	return optionalNumberFrom(args, "after", {
		label: t("timing.after"),
		least: 0,
		most: LONGEST_WAIT,
		problem: "problem.range",
	});
}

/** The settings that arguments give. Throws when one is not what it should be. */
function askedTiming(args: Arguments): AskedTiming {
	return {
		duration: optionalNumberFrom(args, "duration", {
			label: t("timing.duration"),
			least: SHORTEST_TRANSITION,
			most: LONGEST_TRANSITION,
			problem: "problem.range",
		}),
		sound: askedSound(args),
		loop: optionalFlag(args, "loop"),
		onMouseClick: optionalFlag(args, "onMouseClick"),
		after: askedAfter(args),
	};
}

function selectedSlides(): DrawnSlide[] {
	return slides().filter(isSelected);
}

/** Whether a selected slide has a transition, without which there is no duration to set. */
export function hasDuration(): boolean {
	return selectedSlides().some(({ transition }) => transition.effect !== null);
}

/** Whether a selected slide starts a sound once it has the one asked for. */
function willStartSound({ sound }: AskedTiming): boolean {
	if (sound !== undefined) return typeof sound === "object";
	return selectedSlides().some(({ transition }) => startsSound(transition.sound));
}

/** Throws when what is asked for has nothing to act on in the selected slides. */
function checkUse(asked: AskedTiming): void {
	if (asked.duration !== undefined && !hasDuration()) throw new Error(t("problem.no-duration"));
	if (asked.loop === true && !willStartSound(asked)) throw new Error(t("problem.no-sound"));
}

/** What a slide does with sounds once it has the one asked for, which the package given then holds. */
function changeSound(
	pack: OfficePackage,
	{ path, transition }: DrawnSlide,
	asked: AskedTiming,
): { pack: OfficePackage; action: XmlElement | undefined } {
	const { sound: before } = transition;
	const loop = asked.loop ?? loopsSound(before);
	if (asked.sound === undefined) return { pack, action: withLoop(before, loop) };
	if (asked.sound === NO_SOUND) return { pack, action: undefined };
	if (asked.sound === STOP_SOUND) return { pack, action: STOPPING };
	return embedSound(pack, path, asked.sound, loop);
}

/** The package with a slide having the timing asked for. */
function changeTiming(pack: OfficePackage, slide: DrawnSlide, asked: AskedTiming): OfficePackage {
	const { path, transition } = slide;
	const { duration, onMouseClick, after } = asked;
	const sounding = changeSound(pack, slide, asked);
	const changed = changeTransition(sounding.pack, path, {
		...transition,
		duration: duration ?? transition.duration,
		sound: sounding.action,
		onMouseClick: onMouseClick ?? transition.onMouseClick,
		after: after === undefined ? transition.after : after === false ? null : after,
	});
	return asked.sound === undefined
		? changed
		: withoutUnusedRelationships(changed, path, SOUND_KINDS);
}

function applyTiming(args: Arguments): void {
	const asked = askedTiming(args);
	const before = documentPackage();
	if (before === null) return;
	checkUse(asked);
	const changed = selectedSlides().reduce(
		(pack, slide) => changeTiming(pack, slide, asked),
		before,
	);
	if (changed !== before) changeSlides(withoutUnusedParts(changed, before));
}

/** Whether what the dialog shows for the sound is none that starts, which could loop. */
export function isSilent(sound: string): boolean {
	return sound === NO_SOUND || sound === STOP_SOUND;
}

/** What the dialog shows for the current slide once `typed` is typed into it. */
export function shownTiming(typed: TypedTiming): Timing {
	const transition = currentSlide()?.transition;
	const { files, ...settings } = typed;
	const shown: Timing = {
		duration: transition?.duration ?? 0,
		sound: soundName(transition?.sound),
		loop: loopsSound(transition?.sound),
		onMouseClick: transition?.onMouseClick ?? true,
		after: transition?.after ?? false,
		...settings,
	};
	const [file] = files ?? [];
	const sound = file?.name ?? shown.sound;
	return { ...shown, sound, loop: shown.loop && !isSilent(sound) };
}

/** The settings among arguments that are given, without those left out. Throws when one is not what it should be. */
function typedTiming(args: Arguments): TypedTiming {
	askedTiming(args);
	return Object.fromEntries(Object.entries(args).filter(([, value]) => value !== undefined));
}

/** Asks for a WAV file. Gives undefined when the person chooses none. */
export async function chooseSound(openware: Openware): Promise<Sound | undefined> {
	const [file] = await openware.files.open({ accept: [".wav"] }).catch(() => []);
	return file && { name: file.name, bytes: new Uint8Array(file.data) };
}

export const commands: Commands = {
	"transition.timing": {
		...onSlide(applyTiming),
		dialog: (typed) => ({ ...shownTiming(typedTiming(typed)) }),
	},
};
