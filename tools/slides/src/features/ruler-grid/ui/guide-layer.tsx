import type { SlidesGuide } from "@openware/tool-sdk/headless";
import { createSignal, Index, Show } from "solid-js";
import { presentation } from "../../../model/document.ts";
import { guidePlace } from "../../../model/drawing-guides.ts";
import { followHandles } from "../../../model/handle-drag.ts";
import { listen } from "../../../model/listen.ts";
import { objectsAt } from "../../../model/object-at.ts";
import { runCommand, type Session } from "../../../model/session.ts";
import { shownGuides } from "../../../model/slide-aids.ts";
import type { Point } from "../../../model/turn-point.ts";
import { lengthUnit } from "../../../shared/length-unit.ts";
import { pointOnLayer } from "../../../shared/point-on-layer.ts";
import { t } from "../../../text.ts";
import "./guide-layer.css";

/** How near a guide the pointer can take hold of it, in pixels. */
const REACH = 4;

type Orientation = SlidesGuide["orientation"];

/** How far a point is along the side of the slide that a guide's position counts on. */
function alongside(orientation: Orientation, point: Point): number {
	return orientation === "vertical" ? point.x : point.y;
}

function sideOf(orientation: Orientation): number {
	const { width, height } = presentation()?.size ?? { width: 0, height: 0 };
	return orientation === "vertical" ? width : height;
}

/** The guide that the pointer can take hold of at a point of the slide, by its place among those shown: none where an object is, which is pressed instead. */
function guideAt(point: Point, scale: number): number | undefined {
	const index = shownGuides().findLastIndex(({ orientation, position }) => {
		return Math.abs(alongside(orientation, point) - position) * scale <= REACH;
	});
	return index === -1 || objectsAt(point).length > 0 ? undefined : index;
}

/** Where a guide dropped at a point goes. One dropped off the slide goes a little outside of it, however far away that was. */
function droppedPlace(orientation: Orientation, point: Point): number {
	const place = guidePlace(alongside(orientation, point));
	return Math.max(-1, Math.min(sideOf(orientation) + 1, place));
}

/** Moves a guide to where it was dropped, or with Ctrl held puts a copy of it there. */
function dropGuide(session: Session, guide: SlidesGuide, point: Point, isCopy: boolean): void {
	const { orientation, position } = guide;
	const to = droppedPlace(orientation, point);
	const isOnSlide = to >= 0 && to <= sideOf(orientation);
	if (!isCopy) runCommand(session, "view.move-guide", { orientation, from: position, to });
	else if (isOnSlide) runCommand(session, "view.add-guide", { orientation, at: to });
}

/** How far from the slide's centre a guide is, as the rulers count it. */
function distanceText(orientation: Orientation, position: number): string {
	const { name, points } = lengthUnit(navigator.language);
	const distance = Math.abs(position - sideOf(orientation) / 2) / points;
	return `${distance.toFixed(2)} ${t(`unit.${name}`)}`;
}

/** A guide's line across or down the slide, with its distance from the centre while it is dragged. */
function GuideLine(props: {
	guide: SlidesGuide;
	/** Its place among the guides, by which a press on it is known; undefined where it is dragged to. */
	index?: number;
	isUnderPointer: boolean;
	scale: number;
}) {
	const style = () => {
		const place = `${props.guide.position * props.scale}px`;
		return props.guide.orientation === "vertical" ? { left: place } : { top: place };
	};
	return (
		<div
			class={`guide-layer__guide guide-layer__guide--${props.guide.orientation}`}
			classList={{ "guide-layer__guide--held": props.isUnderPointer }}
			data-guide={props.index}
			style={style()}
		>
			<Show when={props.index === undefined}>
				<span class="guide-layer__distance">
					{distanceText(props.guide.orientation, props.guide.position)}
				</span>
			</Show>
		</div>
	);
}

/** The place among the guides of the one that a press falls on. */
function pressedGuide({ target }: MouseEvent): number | undefined {
	const guide = target instanceof Element ? target.closest<HTMLElement>("[data-guide]") : null;
	return guide === null ? undefined : Number(guide.dataset.guide);
}

/** The drawing guides over the slide, which are dragged to move them, to copy them with Ctrl held, and off the slide to delete them. An object under one is pressed in its place. */
export function GuideLayer(props: {
	session: Session;
	region: HTMLElement | undefined;
	scale: number;
}) {
	const [layer, setLayer] = createSignal<HTMLElement>();
	const [underPointer, setUnderPointer] = createSignal<number>();
	const drag = followHandles<number>({
		layer,
		region: () => props.region,
		scale: () => props.scale,
		gripAt: pressedGuide,
		onDrop(index, point, event) {
			const guide = shownGuides()[index];
			const isCopy = event.ctrlKey || event.metaKey;
			if (guide !== undefined) dropGuide(props.session, guide, point, isCopy);
		},
	});
	/** Where the guide that is dragged would go. */
	const dragged = (): SlidesGuide | undefined => {
		const now = drag();
		const guide = now && shownGuides()[now.grip];
		return guide && { ...guide, position: droppedPlace(guide.orientation, now.point) };
	};
	listen(
		() => props.region,
		"pointermove",
		(event) => {
			const element = layer();
			// A button that is held drags something else, or a guide already.
			if (element === undefined || event.buttons !== 0) return;
			setUnderPointer(guideAt(pointOnLayer(event, element, props.scale), props.scale));
		},
	);
	return (
		<div ref={setLayer} class="guide-layer" aria-hidden="true">
			<Index each={shownGuides()}>
				{(guide, index) => (
					<GuideLine
						guide={guide()}
						index={index}
						isUnderPointer={underPointer() === index}
						scale={props.scale}
					/>
				)}
			</Index>
			<Show when={dragged()}>
				{(guide) => <GuideLine guide={guide()} isUnderPointer={false} scale={props.scale} />}
			</Show>
		</div>
	);
}
