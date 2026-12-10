type Label = { text: string; start: number; end: number };

const closedUp = (time: number, from: number, to: number) =>
	time <= from ? time : Math.max(from, time - (to - from));

/** Labels left once `from` to `to` is removed: covered ones go. */
export function closeUpLabels(labels: readonly Label[], from: number, to: number): Label[] {
	return labels
		.filter((label) => to <= from || label.start < from || label.end > to)
		.map((label) => ({
			...label,
			start: closedUp(label.start, from, to),
			end: closedUp(label.end, from, to),
		}));
}
