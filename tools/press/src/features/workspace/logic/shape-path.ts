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

function ellipse({ width, height }: Shape): string {
	const radii = `${width / 2} ${height / 2}`;
	const middle = height / 2;
	return `M0 ${middle}A${radii} 0 1 1 ${width} ${middle}A${radii} 0 1 1 0 ${middle}Z`;
}

function roundedRectangle({ width, height }: Shape): string {
	const radius = Math.min(width, height) * CORNER;
	const corner = (x: number, y: number) => `A${radius} ${radius} 0 0 1 ${x} ${y}`;
	return [
		`M0 ${radius}${corner(radius, 0)}`,
		`H${width - radius}${corner(width, radius)}`,
		`V${height - radius}${corner(width - radius, height)}`,
		`H${radius}${corner(0, height - radius)}Z`,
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

/** The outline of a shape as an SVG path from its frame's top-left corner; a preset it does not know is its frame. */
export function shapePath(shape: Shape): string {
	const draw = Object.hasOwn(PATHS, shape.geometry) ? PATHS[shape.geometry] : undefined;
	return (draw ?? rectangle)(shape);
}
