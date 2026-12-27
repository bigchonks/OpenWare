import { createSignal } from "solid-js";
import { currentSlide, documentPackage, presentation } from "./document.ts";
import type { PlayedEffect } from "./effect-look.ts";
import type { Effect } from "./effects.ts";
import { type LooksOf, objectLooks } from "./object-looks.ts";
import type { OfficePackage } from "./package.ts";
import type { DrawnSlide } from "./presentation.ts";
import { type Scheduled, scheduleEffects } from "./schedule-effects.ts";
import { view } from "./view.ts";

/** An effect with the time that it starts at in a preview, in seconds. */
interface Cue {
	readonly effect: Effect;
	readonly at: number;
}

/** What the slide editor plays of the current slide. */
interface Preview {
	/** The presentation as it was when the preview started. A change to it ends the preview. */
	readonly pack: OfficePackage | null;
	/** The path of the slide that it plays on. */
	readonly path: string;
	/** The effects that play, or null while the slide's transition does. */
	readonly cues: readonly Cue[] | null;
	readonly duration: number;
	/** The time since it started, in seconds. */
	readonly elapsed: number;
	/** Counts the previews, so that starting the same one again starts it anew. */
	readonly number: number;
}

/** The time that rounding may leave of a preview at its end, in seconds. */
const ROUNDING = 1e-6;

const [preview, setPreview] = createSignal<Preview | null>(null);

/** Whether the view that shows now has the slide editor, where previews play. */
function hasSlideEditor(): boolean {
	return view() === "normal" || view() === "outline";
}

/** What plays in the slide editor now and the slide it is on, or null while nothing does. */
function playingNow(): { playing: Preview; slide: DrawnSlide } | null {
	const [playing, slide] = [preview(), currentSlide()];
	if (playing === null || slide?.path !== playing.path || !hasSlideEditor()) return null;
	return playing.pack === documentPackage() ? { playing, slide } : null;
}

/** The slide whose transition plays in the slide editor and the share of it played, from 0, or null while none plays. */
export function transitionPreview(): {
	readonly slide: DrawnSlide;
	readonly share: number;
	readonly number: number;
} | null {
	const now = playingNow();
	if (now === null || now.playing.cues !== null) return null;
	const { elapsed, duration, number } = now.playing;
	return { slide: now.slide, share: elapsed / duration, number };
}

/** The slide whose effects play in the slide editor and how they draw its objects now, or null while none play. */
export function effectsPreview(): { readonly slide: DrawnSlide; readonly looksOf: LooksOf } | null {
	const now = playingNow();
	const size = presentation()?.size;
	if (now === null || now.playing.cues === null || size === undefined) return null;
	const { cues, elapsed } = now.playing;
	const played = cues.map(
		({ effect, at }): PlayedEffect => ({ effect, time: at > elapsed ? null : elapsed - at }),
	);
	return { slide: now.slide, looksOf: (object) => objectLooks(object, played, size) };
}

function start({ cues, duration }: Pick<Preview, "cues" | "duration">): void {
	const slide = currentSlide();
	if (slide === undefined || !hasSlideEditor()) return;
	setPreview((before) => ({
		pack: documentPackage(),
		path: slide.path,
		cues,
		duration,
		elapsed: 0,
		number: (before?.number ?? 0) + 1,
	}));
}

/** Plays the current slide's transition in the slide editor from its start, where that shows. */
export function startPreview(): void {
	const duration = currentSlide()?.transition.duration ?? 0;
	if (duration > 0) start({ cues: null, duration });
}

/** What plays together after one click: the effects of a step, or those that a click on an object starts. */
function partsOf(scheduled: readonly Scheduled<Effect>[]): Scheduled<Effect>[][] {
	const parts = new Map<string, Scheduled<Effect>[]>();
	const inOrder = [
		...scheduled.filter(({ step }) => step !== null),
		...scheduled.filter(({ step }) => step === null),
	];
	for (const effect of inOrder) {
		const key = `${effect.step} ${effect.trigger}`;
		parts.set(key, [...(parts.get(key) ?? []), effect]);
	}
	return [...parts.values()];
}

/** Plays effects of the current slide in the slide editor, each click step as soon as the one before is over. */
export function startEffectsPreview(effects: readonly Effect[]): void {
	const cues: Cue[] = [];
	let end = 0;
	for (const part of partsOf(scheduleEffects(effects))) {
		const from = end;
		cues.push(...part.map((effect) => ({ effect, at: from + effect.startsAt })));
		end = Math.max(end, ...part.map(({ startsAt, duration }) => from + startsAt + duration));
	}
	if (cues.length > 0) start({ cues, duration: end });
}

/** Stops what the slide editor plays. */
export function endPreview(): void {
	setPreview(null);
}

/** Lets time pass in what the slide editor plays, in seconds, which ends once it is over. */
export function passPreviewTime(seconds: number): void {
	setPreview((playing) => {
		if (playing === null) return null;
		const elapsed = playing.elapsed + seconds;
		return elapsed > playing.duration - ROUNDING ? null : { ...playing, elapsed };
	});
}
