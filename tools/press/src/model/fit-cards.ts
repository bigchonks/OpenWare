import { stackCards } from "./stack-cards.ts";

type Cards = Parameters<typeof stackCards>[0];

/** Cards that stand one under another, those that would end past `room` moved up, and drawn smaller where there are too many for it. The tops are in points before the scale. */
export function fitCards(
	cards: Cards,
	{ gap, room }: { gap: number; room: number },
): { tops: number[]; scale: number } {
	const tops = stackCards(cards, gap);
	const heightOf = (at: number) => cards[at]?.height ?? 0;
	const needed = cards.reduce((total, { height }) => total + height + gap, -gap);
	const scale = Math.min(1, room / Math.max(1, needed));
	const lowestFirst = [...tops.keys()].sort((one, other) => (tops[other] ?? 0) - (tops[one] ?? 0));
	let end = room / scale;
	for (const at of lowestFirst) {
		const top = Math.min(tops[at] ?? 0, end - heightOf(at));
		tops[at] = top;
		end = top - gap;
	}
	return { tops, scale };
}
