import { createSignal, onCleanup } from "solid-js";

export const START_TIMEOUT_MS = 15_000;

export type StartState = "starting" | "ready" | "failed";

/**
 * Tracks whether an app's bridge connected. It fails after `timeoutMs` without a connection, and a
 * late connection still counts. `stop` ends the countdown when the bridge connects, before the app
 * is shown. Call it inside a reactive owner; the timer stops with the owner.
 */
export function createStartWatch(timeoutMs = START_TIMEOUT_MS) {
	const [state, setState] = createSignal<StartState>("starting");
	const timer = setTimeout(() => setState("failed"), timeoutMs);
	onCleanup(() => clearTimeout(timer));
	return {
		state,
		stop(): void {
			clearTimeout(timer);
		},
		connected(): void {
			clearTimeout(timer);
			setState("ready");
		},
	};
}
