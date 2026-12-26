import { createSignal } from "solid-js";
import type { Session } from "../../../model/session.ts";
import { acceptOnEnter } from "../../../shared/accept-on-enter.ts";
import { lengthUnit } from "../../../shared/length-unit.ts";
import { DialogProblem } from "../../../shared/ui/dialog-problem.tsx";
import { NumberField } from "../../../shared/ui/number-field.tsx";
import { OkCancel } from "../../../shared/ui/ok-cancel.tsx";
import { t } from "../../../text.ts";
import { columnsDialog, columnsShown, MOST_COLUMNS, MOST_SPACE } from "../state.ts";
import "./columns-settings.css";

/** What a person typed, which may be left blank. What is not touched is undefined and stays. */
interface Typed {
	readonly number?: number;
	readonly spacing?: number;
}

/** The dialog's fields, which start as the selected objects have them. */
export function ColumnsSettings(props: { session: Session }) {
	const shown = columnsShown();
	const [typed, setTyped] = createSignal<Typed>({});
	// A field left blank is no number, which the command answers with the numbers it takes.
	const type = (name: keyof Typed) => (value: number | undefined) =>
		setTyped((before) => ({ ...before, [name]: value ?? Number.NaN }));
	const accept = () => {
		const given = { number: shown.number ?? undefined, ...typed() };
		void columnsDialog.run(props.session, "text.columns", given);
	};
	return (
		<div class="columns-settings" role="none" onKeyDown={acceptOnEnter(accept)}>
			<NumberField
				label={t("text-layout.number")}
				value={shown.number}
				least={1}
				most={MOST_COLUMNS}
				step={1}
				onChange={type("number")}
			/>
			<NumberField
				label={t("text-layout.spacing")}
				value={shown.spacing}
				most={MOST_SPACE}
				unit={lengthUnit(navigator.language)}
				onChange={type("spacing")}
			/>
			<DialogProblem text={columnsDialog.problem()} />
			<OkCancel onOk={accept} onCancel={columnsDialog.close} />
		</div>
	);
}
