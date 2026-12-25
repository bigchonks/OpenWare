interface Shape {
	/** Its preset geometry's name, such as roundRect. */
	readonly geometry: string;
	readonly width: number;
	readonly height: number;
}

type Point = readonly [number, number];

function polygon(points: readonly Point[]): string {
	return `M${points.map(([x, y]) => `${x} ${y}`).join("L")}Z`;
}

/** The share of a rounded rectangle's shorter side that its corners take. */
const CORNER = 0.166_67;

function rectangle({ width, height }: Shape): string {
	return polygon([
		[0, 0],
		[width, 0],
		[width, height],
		[0, height],
	]);
}

/** How far the handles of a curve that draws a quarter of a circle are from its ends, in radii. */
const HANDLE = 0.552_285;

/** A quarter of an ellipse, which leaves one point towards `corner` and comes to the other from it. */
function quarter(from: Point, corner: Point, to: Point): string {
	const handle = ([x, y]: Point) =>
		`${x + (corner[0] - x) * HANDLE} ${y + (corner[1] - y) * HANDLE}`;
	return `C${handle(from)} ${handle(to)} ${to[0]} ${to[1]}`;
}

function ellipse({ width, height }: Shape): string {
	const left: Point = [0, height / 2];
	const top: Point = [width / 2, 0];
	const right: Point = [width, height / 2];
	const bottom: Point = [width / 2, height];
	return [
		`M${left.join(" ")}`,
		quarter(left, [0, 0], top),
		quarter(top, [width, 0], right),
		quarter(right, [width, height], bottom),
		quarter(bottom, [0, height], left),
		"Z",
	].join("");
}

function roundedRectangle({ width, height }: Shape): string {
	const radius = Math.min(width, height) * CORNER;
	const right = width - radius;
	const bottom = height - radius;
	return [
		`M0 ${radius}`,
		quarter([0, radius], [0, 0], [radius, 0]),
		`L${right} 0`,
		quarter([right, 0], [width, 0], [width, radius]),
		`L${width} ${bottom}`,
		quarter([width, bottom], [width, height], [right, height]),
		`L${radius} ${height}`,
		quarter([radius, height], [0, height], [0, bottom]),
		"Z",
	].join("");
}

function triangle({ width, height }: Shape): string {
	return polygon([
		[0, height],
		[width / 2, 0],
		[width, height],
	]);
}

function rightTriangle({ width, height }: Shape): string {
	return polygon([
		[0, height],
		[0, 0],
		[width, height],
	]);
}

function diamond({ width, height }: Shape): string {
	return polygon([
		[0, height / 2],
		[width / 2, 0],
		[width, height / 2],
		[width / 2, height],
	]);
}

function line({ width, height }: Shape): string {
	return `M0 0L${width} ${height}`;
}

const PATHS: Readonly<Record<string, (shape: Shape) => string>> = {
	ellipse,
	roundRect: roundedRectangle,
	triangle,
	rtTriangle: rightTriangle,
	diamond,
	line,
	straightConnector1: line,
};

/** The outline of a shape as an SVG path of M, L, C and Z alone, from its frame's top-left corner; a preset it does not know is its frame. */
export function shapePath(shape: Shape): string {
	const draw = Object.hasOwn(PATHS, shape.geometry) ? PATHS[shape.geometry] : undefined;
	return (draw ?? rectangle)(shape);
}
