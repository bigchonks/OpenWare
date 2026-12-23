interface Shape {
	/** Its preset geometry's name, such as roundRect. */
	readonly preset: string;
	readonly adjustments: Readonly<Record<string, number>>;
	readonly width: number;
	readonly height: number;
}

type Point = readonly [number, number];

function polygon(points: readonly Point[]): string {
	return `M${points.map(([x, y]) => `${x} ${y}`).join("L")}Z`;
}

/** An adjustment as a share of what it measures, from 0 to `most`. */
function adjustment(shape: Shape, name: string, usual: number, most: number): number {
	const value = (shape.adjustments[name] ?? usual) / 100_000;
	return Math.min(most, Math.max(0, value));
}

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

function roundedRectangle(shape: Shape): string {
	const { width, height } = shape;
	const radius = Math.min(width, height) * adjustment(shape, "adj", 16_667, 0.5);
	const corner = (x: number, y: number) => `A${radius} ${radius} 0 0 1 ${x} ${y}`;
	return [
		`M0 ${radius}${corner(radius, 0)}`,
		`H${width - radius}${corner(width, radius)}`,
		`V${height - radius}${corner(width - radius, height)}`,
		`H${radius}${corner(0, height - radius)}Z`,
	].join("");
}

function triangle(shape: Shape): string {
	const { width, height } = shape;
	return polygon([
		[0, height],
		[width * adjustment(shape, "adj", 50_000, 1), 0],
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
	const draw = Object.hasOwn(PATHS, shape.preset) ? PATHS[shape.preset] : undefined;
	return (draw ?? rectangle)(shape);
}
