import { createSignal, type JSX, Show } from "solid-js";
import type { Session } from "../../../model/session.ts";
import { acceptOnEnter } from "../../../shared/accept-on-enter.ts";
import { CheckField } from "../../../shared/ui/check-field.tsx";
import { DialogButtons } from "../../../shared/ui/dialog-buttons.tsx";
import { DialogProblem } from "../../../shared/ui/dialog-problem.tsx";
import { TabList } from "../../../shared/ui/tab-list.tsx";
import { t } from "../../../text.ts";
import {
	type DateSettings,
	type FooterSettings,
	headerFooterDialog,
	type NotesSettings,
	notesSettings,
	type SlideSettings,
	slideSettings,
} from "../state.ts";
import { DateFields } from "./date-fields.tsx";
import { TextOption } from "./text-option.tsx";
import "./header-footer-form.css";

const PANEL = "header-footer-panel";

interface FieldsProps<Settings> {
	readonly settings: Settings;
	readonly onType: (typed: Partial<Settings>) => void;
}

/** The fields that both tabs have, with the tab's own `children` between them. */
function SharedFields(
	props: FieldsProps<DateSettings & FooterSettings> & { children: JSX.Element },
) {
	return (
		<>
			<DateFields settings={props.settings} onType={props.onType} />
			{props.children}
			<TextOption
				label={t("header-footer.footer")}
				textLabel={t("header-footer.footer-text")}
				isShown={props.settings.footer}
				text={props.settings.footerText}
				onShow={(footer) => props.onType({ footer })}
				onType={(footerText) => props.onType({ footerText })}
			/>
		</>
	);
}

function SlideFields(props: FieldsProps<SlideSettings>) {
	return (
		<>
			<SharedFields settings={props.settings} onType={props.onType}>
				<CheckField
					label={t("header-footer.slide-number")}
					checked={props.settings.slideNumber}
					onChange={(slideNumber) => props.onType({ slideNumber })}
				/>
			</SharedFields>
			<CheckField
				label={t("header-footer.not-on-title")}
				checked={props.settings.notOnTitle}
				onChange={(notOnTitle) => props.onType({ notOnTitle })}
			/>
		</>
	);
}

function NotesFields(props: FieldsProps<NotesSettings>) {
	return (
		<SharedFields settings={props.settings} onType={props.onType}>
			<TextOption
				label={t("header-footer.header")}
				textLabel={t("header-footer.header-text")}
				isShown={props.settings.header}
				text={props.settings.headerText}
				onShow={(header) => props.onType({ header })}
				onType={(headerText) => props.onType({ headerText })}
			/>
			<CheckField
				label={t("header-footer.page-number")}
				checked={props.settings.pageNumber}
				onChange={(pageNumber) => props.onType({ pageNumber })}
			/>
		</SharedFields>
	);
}

/** The foot of the dialog. `children` are the buttons before Apply to All. */
function Buttons(props: { onApplyToAll: () => void; children?: JSX.Element }) {
	return (
		<DialogButtons>
			{props.children}
			<button type="button" class="primary" onClick={() => props.onApplyToAll()}>
				{t("header-footer.apply-to-all")}
			</button>
			<button type="button" onClick={headerFooterDialog.close}>
				{t("dialog.cancel")}
			</button>
		</DialogButtons>
	);
}

/** The Header and Footer dialog's two tabs, whose settings stay as one goes from one to the other, and its buttons. */
export function HeaderFooterForm(props: { session: Session }) {
	const [tab, setTab] = createSignal<"slide" | "notes">("slide");
	const [forSlides, setForSlides] = createSignal(slideSettings());
	const [forNotes, setForNotes] = createSignal(notesSettings());
	const isSlideTab = () => tab() === "slide";
	const applyToSlides = (apply: "selected" | "all") =>
		void headerFooterDialog.run(props.session, "insert.header-footer", { ...forSlides(), apply });
	const applyToNotes = () =>
		void headerFooterDialog.run(props.session, "insert.header-footer-notes", { ...forNotes() });
	const applyToAll = () => (isSlideTab() ? applyToSlides("all") : applyToNotes());
	return (
		<div class="header-footer-form" role="none" onKeyDown={acceptOnEnter(applyToAll)}>
			<TabList
				label={t("header-footer.parts")}
				tabs={[
					{ id: "slide", label: t("header-footer.slide") },
					{ id: "notes", label: t("header-footer.notes") },
				]}
				selected={tab()}
				panel={PANEL}
				onSelect={setTab}
			/>
			<div
				id={PANEL}
				class="header-footer-form__panel"
				role="tabpanel"
				aria-labelledby={`${PANEL}-${tab()}`}
			>
				<Show
					when={isSlideTab()}
					fallback={
						<NotesFields
							settings={forNotes()}
							onType={(typed) => setForNotes((before) => ({ ...before, ...typed }))}
						/>
					}
				>
					<SlideFields
						settings={forSlides()}
						onType={(typed) => setForSlides((before) => ({ ...before, ...typed }))}
					/>
				</Show>
			</div>
			<DialogProblem text={headerFooterDialog.problem()} />
			<Buttons onApplyToAll={applyToAll}>
				<Show when={isSlideTab()}>
					<button type="button" onClick={() => applyToSlides("selected")}>
						{t("header-footer.apply")}
					</button>
				</Show>
			</Buttons>
		</div>
	);
}
