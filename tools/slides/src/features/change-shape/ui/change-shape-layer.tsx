import { Show } from "solid-js";
import { pointedShape } from "../../../model/edited-points.ts";
import type { Session } from "../../../model/session.ts";
import { adjustableShape } from "../state.ts";
import { AdjustHandles } from "./adjust-handles.tsx";
import { EditPoints } from "./edit-points.tsx";

/**
 * What the slide editor shows over the slide to change the outline of the selected shape, `scale`
 * pixels per point: its adjustment handles, or its points while they are edited.
 */
export function ChangeShapeLayer(props: {
	session: Session;
	region: HTMLElement | undefined;
	scale: number;
}) {
	return (
		<>
			<Show when={adjustableShape()}>
				{(object) => <AdjustHandles {...props} object={object()} />}
			</Show>
			<Show when={pointedShape()}>{(object) => <EditPoints {...props} object={object()} />}</Show>
		</>
	);
}
