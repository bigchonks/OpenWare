import { corneredPen, RECTANGLES } from "./corner-outlines.ts";
import { type PathPoint, Pen } from "./outline-path.ts";
import { arc, followPath, type GridPath } from "./path-steps.ts";
import {
	filled,
	mirrored,
	SHADES,
	type ShapeBox,
	type ShapeDrawing,
	stroked,
	whole,
} from "./shape-outline.ts";

/** The units across a button's icon, which takes three quarters of its shorter side. */
const UNITS = 24;

/** A pen for the icon in the middle of a button, whose corner is at 0, 0 and which is `UNITS` wide and high. */
class IconPen extends Pen {
	private readonly left: number;
	private readonly top: number;

	constructor({ w, h, s }: ShapeBox) {
		const unit = (s * 0.75) / UNITS;
		super(unit);
		this.left = w / 2 / unit - UNITS / 2;
		this.top = h / 2 / unit - UNITS / 2;
	}

	/** A place of the icon. */
	place(x: number, y: number): PathPoint {
		return [this.left + x, this.top + y];
	}

	shape(points: readonly PathPoint[]): this {
		return this.polygon(points.map(([x, y]) => this.place(x, y)));
	}

	disc(x: number, y: number, radius: number): this {
		return this.ellipse(this.place(x, y), radius, radius);
	}
}

/** A button with an icon, darker than it, that `draw` draws. */
function button(draw: (pen: IconPen) => unknown): ShapeDrawing {
	return (box) => {
		const pen = new IconPen(box);
		draw(pen);
		return [whole(corneredPen(box, [])), filled(pen, SHADES.darker), stroked(pen)];
	};
}

/** A button whose icon is polygons. */
function polygonButton(...polygons: readonly (readonly PathPoint[])[]): ShapeDrawing {
	return button((pen) => {
		for (const points of polygons) pen.shape(points);
	});
}

const BACK_ARROW: readonly PathPoint[] = [
	[24, 0],
	[24, 24],
	[0, 12],
];

const back = polygonButton(BACK_ARROW);

const beginning = polygonButton(
	[
		[0, 0],
		[3, 0],
		[3, 24],
		[0, 24],
	],
	BACK_ARROW.map(([x, y]) => [6 + x * 0.75, y]),
);

const home = polygonButton([
	[12, 0],
	[17, 5],
	[17, 2],
	[20, 2],
	[20, 8],
	[24, 12],
	[21, 12],
	[21, 24],
	[14, 24],
	[14, 16],
	[10, 16],
	[10, 24],
	[3, 24],
	[3, 12],
	[0, 12],
]);

const information = button((pen) =>
	pen
		.disc(12, 12, 12)
		.disc(12, 5.5, 2)
		.shape([
			[8.5, 9.5],
			[13.5, 9.5],
			[13.5, 18],
			[15.5, 18],
			[15.5, 20],
			[8.5, 20],
			[8.5, 18],
			[10.5, 18],
			[10.5, 11.5],
			[8.5, 11.5],
		]),
);

const RETURN_ARROW: GridPath = [
	[24, 6],
	[18, 0],
	[12, 6],
	[15, 6],
	[15, 15],
	arc(3, 3, 0, 90),
	[9, 18],
	arc(3, 3, 90, 90),
	[6, 6],
	[0, 6],
	[0, 15],
	arc(9, 9, 180, -90),
	[12, 24],
	arc(9, 9, 90, -90),
	[21, 6],
];

const goBack = button((pen) => followPath(pen, RETURN_ARROW, pen.place(0, 0)).close());

const video = polygonButton([
	[0, 6],
	[2, 5],
	[16, 5],
	[17, 7],
	[17, 10],
	[21, 7],
	[24, 7],
	[24, 17],
	[21, 17],
	[17, 14],
	[17, 19],
	[4, 19],
	[4, 10],
	[0, 10],
]);

const documentPage = polygonButton(
	[
		[3, 0],
		[15, 0],
		[21, 6],
		[21, 24],
		[3, 24],
	],
	[
		[15, 0],
		[21, 6],
		[15, 6],
	],
);

const sound = button((pen) => {
	pen.shape([
		[0, 8],
		[6, 8],
		[14, 1],
		[14, 23],
		[6, 16],
		[0, 16],
	]);
	const waves: readonly (readonly [PathPoint, PathPoint])[] = [
		[
			[17, 8],
			[23, 4],
		],
		[
			[17, 12],
			[24, 12],
		],
		[
			[17, 16],
			[23, 20],
		],
	];
	for (const [from, to] of waves) pen.move(...pen.place(...from)).line(pen.place(...to));
});

const help = button((pen) =>
	pen
		.move(...pen.place(5, 7))
		.arc(7, 7, 180, 225)
		.bend(pen.place(14, 14), pen.place(14, 18))
		.line(pen.place(10, 18))
		.bend(pen.place(10, 12), pen.place(13.6, 9.6))
		.arc(3, 3, 60, -240)
		.close()
		.disc(12, 21.8, 2.2),
);

/** The action buttons of the gallery, by their a:prstGeom names. */
export const ACTION_BUTTONS = {
	actionButtonBackPrevious: back,
	actionButtonForwardNext: mirrored(back),
	actionButtonBeginning: beginning,
	actionButtonEnd: mirrored(beginning),
	actionButtonHome: home,
	actionButtonInformation: information,
	actionButtonReturn: goBack,
	actionButtonMovie: video,
	actionButtonDocument: documentPage,
	actionButtonSound: sound,
	actionButtonHelp: help,
	actionButtonBlank: RECTANGLES.rect,
} satisfies Record<string, ShapeDrawing>;
