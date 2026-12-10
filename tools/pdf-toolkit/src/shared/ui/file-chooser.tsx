import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { readFiles } from "../read-files.ts";

/** A hidden file input that a menu item opens by clicking the input `ref` receives. */
interface FileChooserProps {
	session: HeadlessSession;
	/** The command run with the chosen files as `files` and the first of them as `file`. */
	command: string;
	accept: string;
	multiple?: boolean;
	ref: (input: HTMLInputElement) => void;
}

/** A hidden file input that runs its command through the session with the chosen files. A
 * command that rejects has already shown its problem as an alert. */
export function FileChooser(props: FileChooserProps) {
	const choose = async (input: HTMLInputElement) => {
		const files = await readFiles(input);
		const args = { file: files[0], files };
		if (files.length > 0) await props.session.run(props.command, args).catch(() => undefined);
	};
	return (
		<input
			ref={props.ref}
			type="file"
			accept={props.accept}
			multiple={props.multiple}
			hidden
			tabIndex={-1}
			aria-hidden="true"
			onChange={(event) => void choose(event.currentTarget)}
		/>
	);
}
