/** An affine transform as PDF writes it: [a, b, c, d, e, f] takes a point x, y to ax + cy + e, bx + dy + f. */
export type Matrix = readonly [a: number, b: number, c: number, d: number, e: number, f: number];

/** The transform that does `first`, then `next`. */
export function joined(first: Matrix, next: Matrix): Matrix {
	const [a, b, c, d, e, f] = first;
	const [nextA, nextB, nextC, nextD, nextE, nextF] = next;
	return [
		a * nextA + b * nextC,
		a * nextB + b * nextD,
		c * nextA + d * nextC,
		c * nextB + d * nextD,
		e * nextA + f * nextC + nextE,
		e * nextB + f * nextD + nextF,
	];
}

/** The transform that takes back what another does. One that flattens everything has none, and gives itself. */
export function inverted(matrix: Matrix): Matrix {
	const [a, b, c, d, e, f] = matrix;
	const area = a * d - b * c;
	if (area === 0) return matrix;
	return [d / area, -b / area, -c / area, a / area, (c * f - d * e) / area, (b * e - a * f) / area];
}

export function moved(x: number, y: number): Matrix {
	return [1, 0, 0, 1, x, y];
}

export function scaled(across: number, down = across): Matrix {
	return [across, 0, 0, down, 0, 0];
}

/** A turn by degrees clockwise, where y counts down, about a point. */
export function turned(degrees: number, x = 0, y = 0): Matrix {
	const angle = (degrees * Math.PI) / 180;
	const [cosine, sine] = [Math.cos(angle), Math.sin(angle)];
	return joined(joined(moved(-x, -y), [cosine, sine, -sine, cosine, 0, 0]), moved(x, y));
}

/** What a scale does about a point, such as a flip by -1. */
export function scaledAbout(across: number, down: number, x: number, y: number): Matrix {
	return joined(joined(moved(-x, -y), scaled(across, down)), moved(x, y));
}
