import type { HeadlessSession, PdfState } from "@openware/tool-sdk/headless";
import { pages } from "../../../model/document.ts";

export function SelectAllMenuItem(props: { session: HeadlessSession<PdfState> }) {
	return (
		<button
			type="button"
			role="menuitem"
			disabled={pages().length === 0}
			onClick={() => void props.session.run("pages.select-all")}
		>
			Select All
		</button>
	);
}
