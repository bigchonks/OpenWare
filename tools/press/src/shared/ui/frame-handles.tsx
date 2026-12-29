import { For } from "solid-js";
import { HANDLES } from "../../model/sizing-handles.ts";

/** The pointers over the handles from the top-left corner on, the same on opposite sides. */
const CURSORS = ["nwse-resize", "ns-resize", "nesw-resize", "ew-resize"] as const;

/** The angle between two neighbouring handles, in degrees. */
const HANDLE_ANGLE = 45;

/** How far along a side of the frame a handle is: at its start, its middle or its end. */
function along(side: number): string {
	return `${(side + 1) * 50}%`;
}

/** The eight handles round the frame of an object, for the pointer to drag. */
export function FrameHandles(props: {
	class: string;
	/** The name of the object. */
	name: string;
	/** How far the frame is turned, in degrees. */
	rotation: number;
}) {
	const cursorOf = (index: number) => {
		const turned = index + Math.round(props.rotation / HANDLE_ANGLE);
		return CURSORS[turned % CURSORS.length];
	};
	return (
		<For each={HANDLES}>
			{({ name, side }, index) => (
				<span
					class={props.class}
					data-handle={name}
					data-of={props.name}
					style={{ left: along(side.x), top: along(side.y), cursor: cursorOf(index()) }}
				/>
			)}
		</For>
	);
}
