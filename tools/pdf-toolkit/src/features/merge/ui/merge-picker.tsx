import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { FileChooser } from "../../../shared/ui/file-chooser.tsx";
import { setMergePicker } from "../state.ts";

/** The hidden file input that Add PDFs opens; it takes one or more PDFs. */
export function MergePicker(props: { session: HeadlessSession }) {
	return (
		<FileChooser
			ref={setMergePicker}
			session={props.session}
			command="file.add-pdfs"
			accept=".pdf,application/pdf"
			multiple
		/>
	);
}
