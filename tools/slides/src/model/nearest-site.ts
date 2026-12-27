import { connectionSites } from "./connection-sites.ts";
import { idOf } from "./copy-objects.ts";
import { currentSlide } from "./document.ts";
import type { Glue } from "./glue.ts";
import type { DrawnObject } from "./objects.ts";
import { type PlacedObject, placedObjects } from "./placed-objects.ts";
import { centreOf, type Point, turnPoint } from "./turn-point.ts";

/** How near a connection site, in points, the end of a line is glued to it. */
const REACH = 6;

/** A connection site of an object of the current slide. */
export interface Site extends Glue {
	readonly object: DrawnObject;
	readonly point: Point;
	/** Whether a connector leaves the object up or down from it, instead of to a side. */
	readonly isUpright: boolean;
}

/** Whether lines can be glued to an object. */
function takesGlue({ kind, hidden }: DrawnObject): boolean {
	return kind !== "connector" && kind !== "group" && !hidden;
}

/** Whether a site, seen from the middle of its object, lies more up or down than to a side once both are turned. */
function isUpright(from: Point, size: Pick<DrawnObject, "width" | "height">, rotation: number) {
	const [across, down] = [Math.abs(from.x) * size.height, Math.abs(from.y) * size.width];
	const isOnItsSide = Math.round(rotation / 90) % 2 !== 0;
	return isOnItsSide ? across > down : down > across;
}

function sitesOf({ object, place }: PlacedObject): Site[] {
	const { width, height, flipH, flipV } = object;
	const [id, centre] = [idOf(object), centreOf(place)];
	return connectionSites(object).map(([x, y], site) => {
		const from = {
			x: (x - width / 2) * (flipH ? -1 : 1),
			y: (y - height / 2) * (flipV ? -1 : 1),
		};
		const point = { x: centre.x + from.x, y: centre.y + from.y };
		return {
			id,
			site,
			object,
			point: turnPoint(point, centre, place.rotation),
			isUpright: isUpright(from, object, place.rotation),
		};
	});
}

/** The connection sites on the current slide that lines can be glued to, those of the backmost object first. Sites that a damaged file puts nowhere are left out. */
function sitesOnSlide(): Site[] {
	return placedObjects(currentSlide()?.objects ?? [])
		.filter(({ object }) => takesGlue(object))
		.flatMap(sitesOf)
		.filter(({ point }) => Number.isFinite(point.x) && Number.isFinite(point.y));
}

/** The connection sites of the object named, on the current slide. */
export function sitesOfObject(name: string): Site[] {
	return sitesOnSlide().filter(({ object }) => object.name === name);
}

/** The connection site that a line's end dropped at a point of the current slide is glued to: the nearest one in reach, or of equally near ones the frontmost. */
export function nearestSite({ x, y }: Point): Site | undefined {
	const distanceTo = ({ point }: Site) => Math.hypot(point.x - x, point.y - y);
	const inReach = sitesOnSlide().filter((site) => distanceTo(site) <= REACH);
	return inReach.reduce<Site | undefined>((nearest, site) => {
		const isNearer = nearest === undefined || distanceTo(site) <= distanceTo(nearest);
		return isNearer ? site : nearest;
	}, undefined);
}
