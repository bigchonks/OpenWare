import { createUniqueId, For } from "solid-js";
import type { LineArrow } from "../../../model/line.ts";
import { type GivenLineSettings, LINE_CHOICES } from "../../../model/line-settings.ts";
import { pathData } from "../../../model/outline-path.ts";
import { sketchPath } from "../../../model/sketch-path.ts";
import { dashArray } from "../../../shared/dash-array.ts";
import { LineEnd } from "../../../shared/ui/line-end.tsx";
import "./line-picture.css";

/** The line across the picture, as long and as high up as its size in the stylesheet leaves room for arrows. */
const PATH = [
	{ command: "M", points: [[4, 8]] },
	{ command: "L", points: [[60, 8]] },
] as const;

/** The width of a line whose picture shows something else of it. */
const USUAL_WIDTH = 1.5;

function arrowOf(type: GivenLineSettings["endType"]): LineArrow {
	return { type: LINE_CHOICES.endType[type ?? "none"], width: "med", length: "med" };
}

/** A short line with some settings, beside their name in a menu. */
export function LinePicture(props: { settings: GivenLineSettings }) {
	const id = createUniqueId();
	const width = () => props.settings.width ?? USUAL_WIDTH;
	const cap = () => (props.settings.dash === "round-dot" ? "rnd" : "flat");
	const dash = () => LINE_CHOICES.dash[props.settings.dash ?? "solid"];
	const sketch = () => LINE_CHOICES.sketch[props.settings.sketch ?? "none"];
	const arrows = () =>
		[
			["start", arrowOf(props.settings.beginType)],
			["end", arrowOf(props.settings.endType)],
		] as const;
	return (
		<svg class="line-picture" aria-hidden="true">
			<For each={arrows()}>
				{([end, arrow]) => (
					<LineEnd id={`${id}-${end}`} arrow={arrow} lineWidth={width()} paint="currentColor" />
				)}
			</For>
			<path
				d={pathData(sketchPath(PATH, sketch()))}
				marker-start={`url(#${id}-start)`}
				marker-end={`url(#${id}-end)`}
				style={{
					fill: "none",
					stroke: "currentColor",
					"stroke-width": `${width()}px`,
					"stroke-dasharray": dashArray({ dash: dash(), width: width(), cap: cap() }),
					"stroke-linecap": cap() === "rnd" ? "round" : "butt",
				}}
			/>
		</svg>
	);
}
