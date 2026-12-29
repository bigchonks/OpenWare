import { createUniqueId, For, type JSX, Show } from "solid-js";
import { createPictureUrl } from "../../../model/adjusted-url.ts";
import { dashLengths } from "../../../model/dash-lengths.ts";
import { type Drawing, shownImages } from "../../../model/drawing.ts";
import { pictureBox } from "../../../model/picture-crop.ts";
import { pictureOutline } from "../../../model/picture-outline.ts";
import { type PartPaint, type ShapePart, shapeParts } from "../../../model/shape-parts.ts";
import { cssColour } from "../../../shared/css-colour.ts";
import { points } from "../../../shared/points.ts";
import { PathGradients } from "../../../shared/ui/path-gradients.tsx";
import "./object-shape.css";

/** The least side of what a shape is drawn in, in points, without which a level line would not show. */
const LEAST_SIDE = 1;

/** What paints a fill or line: its gradient, its colour or nothing. */
function paint({ gradient, colour }: PartPaint, id: string): string {
	if (gradient !== null) return `url(#${id})`;
	return colour === null ? "none" : cssColour(colour);
}

/** The dashes of a line as SVG's stroke-dasharray. */
function dashes({ dash, width }: Drawing["line"]): string {
	return dashLengths(dash, width).join(" ") || "none";
}

/** A part of a shape, with the arrows at its ends. */
function PartView(props: { part: ShapePart; line: Drawing["line"] }) {
	const id = createUniqueId();
	const linePaint = () => paint(props.part.line, `${id}-line`);
	const width = () => `${props.line.width}px`;
	const outline = (): JSX.CSSProperties => ({
		fill: paint(props.part.fill, `${id}-fill`),
		stroke: linePaint(),
		"stroke-width": width(),
		"stroke-dasharray": dashes(props.line),
	});
	return (
		<>
			<PathGradients id={id} fill={props.part.fill.gradient} line={props.part.line.gradient} />
			<path d={props.part.path} fill-rule="evenodd" style={outline()} />
			<For each={props.part.heads}>
				{({ path, isFilled }) => (
					<path
						d={path}
						style={
							isFilled
								? { fill: linePaint() }
								: { fill: "none", stroke: linePaint(), "stroke-width": width() }
						}
					/>
				)}
			</For>
		</>
	);
}

/** The image that an object shows, cut to the object's crop and outline. */
function ShownImage(props: { object: Drawing; path: string }) {
	const id = createUniqueId();
	const box = () => pictureBox(props.object);
	const outline = () => pictureOutline(props.object);
	const url = createPictureUrl(() => ({ path: props.path, look: props.object.look }));
	return (
		<>
			<clipPath id={id}>
				<For each={outline()}>{(path) => <path d={path} clip-rule="evenodd" />}</For>
			</clipPath>
			<g clip-path={outline().length === 0 ? undefined : `url(#${id})`}>
				<image
					href={url()}
					opacity={1 - props.object.look.transparency / 100}
					x={box().left}
					y={box().top}
					width={box().width}
					height={box().height}
					preserveAspectRatio="none"
				/>
			</g>
		</>
	);
}

/** An object's shape, filled and outlined, and the image it shows, if any. */
export function ObjectShape(props: { object: Drawing }) {
	const image = () => shownImages(props.object)[0];
	/** The size it is drawn in, and how a flipped object is mirrored about the middle of its own. */
	const frame = () => {
		const { width, height, flipH, flipV } = props.object;
		const [across, down] = [Math.max(width, LEAST_SIDE), Math.max(height, LEAST_SIDE)];
		const style: JSX.CSSProperties = {
			width: points(across),
			height: points(down),
			transform: `scale(${flipH ? -1 : 1}, ${flipV ? -1 : 1})`,
			"transform-origin": `${points(width / 2)} ${points(height / 2)}`,
		};
		return { box: `0 0 ${across} ${down}`, style };
	};
	return (
		<svg
			class="object-shape"
			aria-hidden="true"
			viewBox={frame().box}
			preserveAspectRatio="none"
			style={frame().style}
		>
			<Show when={image()}>{(path) => <ShownImage object={props.object} path={path()} />}</Show>
			<For each={shapeParts(props.object)}>
				{(part) => <PartView part={part} line={props.object.line} />}
			</For>
		</svg>
	);
}
