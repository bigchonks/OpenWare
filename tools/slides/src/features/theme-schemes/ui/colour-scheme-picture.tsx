import type { SlidesThemeColours } from "@openware/tool-sdk/headless";
import { For } from "solid-js";
import "./colour-scheme-picture.css";

/** The colours that tell a scheme best. Dark 1 and Light 1 are black and white in most. */
const MAIN_COLOURS = [
	"dark2",
	"light2",
	"accent1",
	"accent2",
	"accent3",
	"accent4",
	"accent5",
	"accent6",
] as const;

/** A colour scheme as a strip of its eight main colours. */
export function ColourSchemePicture(props: { colours: SlidesThemeColours }) {
	return (
		<span class="colour-scheme-picture" aria-hidden="true">
			<For each={MAIN_COLOURS}>
				{(name) => <span style={{ "background-color": props.colours[name] }} />}
			</For>
		</span>
	);
}
