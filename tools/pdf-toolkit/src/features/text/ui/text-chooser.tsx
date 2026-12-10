import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { FileChooser } from "../../../shared/ui/file-chooser.tsx";
import { setTextChooser } from "../state.ts";

/** The hidden file input that Add text file opens; it takes one plain text file. */
export function TextChooser(props: { session: HeadlessSession }) {
	return (
		<FileChooser
			ref={setTextChooser}
			session={props.session}
			command="file.add-text"
			accept="text/plain,.txt"
		/>
	);
}
