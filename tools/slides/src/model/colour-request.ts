import { createSignal } from "solid-js";
import type { Point } from "./turn-point.ts";

/** A colour as a person chose it: #RRGGBB, and how transparent it is as a share of 100 percent. */
export interface ChosenColour {
	readonly colour: string;
	readonly transparency: number;
}

/** What a colour menu asks for with More Colours or its eyedropper. */
export interface ColourRequest {
	/** The Colours dialog, or the eyedropper that a click on the slide answers. */
	readonly tool: "dialog" | "eyedropper";
	/** The colour in use now. */
	readonly current: ChosenColour;
	/** Takes the colour chosen, and for one picked with the eyedropper the point of the slide it was picked at. */
	choose(chosen: ChosenColour, point?: Point): void;
}

/** The colour a person is asked for now, or null while none is. */
const [colourRequest, setColourRequest] = createSignal<ColourRequest | null>(null);

export { colourRequest };

export function requestColour(request: ColourRequest): void {
	setColourRequest(request);
}

/** Ends the request without a colour. */
export function dismissColour(): void {
	setColourRequest(null);
}

/** Ends the request with the colour a person chose, and the point of the slide it was picked at, if any. */
export function answerColour(chosen: ChosenColour, point?: Point): void {
	const request = colourRequest();
	setColourRequest(null);
	request?.choose(chosen, point);
}
