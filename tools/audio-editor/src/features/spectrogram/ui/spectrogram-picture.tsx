import { createEffect, createSignal, onCleanup } from "solid-js";
import type { Clip, Track } from "../../../model/project.ts";
import { spectrogramOf } from "../../../model/spectrogram.ts";
import { schemeColour } from "../logic/scheme-colour.ts";
import { levelsAround } from "../state.ts";
import "./spectrogram-picture.css";

/** The most columns of a clip's spectrogram worked out; the canvas stretches them across the clip. */
const MAX_COLUMNS = 256;

/** Paints `clip`'s spectrogram, one row of pictures per channel, at the size `box` gives. */
function paint(canvas: HTMLCanvasElement, track: Track, clip: Clip, box?: DOMRectReadOnly) {
	const columns = Math.max(1, Math.min(Math.round(box?.width ?? 0), MAX_COLUMNS));
	const rows = Math.max(1, Math.floor((box?.height ?? 0) / track.channels.length));
	[canvas.width, canvas.height] = [columns, rows * track.channels.length];
	const context = canvas.getContext("2d");
	if (context === null) return;
	const image = context.createImageData(canvas.width, canvas.height);
	const settings = spectrogramOf(track);
	const [first = 0, last = 0] = [clip.start, clip.end].map((time) => time * track.sampleRate);
	track.channels.forEach((samples, channel) => {
		for (let x = 0; x < columns; x++) {
			const centre = first + ((x + 0.5) / columns) * (last - first);
			levelsAround(track, samples, [centre], rows).forEach((level, row) => {
				const pixel = (channel * rows + rows - 1 - row) * columns + x;
				image.data.set([...schemeColour(settings, level), 255], 4 * pixel);
			});
		}
	});
	context.putImageData(image, 0, 0);
}

/** A clip's spectrogram: frequency up the track's spectrogram scale and time across, coloured by level. The picture is decorative. */
export function SpectrogramPicture(props: { track: Track; clip: Clip }) {
	const [box, setBox] = createSignal<DOMRectReadOnly>();
	const watch = (canvas: HTMLCanvasElement) => {
		const sizes = new ResizeObserver(([entry]) => setBox(entry?.contentRect));
		sizes.observe(canvas);
		onCleanup(() => sizes.disconnect());
		createEffect(() => paint(canvas, props.track, props.clip, box()));
	};
	return (
		<div class="spectrogram-picture" aria-hidden="true">
			<canvas ref={watch} class="spectrogram-picture__canvas" />
		</div>
	);
}
