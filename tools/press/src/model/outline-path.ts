/** A point, across then down. */
export type PathPoint = readonly [x: number, y: number];

/** A step of a path, as SVG names it: a move, a line, a cubic curve or a close, with its points. */
interface Step {
	readonly command: "M" | "L" | "C" | "Z";
	readonly points: readonly PathPoint[];
}

export type OutlinePath = readonly Step[];

const RADIANS = Math.PI / 180;

/** The angles in degrees at which a sweep is cut into arcs that a cubic curve can follow. */
function arcAngles(start: number, sweep: number): number[] {
	const count = Math.max(1, Math.ceil(Math.abs(sweep) / 90));
	return Array.from({ length: count + 1 }, (_, index) => start + (sweep * index) / count);
}

/** Draws a path step by step. Each unit it is given is `scaleX` points across and `scaleY` down. */
export class Pen {
	private readonly steps: Step[] = [];
	private readonly scaleX: number;
	private readonly scaleY: number;
	private at: PathPoint = [0, 0];

	constructor(scaleX = 1, scaleY = scaleX) {
		this.scaleX = scaleX;
		this.scaleY = scaleY;
	}

	private add(command: Step["command"], ...points: readonly PathPoint[]): this {
		const scaled = points.map(([x, y]) => [x * this.scaleX, y * this.scaleY] as const);
		this.steps.push({ command, points: scaled });
		this.at = points.at(-1) ?? this.at;
		return this;
	}

	move(x: number, y: number): this {
		return this.add("M", [x, y]);
	}

	line(...points: readonly PathPoint[]): this {
		for (const point of points) this.add("L", point);
		return this;
	}

	curve(first: PathPoint, second: PathPoint, end: PathPoint): this {
		return this.add("C", first, second, end);
	}

	/** A curve with one control point. */
	bend([controlX, controlY]: PathPoint, end: PathPoint): this {
		const toward = ([x, y]: PathPoint): PathPoint => [
			x + ((controlX - x) * 2) / 3,
			y + ((controlY - y) * 2) / 3,
		];
		return this.curve(toward(this.at), toward(end), end);
	}

	/** Follows an ellipse with these radii from where the pen is, which is at `start` on it. Degrees go clockwise from the right. */
	arc(across: number, down: number, start: number, sweep: number): this {
		const [x, y] = this.at;
		const centreX = x - across * Math.cos(start * RADIANS);
		const centreY = y - down * Math.sin(start * RADIANS);
		const angles = arcAngles(start, sweep);
		const step = (sweep / (angles.length - 1)) * RADIANS;
		const reach = (4 / 3) * Math.tan(step / 4);
		/** The point at an angle, moved along the ellipse's tangent there. */
		const place = (degrees: number, along: number): PathPoint => {
			const [cosine, sine] = [Math.cos(degrees * RADIANS), Math.sin(degrees * RADIANS)];
			return [centreX + across * (cosine - along * sine), centreY + down * (sine + along * cosine)];
		};
		for (const [index, to] of angles.entries()) {
			const from = angles[index - 1];
			if (from !== undefined) this.curve(place(from, reach), place(to, -reach), place(to, 0));
		}
		return this;
	}

	close(): this {
		return this.add("Z");
	}

	/** A closed path through points. */
	polygon(points: readonly PathPoint[]): this {
		const [first, ...others] = points;
		if (first === undefined) return this;
		return this.move(...first)
			.line(...others)
			.close();
	}

	/** An ellipse about a centre. */
	ellipse([x, y]: PathPoint, across: number, down: number): this {
		return this.move(x + across, y)
			.arc(across, down, 0, 360)
			.close();
	}

	path(): OutlinePath {
		return this.steps;
	}
}

/** A path with each of its points moved. */
export function mapPath(path: OutlinePath, move: (point: PathPoint) => PathPoint): OutlinePath {
	return path.map(({ command, points }) => ({ command, points: points.map(move) }));
}

/** A length as SVG writes it, without the digits no one sees. */
function digits(value: number): string {
	return String(Math.round(value * 1000) / 1000);
}

/** A path as the d attribute of an SVG path. */
export function pathData(path: OutlinePath): string {
	return path.map(({ command, points }) => command + points.flat().map(digits).join(" ")).join("");
}

/** Whether a path ends somewhere else than it closes, so that its ends can have arrows. */
export function isOpenPath(path: OutlinePath): boolean {
	return !path.some(({ command }) => command === "Z");
}
