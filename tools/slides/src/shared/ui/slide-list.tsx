import type { JSX } from "solid-js";
import "./slide-list.css";

/** The pane that lists slides, or what slides are made from, as pictures. `class` adds to its own. */
export function SlideList(props: JSX.HTMLAttributes<HTMLDivElement>) {
	return <div {...props} class={`slide-list ${props.class ?? ""}`} role="listbox" />;
}
