import { createMemo, createSignal, onMount } from "solid-js";
import { POINT_HANDLES, type PointHandle } from "../../../model/change-points.ts";
import { shapePoints } from "../../../model/edited-points.ts";
import { followHandles } from "../../../model/handle-drag.ts";
import { listen } from "../../../model/listen.ts";
import type { DrawnObject } from "../../../model/objects.ts";
import { runCommand, type Session } from "../../../model/session.ts";
import type { Point } from "../../../model/turn-point.ts";
import { pointOnLayer } from "../../../shared/point-on-layer.ts";
import {
	movedPoints,
	outlinePlace,
	type PointTarget,
	placeBeside,
	pointTarget,
	setPointTarget,
} from "../state.ts";
import { PointedOutline } from "./pointed-outline.tsx";
import "./edit-points.css";

/** What a press takes hold of: a point, one of its handles, or the outline between points. */
type Grip =
	| { readonly kind: "point"; readonly point: number; readonly handle: PointHandle | undefined }
	| { readonly kind: "outline"; readonly adds: Point };

/** What a press or a right-click at a point of the slide falls on, or undefined beside the outline. */
function gripOf(object: DrawnObject, target: EventTarget | null, at: Point): Grip | undefined {
	const mark = target instanceof Element && target.closest<HTMLElement>("[data-outline]");
	if (!mark) return undefined;
	const { outlinePoint, outlineHandle } = mark.dataset;
	if (outlinePoint === undefined) {
		return { kind: "outline", adds: outlinePlace(object, at)?.onSlide ?? at };
	}
	const handle = POINT_HANDLES.find((each) => each === outlineHandle);
	return { kind: "point", point: Number(outlinePoint), handle };
}

function targetOf(object: DrawnObject, grip: Grip): PointTarget {
	if (grip.kind === "outline") return { point: null, adds: grip.adds };
	return { point: grip.point, adds: placeBeside(object, grip.point) };
}

/**
 * The outline of a shape with a square at each of its points, which are dragged to move them. A
 * click on the outline between them adds one, and one with Ctrl on a point deletes it.
 */
export function EditPoints(props: {
	session: Session;
	region: HTMLElement | undefined;
	scale: number;
	object: DrawnObject;
}) {
	const [layer, setLayer] = createSignal<HTMLElement>();
	const take = (target: EventTarget | null, at: Point): Grip | undefined => {
		const grip = gripOf(props.object, target, at);
		if (grip !== undefined) setPointTarget(targetOf(props.object, grip));
		return grip;
	};
	const drag = followHandles<Grip>({
		layer,
		region: () => props.region,
		scale: () => props.scale,
		gripAt: ({ target }, at) => take(target, at),
		onDrop: (grip, to) => {
			if (grip.kind === "outline") return;
			const { point, handle } = grip;
			runCommand(props.session, "shape.move-point", { point, handle, ...to });
		},
		onClick: (grip, event) => {
			if (grip.kind === "outline") {
				runCommand(props.session, "shape.add-point", { ...grip.adds });
			} else if (event.ctrlKey || event.metaKey) {
				runCommand(props.session, "shape.delete-point", { point: grip.point });
			}
		},
	});
	const shown = createMemo(() => {
		const now = drag();
		if (now === undefined || now.grip.kind === "outline") return shapePoints(props.object);
		const { point, handle } = now.grip;
		return movedPoints(props.object, { point, handle, to: now.point });
	});
	// Before the slide editor opens the menu, which acts on what was clicked.
	listen(layer, "contextmenu", (event) => {
		const element = layer();
		if (element !== undefined) take(event.target, pointOnLayer(event, element, props.scale));
	});
	// The menu that starts editing points has the focus, and Escape ends it in the editor.
	onMount(() => props.region?.focus({ preventScroll: true }));
	return (
		<div ref={setLayer} class="edit-points" aria-hidden="true">
			<PointedOutline
				object={props.object}
				points={shown()}
				chosen={pointTarget()?.point ?? null}
				scale={props.scale}
			/>
		</div>
	);
}
