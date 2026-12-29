import { createSignal } from "solid-js";

/** What the Colours dialog is open for, or null while it is closed. */
interface ColourRequest {
	/** The colour that is chosen now, as #RRGGBB. */
	readonly current: string;
	/** Its transparency in percent, for a colour that has one to choose too. */
	readonly transparency?: number;
	/** Takes the colour chosen, as #RRGGBB, with its transparency in percent as it was typed. */
	choose(colour: string, transparency: number): void;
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
