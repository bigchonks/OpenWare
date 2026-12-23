import { For, Show } from "solid-js";
import type { DrawnObject } from "../../../model/objects.ts";
import { canTurn } from "../../../model/turn-objects.ts";
import { objectPlace } from "../../../shared/object-place.ts";
import { holdsSelection } from "../logic/holds-selection.ts";
import "./object-frames.css";

/** Where the eight sizing handles sit on a frame, across and down. */
const HANDLES: readonly (readonly [string, string])[] = [
	["0%", "0%"],
	["50%", "0%"],
	["100%", "0%"],
	["0%", "50%"],
	["100%", "50%"],
	["0%", "100%"],
	["50%", "100%"],
	["100%", "100%"],
];

/** The frames and handles of the selected objects among `objects` and inside the groups among them. */
export function ObjectFrames(props: {
	objects: readonly DrawnObject[];
	selected: ReadonlySet<string>;
	scale: number;
	/** The corner of the group holding the objects. */
	origin?: DrawnObject;
}) {
	const framed = () =>
		props.objects.filter((object) => !object.hidden && holdsSelection(object, props.selected));
	return (
		<For each={framed()}>
			{(object) => (
				<div
					class="object-frames__place"
					classList={{ "object-frames__place--selected": props.selected.has(object.name) }}
					style={objectPlace(object, props.origin, props.scale)}
				>
					<Show when={props.selected.has(object.name)}>
						<For each={HANDLES}>
							{([left, top]) => <span class="object-frames__handle" style={{ left, top }} />}
						</For>
						<Show when={canTurn(object)}>
							<span
								class="object-frames__handle object-frames__handle--rotation"
								data-rotates={object.name}
							/>
						</Show>
					</Show>
					<ObjectFrames
						objects={object.children}
						selected={props.selected}
						scale={props.scale}
						origin={object}
					/>
				</div>
			)}
		</For>
	);
}
