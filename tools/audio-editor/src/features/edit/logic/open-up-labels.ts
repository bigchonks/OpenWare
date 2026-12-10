type Label = { text: string; start: number; end: number };

const openedUp = (time: number, at: number, length: number) => (time >= at ? time + length : time);

/** Labels from `at` on move later; one across it grows. */
export function openUpLabels(labels: readonly Label[], at: number, length: number): Label[] {
	return labels.map((label) => ({
		...label,
		start: openedUp(label.start, at, length),
		end: openedUp(label.end, at, length),
	}));
}
