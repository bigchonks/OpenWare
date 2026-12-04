import type { HeadlessSession, PdfState } from "@openware/tool-sdk/headless";
import { canReverse } from "../state.ts";

export function ReverseMenuItem(props: { session: HeadlessSession<PdfState> }) {
	return (
		<button
			type="button"
			role="menuitem"
			disabled={!canReverse()}
			onClick={() => void props.session.run("document.reverse")}
		>
			Reverse page order
		</button>
	);
}
