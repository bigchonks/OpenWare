import { Show } from "solid-js";
import { drawingGrid, hasGridlines } from "../../../model/slide-aids.ts";
import { gridPitch } from "../logic/grid-pitch.ts";
import "./grid-lines.css";

/** The grid over the slide while View > Gridlines is on, `scale` pixels per point. */
export function GridLines(props: { scale: number }) {
	const pitch = () => `${gridPitch(drawingGrid()?.spacing ?? 0, props.scale)}px`;
	return (
		<Show when={hasGridlines()}>
			<div
				class="grid-lines"
				aria-hidden="true"
				style={{ "background-size": `${pitch()} ${pitch()}` }}
			/>
		</Show>
	);
}
