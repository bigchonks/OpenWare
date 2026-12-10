import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { DialogButtons } from "../../../shared/ui/dialog-buttons.tsx";
import { t } from "../../../text.ts";
import { dialog, type PageSizeName, pageSizes, setDialog } from "../state.ts";
import "./resize-dialog.css";

/** The name a page size is shown with: Letter is a word, A4 and A5 read the same everywhere. */
function sizeName(name: string): string {
	return name === "Letter" ? t("resize.letter") : name;
}

/** The Resize pages dialog: a page size, Apply, which runs document.resize through `session`, and
 * Cancel. */
export function ResizeDialog(props: { session: HeadlessSession }) {
	const [size, setSize] = createSignal<PageSizeName>("A4");
	const apply = () => {
		void props.session.run("document.resize", { size: size() });
		dialog()?.close();
	};
	return (
		<dialog ref={setDialog} class="resize-dialog" aria-labelledby="resize-title">
			<form method="dialog">
				<h2 id="resize-title">{t("document.resize")}</h2>
				<label>
					{t("resize.size")}
					<select
						value={size()}
						onChange={(event) => setSize(event.currentTarget.value as PageSizeName)}
					>
						{Object.keys(pageSizes).map((name) => (
							<option value={name}>{sizeName(name)}</option>
						))}
					</select>
				</label>
				<DialogButtons
					confirm={t("dialog.apply")}
					onCancel={() => dialog()?.close()}
					onConfirm={apply}
				/>
			</form>
		</dialog>
	);
}
