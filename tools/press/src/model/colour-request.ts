import { createSignal } from "solid-js";

/** What the Colours dialog is open for, or null while it is closed. */
interface ColourRequest {
	/** The colour that is chosen now, as #RRGGBB. */
	readonly current: string;
	/** Takes the colour chosen, as #RRGGBB. */
	choose(colour: string): void;
}

const [colourRequest, setColourRequest] = createSignal<ColourRequest | null>(null);

export { colourRequest };

/** Opens the Colours dialog. */
export function askColour(request: ColourRequest): void {
	setColourRequest(request);
}

/** Closes the Colours dialog. */
export function closeColours(): void {
	setColourRequest(null);
}
