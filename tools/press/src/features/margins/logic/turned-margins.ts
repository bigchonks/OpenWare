import type { PressMargins } from "@openware/tool-sdk/headless";

/** The margins of a page once it is turned, each going with its edge: a quarter clockwise to landscape and back to portrait. */
export function turnedMargins(
	{ top, right, bottom, left }: PressMargins,
	orientation: "portrait" | "landscape",
): PressMargins {
	return orientation === "landscape"
		? { top: left, right: top, bottom: right, left: bottom }
		: { top: right, right: bottom, bottom: left, left: top };
}
