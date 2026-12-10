import { createSignal } from "solid-js";
import { DialogButtons } from "../../../shared/ui/dialog-buttons.tsx";
import { t } from "../../../text.ts";
import type { PagesPerSheet } from "../logic/sheet-layout.ts";
import { dialog, setDialog, sheetChoices } from "../state.ts";
import "./pages-per-sheet-dialog.css";

/** The Pages per sheet dialog: how many pages go on each sheet, Save and Cancel. `save` runs
 * file.save-per-sheet and downloads the PDF it makes. */
export function PagesPerSheetDialog(props: { save: (perSheet: PagesPerSheet) => Promise<void> }) {
	const [perSheet, setPerSheet] = createSignal<PagesPerSheet>(2);
	const save = async () => {
		await props.save(perSheet());
		dialog()?.close();
	};
	return (
		<dialog ref={setDialog} class="pages-per-sheet-dialog" aria-labelledby="n-up-title">
			<form method="dialog">
				<h2 id="n-up-title">{t("n-up.pages-per-sheet")}</h2>
				<label>
					{t("n-up.pages-per-sheet")}
					<select
						value={perSheet()}
						onChange={(event) => setPerSheet(Number(event.currentTarget.value) as PagesPerSheet)}
					>
						{sheetChoices.map((count) => (
							<option value={count}>{count}</option>
						))}
					</select>
				</label>
				<DialogButtons
					confirm={t("dialog.save")}
					onCancel={() => dialog()?.close()}
					onConfirm={() => void save()}
				/>
			</form>
		</dialog>
	);
}
