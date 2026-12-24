/** The widths of columns that hold what they want, or that share `room` when that is too little: the narrower ones keep theirs and the others are as wide as each other. */
export function fittedColumns(wanted: readonly number[], room: number): number[] {
	const narrowFirst = [...wanted].sort((one, other) => one - other);
	let left = room;
	for (const [at, width] of narrowFirst.entries()) {
		const share = left / (narrowFirst.length - at);
		if (width > share) return wanted.map((each) => Math.min(each, share));
		left -= width;
	}
	return [...wanted];
}
