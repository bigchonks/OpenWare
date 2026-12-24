import { For } from "solid-js";
import type { Place } from "../../model/place-on-slide.ts";
import { objectPlace } from "../object-place.ts";
import "./place-outlines.css";

/** Outlines where objects would lie at the end of a drag, `scale` pixels per point. `class` names the outlines of one kind of drag. */
export function PlaceOutlines(props: { places: readonly Place[]; scale: number; class: string }) {
	return (
		<For each={props.places}>
			{(place) => (
				<div
					class={`place-outlines__place ${props.class}`}
					style={objectPlace(place, undefined, props.scale)}
				/>
			)}
		</For>
	);
}
