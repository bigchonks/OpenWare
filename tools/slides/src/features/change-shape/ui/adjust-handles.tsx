import { createSignal, Index, Show } from "solid-js";
import { followHandles } from "../../../model/handle-drag.ts";
import type { DrawnObject } from "../../../model/objects.ts";
import { placeOnSlide } from "../../../model/place-on-slide.ts";
import { runCommand, type Session } from "../../../model/session.ts";
import { FrameOutline } from "../../../shared/ui/frame-outline.tsx";
import { adjustedShape, handlePlaces } from "../state.ts";
import "./adjust-handles.css";

/** The index of the adjustment handle that a press falls on, or undefined for any other press. */
function pressedHandle({ target }: MouseEvent): number | undefined {
	if (!(target instanceof Element)) return undefined;
	const index = target.closest<HTMLElement>("[data-adjusts]")?.dataset.adjusts;
	return index === undefined ? undefined : Number(index);
}

/** The adjustment handles of a shape, and while one is dragged the outline that the shape would have. */
export function AdjustHandles(props: {
	session: Session;
	region: HTMLElement | undefined;
	scale: number;
	object: DrawnObject;
}) {
	const [layer, setLayer] = createSignal<HTMLElement>();
	const drag = followHandles<number>({
		layer,
		region: () => props.region,
		scale: () => props.scale,
		gripAt: pressedHandle,
		onDrop: (handle, point) => runCommand(props.session, "shape.adjust", { handle, ...point }),
	});
	/** The shape as letting go of the handle would leave it. */
	const adjusted = () => {
		const now = drag();
		return now && adjustedShape(props.object, now.grip, now.point);
	};
	const frame = (object: DrawnObject) => {
		const { flipH, flipV } = object;
		return { ...placeOnSlide(object), flipH, flipV };
	};
	return (
		<div
			ref={setLayer}
			class="adjust-handles"
			classList={{ "adjust-handles--active": adjusted() !== undefined }}
			aria-hidden="true"
		>
			<Show when={adjusted()}>
				{(object) => (
					<FrameOutline
						geometry={object().geometry}
						frame={frame(object())}
						rotation={frame(object()).rotation}
						scale={props.scale}
					/>
				)}
			</Show>
			<Index each={handlePlaces(adjusted() ?? props.object)}>
				{(at, index) => (
					<span
						class="adjust-handles__handle"
						data-adjusts={index}
						style={{ left: `${at().x * props.scale}px`, top: `${at().y * props.scale}px` }}
					/>
				)}
			</Index>
		</div>
	);
}
