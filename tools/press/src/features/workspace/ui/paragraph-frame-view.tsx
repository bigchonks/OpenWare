import type { JSX } from "solid-js";
import { borderStrokes } from "../../../model/border-strokes.ts";
import type { LineBox } from "../../../model/flow.ts";
import { frameArea } from "../../../model/paragraph-frame.ts";
import { points } from "../../../shared/points.ts";
import { BorderLines } from "./border-lines.tsx";
import "./paragraph-frame-view.css";

/** The shading and borders of a paragraph as far as one of its lines goes, behind the text of that. */
export function ParagraphFrameView(props: {
	frame: NonNullable<LineBox["frame"]>;
	/** The height of the line. */
	height: number;
}) {
	const area = () => frameArea(props.frame, props.height);
	const style = (): JSX.CSSProperties => {
		const { left, top, width, height } = area();
		return {
			left: points(left),
			top: points(top),
			width: points(width),
			height: points(height),
			"background-color": props.frame.shading?.hex ?? undefined,
		};
	};
	return (
		<>
			<span class="paragraph-frame-view" style={style()} />
			<BorderLines area={area()} strokes={borderStrokes(area(), props.frame)} />
		</>
	);
}
