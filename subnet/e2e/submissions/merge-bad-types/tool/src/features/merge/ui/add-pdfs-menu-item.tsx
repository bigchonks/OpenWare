import type { Suite } from "@suite/tool-sdk";
import { addPdfs } from "../state.ts";

export function AddPdfsMenuItem(props: { suite: Suite }) {
	return (
		<button type="button" role="menuitem" onClick={() => void addPdfs(props.suite)}>
			Add PDFs
		</button>
	);
}
