import { createEffect, createSignal, Show } from "solid-js";
import { colourAt } from "../../../model/colour-at.ts";
import { answerColour, colourRequest, dismissColour } from "../../../model/colour-request.ts";
import { currentSlide, setProblem } from "../../../model/document.ts";
import { listen } from "../../../model/listen.ts";
import type { Point } from "../../../model/turn-point.ts";
import { t } from "../../../text.ts";
import "./eyedropper.css";

/** Lies over the slide while a colour is picked: shows the colour under the pointer, and gives it on a click. Escape, or a click elsewhere, picks none. */
function PickingLayer(props: { scale: number; onDone: () => void }) {
	/** Where the pointer is over the slide, in pixels from its corner. */
	const [pointer, setPointer] = createSignal<Point | null>(null);
	let layer: HTMLDivElement | undefined;
	const pointOf = (event: MouseEvent): Point => {
		const corner = layer?.getBoundingClientRect() ?? { left: 0, top: 0 };
		return { x: event.clientX - corner.left, y: event.clientY - corner.top };
	};
	const onSlide = ({ x, y }: Point): Point => ({ x: x / props.scale, y: y / props.scale });
	const colourUnder = (point: Point) => {
		const slide = currentSlide();
		return slide === undefined ? null : colourAt(slide, onSlide(point));
	};
	const pick = (event: MouseEvent) => {
		// The slide under the layer would select what is clicked.
		event.preventDefault();
		event.stopPropagation();
		if (event.button !== 0) return;
		const point = pointOf(event);
		const colour = colourUnder(point);
		if (colour === null) {
			dismissColour();
			setProblem(t("problem.colour-picture"));
		} else answerColour({ colour, transparency: 0 }, onSlide(point));
		props.onDone();
	};
	const press = (event: KeyboardEvent) => {
		if (event.key !== "Escape") return;
		event.preventDefault();
		event.stopPropagation();
		dismissColour();
		props.onDone();
	};
	listen(() => layer, "mousedown", pick);
	listen(
		() => layer,
		"pointermove",
		(event) => setPointer(pointOf(event)),
	);
	listen(
		() => layer,
		"mouseleave",
		() => setPointer(null),
	);
	listen(() => layer, "keydown", press);
	listen(() => layer, "blur", dismissColour);
	createEffect(() => layer?.focus({ preventScroll: true }));
	return (
		<div
			ref={layer}
			class="eyedropper"
			role="application"
			aria-label={t("colour.eyedropper")}
			tabindex="-1"
		>
			<Show when={pointer()}>
				{(point) => (
					<p class="eyedropper__colour" style={{ left: `${point().x}px`, top: `${point().y}px` }}>
						<span
							class="eyedropper__swatch"
							style={{ "background-color": colourUnder(point()) ?? undefined }}
						/>
						{colourUnder(point())}
					</p>
				)}
			</Show>
		</div>
	);
}

/** Picks the colour of a point of the slide while a colour menu's Eyedropper asks for one. `region` is the slide editor, which gets the focus back. */
export function Eyedropper(props: { region: HTMLElement | undefined; scale: number }) {
	return (
		<Show when={colourRequest()?.tool === "eyedropper"}>
			<PickingLayer
				scale={props.scale}
				onDone={() => props.region?.focus({ preventScroll: true })}
			/>
		</Show>
	);
}
