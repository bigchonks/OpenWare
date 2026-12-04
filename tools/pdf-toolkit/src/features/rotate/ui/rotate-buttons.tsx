import type { HeadlessSession, PdfState } from "@openware/tool-sdk/headless";
import { canRotate } from "../state.ts";

/** Rotate left and Rotate right, which turn the selected pages a quarter turn. */
export function RotateButtons(props: { session: HeadlessSession<PdfState> }) {
	const run = (command: string) => void props.session.run(command);
	return (
		<>
			<button
				type="button"
				class="quiet"
				disabled={!canRotate()}
				onClick={() => run("pages.rotate-left")}
			>
				Rotate left
			</button>
			<button
				type="button"
				class="quiet"
				disabled={!canRotate()}
				onClick={() => run("pages.rotate-right")}
			>
				Rotate right
			</button>
		</>
	);
}
