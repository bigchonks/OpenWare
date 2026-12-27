import type { BorderName } from "../../../model/cell-borders.ts";
import "./border-picture.css";

const OUTSIDE = "M2 2H14V14H2Z";
const ACROSS = "M2 8H14";
const DOWN = "M8 2V14";

/** The lines that each border draws, on four cells or, for those from corner to corner, on one. */
const LINES: Readonly<Record<BorderName, string>> = {
	"no-border": "",
	all: OUTSIDE + ACROSS + DOWN,
	outside: OUTSIDE,
	inside: ACROSS + DOWN,
	top: "M2 2H14",
	bottom: "M2 14H14",
	left: "M2 2V14",
	right: "M14 2V14",
	"inside-horizontal": ACROSS,
	"inside-vertical": DOWN,
	"diagonal-down": "M2 2L14 14",
	"diagonal-up": "M2 14L14 2",
};

/** Four small cells with the lines that a border draws, beside its name in a menu. */
export function BorderPicture(props: { border: BorderName }) {
	const guide = () => (props.border.startsWith("diagonal") ? OUTSIDE : OUTSIDE + ACROSS + DOWN);
	return (
		<svg class="border-picture" viewBox="0 0 16 16" aria-hidden="true">
			<path class="border-picture__guide" d={guide()} />
			<path class="border-picture__line" d={LINES[props.border]} />
		</svg>
	);
}
