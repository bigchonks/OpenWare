interface Shares {
	readonly left: number;
	readonly top: number;
	readonly right: number;
	readonly bottom: number;
}

/** A crop of a picture's image as a flipped picture shows it, or the other way round: a flip swaps opposite sides. */
export function mirroredCrop(
	{ left, top, right, bottom }: Shares,
	{ flipH, flipV }: { readonly flipH: boolean; readonly flipV: boolean },
): Shares {
	return {
		left: flipH ? right : left,
		right: flipH ? left : right,
		top: flipV ? bottom : top,
		bottom: flipV ? top : bottom,
	};
}
