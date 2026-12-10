import { createSignal } from "solid-js";
import { command } from "../../model/command.ts";
import { preferences } from "../../model/preferences.ts";
import { addStatePart, onSessionStart } from "../../model/session-parts.ts";
import { connectListener, transport } from "../../model/transport.ts";

const FULL_SCALE = 1 - 1 / 32768;
const CLIP_RUN = 3;

/** Each channel's peak in dB, and whether any has `CLIP_RUN` full-scale samples in a row. */
function meterPeaks(channels: Float32Array[]): { peaks: number[]; clipping: boolean } {
	let clipping = false;
	const peaks = channels.map((samples) => {
		let [peak, run] = [0, 0];
		for (const sample of samples) {
			const size = Math.abs(sample);
			peak = Math.max(peak, size);
			run = size >= FULL_SCALE ? run + 1 : 0;
			clipping ||= run >= CLIP_RUN;
		}
		return 20 * Math.log10(peak);
	});
	return { peaks, clipping };
}

const FALL = 20;

const [levels, setLevels] = createSignal<number[]>([]);
const [held, setHeld] = createSignal<number[]>([]);
const [clipped, setClipped] = createSignal(false);
let heardTo = Number.NaN;

function hear(from: number, to: number, sound: Float32Array[]): void {
	const { peaks, clipping } = meterPeaks(sound);
	const runningOn = from === heardTo;
	const fallen = runningOn ? levels().map((level) => level - FALL * (to - from)) : [];
	const range = preferences.meterDbRange;
	const shown = peaks.map((peak, i) => Math.max(range, peak, fallen[i] ?? range));
	setLevels(shown);
	setHeld(shown.map((level, i) => Math.max(level, (runningOn && held()[i]) || range)));
	if (clipping) setClipped(true);
	heardTo = to;
}
connectListener(hear);
onSessionStart(() => {
	setLevels([]);
	setClipped(false);
	heardTo = Number.NaN;
});

export const meterLevels = () => (transport.state === "Playing" ? levels() : []);
export const heldLevels = () => (transport.state === "Playing" ? held() : []);
addStatePart(() => ({ meters: { playback: meterLevels(), clipped: clipped() } }));

export const resetClipCommand = command("meter.reset-clip", "Reset clip indicator", undefined, () =>
	setClipped(false),
);
export { clipped };
