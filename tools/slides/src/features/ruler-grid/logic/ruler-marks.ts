/** A side of the slide as a ruler measures it. */
interface Side {
	/** Its length in points. */
	readonly length: number;
	/** Pixels per point. */
	readonly scale: number;
	/** How many points the ruler's unit is long, and into how many parts it divides at most. */
	readonly unit: number;
	readonly divisions: number;
}

/** A mark of a ruler. */
interface RulerMark {
	/** How far it is from the start of the side, in points. */
	readonly at: number;
	/** How many units it is from the middle, for a mark that shows that. */
	readonly number: number | undefined;
}

/** The units there can be between two numbers, and the least room in pixels between numbers and between marks. */
const STEPS = [1, 2, 5, 10, 20, 50] as const;
const NUMBER_ROOM = 24;
const MARK_ROOM = 5;

/** The most even parts, of `most` and its halves, that a length in pixels divides into with room for a mark each. */
function partsOf(length: number, most: number): number {
	if (most <= 1 || length / most >= MARK_ROOM) return Math.max(1, most);
	return partsOf(length, most / 2);
}

/** The marks of a ruler along a side of the slide, which counts from the side's middle to both ends. */
export function rulerMarks({ length, scale, unit, divisions }: Side): RulerMark[] {
	if (length <= 0 || scale <= 0) return [];
	const step = STEPS.find((units) => units * unit * scale >= NUMBER_ROOM) ?? 50;
	const parts = partsOf(step * unit * scale, divisions);
	const space = (step * unit) / parts;
	const reach = Math.floor(length / 2 / space);
	return Array.from({ length: 2 * reach + 1 }, (_, index) => {
		const count = index - reach;
		const isNumbered = count % parts === 0;
		return {
			at: length / 2 + count * space,
			number: isNumbered ? Math.abs(count / parts) * step : undefined,
		};
	});
}
