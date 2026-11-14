import { canRotate, turnSelected } from "../state.ts";

/** Rotate left and Rotate right, which turn the selected pages a quarter turn. */
export function RotateButtons() {
	return (
		<>
			<button type="button" class="quiet" disabled={!canRotate()} onClick={() => turnSelected(-90)}>
				Rotate left
			</button>
			<button type="button" class="quiet" disabled={!canRotate()} onClick={() => turnSelected(90)}>
				Rotate right
			</button>
		</>
	);
}
