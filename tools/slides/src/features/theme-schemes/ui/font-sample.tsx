import { createEffect } from "solid-js";
import { requestFont } from "../../../model/request-font.ts";
import { fontFamily } from "../../../shared/font-family.ts";

/** A text written in a font, or in the one that stands for it. */
export function FontSample(props: { font: string; text: string }) {
	const family = () => `"${fontFamily(props.font)}", sans-serif`;
	createEffect(() => requestFont(fontFamily(props.font)));
	return <span style={{ "font-family": family() }}>{props.text}</span>;
}
