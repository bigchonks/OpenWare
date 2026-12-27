import { type Ends, endsInFrame, frameBetween } from "./connector-ends.ts";
import type { Glues } from "./glue.ts";
import { nearestSite, type Site } from "./nearest-site.ts";
import type { DrawnFrame } from "./object-frame.ts";
import type { Preset } from "./preset-outline.ts";

/** A line or connector as it is drawn once its ends are glued to what they are near. */
export interface GluedLine {
	readonly preset: Preset;
	readonly frame: DrawnFrame;
	/** The degrees clockwise that its frame is turned by. */
	readonly rotation: number;
	readonly glues: Glues;
}

/** The connectors that bend, by those with a bend for each end: the ones with a single bend. */
const SINGLE_BENDS: Partial<Record<Preset, Preset>> = {
	bentConnector3: "bentConnector2",
	curvedConnector3: "curvedConnector2",
};

function glueTo(site: Site | undefined): Glues[keyof Glues] {
	return site && { id: site.id, site: site.site };
}

export function isSameSite(one: Site | undefined, other: Site | undefined): boolean {
	return one?.id === other?.id && one?.site === other?.site;
}

/** How a connector runs so that it leaves the sites at its ends away from their objects: upright, and bent once where it ends the other way. */
function routeBetween(
	preset: Preset,
	start: Site | undefined,
	end: Site | undefined,
): Pick<GluedLine, "preset" | "rotation"> {
	const single = SINGLE_BENDS[preset];
	if (single === undefined) return { preset, rotation: 0 };
	const startsUpright = (start ?? end)?.isUpright ?? false;
	const endsUpright = (end ?? start)?.isUpright ?? false;
	return {
		preset: startsUpright === endsUpright ? preset : single,
		rotation: startsUpright ? 90 : 0,
	};
}

/** A line with each end at the connection site given for it, or where `ends` puts one that has none. */
export function joinedLine(
	preset: Preset,
	ends: Ends,
	{ start, end }: { readonly start: Site | undefined; readonly end: Site | undefined },
): GluedLine {
	const { rotation, preset: routed } = routeBetween(preset, start, end);
	const joined: Ends = { start: start?.point ?? ends.start, end: end?.point ?? ends.end };
	const [startGlue, endGlue] = [glueTo(start), glueTo(end)];
	return {
		preset: routed,
		rotation,
		frame: frameBetween(joined, rotation),
		glues: { ...(startGlue && { start: startGlue }), ...(endGlue && { end: endGlue }) },
	};
}

/** A line drawn in a frame, with each end that is near a connection site glued to it. */
export function gluedLine(preset: Preset, drawn: DrawnFrame): GluedLine {
	const ends = endsInFrame(drawn);
	const [start, near] = [nearestSite(ends.start), nearestSite(ends.end)];
	// A line from a site to itself would have no length.
	const end = isSameSite(start, near) ? undefined : near;
	if (start === undefined && end === undefined) {
		return { preset, frame: drawn, rotation: 0, glues: {} };
	}
	return joinedLine(preset, ends, { start, end });
}
