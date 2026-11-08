import { changePages, pages } from "../../../model/document.ts";
import { selected } from "../../../model/selection.ts";
import { turned } from "../logic/turned.ts";

/** Rotate left and Rotate right, which turn the selected pages a quarter turn. */
export function RotateButtons() {
	const turn = (degrees: number) => changePages(turned(pages(), selected(), degrees));
	return (
		<>
			<button
				type="button"
				class="quiet"
				disabled={selected().size === 0}
				onClick={() => turn(-90)}
			>
				Rotate left
			</button>
			<button type="button" class="quiet" disabled={selected().size === 0} onClick={() => turn(90)}>
				Rotate right
			</button>
		</>
	);
}
