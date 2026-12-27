import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import type { CellSettings } from "../../../model/cell-settings.ts";
import { closeOptions, optionsDialog } from "../../../model/table-options-dialog.ts";
import { DefineDialog } from "../../../shared/ui/define-dialog.tsx";
import { TickBox } from "../../../shared/ui/tick-box.tsx";
import { t } from "../../../text.ts";
import { acceptCellOptions, shownCellSettings } from "../state.ts";
import { MarginFields } from "./margin-fields.tsx";
import "./cell-options-dialog.css";

/** What is typed for a cell without the margins, which the table's then take the place of. */
function withoutMargins({ wrapText, fitText }: Partial<CellSettings>): Partial<CellSettings> {
	return {
		...(wrapText === undefined ? {} : { wrapText }),
		...(fitText === undefined ? {} : { fitText }),
	};
}

/** Asks for the margins of the selected cells, or the cursor's, and how their text goes into them. */
export function CellOptionsDialog(props: { session: HeadlessSession }) {
	const [typed, setTyped] = createSignal<Partial<CellSettings>>({});
	const type = (changed: Partial<CellSettings>) => setTyped({ ...typed(), ...changed });
	const shown = () => shownCellSettings(typed());
	return (
		<DefineDialog
			open={optionsDialog() === "cell"}
			title={t("table-alignment.cell-options")}
			onOpen={() => setTyped({})}
			onAccept={() => void acceptCellOptions(props.session, typed())}
			onClose={closeOptions}
		>
			<div class="cell-options-dialog">
				<TickBox
					label={t("table-alignment.same-as-table")}
					checked={shown().sameAsTable}
					onChange={(sameAsTable) => setTyped({ ...withoutMargins(typed()), sameAsTable })}
				/>
				<MarginFields
					heading={t("table-alignment.margins")}
					margins={shown()}
					disabled={shown().sameAsTable}
					onType={type}
				/>
				<div class="cell-options-dialog__ticks">
					<TickBox
						label={t("table-alignment.wrap-text")}
						checked={shown().wrapText}
						onChange={(wrapText) => type({ wrapText })}
					/>
					<TickBox
						label={t("table-alignment.fit-text")}
						checked={shown().fitText}
						onChange={(fitText) => type({ fitText })}
					/>
				</div>
			</div>
		</DefineDialog>
	);
}
