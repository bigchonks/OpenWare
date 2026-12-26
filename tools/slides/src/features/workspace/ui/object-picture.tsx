import { fittedFrame } from "../../../model/fit-to-place.ts";
import type { DrawnObject } from "../../../model/objects.ts";
import { ObjectView } from "./object-view.tsx";
import "./object-picture.css";

/** The space the picture shows, in points, with the room in it for the object and around it for its effects. */
const SPACE = { width: 100, height: 80 };
const ROOM = { left: 18, top: 14, width: 64, height: 48 };
/** How many pixels a point takes. */
const SCALE = 0.8;

/** A small upright picture of an object, with its outline and effects, for a gallery to show what it looks like with one of its choices. */
export function ObjectPicture(props: { object: DrawnObject }) {
	const drawn = (): DrawnObject => ({
		...props.object,
		...fittedFrame(props.object, ROOM),
		rotation: 0,
		hidden: false,
	});
	return (
		<span
			class="object-picture"
			aria-hidden="true"
			style={{ width: `${SPACE.width * SCALE}px`, height: `${SPACE.height * SCALE}px` }}
		>
			<span class="object-picture__space" style={{ transform: `scale(${SCALE})` }}>
				<ObjectView object={drawn()} background={drawn().fill} editing={false} />
			</span>
		</span>
	);
}
