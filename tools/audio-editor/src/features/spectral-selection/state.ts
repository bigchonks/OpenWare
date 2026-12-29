import { createSignal } from "solid-js";
import { type Args, type Command, command, runCommand, type Submenu } from "../../model/command.ts";
import { followDrag, grabReach, isFinger } from "../../model/pointer-drag.ts";
import { audibleSamples, isAudio, project, setProject, type Track } from "../../model/project.ts";
import { addStatePart, onSessionStart } from "../../model/session-parts.ts";
import {
	frequencyAt,
	selectedShares,
	spectrogramBand,
	spectrogramOf,
} from "../../model/spectrogram.ts";
import type { Press } from "../../model/tool.ts";
import { nextPeak } from "./logic/next-peak.ts";
import { spectrumOf } from "./logic/spectrum-of.ts";

/** How near in pixels a press must come to a line of the selected frequencies to move it. */
const GRAB = 5;

type SpectralMode = "low-high" | "center-width";
/** Selected frequencies in Hz, low and high, an edge left out while not set. */
type Band = [low?: number | undefined, high?: number | undefined];
/** What the Spectral Selection toolbar shows: Low and High frequency, or Center frequency and Width. */
const [spectralMode, setSpectralMode] = createSignal<SpectralMode>("low-high");
/** The frequencies Toggle Spectral Selection last cleared, which it selects again. */
let cleared: Band = [];
onSessionStart(() => {
	setSpectralMode("low-high");
	cleared = [];
});
addStatePart(() => ({ spectralSelectionMode: spectralMode() }), "view");

/** Selects the frequencies from `low` to `high` Hz; an edge left out is not set. */
const selectBand = (...[low, high]: Band) => setProject("selection", { low, high });
/** A frequency as an arg gives it: left out, `kept`; null, none. */
const frequencyArg = (value: unknown, kept?: number) =>
	value === undefined ? kept : value === null ? undefined : Number(value);

const frequenciesCommand = command(
	"select.frequencies",
	"Select Frequencies",
	undefined,
	(args) => {
		const { low, high } = project.selection;
		const band = [frequencyArg(args.low, low), frequencyArg(args.high, high)];
		if (band.some((hz) => hz !== undefined && !(Number.isFinite(hz) && hz >= 0)))
			throw new Error("A frequency must be a number of 0 Hz or more.");
		const [bottom, top] = band;
		if (bottom !== undefined && top !== undefined && bottom > top) selectBand(top, bottom);
		else selectBand(bottom, top);
	},
);
/** Clears the selected frequencies, or while none are selected selects the last ones again. */
const toggleCommand = command("select.spectral-toggle", "Toggle Spectral Selection", "Q", () => {
	const { low, high } = project.selection;
	if (low === undefined && high === undefined) return selectBand(...cleared);
	cleared = [low, high];
	selectBand();
});

const selectedAudioTrack = () => project.tracks.find((track) => track.selected && isAudio(track));
/** The geometric middle of the selected frequencies and the ratio of the high edge to it; while none are selected, `from` Hz and an octave's width. */
function centreOfBand(from: number): number[] {
	const { low = 0, high = 0 } = project.selection;
	return low > 0 && high > 0 ? [Math.sqrt(low * high), Math.sqrt(high / low)] : [from, Math.SQRT2];
}
/** Moves the selected frequencies, keeping their width in octaves, so their centre lies on the next peak of the selected audio's spectrum above it, or below it unless `up`. With none selected it starts from the lowest or highest frequency, an octave wide. */
function toPeak(up: boolean): void {
	const track = selectedAudioTrack();
	if (track === undefined) return;
	const { start, end } = project.selection;
	const size = spectrogramOf(track).windowSize;
	const binHz = track.sampleRate / size;
	const [centre = 0, half = 1] = centreOfBand(up ? binHz : track.sampleRate / 2);
	const channels = track.channels.map((_, channel) => audibleSamples(track, channel, [start, end]));
	const peak = nextPeak(spectrumOf(channels, size), binHz, centre, up);
	if (peak !== undefined) selectBand(peak / half, peak * half);
}
const peakCommand = (id: string, name: string, up: boolean): Command => ({
	...command(id, name, undefined, () => toPeak(up)),
	enabled: () => selectedAudioTrack() !== undefined,
});
const higherCommand = peakCommand("select.next-higher-peak", "Next Higher Peak Frequency", true);
const lowerCommand = peakCommand("select.next-lower-peak", "Next Lower Peak Frequency", false);
const modeCommand = command(
	"view.spectral-selection-mode",
	"Spectral Selection Mode",
	undefined,
	({ mode }) => {
		if (mode !== "low-high" && mode !== "center-width")
			throw new Error(`There is no ${String(mode)} mode.`);
		setSpectralMode(mode);
	},
);

/** What the Spectral Selection toolbar's fields read in its mode: Low and High frequency in Hz, or Center frequency in Hz and Width in octaves; undefined where no frequency is set. */
export function spectralFields(): (number | undefined)[] {
	const { low, high } = project.selection;
	if (spectralMode() === "low-high") return [low, high];
	return low && high ? [Math.sqrt(low * high), Math.log2(high / low)] : [undefined, undefined];
}
/** The args of select.frequencies for `value` typed into the Spectral Selection toolbar's field at `index`; null, an empty Low or High frequency, clears that edge. A Center frequency keeps the Width, an octave while none is set. */
function typedBand(index: number, value: number | null): Args | undefined {
	if (spectralMode() === "low-high") return { [index === 0 ? "low" : "high"]: value };
	const [centre, width = 1] = spectralFields();
	const [middle, octaves] = index === 0 ? [value, width] : [centre, value];
	if (!middle || octaves === null) return undefined;
	return { low: middle / 2 ** (octaves / 2), high: middle * 2 ** (octaves / 2) };
}
/** Selects the frequencies `value` typed into the Spectral Selection toolbar's field at `index` gives. */
export function typeSpectralField(index: number, value: number | null): void {
	const band = typedBand(index, value);
	if (band) runCommand(frequenciesCommand, band);
}
export { spectralMode };
export const chooseSpectralMode = (mode: string) => runCommand(modeCommand, { mode });

/** The edge of the selected frequencies that `event` is near enough to grab in a spectrogram `area` of `track`, while the pointer is over the selected time on a selected track. */
function lineAt(track: Track, area: DOMRect, event: PointerEvent) {
	const { view, selection } = project;
	const time = view.start + ((event.clientX - area.left) / area.width) * (view.end - view.start);
	const shares = selectedShares(track);
	if (!track.selected || !shares || time < selection.start || time > selection.end)
		return undefined;
	const near = shares.map(
		(share) =>
			Math.abs(area.bottom - share * area.height - event.clientY) <= grabReach(event, GRAB),
	);
	return ["low", "high", "centre"].find((_, i) => near[i]);
}
/** The selected frequencies with the edge `line` dragged to `hz`: the centre line moves both, keeping the width in octaves. */
function dragged(line: string, hz: number): Band {
	const { low, high } = project.selection;
	if (line === "low") return [hz, high];
	if (line === "high") return [low, hz];
	const half = low && high ? Math.sqrt(high / low) : 1;
	return [hz / half, hz * half];
}
/** The frequencies a drag from `pressed` to `hz` Hz selects, or with the edge `line` grabbed, moves it to. */
const draggedBand = (line: string | undefined, pressed: number, hz: number): Band =>
	line ? dragged(line, hz) : [Math.min(pressed, hz), Math.max(pressed, hz)];
/** What pressing a spectrogram does with the Selection tool: dragging the top, bottom or centre line of the selected frequencies moves it; elsewhere the drag selects time as `select` does, and the frequencies it spans. */
export const spectralPress = (select: Press) => (event: PointerEvent, track: Track) => {
	const area = (event.currentTarget as HTMLElement).getBoundingClientRect();
	const line = event.button === 0 ? lineAt(track, area, event) : undefined;
	if (line === undefined) select(event, track, select);
	if (event.button !== 0) return;
	const share = (y: number) => Math.min(1, Math.max(0, (area.bottom - y) / area.height));
	const hzAt = (y: number) =>
		frequencyAt(spectrogramOf(track).scale, spectrogramBand(track), share(y));
	const pressed = hzAt(event.clientY);
	const clear = () => line === undefined && selectBand();
	if (!isFinger(event)) clear();
	followDrag(event, {
		during: (move) => selectBand(...draggedBand(line, pressed, hzAt(move.clientY))),
		// A finger that only tapped is let go with its press.
		drop: (up) => up === event && clear(),
		sideways: line === undefined,
	});
};

/** Select > Spectral. */
export const spectralMenu: Submenu = {
	name: "Spectral",
	items: [toggleCommand, higherCommand, lowerCommand],
};
export const commands = [frequenciesCommand, ...spectralMenu.items, modeCommand];
