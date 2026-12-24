import { createSignal } from "solid-js";
import type { Session } from "../../../model/session.ts";
import { acceptOnEnter } from "../../../shared/accept-on-enter.ts";
import { DialogProblem } from "../../../shared/ui/dialog-problem.tsx";
import { ModalDialog } from "../../../shared/ui/modal-dialog.tsx";
import { NumberField } from "../../../shared/ui/number-field.tsx";
import { OkCancel } from "../../../shared/ui/ok-cancel.tsx";
import { t } from "../../../text.ts";
import { MOST_CELLS, NEW_TABLE, type TableSize, tableDialog } from "../state.ts";
import "./insert-table-dialog.css";

/** Asks for the size of a table and inserts it. `onClosed` puts the focus back where it was, or in the new table. */
export function InsertTableDialog(props: { session: Session; onClosed: () => void }) {
	const [size, setSize] = createSignal<TableSize>(NEW_TABLE);
	const insert = () => void tableDialog.run(props.session, "table.insert", { ...size() });
	const type = (name: keyof TableSize) => (typed: number | undefined) =>
		setSize((before) => ({ ...before, [name]: typed ?? Number.NaN }));
	const shown = (count: number) => (Number.isNaN(count) ? null : count);
	const forget = () => {
		setSize(NEW_TABLE);
		props.onClosed();
	};
	return (
		<ModalDialog
			title={t("table.insert")}
			class="insert-table-dialog"
			isOpen={tableDialog.isOpen()}
			firstField="input"
			onCancel={tableDialog.close}
			onClosed={forget}
		>
			<div class="insert-table-dialog__settings" role="none" onKeyDown={acceptOnEnter(insert)}>
				<NumberField
					label={t("table.columns")}
					value={shown(size().columns)}
					least={1}
					most={MOST_CELLS}
					step={1}
					onChange={type("columns")}
				/>
				<NumberField
					label={t("table.rows")}
					value={shown(size().rows)}
					least={1}
					most={MOST_CELLS}
					step={1}
					onChange={type("rows")}
				/>
				<DialogProblem text={tableDialog.problem()} />
				<OkCancel onOk={insert} onCancel={tableDialog.close} />
			</div>
		</ModalDialog>
	);
}
