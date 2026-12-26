import { createMemo, createSignal, type JSX } from "solid-js";
import type { Session } from "../../../model/session.ts";
import { type LengthUnit, lengthUnit } from "../../../shared/length-unit.ts";
import { namedChoices } from "../../../shared/named-choices.ts";
import { ChoiceField } from "../../../shared/ui/choice-field.tsx";
import { DialogProblem } from "../../../shared/ui/dialog-problem.tsx";
import { NumberField } from "../../../shared/ui/number-field.tsx";
import { OkCancel } from "../../../shared/ui/ok-cancel.tsx";
import { SettingsDialog } from "../../../shared/ui/settings-dialog.tsx";
import { TabList } from "../../../shared/ui/tab-list.tsx";
import { t } from "../../../text.ts";
import type { LineSpacing, TypedSettings } from "../logic/paragraph-settings.ts";
import {
	ALIGNMENT_NAMES,
	LINE_SPACINGS,
	MOST_INDENT,
	MOST_LINES,
	MOST_SPACE,
	paragraphDialog,
	type ShownSettings,
	SPECIALS,
	shownSettings,
} from "../state.ts";
import "./paragraph-dialog.css";

/** Spacing is in points, as the size of text is. */
const POINT: LengthUnit = { name: "pt", points: 1, step: 1 };

/** The names that the dialog's choices show. */
const LABELS = {
	Left: "paragraph.left",
	Centred: "paragraph.centred",
	Right: "paragraph.right",
	Justified: "paragraph.justified",
	Distributed: "paragraph.distributed",
	"(none)": "paragraph.none",
	"First line": "paragraph.first-line",
	Hanging: "paragraph.hanging",
	Single: "paragraph.single",
	"1.5 lines": "paragraph.one-and-a-half",
	Double: "paragraph.double",
	Exactly: "paragraph.exactly",
	Multiple: "paragraph.multiple",
} as const;

/** The name that a choice shows. */
function nameOf(choice: keyof typeof LABELS): string {
	return t(LABELS[choice]);
}

/** What the parts of the dialog show and change. */
interface PartProps {
	settings: ShownSettings;
	onType: (typed: TypedSettings) => void;
}

/** Settings that belong together, under their name. */
function Section(props: { name: string; children: JSX.Element }) {
	return (
		<fieldset class="paragraph-dialog__section">
			<legend>{props.name}</legend>
			{props.children}
		</fieldset>
	);
}

function IndentationSection(props: PartProps) {
	const unit = lengthUnit(navigator.language);
	const hasIndent = () => ["First line", "Hanging"].includes(props.settings.special);
	return (
		<Section name={t("paragraph.indentation")}>
			<NumberField
				label={t("paragraph.before-text")}
				value={props.settings.beforeText}
				most={MOST_INDENT}
				unit={unit}
				onChange={(beforeText) => props.onType({ beforeText })}
			/>
			<ChoiceField
				label={t("paragraph.special")}
				value={props.settings.special}
				choices={namedChoices(SPECIALS, nameOf)}
				onChange={(special) => props.onType({ special })}
			/>
			<NumberField
				label={t("paragraph.by")}
				value={props.settings.by}
				most={MOST_INDENT}
				unit={unit}
				disabled={!hasIndent()}
				onChange={(by) => props.onType({ by })}
			/>
		</Section>
	);
}

function SpacingSection(props: PartProps) {
	const isInLines = () => props.settings.lineSpacing === "Multiple";
	const hasNumber = () => isInLines() || props.settings.lineSpacing === "Exactly";
	// What At held was lines or points, and means nothing for another line spacing.
	const choose = (lineSpacing: LineSpacing) => props.onType({ lineSpacing, at: undefined });
	return (
		<Section name={t("paragraph.spacing")}>
			<NumberField
				label={t("paragraph.before")}
				value={props.settings.before}
				most={MOST_SPACE}
				unit={POINT}
				onChange={(before) => props.onType({ before })}
			/>
			<NumberField
				label={t("paragraph.after")}
				value={props.settings.after}
				most={MOST_SPACE}
				unit={POINT}
				onChange={(after) => props.onType({ after })}
			/>
			<div class="paragraph-dialog__lines">
				<ChoiceField
					label={t("paragraph.line-spacing")}
					value={props.settings.lineSpacing}
					choices={namedChoices(LINE_SPACINGS, nameOf)}
					onChange={choose}
				/>
				<NumberField
					label={t("paragraph.at")}
					value={props.settings.at}
					most={isInLines() ? MOST_LINES : MOST_SPACE}
					unit={props.settings.lineSpacing === "Exactly" ? POINT : undefined}
					disabled={!hasNumber()}
					onChange={(at) => props.onType({ at })}
				/>
			</div>
		</Section>
	);
}

/** The dialog's settings, which start as the paragraphs have them. Only those a person changes are applied. The tool's frame lets no form submit, so Enter applies them by itself. */
function Settings(props: { session: Session; onTabs: () => void }) {
	const [typed, setTyped] = createSignal<TypedSettings>({});
	const settings = createMemo(() => shownSettings(typed()));
	const type = (changed: TypedSettings) => setTyped((before) => ({ ...before, ...changed }));
	const accept = () => void paragraphDialog.run(props.session, "format.paragraph", { ...typed() });
	const press = (event: KeyboardEvent) => {
		if (event.key === "Enter" && event.target instanceof HTMLInputElement) accept();
	};
	return (
		<div class="paragraph-dialog__settings" role="none" onKeyDown={press}>
			<TabList
				label={t("paragraph.title")}
				tabs={[{ id: "spacing", label: t("paragraph.tab") }]}
				selected="spacing"
				panel="paragraph-panel"
				onSelect={() => undefined}
			/>
			<div
				id="paragraph-panel"
				class="paragraph-dialog__panel"
				role="tabpanel"
				aria-labelledby="paragraph-panel-spacing"
			>
				<Section name={t("paragraph.general")}>
					<ChoiceField
						label={t("paragraph.alignment")}
						value={settings().alignment}
						choices={namedChoices(ALIGNMENT_NAMES, nameOf)}
						onChange={(alignment) => type({ alignment })}
					/>
				</Section>
				<IndentationSection settings={settings()} onType={type} />
				<SpacingSection settings={settings()} onType={type} />
			</div>
			<DialogProblem text={paragraphDialog.problem()} />
			<OkCancel onOk={accept} onCancel={paragraphDialog.close}>
				<button type="button" class="paragraph-dialog__tabs" onClick={() => props.onTabs()}>
					{t("paragraph.tabs")}
				</button>
			</OkCancel>
		</div>
	);
}

/** Asks for the alignment, indentation and spacing of the paragraphs. `onTabs` asks for their tab stops, and `onClosed` puts the focus back where it was. */
export function ParagraphDialog(props: {
	session: Session;
	onTabs: () => void;
	onClosed: () => void;
}) {
	return (
		<SettingsDialog
			title={t("paragraph.title")}
			class="paragraph-dialog"
			dialog={paragraphDialog}
			onClosed={props.onClosed}
		>
			<Settings session={props.session} onTabs={props.onTabs} />
		</SettingsDialog>
	);
}
