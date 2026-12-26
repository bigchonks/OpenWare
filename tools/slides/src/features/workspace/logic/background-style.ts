import type { JSX } from "solid-js";
import { cssColour } from "../../../shared/css-colour.ts";
import { cssGradient } from "./css-gradient.ts";

interface Background {
	readonly colour: Parameters<typeof cssColour>[0] | null;
	readonly gradient: Parameters<typeof cssGradient>[0] | null;
}

/** A slide's background as CSS. `url` is the address of the image it shows, if any. */
export function backgroundStyle(
	{ colour, gradient }: Background,
	url: string | undefined,
): JSX.CSSProperties {
	if (gradient !== null) return { "background-image": cssGradient(gradient) };
	if (url !== undefined) return { "background-image": `url("${url}")` };
	return { "background-color": colour === null ? undefined : cssColour(colour) };
}
