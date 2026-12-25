import { For, type JSX, Show } from "solid-js";
import { type Drawing, isPlaceOnly } from "../../../model/drawing.ts";
import { drawnInside } from "../../../model/drawn-inside.ts";
import type { PlacedObject } from "../../../model/layout.ts";
import { linkText } from "../../../model/link-target.ts";
import { points } from "../../../shared/points.ts";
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
				<Show
					when={!isPlaceOnly(props.drawing)}
					fallback={<p class="object-view__place">{props.drawing.name}</p>}
				>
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
	return (
		<DrawingView drawing={props.placed.drawing} origin={props.placed}>
			<div
				class="object-view__text"
				style={{ left: points(-props.placed.left), top: points(-props.placed.top) }}
			>
				<PageText placed={props.placed} lineLayer={props.lineLayer} />
			</div>
		</DrawingView>
	);
}
