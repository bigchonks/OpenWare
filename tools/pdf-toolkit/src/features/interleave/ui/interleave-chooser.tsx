import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { FileChooser } from "../../../shared/ui/file-chooser.tsx";
import { setInterleaveChooser } from "../state.ts";

/** The hidden file input that Interleave PDF opens; it takes one PDF. */
export function InterleaveChooser(props: { session: HeadlessSession }) {
	return (
		<FileChooser
			ref={setInterleaveChooser}
			session={props.session}
			command="file.interleave"
			accept="application/pdf,.pdf"
		/>
	);
}
