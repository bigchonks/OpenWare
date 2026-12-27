import { type PathPoint, Pen } from "./outline-path.ts";
import {
	ellipseAngle,
	ellipsePoint,
	filled,
	mirrored,
	polygonShape,
	SHADES,
	type ShapeBox,
	type ShapeDrawing,
	stroked,
	transposed,
	turnBetween,
	upended,
	whole,
} from "./shape-outline.ts";

/** Points and, below the middle of the shape, their mirror images, clockwise from the left. */
function symmetrical(h: number, upper: readonly PathPoint[]): PathPoint[] {
	const lower = upper
		.toReversed()
		.filter(([, y]) => y !== h / 2)
		.map(([x, y]): PathPoint => [x, h - y]);
	return [...upper, ...lower];
}

/** Half the thickness of a shaft and half the width of the head on it, both shares of the shorter side. */
export function headSizes({ s, share }: ShapeBox, usual: number, most: number) {
	const head = share("adj2", usual, most);
	return { head: s * head, shaft: (s * share("adj1", usual, 2 * head)) / 2 };
}

/** An arrow pointing right whose shaft starts at `start` of its shorter side. */
function arrowPoints({ w, h, s, share }: ShapeBox, start = 0): PathPoint[] {
	const [from, neck] = [s * start, w - s * share("adj2", 0.5, w / s - start)];
	const top = (h * (1 - share("adj1", 0.5))) / 2;
	return symmetrical(h, [
		[from, top],
		[neck, top],
		[neck, 0],
		[w, h / 2],
	]);
}

const rightArrow = polygonShape((box) => arrowPoints(box));

const leftRightArrow = polygonShape(({ w, h, s, share }) => {
	const head = s * share("adj2", 0.5, w / 2 / s);
	const top = (h * (1 - share("adj1", 0.5))) / 2;
	return symmetrical(h, [
		[0, h / 2],
		[head, 0],
		[head, top],
		[w - head, top],
		[w - head, 0],
		[w, h / 2],
	]);
});

const stripedRightArrow: ShapeDrawing = (box) => {
	const { h, s, share } = box;
	const [top, bottom] = [(h * (1 - share("adj1", 0.5))) / 2, (h * (1 + share("adj1", 0.5))) / 2];
	const pen = new Pen();
	for (const [from, to] of [
		[0, s / 32],
		[s / 16, s / 8],
	] as const) {
		pen.polygon([
			[from, top],
			[to, top],
			[to, bottom],
			[from, bottom],
		]);
	}
	return [whole(pen.polygon(arrowPoints(box, 5 / 32)))];
};

const notchedRightArrow = polygonShape((box) => {
	const depth = box.share("adj1", 0.5) * box.s * box.share("adj2", 0.5, box.w / box.s);
	return [...arrowPoints(box), [depth, box.h / 2]];
});

type HeadSizes = ReturnType<typeof headSizes>;

/** The first half of the head, pointing left, of an arrow whose middle is at `y`, from its tip to its shaft. */
function leftHead(y: number, length: number, { head, shaft }: HeadSizes): PathPoint[] {
	return [
		[0, y],
		[length, y - head],
		[length, y - shaft],
	];
}

/** The first half of the head, pointing up, of an arrow whose middle is at `x`, from its shaft to its tip. */
function topHead(x: number, length: number, { head, shaft }: HeadSizes): PathPoint[] {
	return [
		[x - shaft, length],
		[x - head, length],
		[x, 0],
	];
}

const quadArrow = polygonShape((box) => {
	const { w, h, s, share } = box;
	const sizes = headSizes(box, 0.225, 0.5);
	const { head, shaft } = sizes;
	const length = s * share("adj3", 0.225, 0.5 - head / s);
	const [x, y] = [w / 2, h / 2];
	return symmetrical(h, [
		...leftHead(y, length, sizes),
		[x - shaft, y - shaft],
		...topHead(x, length, sizes),
		[x + head, length],
		[x + shaft, length],
		[x + shaft, y - shaft],
		[w - length, y - shaft],
		[w - length, y - head],
		[w, y],
	]);
});

const leftRightUpArrow = polygonShape((box) => {
	const { w, h, s, share } = box;
	const { head, shaft } = headSizes(box, 0.25, 0.5);
	const length = s * share("adj3", 0.25, 0.5 - head / s);
	const [x, y] = [w / 2, h - head];
	const left: PathPoint[] = [
		[x, 0],
		[x - head, length],
		[x - shaft, length],
		[x - shaft, y - shaft],
		[length, y - shaft],
		[length, y - head],
		[0, y],
		[length, h],
		[length, y + shaft],
	];
	const right = left.toReversed().map(([across, down]): PathPoint => [w - across, down]);
	return [...left, ...right];
});

const bentArrow: ShapeDrawing = (box) => {
	const { w, h, s, share } = box;
	const { head, shaft } = headSizes(box, 0.25, 0.5);
	const neck = w - s * share("adj3", 0.25, 0.5);
	const top = head - shaft;
	const thick = 2 * shaft;
	const outer = s * share("adj4", 0.4375, Math.min(neck, h - top) / s);
	const inner = Math.max(0, outer - thick);
	const pen = new Pen()
		.move(0, h)
		.line([0, top + outer])
		.arc(outer, outer, 180, 90)
		.line([neck, top], [neck, 0], [w, head], [neck, 2 * head], [neck, top + thick])
		.line([thick + inner, top + thick])
		.arc(inner, inner, 270, -90)
		.line([thick, h]);
	return [whole(pen.close())];
};

const uturnArrow: ShapeDrawing = (box) => {
	const { w, h, s, share } = box;
	const { head, shaft } = headSizes(box, 0.25, 0.25);
	const thick = 2 * shaft;
	const length = s * share("adj3", 0.25, h / s);
	const tip = Math.max(length, h * share("adj5", 0.75));
	const right = w - head + shaft;
	const outer = s * share("adj4", 0.4375, Math.min(right / 2, tip - length) / s);
	const inner = Math.max(0, outer - thick);
	const neck = tip - length;
	const pen = new Pen()
		.move(0, h)
		.line([0, outer])
		.arc(outer, outer, 180, 90)
		.line([right - outer, 0])
		.arc(outer, outer, 270, 90)
		.line([right, neck], [w, neck], [w - head, tip], [w - 2 * head, neck], [right - thick, neck])
		.line([right - thick, thick + inner])
		.arc(inner, inner, 0, -90)
		.line([thick + inner, thick])
		.arc(inner, inner, 270, -90)
		.line([thick, h]);
	return [whole(pen.close())];
};

const leftUpArrow = polygonShape((box) => {
	const { w, h, s, share } = box;
	const sizes = headSizes(box, 0.25, 0.5);
	const { head, shaft } = sizes;
	const length = s * share("adj3", 0.25, 1 - (2 * head) / s);
	const [x, y] = [w - head, h - head];
	return [
		...leftHead(y, length, sizes),
		[x - shaft, y - shaft],
		...topHead(x, length, sizes),
		[w, length],
		[x + shaft, length],
		[x + shaft, y + shaft],
		[length, y + shaft],
		[length, h],
	];
});

const bentUpArrow = polygonShape(({ w, h, s, share }) => {
	const thick = s * share("adj1", 0.25, 0.5);
	const head = s * share("adj2", 0.25, 0.5);
	const length = s * share("adj3", 0.25, 0.5);
	const [x, half] = [w - head, thick / 2];
	return [
		[0, h - thick],
		[x - half, h - thick],
		[x - half, length],
		[x - head, length],
		[x, 0],
		[w, length],
		[x + half, length],
		[x + half, h],
		[0, h],
	];
});

/** A band that comes from the top right, turns round at the left and points right below. */
const curvedRightArrow: ShapeDrawing = ({ w, h, s, share }) => {
	const headWidth = s * share("adj2", 0.5, h / s);
	const thick = Math.min(headWidth, s * share("adj1", 0.25));
	const radius = h / 2 - (thick + headWidth) / 4;
	const length = Math.min(w, s * share("adj3", 0.25));
	const turn = (Math.acos(length / w) * 180) / Math.PI;
	const neck = radius * (1 + Math.sin((turn * Math.PI) / 180));
	const wing = (headWidth - thick) / 2;
	/** How far above the band's end its lower edge meets its upper one. */
	const meet = (Math.asin(Math.min(1, thick / 2 / radius)) * 180) / Math.PI;
	const front = new Pen()
		.move(0, radius)
		.arc(w, radius, 180, -turn)
		.line([w - length, neck - wing], [w, h - headWidth / 2], [w - length, neck + thick + wing])
		.line([w - length, neck + thick])
		.arc(w, radius, 180 - turn, turn)
		.close();
	const back = () =>
		new Pen()
			.move(w, thick)
			.arc(w, radius, 270, meet - 90)
			.arc(w, radius, 180 - meet, 90 + meet)
			.close();
	return [filled(back(), SHADES.dark), stroked(back()), whole(front)];
};

const homePlate = polygonShape(({ w, h, s, share }) => {
	const neck = w - s * share("adj", 0.5, w / s);
	return [
		[0, 0],
		[neck, 0],
		[w, h / 2],
		[neck, h],
		[0, h],
	];
});

const chevron = polygonShape(({ w, h, s, share }) => {
	const depth = s * share("adj", 0.5, w / s);
	return [
		[0, 0],
		[w - depth, 0],
		[w, h / 2],
		[w - depth, h],
		[0, h],
		[depth, h / 2],
	];
});

const rightArrowCallout = polygonShape((box) => {
	const { w, h, s, share } = box;
	const { head, shaft } = headSizes(box, 0.25, h / 2 / s);
	const neck = w - s * share("adj3", 0.25, w / s);
	const side = w * share("adj4", 0.64977, neck / w);
	return symmetrical(h, [
		[0, 0],
		[side, 0],
		[side, h / 2 - shaft],
		[neck, h / 2 - shaft],
		[neck, h / 2 - head],
		[w, h / 2],
	]);
});

/** How far a callout's box reaches from its middle, along a side of `length` on which an arrow with a head as long as `head` stands at each end. */
function calloutReach({ share }: ShapeBox, length: number, head: number): number {
	return (length * share("adj4", 0.48123, 1 - (2 * head) / length)) / 2;
}

const leftRightArrowCallout = polygonShape((box) => {
	const { w, h, s, share } = box;
	const { head, shaft } = headSizes(box, 0.25, h / 2 / s);
	const length = s * share("adj3", 0.25, w / 2 / s);
	const [reach, y] = [calloutReach(box, w, length), h / 2];
	return symmetrical(h, [
		[0, y],
		[length, y - head],
		[length, y - shaft],
		[w / 2 - reach, y - shaft],
		[w / 2 - reach, 0],
		[w / 2 + reach, 0],
		[w / 2 + reach, y - shaft],
		[w - length, y - shaft],
		[w - length, y - head],
		[w, y],
	]);
});

const quadArrowCallout = polygonShape((box) => {
	const { w, h, s, share } = box;
	const sizes = headSizes(box, 0.18515, 0.5);
	const { head, shaft } = sizes;
	const length = s * share("adj3", 0.18515, 0.5 - head / s);
	const across = Math.max(shaft, calloutReach(box, w, length));
	const down = Math.max(shaft, calloutReach(box, h, length));
	const [x, y] = [w / 2, h / 2];
	return symmetrical(h, [
		...leftHead(y, length, sizes),
		[x - across, y - shaft],
		[x - across, y - down],
		[x - shaft, y - down],
		...topHead(x, length, sizes),
		[x + head, length],
		[x + shaft, length],
		[x + shaft, y - down],
		[x + across, y - down],
		[x + across, y - shaft],
		[w - length, y - shaft],
		[w - length, y - head],
		[w, y],
	]);
});

const circularArrow: ShapeDrawing = ({ w, h, s, share, angle }) => {
	const head = s * share("adj5", 0.125, 0.25);
	const shaft = (s * share("adj1", 0.125, 0.25)) / 2;
	const centre: PathPoint = [w / 2, h / 2];
	/** The ellipse `outwards` of the band's middle. */
	const radii = (outwards: number): PathPoint => [w / 2 - head + outwards, h / 2 - head + outwards];
	const end = angle("adj3", 340.96);
	const at = (degrees: number, outwards: number) => {
		const ellipse = radii(outwards);
		return ellipsePoint(centre, ellipse, ellipseAngle(degrees, ...ellipse));
	};
	const start = ellipseAngle(angle("adj4", 180), ...radii(shaft));
	const sweep = turnBetween(start, ellipseAngle(end, ...radii(shaft)));
	const pen = new Pen()
		.move(...ellipsePoint(centre, radii(shaft), start))
		.arc(...radii(shaft), start, sweep)
		.line(at(end, head), at(end + angle("adj2", 19.04), 0), at(end, -head))
		.line(ellipsePoint(centre, radii(-shaft), start + sweep))
		.arc(...radii(-shaft), start + sweep, -sweep);
	return [whole(pen.close())];
};

const leftArrow = mirrored(rightArrow);
const leftArrowCallout = mirrored(rightArrowCallout);
const curvedDownArrow = transposed(curvedRightArrow);

/** The block arrows of the gallery, by their a:prstGeom names. */
export const BLOCK_ARROWS = {
	rightArrow,
	leftArrow,
	upArrow: transposed(leftArrow),
	downArrow: transposed(rightArrow),
	leftRightArrow,
	upDownArrow: transposed(leftRightArrow),
	quadArrow,
	leftRightUpArrow,
	bentArrow,
	uturnArrow,
	leftUpArrow,
	bentUpArrow,
	curvedRightArrow,
	curvedLeftArrow: mirrored(curvedRightArrow),
	curvedUpArrow: upended(curvedDownArrow),
	curvedDownArrow,
	stripedRightArrow,
	notchedRightArrow,
	homePlate,
	chevron,
	rightArrowCallout,
	downArrowCallout: transposed(rightArrowCallout),
	leftArrowCallout,
	upArrowCallout: transposed(leftArrowCallout),
	leftRightArrowCallout,
	quadArrowCallout,
	circularArrow,
} satisfies Record<string, ShapeDrawing>;
