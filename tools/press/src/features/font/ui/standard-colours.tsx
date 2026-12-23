import { For } from "solid-js";
import { GREYS, HONEYCOMB } from "../../../model/honeycomb.ts";
import { moveInRows } from "../../../shared/move-in-rows.ts";
import "./standard-colours.css";

const ROWS = [...HONEYCOMB, GREYS];
const COLOURS = ROWS.flat();

/** The colours of the Standard tab, a honeycomb and a row of greys, which the arrow keys go through. */
export function StandardColours(props: {
	colour: string;
	onChoose: (colour: string) => void;
	/** Runs when a colour is chosen for good, by a double click. */
	onAccept: () => void;
}) {
	let cells: HTMLDivElement | undefined;
	/** The one colour that Tab goes to: the chosen one, or white where that is not among them. */
	const reached = () => (COLOURS.includes(props.colour) ? props.colour : "#FFFFFF");
	const onKeyDown = (event: KeyboardEvent) => {
		const buttons = [...(cells?.querySelectorAll("button") ?? [])];
		if (moveInRows(buttons, event.key)) event.preventDefault();
	};
	return (
		<div ref={cells} class="standard-colours" role="none" onKeyDown={onKeyDown}>
			<For each={ROWS}>
				{(row) => (
					<div class="standard-colours__row">
						<For each={row}>
							{(colour) => (
								<button
									type="button"
									class="standard-colours__cell"
									aria-label={colour}
									aria-pressed={props.colour === colour}
									tabindex={reached() === colour ? 0 : -1}
									style={{ "background-color": colour }}
									onClick={() => props.onChoose(colour)}
									onDblClick={() => props.onAccept()}
								/>
							)}
						</For>
					</div>
				)}
			</For>
		</div>
	);
}
