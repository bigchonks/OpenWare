import { batch, createSignal } from "solid-js";
import type { Arguments } from "./command.ts";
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
}

/** A step that was undone, with the presentation that Redo brings back. */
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

/** Forgets the last step, which came to nothing. */
export function dropLastStep(): void {
	setPast((steps) => steps.slice(0, -1));
}

/** Moves the last `count` steps to those undone. Gives the oldest of them, or undefined when there are none. `now` is the presentation as it is. */
export function takeBack(count: number, now: OfficePackage): UndoneStep | undefined {
	const steps = past().slice(-count);
	const taken = steps.map((step, index) => ({
		step,
		// Each step ended where the next one began.
		pack: steps[index + 1]?.before.pack ?? now,
	}));
	setPast((all) => all.slice(0, all.length - steps.length));
	setUndone((all) => [...taken, ...all]);
	return taken[0];
}

/** Moves the step undone last back to those made. Gives it, or undefined when there is none. */
export function bringBack(): UndoneStep | undefined {
	const [next, ...others] = undone();
	if (next === undefined) return undefined;
	setPast((steps) => [...steps, next.step]);
	setUndone(others);
	return next;
}
