import type { Openware } from "@openware/tool-sdk";
import { addPdfs } from "../state.ts";

export function AddPdfsMenuItem(props: { openware: Openware }) {
	return (
		<button type="button" role="menuitem" onClick={() => void addPdfs(props.openware)}>
			Add PDFs
		</button>
	);
}
