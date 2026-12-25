import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { FULL_ZOOM, LEAST_ZOOM, MOST_ZOOM } from "../../../model/zoom.ts";
import { t } from "../../../text.ts";
import { sliderScale } from "../logic/slider-scale.ts";
import { zoomToPercent } from "../state.ts";
import "./zoom-slider.css";

const SCALE = sliderScale([LEAST_ZOOM, FULL_ZOOM, MOST_ZOOM]);

/** How many steps the arrow keys take from the middle of the slider to an end. */
const STEPS = 50;

/** The slider that sets the zoom of the view that is shown, with 100 % at the mark in its middle. */
export function ZoomSlider(props: { session: HeadlessSession; percent: number }) {
	const slide = (step: number) => zoomToPercent(props.session, SCALE.percentAt(step / STEPS));
	return (
		<span class="zoom-slider">
			<input
				type="range"
				class="zoom-slider__input"
				min={-STEPS}
				max={STEPS}
				step={1}
				aria-label={t("zoom.title")}
				aria-valuetext={t("zoom.percent", { percent: props.percent })}
				value={SCALE.placeOf(props.percent) * STEPS}
				onInput={(event) => slide(event.currentTarget.valueAsNumber)}
			/>
		</span>
	);
}
