interface Size {
	readonly width: number;
	readonly height: number;
}

/** What a size is asked for by: lengths in points, or shares in per cent. */
interface AskedSize {
	readonly width?: number | undefined;
	readonly height?: number | undefined;
	readonly scaleWidth?: number | undefined;
	readonly scaleHeight?: number | undefined;
}

interface Sizing {
	/** The size the object has now, or first gets back. */
	readonly from: Size;
	/** Whether it first gets another size back, which sets both sides. */
	readonly isReset: boolean;
	/** The size that shares are taken of. */
	readonly basis: Size;
	readonly asked: AskedSize;
	/** Whether a side asked for alone sets the other one in proportion. */
	readonly keepsRatio: boolean;
}

/** A length and the share of the basis that is asked for in its place. */
function lengthOf(length: number | undefined, share: number | undefined, basis: number) {
	return length ?? (share === undefined ? undefined : (basis * share) / 100);
}

/** The length of a side that follows the other one, or undefined where that sets nothing. */
function following(own: number, other: number, next: number | undefined): number | undefined {
	return next === undefined || other === 0 ? undefined : (own * next) / other;
}

/** The sides of an object that a size asks to change, in points; those that it leaves are undefined. */
export function newSize({ from, isReset, basis, asked, keepsRatio }: Sizing) {
	const width = lengthOf(asked.width, asked.scaleWidth, basis.width);
	const height = lengthOf(asked.height, asked.scaleHeight, basis.height);
	const usual = isReset ? from : undefined;
	const paired = keepsRatio
		? {
				width: following(from.width, from.height, height),
				height: following(from.height, from.width, width),
			}
		: undefined;
	return {
		width: width ?? paired?.width ?? usual?.width,
		height: height ?? paired?.height ?? usual?.height,
	};
}
