interface Size {
	readonly width: number;
	readonly height: number;
}

/** How many times longer a side is than before. One that had no length keeps none. */
function share(size: number, before: number): number {
	return before === 0 ? 1 : size / before;
}

/** A size with the proportions it had `before`: the side whose length changes by the larger share sets both. A side below 0 stays below 0. */
export function evenSize(size: Size, before: Size): Size {
	const across = share(size.width, before.width);
	const down = share(size.height, before.height);
	const larger = Math.abs(Math.abs(across - 1) >= Math.abs(down - 1) ? across : down);
	return {
		width: before.width * larger * (across < 0 ? -1 : 1),
		height: before.height * larger * (down < 0 ? -1 : 1),
	};
}
