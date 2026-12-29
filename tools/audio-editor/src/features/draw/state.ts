import { type Args, runOnTrack, trackCommand } from "../../model/command.ts";
import { setNotice } from "../../model/effect.ts";
import { pushState } from "../../model/history.ts";
import { followDrag, isFinger } from "../../model/pointer-drag.ts";
import { project, setProject, type Track } from "../../model/project.ts";
import { type Press, toolPresses } from "../../model/tool.ts";
import { fullScale } from "../../model/vertical-scale.ts";

const ZOOM_IN = "To use Draw, zoom in further until you can see the individual samples.";
const [BRUSH, KERNEL] = [5, 3];

const samplesShow = (track: Track) =>
	project.view.width / (project.view.end - project.view.start) > track.sampleRate / 2;

function smoothed(samples: Float32Array, at: number): Float32Array {
	const out = samples.slice();
	for (let i = Math.max(0, at - BRUSH); i <= Math.min(samples.length - 1, at + BRUSH); i++) {
		const near = samples.subarray(Math.max(0, i - KERNEL), i + KERNEL + 1);
		const share = 0.7 * (1 - Math.abs(i - at) / BRUSH);
		out[i] = (1 - share) * (samples[i] ?? 0) + (share * near.reduce((a, b) => a + b)) / near.length;
	}
	return out;
}

function drawSample(track: Track, { time, value, smooth }: Args): void {
	if (!samplesShow(track)) throw new Error(ZOOM_IN);
	const at = Math.round(Number(time) * track.sampleRate);
	const level = Math.max(-1, Math.min(1, Number(value)));
	if (!track.clips.some((clip) => clip.start <= Number(time) && Number(time) < clip.end)) return;
	const drawn = (samples: Float32Array) => samples.map((each, i) => (i === at ? level : each));
	const channels = track.channels.map((samples) => (smooth ? smoothed : drawn)(samples, at));
	setProject("tracks", project.tracks.indexOf(track), "channels", channels);
	pushState("Moved samples", "Sample Edit");
}
const drawCommand = trackCommand("track.draw", "Draw", drawSample);

const pressDraw: Press = (event, track) => {
	const area = (event.currentTarget as HTMLElement).getBoundingClientRect();
	const { start, end } = project.view;
	const row = area.height / track.channels.length;
	const { bottom, top } = track.scale?.type === "linear-amp" ? track.scale : fullScale();
	const draw = ({ clientX, clientY, altKey }: PointerEvent) => {
		const value = bottom + (1 - ((clientY - area.top) % row) / row) * (top - bottom);
		const time = start + ((clientX - area.left) / area.width) * (end - start);
		if (!samplesShow(track)) setNotice({ title: "Draw Tool", text: ZOOM_IN });
		else runOnTrack(drawCommand, track, { time, value, smooth: altKey });
	};
	// A finger draws where it is lifted, as two fingers that zoom draw nothing.
	if (isFinger(event)) followDrag(event, { drop: draw });
	else draw(event);
};
toolPresses.set("draw", pressDraw);

export const commands = [drawCommand];
