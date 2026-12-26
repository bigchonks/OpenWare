import type { Shadow } from "../../model/visual-effects.ts";
import { cssColour } from "../css-colour.ts";
import { FilterFrame } from "./filter-frame.tsx";

/** How far past a frame a shadow reaches at most: as far as it lies away and is blurred, and as far as it can lean. */
function reachOf({ distance, blur }: Shadow, width: number, height: number): number {
	return distance + 2 * blur + width + height;
}

/** A filter, which styles name by `id`, that draws the shape of a shadow instead of what casts it. `width` and `height` are the frame's that it is used in. */
export function ShadowFilter(props: { id: string; shadow: Shadow; width: number; height: number }) {
	const reach = () => reachOf(props.shadow, props.width, props.height);
	return (
		<FilterFrame id={props.id} width={props.width} height={props.height} reach={reach()}>
			<feGaussianBlur in="SourceAlpha" stdDeviation={props.shadow.blur / 2} result="shape" />
			<feFlood style={{ "flood-color": cssColour(props.shadow.colour) }} />
			<feComposite in2="shape" operator="in" />
		</FilterFrame>
	);
}
