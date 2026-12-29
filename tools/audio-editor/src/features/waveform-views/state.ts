import {
	type Command,
	command,
	runOnTrack,
	trackChoices,
	trackCommand,
	trackItem,
} from "../../model/command.ts";
import { followDrag, isFinger } from "../../model/pointer-drag.ts";
import { setProject, type Track } from "../../model/project.ts";
import { addStatePart, onSessionStart } from "../../model/session-parts.ts";
import {
	fullScale,
	type ScaleType,
	setWaveformShows,
	type VerticalScale,
	waveformShows,
} from "../../model/vertical-scale.ts";

addStatePart(() => ({ showClipping: waveformShows.clipping, showRms: waveformShows.rms }), "view");
onSessionStart(() => setWaveformShows({ clipping: false, rms: false }));

const scaleOf = (track: Track) => track.scale ?? fullScale();
const scaleCommand = (id: string, name: string, change: (scale: VerticalScale) => VerticalScale) =>
	trackCommand(id, name, (track, { type }) =>
		setProject("tracks", (each) => each.id === track.id, "scale", {
			...change({ ...scaleOf(track), ...(type === undefined ? {} : { type: type as ScaleType }) }),
		}),
	);
/** `scale` with both ends times `factor` (zooms about 0 or 0 dB), kept within its full range. */
const zoomed = (scale: VerticalScale, factor: number): VerticalScale => {
	const full = fullScale(scale.type);
	const within = (value: number) => Math.min(full.top, Math.max(full.bottom, value * factor));
	return { ...scale, bottom: within(scale.bottom), top: within(scale.top) };
};

const scaleTypeCommand = scaleCommand("track.scale-type", "Scale", (scale) =>
	fullScale(scale.type),
);
const zoomIn = scaleCommand("track.scale-zoom-in", "Zoom In", (scale) => zoomed(scale, 0.5));
const zoomOut = scaleCommand("track.scale-zoom-out", "Zoom Out", (scale) => zoomed(scale, 2));
const scaleZoomCommands: Command[] = [
	zoomIn,
	zoomOut,
	scaleCommand("track.scale-reset", "Reset Zoom", (scale) => fullScale(scale.type)),
	scaleCommand("track.scale-half-wave", "Half Wave", (scale) => ({
		...fullScale(scale.type),
		bottom: scale.type === "linear-amp" ? 0 : -60,
	})),
];

export const scaleMenu = (track: Track): Command[] => [
	...trackChoices(
		track,
		scaleTypeCommand,
		["type", () => scaleOf(track).type],
		[
			["linear-amp", "Linear (amp)"],
			["logarithmic-db", "Logarithmic (dB)"],
			["linear-db", "Linear (dB)"],
		],
	).items,
	...scaleZoomCommands.map((each) => trackItem(track, each)),
];
export function pressScale(event: PointerEvent, track: Track): void {
	const zoom = () => runOnTrack(event.shiftKey ? zoomOut : zoomIn, track);
	if (event.button !== 0) return;
	// A finger zooms with a tap: it may be about to scroll, or to open the scale's menu.
	if (isFinger(event)) followDrag(event, { drop: (up) => up === event && zoom() });
	else zoom();
}

const showCommand = (id: string, name: string, part: "clipping" | "rms"): Command => ({
	...command(id, name, undefined, ({ on }) =>
		setWaveformShows(part, typeof on === "boolean" ? on : !waveformShows[part]),
	),
	checked: () => waveformShows[part],
});
export const showCommands = [
	showCommand("view.show-clipping", "Show Clipping in Waveform", "clipping"),
	showCommand("view.show-rms", "Show RMS in Waveform", "rms"),
];

export const commands: Command[] = [scaleTypeCommand, ...scaleZoomCommands, ...showCommands];
