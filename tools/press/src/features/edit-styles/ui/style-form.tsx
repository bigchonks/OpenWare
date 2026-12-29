import { createEffect, createSignal, on, onCleanup, onMount, Show } from "solid-js";
import { bordersTab } from "../../../model/borders-dialog.ts";
import type { Arguments } from "../../../model/command.ts";
import { describedStyle } from "../../../model/described-style.ts";
import { setProblem } from "../../../model/document.ts";
import { isFontOpen } from "../../../model/font-dialog.ts";
import { setFormatTarget } from "../../../model/format-target.ts";
import { paragraphTab } from "../../../model/paragraph-dialog.ts";
import { openTabs } from "../../../model/tabs-dialog.ts";
import { DialogMenu } from "../../../shared/ui/dialog-menu.tsx";
import { NameField } from "../../../shared/ui/name-field.tsx";
import { t } from "../../../text.ts";
import { createStyleForm, formatItems, type StyleDraft, type TypedStyle } from "../state.ts";
import { FontButtons } from "./font-buttons.tsx";
import { NumberingDialog } from "./numbering-dialog.tsx";
import { ParagraphButtons } from "./paragraph-buttons.tsx";
import { StylePreview } from "./style-preview.tsx";
import { StyleProperties } from "./style-properties.tsx";
import { StyleSwitches } from "./style-switches.tsx";
import "./style-form.css";

/** Whether a dialog for formatting is open over the form. */
function isFormatting(): boolean {
	const open = [paragraphTab(), openTabs(), bordersTab()];
	return isFontOpen() || open.some((each) => each !== null);
}

/** The settings of a style, or for a short form its name and how it looks alone. */
export function StyleForm(props: {
	/** Reads the style with what is typed. */
	read: (typed: Arguments) => StyleDraft;
	typed: TypedStyle;
	isNew: boolean;
	isShort: boolean;
	onType: (typed: TypedStyle) => void;
}) {
	const form = createStyleForm(
		(typed) => props.read(typed),
		() => props.typed,
		(typed) => props.onType(typed),
	);
	const [isNumbering, setIsNumbering] = createSignal(false);
	onMount(() => setFormatTarget(form.target));
	onCleanup(() => setFormatTarget(null));
	// A problem with what was typed there goes with the dialog that it was typed in.
	createEffect(on(isFormatting, () => setProblem(null), { defer: true }));
	const settings = () => form.draft().settings;
	const items = () => formatItems(settings().type === "Character", () => setIsNumbering(true));
	return (
		<div class="style-form">
			<Show
				when={!props.isShort}
				fallback={
					<>
						<NameField name={form.name()} onType={form.setName} />
						<StylePreview draft={form.draft()} />
					</>
				}
			>
				<StyleProperties form={form} isNew={props.isNew} />
				<fieldset class="style-form__formatting">
					<legend>{t("edit-styles.formatting")}</legend>
					<FontButtons form={form} />
					<ParagraphButtons form={form} />
				</fieldset>
				<StylePreview draft={form.draft()} />
				<p class="style-form__description">{describedStyle(settings(), form.draft().inherited)}</p>
				<StyleSwitches form={form} />
				<DialogMenu label={t("edit-styles.format")} actions={items()} />
				<NumberingDialog form={form} open={isNumbering()} onClose={() => setIsNumbering(false)} />
			</Show>
		</div>
	);
}
