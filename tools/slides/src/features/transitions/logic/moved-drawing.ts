import type { Moment } from "../../../shared/mask-outlines.ts";
import { type Drawing, piece } from "./piece.ts";
import { rectanglePath } from "./rectangle-path.ts";

const TEETH = 8;

/** Moves a slide by `share` of its size towards where the slide after comes from. */
function moved({ from, width, height }: Moment, share: number): string {
	return `translate(${from.x * width * share}px, ${from.y * height * share}px)`;
}

/** How opaque each slide is while one goes to black and the other comes from it. */
function throughBlack(share: number): { before: number; after: number } {
	return { before: Math.max(0, 1 - 2 * share), after: Math.max(0, 2 * share - 1) };
}

/** How opaque each slide is where one fades over the other, or through black. */
function fading({ share, options }: Moment): { before: number; after: number } {
	return options.has("Through Black") ? throughBlack(share) : { before: 1, after: share };
}

const fade: Drawing = (moment) => {
	const { before, after } = fading(moment);
	return [piece("before", { opacity: before }), piece("after", { opacity: after })];
};

/** Fades while the contents of both slides drift slowly the same way. */
const reveal: Drawing = (moment) => {
	const { before, after } = fading(moment);
	const drift = moment.share / 12;
	return [
		piece("before", { opacity: before }, "background"),
		piece("after", { opacity: after }, "background"),
		piece("before", { opacity: 1 - moment.share, transform: moved(moment, -drift) }, "content"),
		piece("after", { opacity: after, transform: moved(moment, 1 / 12 - drift) }, "content"),
	];
};

const cut: Drawing = ({ share, options }) => {
	const isBlack = options.has("Cut Through Black") && share < 0.5;
	return [piece("after", { opacity: isBlack ? 0 : 1 })];
};

const push: Drawing = (moment) => [
	piece("before", { transform: moved(moment, -moment.share) }),
	piece("after", { transform: moved(moment, 1 - moment.share) }),
];

const cover: Drawing = (moment) => [
	piece("before"),
	piece("after", { transform: moved(moment, 1 - moment.share) }),
];

const uncover: Drawing = (moment) => [
	piece("after"),
	piece("before", { transform: moved(moment, -moment.share) }),
];

/** The contents move on as in a push while the backgrounds, which stay, fade. */
const pan: Drawing = (moment) => [
	piece("before", {}, "background"),
	piece("after", { opacity: moment.share }, "background"),
	piece("before", { transform: moved(moment, -moment.share) }, "content"),
	piece("after", { transform: moved(moment, 1 - moment.share) }, "content"),
];

/** White light comes up fast over one slide, and goes slowly from the other. */
const flash: Drawing = ({ share }) => {
	const peak = 0.15;
	const light = share < peak ? share / peak : (1 - share) / (1 - peak);
	return [
		piece("before"),
		piece("after", { opacity: Number(share >= peak) }),
		piece("white", { opacity: light }),
	];
};

/** The slides push each other in strips, every other one the other way. */
const comb: Drawing = ({ share, width, height, options }) => {
	const isHorizontal = options.has("Horizontal");
	const teeth = (first: number): string => {
		const starts = Array.from({ length: TEETH / 2 }, (_, index) => (first + 2 * index) / TEETH);
		const tooth = (start: number) =>
			isHorizontal
				? { left: 0, top: start * height, width, height: height / TEETH }
				: { left: start * width, top: 0, width: width / TEETH, height };
		return starts.map((start) => rectanglePath(tooth(start))).join("");
	};
	const along = (distance: number) =>
		isHorizontal ? `translateX(${distance * width}px)` : `translateY(${distance * height}px)`;
	return [0, 1].flatMap((first) => {
		const [path, way] = [teeth(first), first === 0 ? 1 : -1];
		return [
			piece("before", { path, transform: along(-way * share) }),
			piece("after", { path, transform: along(way * (1 - share)) }),
		];
	});
};

/** The slide after turns twice as it comes from the middle, as in PowerPoint's Newsflash. */
const newsflash: Drawing = ({ share }) => [
	piece("before"),
	piece("after", { transform: `rotate(${720 * share}deg) scale(${share})` }),
];

const DRAWINGS: Readonly<Record<string, Drawing>> = {
	Fade: fade,
	Reveal: reveal,
	Cut: cut,
	Push: push,
	Cover: cover,
	Uncover: uncover,
	Pan: pan,
	Flash: flash,
	Comb: comb,
	Newsflash: newsflash,
};

/** Draws the transition named `name` if it is one that moves slides over the screen or fades them. */
export function movedDrawing(name: string): Drawing | undefined {
	return DRAWINGS[name];
}
