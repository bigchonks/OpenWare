import { turnAngle } from "../shared/turn-angle.ts";
import type { TurnedFrame } from "../shared/turned-point.ts";
import type { MarginSide, TextBody, TextDirection } from "./text-body.ts";
import type { Turn } from "./turn.ts";

/** The room for a text in its shape, where it stands on the page before it is turned. */
export interface TextFrame {
	readonly left: number;
	readonly top: number;
	readonly width: number;
	readonly height: number;
	/** The margins above and below the text together. */
	readonly margins: number;
	readonly turn: Turn | undefined;
	/** Whether the lines run along the shape's height, one after another along its width. */
	readonly isSideways: boolean;
}

/** How far a direction turns text clockwise, and the side of the shape that each side of the text is then at. */
const TURNS: Readonly<
	Record<TextDirection, { degrees: number; sides: Readonly<Record<MarginSide, MarginSide>> }>
> = {
	horizontal: {
		degrees: 0,
		sides: { left: "left", top: "top", right: "right", bottom: "bottom" },
	},
	"rotate-90": {
		degrees: 90,
		sides: { left: "top", top: "right", right: "bottom", bottom: "left" },
	},
	"rotate-270": {
		degrees: 270,
		sides: { left: "bottom", top: "left", right: "top", bottom: "right" },
	},
};

/** Whether an object turned so lies on its side more than it stands. */
function isOnSide(rotation: number): boolean {
	return Math.round(turnAngle(rotation) / 90) % 2 === 1;
}

/** The room that a shape, its frame given as it is turned on the page, has for its text. */
export function textFrame(
	frame: TurnedFrame,
	body: Pick<TextBody, "insets" | "direction" | "staysUpright">,
): TextFrame {
	const { degrees, sides } = TURNS[body.direction];
	const { insets, staysUpright } = body;
	const isAcross = body.direction !== "horizontal";
	const isSideways = isAcross !== (staysUpright && isOnSide(frame.rotation));
	const [x, y] = [frame.left + frame.width / 2, frame.top + frame.height / 2];
	const [width, height] = isSideways ? [frame.height, frame.width] : [frame.width, frame.height];
	const turned = turnAngle(degrees + (staysUpright ? 0 : frame.rotation));
	const margins = insets[sides.top] + insets[sides.bottom];
	return {
		left: x - width / 2 + insets[sides.left],
		top: y - height / 2 + insets[sides.top],
		width: width - insets[sides.left] - insets[sides.right],
		height: height - margins,
		margins,
		turn: turned === 0 ? undefined : { degrees: turned, x, y },
		isSideways,
	};
}
