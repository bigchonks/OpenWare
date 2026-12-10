import { createSignal } from "solid-js";

/** What the progress dialog shows while an operation that takes more than a moment runs. */
interface Progress {
	/** The dialog's name: the command running, such as Import. */
	title: string;
	/** What the operation is doing, such as Importing song.mp3. */
	message: string;
	/** How much of it is done, from 0 to 1. */
	done: number;
}

/** How long work runs before the interface gets a turn, in milliseconds. */
const SLICE_MS = 40;
/** How long an operation runs before its progress dialog opens, in milliseconds. */
const MOMENT_MS = 300;

const [progress, setProgress] = createSignal<Progress>();

/** The operation running in steps, while there is one, and whether Cancel was chosen for it. */
let running: { cancelled: boolean } | undefined;

/** Cancel in the progress dialog: the operation stops before its next step and changes nothing. */
export function cancelProgress(): void {
	if (running !== undefined) running.cancelled = true;
	setProgress();
}

/** Ends operation `own`, unless another runs since: nothing runs and its progress dialog closes. */
function finish(own: { cancelled: boolean }): void {
	if (running !== own) return;
	running = undefined;
	setProgress();
}

/** Gives the interface a turn to draw and to answer the keyboard and the mouse. */
const giveTurn = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** Runs the steps of `work` until it is done or the time `until` has come. */
function runSlice<T>(work: Generator<number, T, void>, until: number): IteratorResult<number, T> {
	let step = work.next();
	while (step.done !== true && performance.now() < until) step = work.next();
	return step;
}

/**
 * Runs `work`, a generator that yields how much of it is done from 0 to 1, a slice at a time,
 * with the interface answering between slices. Once it has taken more than a moment, the progress
 * dialog shows `shown` and how much is done. Resolves to what `work` returns, or to undefined
 * when Cancel stops it.
 */
export async function inSteps<T>(
	work: Generator<number, T, void>,
	shown: Omit<Progress, "done">,
): Promise<T | undefined> {
	const own = { cancelled: false };
	const started = performance.now();
	running = own;
	try {
		for (;;) {
			const step = runSlice(work, performance.now() + SLICE_MS);
			if (step.done === true) return step.value;
			if (performance.now() - started > MOMENT_MS) setProgress({ ...shown, done: step.value });
			await giveTurn();
			if (own.cancelled) return undefined;
		}
	} finally {
		finish(own);
	}
}

export { progress };
