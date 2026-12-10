/** A time range in seconds. */
interface TimeRange {
	start: number;
	end: number;
}

type Quantity = "start" | "end" | "length" | "center";

/** What the Selection toolbar's two fields show in one of its modes. */
export interface SelectionMode {
	/** What each field shows, such as start and length. */
	quantities: [Quantity, Quantity];
	/** The two fields' values for a selection. */
	read: (range: TimeRange) => [number, number];
	/** The selection that two field values describe, after the field at `edited` was typed in. */
	solve: (values: [number, number], edited: number) => TimeRange;
}

const QUANTITIES: Record<string, [Quantity, Quantity]> = {
	"start-end": ["start", "end"],
	"start-length": ["start", "length"],
	"length-end": ["length", "end"],
	"length-center": ["length", "center"],
};

function read(quantity: Quantity, { start, end }: TimeRange): number {
	return { start, end, length: end - start, center: (start + end) / 2 }[quantity];
}

/** A start typed after the end moves the end to it, and an end typed before the start the start. */
function startAndEnd(start: number, end: number, edited: number): TimeRange {
	if (start <= end) return { start, end };
	return edited === 0 ? { start, end: start } : { start: end, end };
}

function solve([first, second]: [Quantity, Quantity], [a, b]: [number, number], edited: number) {
	if (second === "end" && first === "start") return startAndEnd(a, b, edited);
	if (first === "start") return { start: a, end: a + Math.max(0, b) };
	const length = Math.max(0, a);
	if (second === "end") return { start: b - length, end: b };
	return { start: b - length / 2, end: b + length / 2 };
}

/** The Selection toolbar mode with an id like start-length, for Start and Length; Start and End for an unknown id. */
export function selectionMode(name: string): SelectionMode {
	const quantities = QUANTITIES[name] ?? ["start", "end"];
	return {
		quantities,
		read: (range) => [read(quantities[0], range), read(quantities[1], range)],
		solve: (values, edited) => solve(quantities, values, edited),
	};
}
