import { createMemo, createSignal, type JSX } from "solid-js";
import { LEAST_SPACING, MOST_SPACING, POINTS_PER_CENTIMETRE } from "../../../model/drawing-grid.ts";
import type { Session } from "../../../model/session.ts";
import { acceptOnEnter } from "../../../shared/accept-on-enter.ts";
import { lengthUnit } from "../../../shared/length-unit.ts";
import { namedChoices } from "../../../shared/named-choices.ts";
import { CheckField } from "../../../shared/ui/check-field.tsx";
import { ChoiceField } from "../../../shared/ui/choice-field.tsx";
import { DialogProblem } from "../../../shared/ui/dialog-problem.tsx";
import { NumberField } from "../../../shared/ui/number-field.tsx";
import { OkCancel } from "../../../shared/ui/ok-cancel.tsx";
import { SettingsDialog } from "../../../shared/ui/settings-dialog.tsx";
import { t } from "../../../text.ts";
import { type GridSettings, gridDialog, SPACING_NAMES, SPACINGS, shownSettings } from "../state.ts";
import "./grid-dialog.css";

/** The name that a spacing shows: how many lines it puts in a centimetre, or how many of those lie between two lines. */
function nameOf(spacing: GridSettings["spacing"]): string {
	if (spacing === "Custom") return t("grid.custom");
	const centimetres = SPACINGS[spacing] / POINTS_PER_CENTIMETRE;
	return centimetres < 1
		? t("grid.per-centimetre", { count: Math.round(1 / centimetres) })
		: t("grid.centimetres", { count: Math.round(centimetres) });
}

/** Settings that belong together, under their name. */
function Section(props: { name: string; children: JSX.Element }) {
	return (
		<fieldset class="grid-dialog__section">
			<legend>{props.name}</legend>
			{props.children}
		</fieldset>
	);
}

/** The dialog's settings, which start as they are. Only those that a person changes are applied. */
function Settings(props: { session: Session }) {
	const [typed, setTyped] = createSignal<Partial<GridSettings>>({});
	const settings = createMemo(() => shownSettings(typed()));
	const type = (changed: Partial<GridSettings>) =>
		setTyped((before) => ({ ...before, ...changed }));
	const chooseSpacing = (spacing: GridSettings["spacing"]) =>
		setTyped(({ customSpacing: _, ...others }) => ({ ...others, spacing }));
	const accept = () => void gridDialog.run(props.session, "view.grid-settings", { ...typed() });
	const spacingLength = () => {
		const { customSpacing } = settings();
		return Number.isNaN(customSpacing) ? null : customSpacing;
	};
	return (
		<div class="grid-dialog__settings" role="none" onKeyDown={acceptOnEnter(accept)}>
			<Section name={t("grid.snap-to")}>
				<CheckField
					label={t("grid.snap")}
					checked={settings().snapToGrid}
					onChange={(snapToGrid) => type({ snapToGrid })}
				/>
			</Section>
			<Section name={t("grid.settings")}>
				<div class="grid-dialog__spacing">
					<ChoiceField
						label={t("grid.spacing")}
						value={settings().spacing}
						choices={namedChoices(SPACING_NAMES, nameOf)}
						onChange={chooseSpacing}
					/>
					<NumberField
						label={t("grid.spacing")}
						value={spacingLength()}
						least={LEAST_SPACING}
						most={MOST_SPACING}
						unit={lengthUnit(navigator.language)}
						onChange={(length) => type({ customSpacing: length ?? Number.NaN })}
					/>
				</div>
				<CheckField
					label={t("grid.display")}
					checked={settings().displayGrid}
					onChange={(displayGrid) => type({ displayGrid })}
				/>
			</Section>
			<Section name={t("grid.guide-settings")}>
				<CheckField
					label={t("grid.display-guides")}
					checked={settings().displayGuides}
					onChange={(displayGuides) => type({ displayGuides })}
				/>
				<CheckField
					label={t("grid.display-smart-guides")}
					checked={settings().smartGuides}
					onChange={(smartGuides) => type({ smartGuides })}
				/>
			</Section>
			<DialogProblem text={gridDialog.problem()} />
			<OkCancel onOk={accept} onCancel={gridDialog.close} />
		</div>
	);
}

/** Asks for the grid that objects snap to, and what of it and of the guides shows. `onClosed` puts the focus back where it was. */
export function GridDialog(props: { session: Session; onClosed: () => void }) {
	return (
		<SettingsDialog
			title={t("grid.title")}
			class="grid-dialog"
			dialog={gridDialog}
			firstField="input"
			onClosed={props.onClosed}
		>
			<Settings session={props.session} />
		</SettingsDialog>
	);
}
