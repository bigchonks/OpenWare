import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { FindFontDialog } from "./find-font-dialog.tsx";
import { FindParagraphDialog } from "./find-paragraph-dialog.tsx";
import { FindStyleDialog } from "./find-style-dialog.tsx";

/** The dialogs that the Format menu of the Find and Replace dialog opens. */
export function FormatDialogs(props: { session: HeadlessSession }) {
	return (
		<>
			<FindFontDialog session={props.session} />
			<FindParagraphDialog session={props.session} />
			<FindStyleDialog session={props.session} />
		</>
	);
}
