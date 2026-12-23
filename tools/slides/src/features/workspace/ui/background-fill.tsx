import type { JSX } from "solid-js";
import { presentation } from "../../../model/document.ts";
import type { DrawnFill } from "../../../model/fill.ts";
import type { DrawnObject } from "../../../model/objects.ts";
import { backgroundStyle } from "../logic/background-style.ts";
import { shapePath } from "../logic/shape-path.ts";
import { slideUnder } from "../logic/slide-under.ts";
import { imageUrl } from "../state.ts";
import "./background-fill.css";

/** The slide's background seen through an object's outline, as if nothing were behind it. `groups` are the groups holding the object, from the innermost out. */
export function BackgroundFill(props: {
	object: DrawnObject;
	background: DrawnFill;
	groups: readonly DrawnObject[];
}) {
	const outline = (): JSX.CSSProperties => {
		const { object } = props;
		return {
			"clip-path": `path("${shapePath({ ...object.geometry, ...object })}")`,
			transform: `scale(${object.flipH ? -1 : 1}, ${object.flipV ? -1 : 1})`,
		};
	};
	const slide = (): JSX.CSSProperties => {
		const { object, background, groups } = props;
		const size = presentation()?.size ?? { width: 0, height: 0 };
		const url = background.image === null ? undefined : imageUrl(background.image);
		return {
			width: `${size.width}px`,
			height: `${size.height}px`,
			transform: `translate(${-object.left}px, ${-object.top}px) ${slideUnder(object, groups)}`,
			...backgroundStyle(background, url),
		};
	};
	return (
		<div class="background-fill" aria-hidden="true" style={outline()}>
			<div class="background-fill__slide" style={slide()} />
		</div>
	);
}
