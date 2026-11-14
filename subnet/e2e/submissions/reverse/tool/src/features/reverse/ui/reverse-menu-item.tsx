import { canReverse, reverseDocument } from "../state.ts";

export function ReverseMenuItem() {
	return (
		<button
			type="button"
			role="menuitem"
			disabled={!canReverse()}
			onClick={() => reverseDocument()}
		>
			Reverse page order
		</button>
	);
}
