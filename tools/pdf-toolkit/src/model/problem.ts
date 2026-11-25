import { createSignal } from "solid-js";

const [problem, setProblem] = createSignal("");

/** The message the workspace shows as an alert, or "" when there is none. */
export { problem };

export function reportProblem(message: string): void {
	setProblem(message);
}

export function clearProblem(): void {
	setProblem("");
}
