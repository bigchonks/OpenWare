import { createSignal } from "solid-js";
import type { commandDialog } from "../../../model/command-dialog.ts";
import type { Session } from "../../../model/session.ts";
import { MOST_LINES, type TableSize } from "../../../model/table-size.ts";
import { acceptOnEnter } from "../../../shared/accept-on-enter.ts";
import { DialogProblem } from "../../../shared/ui/dialog-problem.tsx";
import { ModalDialog } from "../../../shared/ui/modal-dialog.tsx";
import { NumberField } from "../../../shared/ui/number-field.tsx";
import { OkCancel } from "../../../shared/ui/ok-cancel.tsx";
import { t } from "../../../text.ts";
import "./table-size-dialog.css";

/** Asks for numbers of columns and rows, which start at the `usual` ones, and runs `command` with them. `onClosed` puts the focus back where it was, or in the table. */
export function TableSizeDialog(props: {
	session: Session;
	title: string;
	dialog: ReturnType<typeof commandDialog>;
	command: string;
	usual: TableSize;
	onClosed: () => void;
}) {
	const [typed, setTyped] = createSignal<Partial<TableSize>>({});
	const size = (): TableSize => ({ ...props.usual, ...typed() });
	const accept = () => void props.dialog.run(props.session, props.command, { ...size() });
	const type = (name: keyof TableSize) => (count: number | undefined) =>
		setTyped((before) => ({ ...before, [name]: count ?? Number.NaN }));
	const shown = (count: number) => (Number.isNaN(count) ? null : count);
	const forget = () => {
		setTyped({});
		props.onClosed();
	};
	return (
		<ModalDialog
			title={props.title}
			class="table-size-dialog"
			isOpen={props.dialog.isOpen()}
			firstField="input"
			onCancel={props.dialog.close}
			onClosed={forget}
		>
			<div class="table-size-dialog__settings" role="none" onKeyDown={acceptOnEnter(accept)}>
				<NumberField
					label={t("table.columns")}
					value={shown(size().columns)}
					least={1}
					most={MOST_LINES}
					step={1}
					onChange={type("columns")}
				/>
				<NumberField
					label={t("table.rows")}
					value={shown(size().rows)}
					least={1}
					most={MOST_LINES}
					step={1}
					onChange={type("rows")}
				/>
				<DialogProblem text={props.dialog.problem()} />
				<OkCancel onOk={accept} onCancel={props.dialog.close} />
			</div>
		</ModalDialog>
	);
}
