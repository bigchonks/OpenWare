/** One tile on the landing page's orbit: which app, on which ring, and where around it. */
export interface OrbitSlot {
	/** The app's index in the list it came from. */
	item: number;
	/** The ring, from the innermost. */
	ring: number;
	/** How far around the ring the tile starts, in turns from 0 to 1. */
	turn: number;
}

/**
 * Places app tiles on the hero's rings. Every app appears at least once; when there are few apps,
 * each repeats until the rings hold `minimum` tiles, with its copies on different rings. Tiles on
 * one ring are evenly spaced, and each ring's tiles sit between the previous ring's, so the rings
 * turning together keep the tiles spread around the whole orbit.
 */
export function orbitSlots(count: number, rings: number, minimum: number, maximum: number) {
	if (count === 0 || rings === 0) return [];
	const total = Math.min(maximum, count * Math.max(1, Math.ceil(minimum / count)));
	const onRing: number[][] = Array.from({ length: rings }, () => []);
	for (let index = 0; index < total; index++) {
		const ring = (index + Math.floor(index / count)) % rings;
		onRing[ring]?.push(index % count);
	}
	return onRing.flatMap((items, ring) =>
		items.map((item, position): OrbitSlot => {
			const turn = (position + ring / rings) / items.length;
			return { item, ring, turn: Math.round(turn * 1000) / 1000 };
		}),
	);
}
