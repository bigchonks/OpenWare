import { runCommand, type Session } from "../../../model/session.ts";
import { currentZoom, LEAST_ZOOM, MOST_ZOOM } from "../../../model/zoom.ts";
import { t } from "../../../text.ts";
import { sliderScale } from "../logic/slider-scale.ts";
import "./zoom-slider.css";

const SCALE = sliderScale([LEAST_ZOOM, 100, MOST_ZOOM]);

/** The slider that sets the view's zoom, with 100 % at the mark in its middle. `describedBy` is the id of its tooltip. */
export function ZoomSlider(props: { session: Session; disabled: boolean; describedBy: string }) {
	const slide = (place: number) =>
		runCommand(props.session, "view.zoom", { percent: SCALE.percentAt(place) });
	return (
		<span class="zoom-slider">
			<input
				type="range"
				class="zoom-slider__input"
				min="0"
				max="100"
				step="1"
				aria-label={t("view.zoom")}
				aria-describedby={props.describedBy}
				aria-valuetext={t("zoom.percent", { percent: currentZoom().percent })}
				value={SCALE.placeOf(currentZoom().percent)}
				disabled={props.disabled}
				onInput={(event) => slide(event.currentTarget.valueAsNumber)}
			/>
		</span>
	);
}
