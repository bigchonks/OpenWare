import { type ComponentProps, For } from "solid-js";
import type { DrawnFrame } from "../../model/object-frame.ts";
import { pathData } from "../../model/outline-path.ts";
import { presetOutline } from "../../model/preset-outline.ts";
import "./frame-outline.css";

/** The outline of a shape that a drag would leave in a frame, turned by `rotation` degrees, `scale` pixels per point. */
export function FrameOutline(props: {
	geometry: Omit<Parameters<typeof presetOutline>[0], "width" | "height">;
	frame: DrawnFrame;
	rotation: number;
	scale: number;
}) {
	const width = () => props.frame.width * props.scale;
	const height = () => props.frame.height * props.scale;
	const parts = () => presetOutline({ ...props.geometry, width: width(), height: height() });
	const place = (): ComponentProps<"svg">["style"] => {
		const { left, top, flipH, flipV } = props.frame;
		return {
			left: `${left * props.scale}px`,
			top: `${top * props.scale}px`,
			width: `${width()}px`,
			height: `${height()}px`,
			transform: `rotate(${props.rotation}deg) scale(${flipH ? -1 : 1}, ${flipV ? -1 : 1})`,
			"transform-origin": `${width() / 2}px ${height() / 2}px`,
		};
	};
	return (
		<svg class="frame-outline" aria-hidden="true" style={place()}>
			<For each={parts()}>{(part) => <path d={pathData(part.path)} />}</For>
		</svg>
	);
}
