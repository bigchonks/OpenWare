import { batch, createSignal } from "solid-js";
import type { Arguments } from "./command.ts";
import { mergePackages } from "./merge-packages.ts";
import type { OfficePackage } from "./package.ts";
import type { Place } from "./place.ts";

/** The presentation at some time, and what was selected in it. */
export interface Moment {
	readonly pack: OfficePackage;
	readonly place: Place;
}

/** One change to the presentation, which Undo takes back whole. */
export interface Step {
	/** The id of the command that made the change. */
	readonly command: string;
	/** What Repeat runs the command with, or null where it cannot be repeated. */
	readonly repeats: Arguments | null;
	readonly before: Moment;
	/** What the command left selected, once it is done. */
	after: Place;
	/** The presentation as the step left it, once others have changed it since. */
	end?: OfficePackage;
}

/** A step that was undone, with the presentation as it left it. */
interface UndoneStep {
	readonly step: Step;
	readonly pack: OfficePackage;
}

/** A command that is running, and the step that its change made, if it made one yet. */
interface Running {
	readonly command: string;
	readonly repeats: Arguments | null;
	/** Whether its change goes on with the last step, as typing one more letter does, and so becomes part of it. */
	readonly goesOn: boolean;
	step?: Step;
}

/** The changes made to the open presentation, the newest at the end. */
const [past, setPast] = createSignal<readonly Step[]>([]);
/** The changes undone since the last one was made, the next one to redo first. */
const [undone, setUndone] = createSignal<readonly UndoneStep[]>([]);

export { past, undone };

let running: Running | null = null;

/** Starts an empty history, as a presentation just opened has. */
export function clearHistory(): void {
	batch(() => {
		setPast([]);
		setUndone([]);
	});
}

/** Notes that a command runs, so that all it changes becomes one step. Gives what to call with the selection it leaves, once it is done. */
export function startStep(given: Omit<Running, "step">): (after: Place) => void {
	const outer = running;
	const own: Running = { ...given };
	running = own;
	return (after) => {
		if (own.step !== undefined) own.step.after = after;
		running = outer;
	};
}

/** Makes a change that belongs to the step made before, such as fitting a text box to what was typed. */
export function withoutStep(change: () => void): void {
	const outer = running;
	running = null;
	try {
		change();
	} finally {
		running = outer;
	}
}

/** Records that the running command changes the presentation from what it is `before`. Nothing is left to redo then. */
export function recordChange(before: Moment): void {
	if (running === null || running.step !== undefined) return;
	const { command, repeats, goesOn } = running;
	const last = goesOn ? past().at(-1) : undefined;
	const step: Step = { command, repeats, before: last?.before ?? before, after: before.place };
	running.step = step;
	setPast((steps) => [...(last === undefined ? steps : steps.slice(0, -1)), step]);
	setUndone([]);
}

/** Notes that others changed the presentation from what it was `before`, which is no step of this history. The last step left it as that. */
export function noteOthersChange(before: OfficePackage): void {
	const last = past().at(-1);
	if (last !== undefined) last.end ??= before;
}

/** Forgets the last step, which came to nothing. */
export function dropLastStep(): void {
	setPast((steps) => steps.slice(0, -1));
}

/** A step that was taken back or made again, with the presentation before that and after it. */
interface Turn {
	readonly step: Step;
	readonly from: OfficePackage;
	readonly pack: OfficePackage;
}

/** Moves the last step to those undone. Gives undefined when there is none. */
function takeBackLast(now: OfficePackage): Turn | undefined {
	const step = past().at(-1);
	if (step === undefined) return undefined;
	const { before, end = now } = step;
	const pack = end === now ? before.pack : mergePackages(end, before.pack, now);
	setPast((steps) => steps.slice(0, -1));
	setUndone((steps) => [{ step, pack: end }, ...steps]);
	// What others changed is now after the step before.
	if (pack !== before.pack) noteOthersChange(before.pack);
	return { step, from: now, pack };
}

/** Moves the last `count` steps to those undone. Gives the oldest of them, or undefined when there are none. `now` is the presentation as it is, and what others changed in it stays. */
export function takeBack(count: number, now: OfficePackage): Turn | undefined {
	let oldest: Turn | undefined;
	for (let left = count; left > 0; left -= 1) oldest = takeBackLast(oldest?.pack ?? now) ?? oldest;
	return oldest;
}

/** Moves the step undone last back to those made. Gives it, or undefined when there is none. `now` is the presentation as it is, and what others changed in it stays. */
export function bringBack(now: OfficePackage): Turn | undefined {
	const [next, ...others] = undone();
	if (next === undefined) return undefined;
	const { step, pack: end } = next;
	const isPlain = now === step.before.pack;
	const pack = isPlain ? end : mergePackages(step.before.pack, end, now);
	if (isPlain) delete step.end;
	else step.end = end;
	setPast((steps) => [...steps, step]);
	setUndone(others);
	return { step, from: now, pack };
}
