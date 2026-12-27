import { type MaskOutlines, maskOutlines } from "../../../shared/mask-outlines.ts";
import { momentOf } from "../../../shared/moment-of.ts";
import type { Point } from "../../../shared/polygon-path.ts";
import { filterMask } from "./filter-mask.ts";

/** What shows of something through a filter such as wipe(down), from 0 to 1. */
interface Reveal {
	readonly filter: string;
	readonly share: number;
}

/** The size of what is revealed, in pixels. */
interface Size {
	readonly width: number;
	readonly height: number;
}

/** The room around an object for what stands out of its frame, such as its outline, in pixels. */
const ROOM = 12;
/** What stands for the size of something whose size only the browser knows. */
const UNKNOWN: Size = { width: 100, height: 100 };

/** One line around all of the outlines, which goes back the way it came, so that the lines between them hold nothing. */
function joined({ outlines }: MaskOutlines): Point[] {
	const rings = outlines.filter((outline) => outline.length > 0);
	const closed = rings.flatMap((ring) => [...ring, ...ring.slice(0, 1)]);
	const back = rings.flatMap((ring) => ring.slice(0, 1)).reverse();
	return [...closed, ...back];
}

/** The CSS clip-path that shows what a filter reveals: of something of a size, or, for null, of all of its box. Undefined where all of it shows. */
export function revealClip({ filter, share }: Reveal, size: Size | null): string | undefined {
	const named = filterMask(filter);
	if (named === undefined) return undefined;
	const [room, unit] = size === null ? [0, "%"] : [ROOM, "px"];
	const { width, height } = size ?? UNKNOWN;
	const box = { width: width + 2 * room, height: height + 2 * room };
	// The effect tells how far it has come, however fast it goes.
	const mask = maskOutlines(named.name, { ...momentOf(share, named.options, box), share });
	if (mask === undefined) return undefined;
	const corners = joined(mask).map(
		([x, y]) => `${(x - room).toFixed(2)}${unit} ${(y - room).toFixed(2)}${unit}`,
	);
	const shown = corners.length === 0 ? ["0 0"] : corners;
	return `polygon(${mask.isHollow ? "evenodd" : "nonzero"}, ${shown.join(", ")})`;
}
