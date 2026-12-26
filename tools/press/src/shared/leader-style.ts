import type { JSX } from "solid-js";

/** The line at the bottom of a tab that each w:leader draws; any other one is a row of dots. */
const LINES: Readonly<Record<string, string>> = {
	hyphen: "1px dashed currentColor",
	underscore: "1px solid currentColor",
	heavy: "2px solid currentColor",
};

/** The style of an empty box that a tab's w:leader fills, nothing for none. */
export function leaderStyle(leader: string): JSX.CSSProperties {
	if (leader === "none") return {};
	const style = { "border-block-end": LINES[leader] ?? "1px dotted currentColor" };
	// Middle dots stand halfway up the small letters.
	return leader === "middleDot" ? { ...style, translate: "0 -0.3em" } : style;
}
