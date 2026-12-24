import { createUniqueId, For } from "solid-js";
import type { DrawnObject } from "../../../model/objects.ts";
import { pathData } from "../../../model/outline-path.ts";
import type { OutlinePart } from "../../../model/shape-outline.ts";
import { imageUrl } from "../state.ts";

/** The image at `path` inside an object's outline, over its fill, `paint`. A crop makes it larger than the object's frame, or smaller. */
export function ObjectImage(props: {
	object: DrawnObject;
	path: string;
	parts: readonly OutlinePart[];
	paint: string;
}) {
	const id = createUniqueId();
	const filled = () => props.parts.filter(({ isFilled }) => isFilled);
	const place = () => {
		const { width, height, crop } = props.object;
		const [wide, high] = [
			width / (1 - crop.left - crop.right),
			height / (1 - crop.top - crop.bottom),
		];
		return { x: -crop.left * wide, y: -crop.top * high, width: wide, height: high };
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
			<image
				href={imageUrl(props.path)}
				{...place()}
				clip-path={`url(#${id})`}
				preserveAspectRatio="none"
			/>
		</>
	);
}
