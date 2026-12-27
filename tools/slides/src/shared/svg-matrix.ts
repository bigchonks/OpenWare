/** A transform as SVG's attributes write it. */
export function svgMatrix(matrix: readonly number[]): string {
	return `matrix(${matrix.join(" ")})`;
}
