import { type Command, command, runCommand } from "../../model/command.ts";
import { followDrag } from "../../model/pointer-drag.ts";
import { project } from "../../model/project.ts";
import { setTransport, transport } from "../../model/transport.ts";

/** Sets the loop region between two times and turns looping on; an empty region changes nothing. */
function setLoop(from: number, to: number): void {
	const [start, end] = [Math.max(0, Math.min(from, to)), Math.max(from, to)];
	if (end > start) setTransport({ loop: { start, end }, looping: true });
}

/** Where Set Loop In and Set Loop Out put an edge: the play head while playing, else the cursor. */
const here = () => (transport.state === "Stopped" ? project.selection.start : transport.position);

/** Enable Looping, which `on` switches on or off and which flips without it. */
export const loopingCommand: Command = {
	...command("transport.looping", "Enable Looping", "L", ({ on }) =>
		setTransport("looping", typeof on === "boolean" ? on : !transport.looping),
	),
	checked: () => transport.looping,
};
const regionCommand = command("transport.loop-region", "Set Loop", undefined, ({ start, end }) =>
	setLoop(Number(start), Number(end)),
);
/** Transport > Looping's commands. */
export const loopMenu = [
	loopingCommand,
	command("transport.clear-loop", "Clear Loop", "Shift+Alt+L", () =>
		setTransport({ loop: null, looping: false }),
	),
	command("transport.loop-to-selection", "Set Loop to Selection", "Shift+L", () =>
		setLoop(project.selection.start, project.selection.end),
	),
	command("transport.loop-in", "Set Loop In", undefined, () =>
		setTransport("loop", { start: here(), end: Math.max(here(), transport.loop?.end ?? here()) }),
	),
	command("transport.loop-out", "Set Loop Out", undefined, () =>
		setTransport("loop", { start: Math.min(here(), transport.loop?.start ?? here()), end: here() }),
	),
];
export const commands = [...loopMenu, regionCommand];

/** Dragging in the Timeline sets the loop region from where the drag starts to where it ends, and turns looping on. */
export function startLoopDrag(event: PointerEvent): void {
	const timeline = event.currentTarget as HTMLElement;
	const { right } = timeline.getBoundingClientRect();
	const { start, end, width } = project.view;
	const at = (x: number) => start + ((x - (right - width)) / width) * (end - start);
	if (event.button !== 0 || at(event.clientX) < start) return;
	timeline.setPointerCapture(event.pointerId);
	const drop = (up: PointerEvent) =>
		runCommand(regionCommand, { start: at(event.clientX), end: at(up.clientX) });
	followDrag(event, { drop });
}
