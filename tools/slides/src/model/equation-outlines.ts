import { type PathPoint, Pen } from "./outline-path.ts";
import { polygonShape, type ShapeBox, type ShapeDrawing, whole } from "./shape-outline.ts";

/** Half the length of the signs' strokes, as a share of the frame. */
const REACH = 0.36745;

/** How far the slash of the not equal sign leans to the right from upright, in degrees, for its adjustment of 110. */
const UPRIGHT = 90;

function bar(pen: Pen, { w }: ShapeBox, top: number, bottom: number): Pen {
	const [left, right] = [w * (0.5 - REACH), w * (0.5 + REACH)];
	return pen.polygon([
		[left, top],
		[right, top],
		[right, bottom],
		[left, bottom],
	]);
}

const mathPlus = polygonShape(({ w, h, s, share }) => {
	const half = (s * share("adj1", 0.2352, 0.7349)) / 2;
	const [x, y] = [w / 2, h / 2];
	const [across, down] = [w * REACH, h * REACH];
	return [
		[x - across, y - half],
		[x - half, y - half],
		[x - half, y - down],
		[x + half, y - down],
		[x + half, y - half],
		[x + across, y - half],
		[x + across, y + half],
		[x + half, y + half],
		[x + half, y + down],
		[x - half, y + down],
		[x - half, y + half],
		[x - across, y + half],
	];
});

const mathMinus: ShapeDrawing = (box) => {
	const half = (box.h * box.share("adj1", 0.2352)) / 2;
	return [whole(bar(new Pen(), box, box.h / 2 - half, box.h / 2 + half))];
};

/** The upper right arm of a multiplication sign, from the sign's middle: its upper and lower corners, the inner corner after them, and the one at the top between two arms. */
export function multiplyArm({ w, h, s, share }: ShapeBox) {
	const half = (s * share("adj1", 0.2352, 0.51965)) / 2;
	const length = Math.hypot(w, h);
	const [cosine, sine] = [w / length, h / length];
	const reach = 0.2598 * length;
	const upper: PathPoint = [cosine * reach - sine * half, -sine * reach - cosine * half];
	const lower: PathPoint = [cosine * reach + sine * half, -sine * reach + cosine * half];
	const inner: PathPoint = [half / sine, 0];
	const top: PathPoint = [0, -half / cosine];
	return { upper, lower, inner, top };
}

const mathMultiply = polygonShape((box) => {
	const { w, h } = box;
	const { upper, lower, inner, top } = multiplyArm(box);
	const quarter = ([x, y]: PathPoint, signX: number, signY: number): PathPoint => [
		w / 2 + x * signX,
		h / 2 + y * signY,
	];
	return [
		quarter(top, 1, 1),
		quarter(upper, 1, 1),
		quarter(lower, 1, 1),
		quarter(inner, 1, 1),
		quarter(lower, 1, -1),
		quarter(upper, 1, -1),
		quarter(top, 1, -1),
		quarter(upper, -1, -1),
		quarter(lower, -1, -1),
		quarter(inner, -1, 1),
		quarter(lower, -1, 1),
		quarter(upper, -1, 1),
	];
});

const mathDivide: ShapeDrawing = (box) => {
	const { w, h, share } = box;
	const half = (h * share("adj1", 0.2352, 0.36745)) / 2;
	const radius = Math.min(h * share("adj3", 0.1176, 0.25), w * REACH);
	const away = half + h * share("adj2", 0.0588, 0.7349) + radius;
	const pen = bar(new Pen(), box, h / 2 - half, h / 2 + half)
		.ellipse([w / 2, h / 2 - away], radius, radius)
		.ellipse([w / 2, h / 2 + away], radius, radius);
	return [whole(pen)];
};

/** How far from the middle the two bars of an equals sign begin and end. */
export function equalBars({ h, share }: ShapeBox, gapName: string) {
	const inner = (h * share(gapName, 0.1176)) / 2;
	const outer = Math.min(h / 2, inner + h * share("adj1", 0.2352, 0.36745));
	return { inner, outer };
}

const mathEqual: ShapeDrawing = (box) => {
	const { inner, outer } = equalBars(box, "adj2");
	const y = box.h / 2;
	const pen = bar(new Pen(), box, y - outer, y - inner);
	return [whole(bar(pen, box, y + inner, y + outer))];
};

const mathNotEqual = polygonShape((box) => {
	const { w, h, angle } = box;
	const { inner, outer } = equalBars(box, "adj3");
	const lean = ((angle("adj2", 110) - UPRIGHT) * Math.PI) / 180;
	const half = (outer - inner) / 2;
	const [cosine, sine] = [Math.cos(lean), Math.sin(lean)];
	const reach = (h / 2 - Math.abs(sine) * half) / cosine;
	/** The slash's edge on one side, where it is `y` below the middle. */
	const edge = (side: number, y: number): PathPoint => [
		(side * half) / cosine - y * Math.tan(lean),
		y,
	];
	/** The slash's corner at its top on one side. */
	const end = (side: number): PathPoint => [
		sine * reach + side * cosine * half,
		-cosine * reach + side * sine * half,
	];
	const [left, right] = [-w * REACH, w * REACH];
	const upper: PathPoint[] = [
		[left, -outer],
		edge(-1, -outer),
		end(-1),
		end(1),
		edge(1, -outer),
		[right, -outer],
		[right, -inner],
		edge(1, -inner),
		edge(1, inner),
		[right, inner],
	];
	// The sign looks the same upside down.
	const lower = upper.map(([x, y]): PathPoint => [-x, -y]);
	return [...upper, ...lower].map(([x, y]): PathPoint => [w / 2 + x, h / 2 + y]);
});

/** The equation shapes of the gallery, by their a:prstGeom names. */
export const EQUATION_SHAPES = {
	mathPlus,
	mathMinus,
	mathMultiply,
	mathDivide,
	mathEqual,
	mathNotEqual,
} satisfies Record<string, ShapeDrawing>;
