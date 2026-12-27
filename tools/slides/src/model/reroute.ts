import { batch } from "solid-js";
import { changeObjects } from "./change-objects.ts";
import { type Ends, endsAt } from "./connector-ends.ts";
import { type End, gluesOf, withGlues } from "./glue.ts";
import { type GluedLine, isSameSite, joinedLine } from "./glued-line.ts";
import { moveEnds } from "./move-ends.ts";
import { type Site, sitesWithId } from "./nearest-site.ts";
import { everyObject, findObject, selectedObjects } from "./object-selection.ts";
import type { DrawnObject } from "./objects.ts";
import { placeOnSlide } from "./place-on-slide.ts";
import type { Preset } from "./preset-outline.ts";
import { withPresetShape } from "./shape-fill.ts";
import { turnObjects } from "./turn-objects.ts";
import type { Point } from "./turn-point.ts";

/** A place that an end of a connector can go to: a connection site, or where a loose end stays. */
interface Candidate {
	readonly point: Point;
	readonly site?: Site;
}

type Route = Readonly<Record<End, Candidate>>;

/** The selected lines and connectors that are glued to a shape, and those in the selected groups. */
function gluedConnectors(): DrawnObject[] {
	const objects = new Set(everyObject(selectedObjects()));
	return [...objects].filter(
		({ kind, source }) => kind === "connector" && Object.keys(gluesOf(source)).length > 0,
	);
}

export function hasGluedConnector(): boolean {
	return gluedConnectors().length > 0;
}

/** Where an end can go: to any connection site of the object it is glued to, or nowhere else for a loose one. */
function candidatesFor(connector: DrawnObject, end: End, ends: Ends): Candidate[] {
	const glue = gluesOf(connector.source)[end];
	const sites = glue === undefined ? [] : sitesWithId(glue.id);
	return sites.length === 0
		? [{ point: ends[end] }]
		: sites.map((site) => ({ point: site.point, site }));
}

function lengthOf({ start, end }: Route): number {
	return Math.hypot(end.point.x - start.point.x, end.point.y - start.point.y);
}

/** The shortest way between the places that a connector's ends can go to. A site is not joined to itself. */
function shortestRoute(connector: DrawnObject, ends: Ends): Route | undefined {
	const starts = candidatesFor(connector, "start", ends);
	const routes = candidatesFor(connector, "end", ends).flatMap((end) =>
		starts.map((start) => ({ start, end })),
	);
	return routes
		.filter(({ start, end }) => start.site === undefined || !isSameSite(start.site, end.site))
		.reduce<Route | undefined>((best, route) => {
			return best === undefined || lengthOf(route) < lengthOf(best) ? route : best;
		}, undefined);
}

/** The connector as the gallery draws one of its kind, before it is bent to suit what it joins. */
function kindOf(preset: string): Preset | undefined {
	if (preset.startsWith("bentConnector")) return "bentConnector3";
	return preset.startsWith("curvedConnector") ? "curvedConnector3" : undefined;
}

/** Has a connector run as a line does that was drawn anew. It is asked for before each change, as the one before made a new one. */
function redraw(name: string, line: GluedLine, ends: Ends, isBent: boolean): void {
	const change = (run: (connector: DrawnObject) => void) => {
		const connector = findObject(name);
		if (connector !== undefined) run(connector);
	};
	change((object) => turnObjects((each) => line.rotation - placeOnSlide(each).rotation, [object]));
	change((object) => moveEnds(new Map([[object, ends]])));
	change((object) =>
		changeObjects([{ object }], (source) =>
			withGlues(isBent ? withPresetShape(source, line.preset) : source, line.glues),
		),
	);
}

/** Moves the glued ends of a connector to the sites of its objects that are nearest to each other. One that joins those already stays as it is. */
function reroute(connector: DrawnObject): void {
	const ends = endsAt(placeOnSlide(connector), connector);
	const route = shortestRoute(connector, ends);
	if (route === undefined) return;
	const glues = gluesOf(connector.source);
	const { start, end } = route;
	if (glues.start?.site === start.site?.site && glues.end?.site === end.site?.site) return;
	const kind = kindOf(connector.geometry.preset);
	const joined = { start: start.point, end: end.point };
	const line = joinedLine(kind ?? "line", joined, { start: start.site, end: end.site });
	redraw(connector.name, line, joined, kind !== undefined);
}

/** Moves the glued ends of each selected connector to where its two objects are nearest to each other. */
export function rerouteSelected(): void {
	const connectors = gluedConnectors();
	batch(() => connectors.forEach(reroute));
}
