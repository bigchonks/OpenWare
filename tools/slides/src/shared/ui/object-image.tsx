import { createMemo, createUniqueId, For } from "solid-js";
import { imageUrl } from "../../model/image-url.ts";
import type { DrawnObject } from "../../model/objects.ts";
import { pathData } from "../../model/outline-path.ts";
import { placedImage } from "../../model/placed-image.ts";
import type { OutlinePart } from "../../model/shape-outline.ts";
import { svgMatrix } from "../svg-matrix.ts";

/** The image at `path` inside an object's outline, over its fill, `paint`. A crop makes it larger than the object's frame, or smaller. */
export function ObjectImage(props: {
	object: DrawnObject;
	path: string;
	parts: readonly OutlinePart[];
	paint: string;
}) {
	const id = createUniqueId();
	const filled = () => props.parts.filter(({ isFilled }) => isFilled);
	const placed = createMemo(() => placedImage(props.object));
	const place = () => {
		const { left, top, width, height } = placed().area;
		return { x: left, y: top, width, height };
	};
	return (
		<>
			<clipPath id={id}>
				<For each={filled()}>{({ path }) => <path d={pathData(path)} clip-rule="evenodd" />}</For>
			</clipPath>
			<For each={filled()}>
				{({ path }) => (
					<path d={pathData(path)} fill-rule="evenodd" style={{ fill: props.paint }} />
				)}
			</For>
			<g clip-path={`url(#${id})`}>
				<image
					href={imageUrl(props.path)}
					{...place()}
					opacity={1 - placed().transparency / 100}
					transform={svgMatrix(placed().matrix)}
					preserveAspectRatio="none"
				/>
			</g>
		</>
	);
}
