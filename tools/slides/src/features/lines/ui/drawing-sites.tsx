import { createSignal, Show } from "solid-js";
import { chosenShape } from "../../../model/chosen-shape.ts";
import { listen } from "../../../model/listen.ts";
import { galleryShape } from "../../../model/shape-gallery.ts";
import type { Point } from "../../../model/turn-point.ts";
import { pointOnLayer } from "../../../shared/point-on-layer.ts";
import { ConnectionDots } from "./connection-dots.tsx";

/** The connection points of the shape under the pointer, which it follows for as long as this is shown. */
function SitesUnderPointer(props: { scale: number }) {
	const [point, setPoint] = createSignal<Point | null>(null);
	let layer!: HTMLDivElement;
	listen(
		() => document,
		"pointermove",
		(event) => setPoint(pointOnLayer(event, layer, props.scale)),
	);
	return (
		<div ref={layer} class="lines-layer" aria-hidden="true">
			<Show when={point()}>{(at) => <ConnectionDots point={at()} scale={props.scale} />}</Show>
		</div>
	);
}

/** Shows the connection points of the shape under the pointer while a line or connector is chosen to be drawn. */
export function DrawingSites(props: { scale: number }) {
	const isLineChosen = () => {
		const id = chosenShape();
		return id !== null && galleryShape(id).arrows !== undefined;
	};
	return (
		<Show when={isLineChosen()}>
			<SitesUnderPointer scale={props.scale} />
		</Show>
	);
}
