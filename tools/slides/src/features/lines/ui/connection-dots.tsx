import { For } from "solid-js";
import { nearestSite, type Site, sitesOfObject } from "../../../model/nearest-site.ts";
import { objectsAt } from "../../../model/object-at.ts";
import type { Point } from "../../../model/turn-point.ts";
import "./connection-dots.css";

/** The connection sites of the object that a line's end at a point would be glued to, or else of the one under it. */
function sitesNear(point: Point): Site[] {
	const near = nearestSite(point);
	const names = near === undefined ? objectsAt(point).map(({ name }) => name) : [near.object.name];
	return names.map(sitesOfObject).find((sites) => sites.length > 0) ?? [];
}

/** The connection points of the shape at a point of the slide, as small dots, with the one that a line's end there is glued to larger. */
export function ConnectionDots(props: { point: Point; scale: number }) {
	const isNear = ({ id, site }: Site) => {
		const near = nearestSite(props.point);
		return near?.id === id && near.site === site;
	};
	return (
		<For each={sitesNear(props.point)}>
			{(site) => (
				<span
					class="connection-dots__dot"
					classList={{ "connection-dots__dot--near": isNear(site) }}
					style={{
						left: `${site.point.x * props.scale}px`,
						top: `${site.point.y * props.scale}px`,
					}}
				/>
			)}
		</For>
	);
}
