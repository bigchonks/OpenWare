import type { Session } from "../../../model/session.ts";
import { DrawingSites } from "./drawing-sites.tsx";
import { LineEnds } from "./line-ends.tsx";
import { PathDrawing } from "./path-drawing.tsx";
import "./lines-layer.css";

/**
 * What the slide editor shows over the slide for lines, `scale` pixels per point: the end handles of
 * the selected line, the connection points of the shape that a line is drawn to, and the path that
 * clicks or a drag draw while Curve, Freeform: Shape or Freeform: Scribble is chosen.
 */
export function LinesLayer(props: {
	session: Session;
	region: HTMLElement | undefined;
	scale: number;
}) {
	return (
		<>
			<LineEnds session={props.session} region={props.region} scale={props.scale} />
			<DrawingSites scale={props.scale} />
			<PathDrawing session={props.session} region={props.region} scale={props.scale} />
		</>
	);
}
