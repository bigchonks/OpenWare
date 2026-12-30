import { type Accessor, createMemo } from "solid-js";
import { slides } from "./document.ts";
import type { DrawnSlide } from "./presentation.ts";

/** The slide at `path`, or as it was last once it is deleted, until what shows it goes too. */
export function followSlide(path: string): Accessor<DrawnSlide | undefined> {
	return createMemo<DrawnSlide | undefined>(
		(before) => slides().find((slide) => slide.path === path) ?? before,
	);
}
