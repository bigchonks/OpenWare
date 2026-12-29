import { type Args, type Command, clipCommand, command, runOnTrack } from "../../model/command.ts";
import { pushState } from "../../model/history.ts";
import { followDrag, grabReach } from "../../model/pointer-drag.ts";
import { type Clip, project, setProject, type Track } from "../../model/project.ts";
import { addStatePart, onSessionStart } from "../../model/session-parts.ts";
import {
	chooseTool,
	chosenTool,
	type Press,
	type ToolName,
	toolPresses,
} from "../../model/tool.ts";

const GRAB = 8;

addStatePart(() => ({ tool: chosenTool() }));
onSessionStart(() => chooseTool("select"));

const toolCommand = (tool: ToolName, id: string, name: string, keys: string): Command => ({
	...command(id, name, keys, () => chooseTool(tool)),
	checked: () => chosenTool() === tool,
});
export const toolCommands = [
	toolCommand("select", "tool.selection", "Selection Tool", "F1"),
	toolCommand("envelope", "tool.envelope", "Envelope Tool", "F2"),
	toolCommand("draw", "tool.draw", "Draw Tool", "F3"),
	toolCommand("multi", "tool.multi", "Multi-Tool", "F6"),
];

/** Adds a point to a clip's volume envelope, or moves `point` there; moved out of the clip, it is removed. */
function placePoint(
	_track: Track,
	clip: Clip,
	{ track, clip: index, time, value, point }: Args,
): void {
	const at = Number(time) - clip.start;
	const inside = at >= 0 && Number(time) <= clip.end;
	if (!inside && point === undefined) return;
	const kept = (clip.envelope ?? []).filter((_, each) => each !== Number(point ?? -1));
	const placed = inside ? [...kept, { time: at, value: Math.max(0, Number(value)) }] : kept;
	placed.sort((a, b) => a.time - b.time);
	setProject("tracks", Number(track), "clips", Number(index), "envelope", placed);
	pushState("Adjusted envelope", "Adjust Envelope");
}
const pointCommand = clipCommand("clip.envelope-point", "Adjust Envelope", placePoint);

/** The time under the pointer in `area`, and the level from its height: full at row edges, none mid-row. */
function pointerAt(event: PointerEvent, area: DOMRect, channels: number) {
	const { start, end } = project.view;
	const row = area.height / channels;
	const y = (event.clientY - area.top) % row;
	return {
		time: start + ((event.clientX - area.left) / area.width) * (end - start),
		value: Math.min(1, Math.abs(y - row / 2) / (row / 2)),
	};
}

/** Drags the envelope of the clip under the pointer, from the nearby or a new point, to release. */
function dragEnvelope(event: PointerEvent, track: Track): void {
	const area = (event.currentTarget as HTMLElement).getBoundingClientRect();
	const { time } = pointerAt(event, area, track.channels.length);
	const clip = track.clips.findIndex((each) => each.start <= time && time <= each.end);
	const { start = 0, envelope = [] } = track.clips[clip] ?? {};
	const reach = (grabReach(event, GRAB) / area.width) * (project.view.end - project.view.start);
	const point = envelope.findIndex((each) => Math.abs(start + each.time - time) <= reach);
	if (clip < 0 || event.button !== 0) return;
	const place = (up: PointerEvent) => {
		const at = pointerAt(up, area, track.channels.length);
		runOnTrack(pointCommand, track, { clip, ...at, ...(point < 0 ? {} : { point }) });
	};
	followDrag(event, { drop: place });
}

toolPresses.set("envelope", dragEnvelope);
export const pressWithTool = (select: Press) => (event: PointerEvent, track: Track) =>
	(toolPresses.get(chosenTool()) ?? select)(event, track, select);

export const commands = [...toolCommands, pointCommand];
