import { createSignal } from "solid-js";
import type { Session } from "../../../model/session.ts";
import { SLIDE_PRESETS } from "../../../model/slide-presets.ts";
import { acceptOnEnter } from "../../../shared/accept-on-enter.ts";
import { lengthUnit } from "../../../shared/length-unit.ts";
import { ChoiceField } from "../../../shared/ui/choice-field.tsx";
import { DialogProblem } from "../../../shared/ui/dialog-problem.tsx";
import { ModalDialog } from "../../../shared/ui/modal-dialog.tsx";
import { NumberField } from "../../../shared/ui/number-field.tsx";
import { OkCancel } from "../../../shared/ui/ok-cancel.tsx";
import { RadioGroup } from "../../../shared/ui/radio-group.tsx";
import { t } from "../../../text.ts";
import {
	LEAST_SIDE,
	MOST_NUMBER,
	MOST_SIDE,
	type Orientation,
	type SizeSettings,
	type SlidesFor,
	scalingSession,
	sizeSettings,
	slideSizeDialog,
	withTyped,
} from "../state.ts";
import { ScaleContentDialog } from "./scale-content-dialog.tsx";
import "./slide-size-dialog.css";

/** The sizes that Slides sized for lists, with the names they show. */
function sizeChoices(): { value: SlidesFor; label: string }[] {
	const presets = SLIDE_PRESETS.map(({ key, name }) => ({
		value: name,
		label: t(`slide-size.preset.${key}`),
	}));
	return [...presets, { value: "Custom", label: t("slide-size.custom") }];
}

/** A number as a field shows it, blank while nothing is typed in it. */
function shownNumber(value: number): number | null {
	return Number.isNaN(value) ? null : value;
}

/** A side of the slides, in the unit that the browser's language measures in. */
function SideField(props: { label: string; value: number; onType: (value: number) => void }) {
	return (
		<NumberField
			label={props.label}
			value={shownNumber(props.value)}
			least={LEAST_SIDE}
			most={MOST_SIDE}
			unit={lengthUnit(navigator.language)}
			decimals={3}
			onChange={(typed) => props.onType(typed ?? Number.NaN)}
		/>
	);
}

/** Portrait beside Landscape, for the pages that `label` names. */
function OrientationChoice(props: {
	label: string;
	value: Orientation;
	onChange: (value: Orientation) => void;
}) {
	const choices = () => [
		{ value: "portrait" as const, label: t("slide-size.portrait") },
		{ value: "landscape" as const, label: t("slide-size.landscape") },
	];
	return (
		<RadioGroup
			label={props.label}
			value={props.value}
			choices={choices()}
			onChange={props.onChange}
		/>
	);
}

/** The dialog's settings, which start as the presentation has them each time it opens. */
function Settings(props: { session: Session }) {
	const [settings, setSettings] = createSignal(sizeSettings());
	const type = (typed: Partial<SizeSettings>) => setSettings((before) => withTyped(before, typed));
	const accept = () => {
		const session = scalingSession(props.session);
		void slideSizeDialog.run(session, "design.slide-size", { ...settings() });
	};
	return (
		<div class="slide-size-dialog__settings" role="none" onKeyDown={acceptOnEnter(accept)}>
			<ChoiceField
				label={t("slide-size.sized-for")}
				value={settings().slidesFor}
				choices={sizeChoices()}
				onChange={(slidesFor) => type({ slidesFor })}
			/>
			<SideField
				label={t("slide-size.width")}
				value={settings().width}
				onType={(width) => type({ width })}
			/>
			<SideField
				label={t("slide-size.height")}
				value={settings().height}
				onType={(height) => type({ height })}
			/>
			<div class="slide-size-dialog__number">
				<NumberField
					label={t("slide-size.number-from")}
					value={shownNumber(settings().numberFrom)}
					most={MOST_NUMBER}
					step={1}
					onChange={(typed) => type({ numberFrom: typed ?? Number.NaN })}
				/>
			</div>
			<OrientationChoice
				label={t("slide-size.slides")}
				value={settings().orientation}
				onChange={(orientation) => type({ orientation })}
			/>
			<OrientationChoice
				label={t("slide-size.notes")}
				value={settings().notesOrientation}
				onChange={(notesOrientation) => type({ notesOrientation })}
			/>
			<DialogProblem text={slideSizeDialog.problem()} />
			<OkCancel onOk={accept} onCancel={slideSizeDialog.close} />
		</div>
	);
}

/** Asks for the size of the slides, the number of the first one, and which way slides and notes pages lie, then how to scale the content where the size needs that. `onClosed` puts the focus back where it was. */
export function SlideSizeDialog(props: { session: Session; onClosed: () => void }) {
	return (
		<>
			<ModalDialog
				title={t("design.slide-size")}
				class="slide-size-dialog"
				isOpen={slideSizeDialog.isOpen()}
				firstField="select"
				onCancel={slideSizeDialog.close}
				onClosed={props.onClosed}
			>
				<Settings session={props.session} />
			</ModalDialog>
			<ScaleContentDialog onClosed={props.onClosed} />
		</>
	);
}
