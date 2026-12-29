import { BOX_SIDES, type BoxLook, type BoxSide } from "./box-sides.ts";

const AROUND = ["top", "bottom", "left", "right"] as const;
const INSIDE = ["inside-horizontal", "inside-vertical"] as const;

/** The borders that each item of a Borders menu draws or takes away, in the order of the menu. */
const BORDER_SIDES = {
	bottom: ["bottom"],
	top: ["top"],
	left: ["left"],
	right: ["right"],
	"no-border": BOX_SIDES,
	all: [...AROUND, ...INSIDE],
	outside: AROUND,
	inside: INSIDE,
	"inside-horizontal": ["inside-horizontal"],
	"inside-vertical": ["inside-vertical"],
	"diagonal-down": ["diagonal-down"],
	"diagonal-up": ["diagonal-up"],
} as const satisfies Readonly<Record<string, readonly BoxSide[]>>;

export type BorderChoice = keyof typeof BORDER_SIDES;

export const BORDER_CHOICES = Object.keys(BORDER_SIDES) as readonly BorderChoice[];

/** The borders of an item that something has the places of. */
export function sidesThere(border: BorderChoice, looks: readonly BoxLook[]): readonly BoxSide[] {
	const wanted: readonly BoxSide[] = BORDER_SIDES[border];
	return wanted.filter((side) => looks.some(({ sides }) => sides.has(side)));
}

/** Whether all that is selected has the borders of an item, or none at all for No Border. */
export function isDrawn(border: BorderChoice, looks: readonly BoxLook[]): boolean {
	const sides = sidesThere(border, looks);
	const lines = looks.flatMap((look) => sides.map((side) => look.sides.get(side) ?? null));
	if (lines.length === 0) return false;
	return lines.every((line) => (line === null) === (border === "no-border"));
}
