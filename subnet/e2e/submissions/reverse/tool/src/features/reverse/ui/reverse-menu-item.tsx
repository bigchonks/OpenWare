import { changePages, pages } from "../../../model/document.ts";
import { reversed } from "../logic/reversed.ts";

export function ReverseMenuItem() {
	return (
		<button
			type="button"
			role="menuitem"
			disabled={pages().length < 2}
			onClick={() => changePages(reversed(pages()))}
		>
			Reverse page order
		</button>
	);
}
