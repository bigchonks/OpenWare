import { createMemo, createUniqueId, For, type JSX, Show } from "solid-js";
import { arrowsOf, type LineArrowEnd } from "../../../model/arrow-heads.ts";
import { type FillTile, fillTile } from "../../../model/fill-tile.ts";
import type { DrawnLine } from "../../../model/line.ts";
import type { DrawnObject } from "../../../model/objects.ts";
import { isOpenPath, pathData } from "../../../model/outline-path.ts";
import { fillArea } from "../../../model/placed-image.ts";
import { presetOutline } from "../../../model/preset-outline.ts";
import type { OutlinePart } from "../../../model/shape-outline.ts";
import { svgPaint } from "../../../shared/svg-paint.ts";
import { LineEnd } from "../../../shared/ui/line-end.tsx";
import { ObjectImage } from "../../../shared/ui/object-image.tsx";
import { strokeStyle } from "../logic/stroke-style.ts";
import { CraftedStroke } from "./crafted-stroke.tsx";
import { ObjectPaints } from "./object-paints.tsx";
import "./object-shape.css";

/** Mirrors a flipped object about its middle, which for one of no width or height is its edge. */
function mirrored({ flipH, flipV, width, height }: DrawnObject): JSX.CSSProperties {
	return {
		transform: `scale(${flipH ? -1 : 1}, ${flipV ? -1 : 1})`,
		"transform-origin": `${width / 2}px ${height / 2}px`,
	};
}

/** Whether a line takes more than one plain stroke along its path to draw. One with arrows stops short under them. */
function isCrafted(line: DrawnLine): boolean {
	const isPlain = line.compound === "sng" && line.sketch === "lineSketchNone";
	return line.kind !== "none" && (!isPlain || arrowsOf(line).length > 0);
}

/** The image that lies over a shape once, and not again and again as its fill, which `tile` then holds. */
function imageOver({ image, fill }: DrawnObject, tile: FillTile | null): string | null {
	return image ?? (tile === null ? fill.image : null);
}

/** An object's shape, filled and outlined, and the image it shows, if any. */
export function ObjectShape(props: { object: DrawnObject }) {
	const id = createUniqueId();
	const tile = createMemo(() => fillTile(props.object.fill, fillArea(props.object)));
	const image = () => imageOver(props.object, tile());
	const linePaint = () => svgPaint(props.object.line, `${id}-line`);
	const fillPaint = () => svgPaint({ ...props.object.fill, tile: tile() }, `${id}-fill`);
	const parts = () => presetOutline({ ...props.object.geometry, ...props.object });
	const partStyle = ({ isFilled, isStroked, brightness }: OutlinePart): JSX.CSSProperties => ({
		// An image has the fill behind it.
		fill: isFilled && image() === null ? fillPaint() : "none",
		filter: brightness === 1 ? "none" : `brightness(${brightness})`,
		...strokeStyle(props.object.line),
		stroke: isStroked && !isCrafted(props.object.line) ? linePaint() : "none",
	});
	const isConnector = () => props.object.kind === "connector";
	const arrows = () => arrowsOf(props.object.line);
	/** The arrow at an end of a part, which only the ends of an open line show. */
	const arrowUrl = (end: LineArrowEnd["end"], { path, isStroked }: OutlinePart) =>
		isStroked && isOpenPath(path) && arrows().some((arrow) => arrow.end === end)
			? `url(#${id}-${end})`
			: undefined;
	return (
		<svg class="object-shape" aria-hidden="true" style={mirrored(props.object)}>
			<ObjectPaints id={id} object={props.object} tile={tile()} />
			<Show when={image()}>
				{(path) => (
					<ObjectImage object={props.object} path={path()} parts={parts()} paint={fillPaint()} />
				)}
			</Show>
			<For each={arrows()}>
				{({ end, arrow }) => (
					<LineEnd
						id={`${id}-${end}`}
						arrow={arrow}
						lineWidth={props.object.line.width}
						paint={linePaint()}
					/>
				)}
			</For>
			<For each={parts()}>
				{(part) => (
					<>
						<path
							d={pathData(part.path)}
							fill-rule="evenodd"
							marker-start={arrowUrl("start", part)}
							marker-end={arrowUrl("end", part)}
							style={partStyle(part)}
						/>
						<Show when={part.isStroked && isCrafted(props.object.line)}>
							<CraftedStroke path={part.path} line={props.object.line} paint={linePaint()} />
						</Show>
						<Show when={isConnector()}>
							<path class="object-shape__reach" d={pathData(part.path)} />
						</Show>
					</>
				)}
			</For>
		</svg>
	);
}
