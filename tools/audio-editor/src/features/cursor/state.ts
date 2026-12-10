import { type Command, command } from "../../model/command.ts";
import { preferences } from "../../model/preferences.ts";
import { project, projectEnd } from "../../model/project.ts";
import { clipBoundaries as boundaries, selectTime } from "../../model/selection.ts";

/** Puts the cursor at `time`, when there is one. */
function cursorAt(time: number | undefined): void {
	if (time !== undefined) selectTime(time, time);
}

/** The time one pixel of the track area spans at the current zoom. */
const pixel = () => (project.view.end - project.view.start) / project.view.width;

/**
 * Moves the cursor by `step` seconds, no further than the project's or the view's end; a selection
 * first collapses to its start when moving left, or to its end when moving right.
 */
function moveCursor(step: number): void {
	const { start, end } = project.selection;
	if (end > start) cursorAt(step < 0 ? start : end);
	else cursorAt(Math.min(start + step, Math.max(projectEnd(), project.view.end)));
}

const selectionEdge = (edge: "start" | "end") => () => cursorAt(project.selection[edge]);
/** Moves the cursor to the clip boundary `pick` chooses on the selected tracks. */
const atBoundary = (pick: (times: number[]) => number | undefined) => () =>
	cursorAt(pick(boundaries()));
const toPrevious = atBoundary((times) => times.findLast((time) => time < project.selection.start));
const toNext = atBoundary((times) => times.find((time) => time > project.selection.end));
/** Moves the cursor back or forward by the Short seek period, or with `long` the Long one. */
const seek =
	(direction: number, long = false) =>
	() =>
		moveCursor(direction * (long ? preferences.longSeekPeriod : preferences.shortSeekPeriod));

/** Transport > Cursor to, but for Project Start and Project End, which stop playback as well. */
export const cursorCommands: Command[] = [
	command("cursor.selection-start", "Selection Start", undefined, selectionEdge("start")),
	command("cursor.selection-end", "Selection End", undefined, selectionEdge("end")),
	command(
		"cursor.track-start",
		"Track Start",
		"J",
		atBoundary((times) => times[0]),
	),
	command(
		"cursor.track-end",
		"Track End",
		"K",
		atBoundary((times) => times.at(-1)),
	),
	command("cursor.previous-clip-boundary", "Previous Clip Boundary", undefined, toPrevious),
	command("cursor.next-clip-boundary", "Next Clip Boundary", undefined, toNext),
];

/** The track area's keys that move the cursor: the arrows by a pixel, comma and period by the seek times. */
export const cursorKeyCommands: Command[] = [
	command("cursor.left", "Cursor Left", "ArrowLeft", () => moveCursor(-pixel())),
	command("cursor.right", "Cursor Right", "ArrowRight", () => moveCursor(pixel())),
	command("cursor.seek-back", "Cursor Short Jump Left", ",", seek(-1)),
	command("cursor.seek-forward", "Cursor Short Jump Right", ".", seek(1)),
	command("cursor.long-seek-back", "Cursor Long Jump Left", "Shift+<", seek(-1, true)),
	command("cursor.long-seek-forward", "Cursor Long Jump Right", "Shift+>", seek(1, true)),
];

export const commands: Command[] = [...cursorCommands, ...cursorKeyCommands];
