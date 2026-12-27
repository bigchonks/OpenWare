import { For, Show } from "solid-js";
import type { BorderStroke } from "../../model/border-strokes.ts";
import type { Area } from "../../model/pdf-canvas.ts";
import { currentLayout } from "../../model/state.ts";
import { TEXT_SIDES } from "../../model/text-spaces.ts";
import { t } from "../../text.ts";
import { StrokePaths } from "./stroke-paths.tsx";
import "./border-preview.css";

/** The picture in points, which the paper is in the middle of. */
const PICTURE = { width: 160, height: 104 };

/** How high a bar that stands for a line of text is. */
const BAR = 4;

type Side = (typeof TEXT_SIDES)[number];

/** Where a rectangle is, as the attributes of its element. */
function placeOf({ left, top, width, height }: Area) {
	return { x: left, y: top, width, height };
}

/** The side of a box that a point of the picture is nearest to. */
function nearestSide(box: Area, x: number, y: number): Side {
	const distances = {
		top: Math.abs(y - box.top),
		bottom: Math.abs(y - box.top - box.height),
		left: Math.abs(x - box.left),
		right: Math.abs(x - box.left - box.width),
	};
	const [first = "top"] = TEXT_SIDES.toSorted((one, other) => distances[one] - distances[other]);
	return first;
}

/** A picture of some text on paper with the borders and the fill that a dialog sets. A press beside a side of its box hands on that side. */
export function BorderPreview(props: {
	/** The paper that shows. */
	paper: Area;
	/** What the borders go round. */
	box: Area;
	/** The colour of the box, or null for none. */
	fill: string | null;
	strokes: readonly BorderStroke[];
	/** The lines of text, as bars: where each starts, and how wide it is. */
	text: readonly Omit<Area, "height">[];
	onPress?: ((side: Side) => void) | undefined;
}) {
	const colours = () => currentLayout().pages[0]?.paper;
	const onPointerDown = ({ currentTarget, clientX, clientY }: PointerEvent) => {
		if (!(currentTarget instanceof SVGSVGElement)) return;
		const place = new DOMPoint(clientX, clientY).matrixTransform(
			currentTarget.getScreenCTM()?.inverse(),
		);
		props.onPress?.(nearestSide(props.box, place.x, place.y));
	};
	return (
		<svg
			class="border-preview"
			viewBox={`0 0 ${PICTURE.width} ${PICTURE.height}`}
			role="img"
			aria-label={t("borders.preview")}
			style={{ color: colours()?.text }}
			onPointerDown={onPointerDown}
		>
			<rect {...placeOf(props.paper)} fill={colours()?.background} />
			<Show when={props.fill}>{(fill) => <rect {...placeOf(props.box)} fill={fill()} />}</Show>
			<For each={props.text}>
				{(line) => <rect class="border-preview__text" {...placeOf({ ...line, height: BAR })} />}
			</For>
			<StrokePaths strokes={props.strokes} />
		</svg>
	);
}
