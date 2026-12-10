import { createSignal } from "solid-js";
import { type Args, type Command, command, runCommand } from "../../model/command.ts";
import { project, projectEnd } from "../../model/project.ts";
import { addStatePart, onSessionStart, runInSession } from "../../model/session-parts.ts";
import { playbackMoves, transport } from "../../model/transport.ts";

const REACH = 0.1;
const [ruler, setRuler] = createSignal(false);
addStatePart(() => ({ scrubRuler: ruler() }), "view");
const [mode, setMode] = createSignal<"scrub" | "seek">("scrub");
let held = 0;
onSessionStart(() => {
	setRuler(false);
	held = 0;
});

/** Whether the pointer moves the play head as `kind` does. */
export const moving = (kind: "scrub" | "seek") => mode() === kind && transport.state !== "Stopped";
export const scrubbingByKey = () => held !== 0;
const here = (start: number) => (transport.state === "Stopped" ? start : transport.position);

function scrubTo({ time }: Args): void {
	const to = Math.max(0, Number(time));
	const from = here(to);
	setMode("scrub");
	playbackMoves.scrub(from, to, Math.max(1, Math.abs(to - from) / REACH));
}
/** Seeks to `time`, playing on from there at normal speed. */
export function seekTo(time: number): void {
	setMode("seek");
	playbackMoves.scrub(time, projectEnd(), 1);
}

function scrubWhileHeld(direction: number, { held: down = true }: Args): void {
	// A repeating key, or one released unscrubbed, does nothing.
	if (down === (held === direction)) return;
	held = down ? direction : 0;
	if (!down) runInSession("transport.stop");
	else playbackMoves.scrub(here(project.selection.start), direction > 0 ? projectEnd() : 0, 1);
}

const rulerCommand: Command = {
	...command("transport.scrub-ruler", "Scrub Ruler", undefined, ({ on }) =>
		setRuler(typeof on === "boolean" ? on : !ruler()),
	),
	checked: ruler,
};
export const scrubToCommand = command("transport.scrub-to", "Scrub to", undefined, scrubTo);
export const scrubKeys: Command[] = [
	command("transport.scrub-forwards", "Scrub Forwards", "I", (args) => scrubWhileHeld(1, args)),
	command("transport.scrub-backwards", "Scrub Backwards", "U", (args) => scrubWhileHeld(-1, args)),
];

const modeItem = (name: string, kind: "scrub" | "seek", start: (time: number) => void) => ({
	name,
	checked: () => moving(kind),
	run: () => (moving(kind) ? runInSession("transport.stop") : start(project.selection.start)),
});
export const scrubbingMenu = {
	name: "Scrubbing",
	items: [
		modeItem("Scrub", "scrub", (time) => runCommand(scrubToCommand, { time })),
		modeItem("Seek", "seek", seekTo),
		rulerCommand,
	],
};
export const commands = [rulerCommand, scrubToCommand, ...scrubKeys];
export { ruler };
