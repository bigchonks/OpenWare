import { createSignal } from "solid-js";
import type { Commands } from "../../model/command.ts";
import {
	onDocumentOpen,
	onPagesChange,
	type PageItem,
	pages,
	restorePages,
} from "../../model/document.ts";
import { type Stacks, stepHistory } from "./logic/step-history.ts";

const empty: Stacks<PageItem[]> = { past: [], future: [] };
const [stacks, setStacks] = createSignal(empty);

onPagesChange((before) => setStacks({ past: [...stacks().past, before], future: [] }));
onDocumentOpen(() => setStacks(empty));

function move(direction: "undo" | "redo"): void {
	const result = stepHistory(stacks(), pages(), direction);
	if (result === null) return;
	setStacks(result.stacks);
	restorePages(result.state);
}

/** Taking back the last change to the pages and making an undone change again. */
export const commands: Commands = {
	"history.undo": { run: () => move("undo"), disabled: () => stacks().past.length === 0 },
	"history.redo": { run: () => move("redo"), disabled: () => stacks().future.length === 0 },
};
