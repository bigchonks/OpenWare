import type { JSX } from "solid-js";
import type { LineBox } from "../../../model/flow.ts";
import { points } from "../../../shared/points.ts";
import { borderLine } from "../logic/border-line.ts";
import "./paragraph-frame-view.css";

/** The shading and borders of a paragraph as far as one of its lines goes, behind the text of that. */
export function ParagraphFrameView(props: {
	frame: NonNullable<LineBox["frame"]>;
	/** The height of the line. */
	height: number;
}) {
	const style = (): JSX.CSSProperties => {
		const { frame, height } = props;
		const { above, below, start, end } = frame;
		return {
			left: points(start - (frame.left?.width ?? 0)),
			top: points(-above - (frame.top?.width ?? 0)),
			width: points(end - start),
			height: points(above + height + below),
			"background-color": frame.fill ?? undefined,
			"border-top": borderLine(frame.top),
			"border-bottom": borderLine(frame.bottom),
			"border-left": borderLine(frame.left),
			"border-right": borderLine(frame.right),
		};
	};
	return <span class="paragraph-frame-view" style={style()} />;
}
