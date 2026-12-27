import { connectionSites } from "./connection-sites.ts";
import { idOf } from "./copy-objects.ts";
import { currentSlide } from "./document.ts";
import type { Glue } from "./glue.ts";
import type { DrawnObject } from "./objects.ts";
import { type PlacedObject, placedObjects } from "./placed-objects.ts";
import { ontoSlide } from "./shape-space.ts";
import type { Point } from "./turn-point.ts";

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

/** The connection sites of an object, in the order in which files count them. */
export function sitesOf({ object, place }: PlacedObject): Site[] {
	const { width, height } = object;
	const id = idOf(object);
	return connectionSites(object).map(([x, y], site) => {
		const from = { x: x - width / 2, y: y - height / 2 };
		return {
			id,
			site,
			object,
			point: ontoSlide([x, y], object, place),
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

/** The connection sites of the object with an id, on the current slide. */
export function sitesWithId(id: string): Site[] {
	return sitesOnSlide().filter((site) => site.id === id);
}

/** The connection sites of the object named, on the current slide. */
export function sitesOfObject(name: string): Site[] {
	return sitesOnSlide().filter(({ object }) => object.name === name);
}

function distanceTo({ point }: Site, { x, y }: Point): number {
	return Math.hypot(point.x - x, point.y - y);
}

/** The site nearest to a point, or of equally near ones the last. */
export function nearestOf(sites: readonly Site[], point: Point): Site | undefined {
	return sites.reduce<Site | undefined>((nearest, site) => {
		const isNearer = nearest === undefined || distanceTo(site, point) <= distanceTo(nearest, point);
		return isNearer ? site : nearest;
	}, undefined);
}

/** The connection site that a line's end dropped at a point of the current slide is glued to: the nearest one in reach, or of equally near ones the frontmost. */
export function nearestSite(point: Point): Site | undefined {
	return nearestOf(
		sitesOnSlide().filter((site) => distanceTo(site, point) <= REACH),
		point,
	);
}
