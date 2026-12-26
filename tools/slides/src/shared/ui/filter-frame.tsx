import type { JSX } from "solid-js";

/** A filter, which styles name by `id`, that draws up to `reach` past each side of the frame it is used in. */
export function FilterFrame(props: {
	id: string;
	width: number;
	height: number;
	reach: number;
	children: JSX.Element;
}) {
	return (
		<filter
			id={props.id}
			filterUnits="userSpaceOnUse"
			x={-props.reach}
			y={-props.reach}
			width={props.width + 2 * props.reach}
			height={props.height + 2 * props.reach}
			color-interpolation-filters="sRGB"
		>
			{props.children}
		</filter>
	);
}
