import { createSignal } from "solid-js";
import { type Command, command } from "../../model/command.ts";
import { project, setProject } from "../../model/project.ts";
import { addStatePart, onSessionStart } from "../../model/session-parts.ts";
import { connectFollower } from "../../model/transport.ts";

const [continuous, setContinuous] = createSignal(false);
addStatePart(() => ({ continuousScrolling: continuous() }), "view");

function scrollTo(start: number): void {
	const width = project.view.end - project.view.start;
	const from = Math.max(0, start);
	setProject("view", { start: from, end: from + width });
}

function follow(position: number): void {
	const { start, end } = project.view;
	if (continuous()) scrollTo(position - (end - start) / 2);
	else if (position >= end || position < start) scrollTo(position);
}

onSessionStart(() => {
	setContinuous(false);
	connectFollower(follow);
});

const continuousCommand: Command = {
	...command("transport.continuous-scrolling", "Continuous scrolling", undefined, ({ on }) =>
		setContinuous(typeof on === "boolean" ? on : !continuous()),
	),
	checked: continuous,
};
const skipCommands: Command[] = [
	command("view.skip-to-selection-start", "Selection Start", undefined, () =>
		scrollTo(project.selection.start),
	),
	command("view.skip-to-selection-end", "Selection End", undefined, () =>
		scrollTo(project.selection.end - (project.view.end - project.view.start)),
	),
];

export const transportOptionsMenu = { name: "Transport Options", items: [continuousCommand] };
export const skipToMenu = { name: "Skip to", items: skipCommands };
export const commands: Command[] = [continuousCommand, ...skipCommands];
