import { For, Index, type JSX, Show } from "solid-js";
import { type Drawing, isPlaceOnly, shownImages } from "../../../model/drawing.ts";
import { drawnInside } from "../../../model/drawn-inside.ts";
import { isImageMissing } from "../../../model/image-url.ts";
import type { PlacedObject } from "../../../model/layout.ts";
import { linkText } from "../../../model/link-target.ts";
import { points } from "../../../shared/points.ts";
import { turnStyle } from "../../../shared/turn-style.ts";
import type { LineLayer } from "./line-view.tsx";
import { ObjectShape } from "./object-shape.tsx";
import { PageText } from "./page-text.tsx";
import "./object-view.css";

interface Corner {
	readonly left: number;
	readonly top: number;
}

/** A drawing in its place inside the one that holds it, whose corner is `origin`. */
function DrawingView(props: { drawing: Drawing; origin: Corner; children?: JSX.Element }) {
	const place = (): JSX.CSSProperties => ({
		left: points(props.origin.left),
		top: points(props.origin.top),
		width: points(props.drawing.width),
		height: points(props.drawing.height),
		transform: `rotate(${props.drawing.rotation}deg)`,
	});
	/** Whether Press can draw it: neither an object it only keeps nor a picture this device does not hold. */
	const isDrawn = () =>
		!isPlaceOnly(props.drawing) && !shownImages(props.drawing).some(isImageMissing);
	/** What the pointer shows over an object with a link. */
	const tip = () => {
		const { link } = props.drawing;
		return link === null ? undefined : (link.screenTip ?? linkText(link));
	};
	return (
		<Show when={!props.drawing.hidden}>
			<fieldset
				class="object-view"
				aria-label={props.drawing.name}
				title={tip()}
				data-object={props.drawing.name}
				style={place()}
			>
				<Show when={isDrawn()} fallback={<p class="object-view__place">{props.drawing.name}</p>}>
					<Show when={props.drawing.children.length === 0}>
						<ObjectShape object={props.drawing} />
					</Show>
				</Show>
				<For each={drawnInside(props.drawing)}>
					{(child) => (
						<DrawingView
							drawing={child}
							origin={{
								left: child.left - props.drawing.left,
								top: child.top - props.drawing.top,
							}}
						/>
					)}
				</For>
				{props.children}
			</fieldset>
		</Show>
	);
}

/** An object in its place on the page, with its text. */
export function ObjectView(props: { placed: PlacedObject; lineLayer: LineLayer }) {
	/** The page's corner from the object's, level again, as the texts have turns of their own. */
	const page = (): JSX.CSSProperties => {
		const { left, top, drawing } = props.placed;
		const { width, height, rotation } = drawing;
		const [x, y] = [left + width / 2, top + height / 2];
		const back = rotation === 0 ? undefined : { degrees: -rotation, x, y };
		return { left: points(-left), top: points(-top), ...turnStyle(back) };
	};
	return (
		<DrawingView drawing={props.placed.drawing} origin={props.placed}>
			<div class="object-view__text" style={page()}>
				<Index each={props.placed.texts}>
					{(text) => (
						<div class="object-view__text" style={turnStyle(text().turn)}>
							<PageText placed={text()} lineLayer={props.lineLayer} />
						</div>
					)}
				</Index>
			</div>
		</DrawingView>
	);
}
