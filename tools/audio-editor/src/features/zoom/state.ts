import { type Args, type Command, command, enabledWhen, runCommand } from "../../model/command.ts";
import { followDrag } from "../../model/pointer-drag.ts";
import { project, projectEnd, setProject, type Track } from "../../model/project.ts";
import { type Fingers, pinchedView } from "./logic/pinched-view.ts";
import { type View, zoomAbout } from "./logic/zoom-about.ts";

/** Pixels per second at Zoom Normal, the default zoom. */
const NORMAL_ZOOM = 44100 / 512;
/** The lowest height in pixels a track can be sized to. */
const MIN_HEIGHT = 48;

/** The least height the track with the id `id` is drawn at, which its style sets so that its control panel fits; MIN_HEIGHT where no page draws it. */
function leastHeight(id: number): number {
	if (typeof document === "undefined") return MIN_HEIGHT;
	const group = document.querySelector(`[data-track-id="${id}"]`);
	const least = group === null ? 0 : Number.parseFloat(getComputedStyle(group).minBlockSize);
	return Math.max(MIN_HEIGHT, least || 0);
}

const span = () => project.view.end - project.view.start;
const middle = () => (project.view.start + project.view.end) / 2;
const setView = (view: View) => setProject("view", view);
const hasTracks = () => project.tracks.length > 0;

/** Halves the time shown, keeping the selection's start in place when it is in view. */
function zoomIn(): void {
	const { start } = project.selection;
	const inView = start >= project.view.start && start <= project.view.end;
	setView(zoomAbout(project.view, inView ? start : middle(), 2));
}

/** Shows `pixelsPerSecond`, centring the selection when it fits and keeping the view's start when not. */
function zoomTo(pixelsPerSecond: number): void {
	const length = project.view.width / pixelsPerSecond;
	const { start, end } = project.selection;
	const room = length - (end - start);
	const from = Math.max(0, room >= 0 ? start - room / 2 : project.view.start);
	setView({ start: from, end: from + length });
}

/** Switches to the Zoom Toggle preset, Zoom Default or 4 Pixels per Sample, farther from the zoom now. */
function zoomToggle(): void {
	const zoom = project.view.width / span();
	const samples = 4 * project.rate;
	const distance = (preset: number) => Math.abs(Math.log(preset / zoom));
	zoomTo(distance(NORMAL_ZOOM) > distance(samples) ? NORMAL_ZOOM : samples);
}

/** Sizes every track to its share of the window's height, none shorter than its control panel. */
function fitToHeight(): void {
	setProject("tracks", {}, "collapsed", false);
	const share = Math.floor(project.view.height / project.tracks.length);
	for (const { id } of project.tracks)
		setProject("tracks", (each) => each.id === id, "height", Math.max(leastHeight(id), share));
}

const collapseAll = () => setProject("tracks", {}, "collapsed", true);
const expandAll = () => setProject("tracks", {}, "collapsed", false);
const zoomToSelection = () => setView({ ...project.selection });
const zoomOut = () => setView(zoomAbout(project.view, middle(), 0.5));
const fitToWidth = () => setView({ start: 0, end: projectEnd() || 1 });
const hasSelectedTime = () => project.selection.end > project.selection.start;

/** View > Zoom's commands. */
export const zoomCommands: Command[] = [
	command("view.zoom-in", "Zoom In", "Ctrl+1", zoomIn),
	command("view.zoom-normal", "Zoom Normal", "Ctrl+2", () => zoomTo(NORMAL_ZOOM)),
	command("view.zoom-out", "Zoom Out", "Ctrl+3", zoomOut),
	...enabledWhen(hasSelectedTime, [
		command("view.zoom-selection", "Zoom to Selection", "Ctrl+E", zoomToSelection),
	]),
	command("view.zoom-toggle", "Zoom Toggle", "Shift+Z", zoomToggle),
];

/** View > Track Size's commands. */
export const trackSizeCommands: Command[] = [
	command("view.fit-width", "Fit to Width", "Ctrl+F", fitToWidth),
	...enabledWhen(hasTracks, [
		command("view.fit-height", "Fit to Height", "Ctrl+Shift+F", fitToHeight),
		command("view.collapse-all", "Collapse All Tracks", "Ctrl+Shift+C", collapseAll),
		command("view.expand-all", "Expand Collapsed Tracks", "Ctrl+Shift+X", expandAll),
	]),
];

/** Collapses the track at `track`, or expands it with `on` false; left out, it flips. */
function collapse({ track, on }: Args): void {
	const found = project.tracks[Number(track)];
	if (found === undefined) return;
	setProject("tracks", Number(track), "collapsed", typeof on === "boolean" ? on : !found.collapsed);
}

/** Zooms about `time`, keeping it in place across the track area, by wheel notches: in for positive `steps`. */
function zoomAboutTime({ time, steps }: Args): void {
	setView(zoomAbout(project.view, Number(time), 2 ** Number(steps)));
}

const collapseCommand = command("track.collapse", "Collapse", undefined, collapse);

export const commands: Command[] = [
	...zoomCommands,
	...trackSizeCommands,
	command("view.zoom-about", "Zoom About", undefined, zoomAboutTime),
	collapseCommand,
];

/** A track's Collapse button shrinks it to a thin row, and as Expand gives it back its height. */
export function toggleCollapsed(track: Track): void {
	runCommand(collapseCommand, { track: project.tracks.findIndex((each) => each.id === track.id) });
}

/** Dragging a track's bottom edge resizes it, no shorter than its control panel. */
export function startResizing(event: PointerEvent, track: Track): void {
	if (event.button !== 0) return;
	const { id, height } = track;
	const least = leastHeight(id);
	const from = event.clientY;
	const during = (move: PointerEvent) =>
		setProject(
			"tracks",
			(each) => each.id === id,
			"height",
			Math.max(least, height + move.clientY - from),
		);
	followDrag(event, { during });
}

/** Ctrl and the wheel zooms the timeline about the pointer, in on wheel up; Shift and the wheel scrolls it. */
export function wheelTimeline(event: WheelEvent): void {
	const zoom = event.ctrlKey || event.metaKey;
	if (!zoom && !event.shiftKey) return;
	event.preventDefault();
	const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
	const delta = event.deltaY || event.deltaX;
	if (zoom) {
		const time = project.view.start + ((event.clientX - box.left) / box.width) * span();
		setView(zoomAbout(project.view, time, 2 ** (-delta / 100)));
		return;
	}
	const shift = Math.max(-project.view.start, (delta / box.width) * span());
	setView({ start: project.view.start + shift, end: project.view.end + shift });
}

/** Where two fingers are over the track area `area`, whose tracks' content reaches its right edge. */
function fingersOn(area: HTMLElement, [first, second]: TouchList): Fingers | undefined {
	if (first === undefined || second === undefined) return undefined;
	const left = area.getBoundingClientRect().left + area.clientWidth - project.view.width;
	return {
		middle: (first.clientX + second.clientX) / 2 - left,
		apart: Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY),
	};
}

/** Lets two fingers on the track area `area` scroll the timeline and zoom it, in place of the browser's own scrolling and zooming. */
export function followFingers(area: HTMLElement): void {
	let before: Fingers | undefined;
	const press = (event: TouchEvent) => {
		before = event.touches.length === 2 ? fingersOn(area, event.touches) : undefined;
		if (before !== undefined) event.preventDefault();
	};
	const move = (event: TouchEvent) => {
		const now = fingersOn(area, event.touches);
		if (before === undefined || now === undefined) return;
		event.preventDefault();
		setView(pinchedView(project.view, project.view.width, before, now));
		before = now;
	};
	area.addEventListener("touchstart", press, { passive: false });
	area.addEventListener("touchmove", move, { passive: false });
	area.addEventListener("touchend", press, { passive: false });
}
