import { For } from "solid-js";
import { openContextMenu } from "../../../model/context-menu.ts";
import { followDrag } from "../../../model/pointer-drag.ts";
import type { Track } from "../../../model/project.ts";
import { frequencyAt, spectrogramBand, spectrogramOf } from "../../../model/spectrogram.ts";
import { t } from "../../../text.ts";
import { spectrogramScaleMenu, zoomBetween, zoomBy } from "../state.ts";
import "./spectrogram-scale.css";

/** A frequency as the scale writes it, such as 440 or 2.5k. */
const hertz = (hz: number) => (hz >= 1000 ? `${(hz / 1000).toFixed(1)}k` : String(Math.round(hz)));
/** How far up `event` is on the scale drawn in `box`, from 0 at its bottom to 1 at its top. */
const heightOf = (event: PointerEvent, box: DOMRect) =>
	1 - (event.clientY - box.top) / (box.height || 1);

/** The scale's name, after the frequencies at its ends. */
function scaleName(track: Track) {
	const [low = 0, high = 0] = spectrogramBand(track).map(Math.round);
	return t("Vertical scale, {low} to {high} Hz", { low, high });
}
/** Zooms `track`'s scale to the band between the heights a drag was `pressed` and `released` at; a click zooms in, or out with Shift. */
function zoomOnRelease(track: Track, [pressed = 0, released = 0]: number[], event: PointerEvent) {
	if (Math.abs(released - pressed) > 0.05) zoomBetween(track, [pressed, released]);
	else zoomBy(track, event.shiftKey ? 2 : 0.5);
}

/** A track's spectrogram scale in Hz, named after its ends: right-clicking opens its menu, dragging zooms to that band, a click zooms in and Shift and a click out. */
export function SpectrogramScale(props: { track: Track }) {
	const band = () => spectrogramBand(props.track);
	const press = (event: PointerEvent) => {
		if (event.button !== 0) return;
		const scale = event.currentTarget as HTMLElement;
		const box = scale.getBoundingClientRect();
		scale.setPointerCapture(event.pointerId);
		const drop = (up: PointerEvent) =>
			zoomOnRelease(props.track, [heightOf(event, box), heightOf(up, box)], up);
		followDrag(event, { drop });
	};
	return (
		<section
			class="spectrogram-scale"
			aria-label={scaleName(props.track)}
			onPointerDown={press}
			onContextMenu={(event) => openContextMenu(event, spectrogramScaleMenu(props.track))}
		>
			<For each={[1, 0.5, 0]}>
				{(share) => (
					<span>{hertz(frequencyAt(spectrogramOf(props.track).scale, band(), share))}</span>
				)}
			</For>
		</section>
	);
}
