export type Point = readonly [x: number, y: number];

/** The path of a polygon with these corners. */
export function polygonPath(corners: readonly Point[]): string {
	if (corners.length === 0) return "";
	return `M${corners.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join("L")}Z`;
}
