import { createSignal } from "solid-js";
import { setSidePane } from "./side-pane.ts";

/** The sections of the Format Picture pane that the menus open it at. */
export type PictureSection = "corrections" | "colour" | "transparency";

/** The section that the pane is to show, as an object of its own for each time it is asked for, or null for its start. */
const [askedSection, setAskedSection] = createSignal<{ readonly name: PictureSection } | null>(
	null,
);

export { askedSection };

/** Opens the Format Picture pane, at one of its sections where that is given. */
export function openPicturePane(section?: PictureSection): void {
	setAskedSection(section === undefined ? null : { name: section });
	setSidePane("format-picture");
}
