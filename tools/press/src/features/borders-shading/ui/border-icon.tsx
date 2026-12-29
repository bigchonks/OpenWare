import {
	Grid2x2,
	type LucideProps,
	Plus,
	Square,
	SquareDashed,
	SquareDashedBottom,
	SquareSlash,
	SquareSplitHorizontal,
	SquareSplitVertical,
} from "lucide-solid";
import type { Component } from "solid-js";
import { Dynamic } from "solid-js/web";
import type { BorderChoice } from "../../../model/border-choices.ts";
import { lastBorder } from "../state.ts";

/** The icon of each item of Borders, turned or mirrored where one stands for several. */
const ICONS: Readonly<Record<BorderChoice, { icon: Component<LucideProps>; transform?: string }>> =
	{
		bottom: { icon: SquareDashedBottom },
		left: { icon: SquareDashedBottom, transform: "rotate(90deg)" },
		top: { icon: SquareDashedBottom, transform: "rotate(180deg)" },
		right: { icon: SquareDashedBottom, transform: "rotate(270deg)" },
		"no-border": { icon: SquareDashed },
		all: { icon: Grid2x2 },
		outside: { icon: Square },
		inside: { icon: Plus },
		"inside-horizontal": { icon: SquareSplitVertical },
		"inside-vertical": { icon: SquareSplitHorizontal },
		"diagonal-down": { icon: SquareSlash, transform: "scaleX(-1)" },
		"diagonal-up": { icon: SquareSlash },
	};

/** The icon of the Borders button: the border that it draws, which is the one chosen last. */
export function BorderIcon(props: LucideProps) {
	const shown = () => ICONS[lastBorder()];
	return <Dynamic component={shown().icon} {...props} style={{ transform: shown().transform }} />;
}
