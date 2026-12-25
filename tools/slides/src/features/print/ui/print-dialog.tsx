import { createMemo, createSignal, untrack } from "solid-js";
import { COLOUR_MODES } from "../../../model/colour-mode.ts";
import { slides } from "../../../model/document.ts";
import { PAPERS } from "../../../model/paper.ts";
import { pdfProgress } from "../../../model/pdf-job.ts";
import { acceptOnEnter } from "../../../shared/accept-on-enter.ts";
import { CheckField } from "../../../shared/ui/check-field.tsx";
import { ChoiceField } from "../../../shared/ui/choice-field.tsx";
import { HandoutCountField } from "../../../shared/ui/handout-count-field.tsx";
import { HandoutOrder } from "../../../shared/ui/handout-order.tsx";
import { ModalDialog } from "../../../shared/ui/modal-dialog.tsx";
import { PdfDialogFoot } from "../../../shared/ui/pdf-dialog-foot.tsx";
import { t } from "../../../text.ts";
import {
	closePrint,
	isPrintOpen,
	type PrintHost,
	type PrintSettings,
	printProblem,
	printSettings,
	settingsProblem,
	showNames,
	submitPrint,
} from "../state.ts";
import { PagePreview } from "./page-preview.tsx";
import "./print-dialog.css";

/** The ranges that need no name, in the order the list has them. */
const RANGES = ["all", "selection", "current", "custom"] as const;
/** The layouts, in the order the list has them. */
const LAYOUTS = ["slides", "notes", "outline", "handouts"] as const;

/** What the list of ranges has for a custom show before its name. */
const SHOW = "show:";

/** What a group of fields shows, and how it changes some of it. */
interface FieldsProps {
	readonly settings: PrintSettings;
	readonly onChange: (changed: Partial<PrintSettings>) => void;
}

/** Which slides to print. Typing slide numbers chooses them. */
function RangeFields(props: FieldsProps) {
	const chosen = () =>
		props.settings.range === "show" ? `${SHOW}${props.settings.show}` : props.settings.range;
	const choices = () => [
		...RANGES.map((value) => ({ value: value as string, label: t(`print.range-${value}`) })),
		...showNames().map((name) => ({ value: `${SHOW}${name}`, label: name })),
	];
	const choose = (value: string) => {
		const range = RANGES.find((each) => each === value);
		if (range === undefined) props.onChange({ range: "show", show: value.slice(SHOW.length) });
		else props.onChange({ range });
	};
	return (
		<div class="print-dialog__pair">
			<ChoiceField
				label={t("print.range")}
				value={chosen()}
				choices={choices()}
				onChange={choose}
			/>
			<label class="field">
				{t("print.slides")}
				<input
					type="text"
					autocomplete="off"
					value={props.settings.slides}
					onInput={(event) =>
						props.onChange({ range: "custom", slides: event.currentTarget.value })
					}
				/>
			</label>
		</div>
	);
}

/** What the pages hold. Choosing how many slides go on a page chooses handouts. */
function LayoutFields(props: FieldsProps) {
	return (
		<>
			<div class="print-dialog__pair">
				<ChoiceField
					label={t("print.what")}
					value={props.settings.what}
					choices={LAYOUTS.map((value) => ({ value, label: t(`print.what-${value}`) }))}
					onChange={(what) => props.onChange({ what })}
				/>
				<HandoutCountField
					value={props.settings.perPage}
					onChange={(perPage) => props.onChange({ what: "handouts", perPage })}
				/>
			</div>
			<HandoutOrder settings={props.settings} onChange={(order) => props.onChange({ order })} />
		</>
	);
}

/** The colours and the paper of the pages. */
function LookFields(props: FieldsProps) {
	const paperName = (paper: PrintSettings["paper"]) =>
		paper === "none" ? t("print.paper-none") : t(`paper.${paper}`);
	return (
		<div class="print-dialog__pair">
			<ChoiceField
				label={t("print.colour")}
				value={props.settings.colour}
				choices={COLOUR_MODES.map((value) => ({ value, label: t(`print.colour-${value}`) }))}
				onChange={(colour) => props.onChange({ colour })}
			/>
			<ChoiceField
				label={t("print.paper")}
				value={props.settings.paper}
				choices={PAPERS.map((value) => ({ value, label: paperName(value) }))}
				onChange={(paper) => props.onChange({ paper })}
			/>
		</div>
	);
}

/** What else is printed, each a checkbox. */
function InclusionFields(props: FieldsProps) {
	return (
		<div class="print-dialog__checks">
			<CheckField
				label={t("print.frame")}
				checked={props.settings.frame}
				onChange={(frame) => props.onChange({ frame })}
			/>
			<CheckField
				label={t("print.hidden")}
				checked={props.settings.hidden}
				disabled={!slides().some(({ hidden }) => hidden)}
				onChange={(hidden) => props.onChange({ hidden })}
			/>
			<CheckField
				label={t("print.comments")}
				checked={props.settings.comments}
				onChange={(comments) => props.onChange({ comments })}
			/>
		</div>
	);
}

/** The preview beside the settings, which start as a print without any would be. */
function PrintFields(props: { host: PrintHost }) {
	const [settings, setSettings] = createSignal(untrack(printSettings));
	const change = (changed: Partial<PrintSettings>) =>
		setSettings((before) => ({ ...before, ...changed }));
	const wrong = createMemo(() => settingsProblem(settings()));
	const isPrinting = () => pdfProgress() !== null;
	const accept = () => {
		if (!isPrinting() && wrong() === null) void submitPrint(props.host, settings());
	};
	return (
		<div class="print-dialog__columns" role="none" onKeyDown={acceptOnEnter(accept)}>
			<PagePreview settings={wrong() === null ? settings() : undefined} />
			<div class="print-dialog__settings">
				<fieldset class="print-dialog__fields" disabled={isPrinting()}>
					<RangeFields settings={settings()} onChange={change} />
					<LayoutFields settings={settings()} onChange={change} />
					<LookFields settings={settings()} onChange={change} />
					<InclusionFields settings={settings()} onChange={change} />
				</fieldset>
				<PdfDialogFoot
					progress={t("print.progress")}
					problem={wrong() ?? printProblem()}
					accept={{ label: t("print.print"), run: accept }}
					onCancel={closePrint}
				/>
			</div>
		</div>
	);
}

/** Asks what of the presentation to print, and how, beside the pages as they print. `onClosed` puts the focus back where it was. */
export function PrintDialog(props: { host: PrintHost; onClosed: () => void }) {
	return (
		<ModalDialog
			title={t("print.title")}
			class="print-dialog"
			isOpen={isPrintOpen()}
			firstField="select"
			onCancel={closePrint}
			onClosed={props.onClosed}
		>
			<PrintFields host={props.host} />
		</ModalDialog>
	);
}
