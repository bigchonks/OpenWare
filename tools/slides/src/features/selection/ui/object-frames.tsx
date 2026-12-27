import { For, Show } from "solid-js";
import { pointedShape } from "../../../model/edited-points.ts";
import { croppedPicture } from "../../../model/object-selection.ts";
import type { DrawnObject } from "../../../model/objects.ts";
import { placeOnSlide } from "../../../model/place-on-slide.ts";
import { canTurn } from "../../../model/turn-objects.ts";
import { handleCursor } from "../../../shared/handle-cursor.ts";
import { objectPlace } from "../../../shared/object-place.ts";
import { holdsSelection } from "../logic/holds-selection.ts";
import "./object-frames.css";

/** The eight sizing handles by name, and where each sits on a frame, across and down. */
const HANDLES: readonly (readonly [name: string, left: number, top: number])[] = [
	["top", 50, 0],
	["left", 0, 50],
	["right", 100, 50],
	["bottom", 50, 100],
	["top-left", 0, 0],
	["top-right", 100, 0],
	["bottom-left", 0, 100],
	["bottom-right", 100, 100],
];

/** The shortest side, in pixels, that leaves room to press on an object between the handles in the middle of its sides. */
const ROOM_FOR_MIDDLES = 24;

/** The sizing handles of a selected object. A thin one, such as a level line, has those at its corners alone. */
function SizingHandles(props: { object: DrawnObject; scale: number }) {
	const shown = () => {
		const shorter = Math.min(props.object.width, props.object.height) * props.scale;
		const isThin = shorter < ROOM_FOR_MIDDLES;
		return HANDLES.filter(([, left, top]) => !isThin || (left !== 50 && top !== 50));
	};
	return (
		<For each={shown()}>
			{([name, left, top]) => (
				<span
					class="object-frames__handle"
					data-sizes={props.object.name}
					data-handle={name}
					style={{
						left: `${left}%`,
						top: `${top}%`,
						cursor: handleCursor([left - 50, top - 50], placeOnSlide(props.object).rotation),
					}}
				/>
			)}
		</For>
	);
}

/** Whether what goes on with an object shows other handles on it. */
function hasOwnHandles(object: DrawnObject): boolean {
	return object === croppedPicture() || object === pointedShape();
}

/** The frames and handles of the selected objects among `objects` and inside the groups among them, with the dashed frames of the groups around those. */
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
					classList={{
						"object-frames__place--selected": props.selected.has(object.name),
						"object-frames__place--around": !props.selected.has(object.name),
					}}
					style={objectPlace(object, props.origin, props.scale)}
				>
					{/* A picture in crop mode has its crop handles instead, and an edited outline its points. */}
					<Show when={props.selected.has(object.name) && !hasOwnHandles(object)}>
						<SizingHandles object={object} scale={props.scale} />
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
