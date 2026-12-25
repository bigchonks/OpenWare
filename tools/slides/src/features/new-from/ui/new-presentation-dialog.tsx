import type { Openware } from "@openware/tool-sdk";
import { createMemo, createSignal } from "solid-js";
import type { Session } from "../../../model/session.ts";
import { VARIANTS, type Variant } from "../../../model/theme-variant.ts";
import { DialogButtons } from "../../../shared/ui/dialog-buttons.tsx";
import { DialogProblem } from "../../../shared/ui/dialog-problem.tsx";
import { ModalDialog } from "../../../shared/ui/modal-dialog.tsx";
import { OptionGrid } from "../../../shared/ui/option-grid.tsx";
import { t } from "../../../text.ts";
import {
	browseTemplates,
	createFromTheme,
	newFromDialog,
	THEME_NAMES,
	type ThemeName,
} from "../state.ts";
import { type SlidePicture, TitleSlidePicture } from "./title-slide-picture.tsx";
import "./new-presentation-dialog.css";

/** How many pictures a row of each list has. */
const COLUMNS = 6;

/** What the dialog works with. `slideView` draws the slides that its lists show. */
interface DialogProps {
	openware: Openware;
	session: Session;
	slideView: SlidePicture;
}

/** The dialog's lists and buttons, which start at the first theme each time it opens. */
function Choices(props: DialogProps) {
	const [theme, setTheme] = createSignal<ThemeName>("Openware");
	const [variant, setVariant] = createSignal<Variant>(1);
	const picture = (name: ThemeName, number: Variant) => () => (
		<TitleSlidePicture theme={name} variant={number} slideView={props.slideView} />
	);
	const themes = createMemo(() =>
		THEME_NAMES.map((name) => ({
			id: name,
			name,
			label: t(`theme.${name}`),
			sample: picture(name, 1),
		})),
	);
	const variants = createMemo(() =>
		VARIANTS.map((number) => ({
			id: String(number),
			number,
			label: t("design.variant", { number }),
			sample: picture(theme(), number),
		})),
	);
	const chooseTheme = (id: string) => {
		setTheme((before) => THEME_NAMES.find((name) => name === id) ?? before);
		setVariant(1);
	};
	const chooseVariant = (id: string) => {
		setVariant((before) => VARIANTS.find((number) => String(number) === id) ?? before);
	};
	const create = () => createFromTheme(props.session, { theme: theme(), variant: variant() });
	const press = (event: KeyboardEvent) => {
		const isOption = event.target instanceof HTMLElement && event.target.matches("[role='option']");
		if (event.key !== "Enter" || !isOption) return;
		// Else the browser goes on to press the button that gets the focus next.
		event.preventDefault();
		create();
	};
	return (
		<div class="new-presentation-dialog__choices" role="none" onKeyDown={press}>
			<h3>{t("design.themes")}</h3>
			<OptionGrid
				label={t("design.themes")}
				options={themes()}
				selected={theme()}
				columns={COLUMNS}
				showsLabels
				onSelect={({ id }) => chooseTheme(id)}
			/>
			<h3>{t("design.variants")}</h3>
			<OptionGrid
				label={t("design.variants")}
				options={variants()}
				selected={String(variant())}
				columns={COLUMNS}
				showsLabels
				onSelect={({ id }) => chooseVariant(id)}
			/>
			<DialogProblem text={newFromDialog.problem()} />
			<DialogButtons>
				<button
					type="button"
					class="new-presentation-dialog__browse"
					onClick={() => void browseTemplates(props)}
				>
					{t("new-from.browse")}
				</button>
				<button type="button" class="primary" onClick={create}>
					{t("new-from.create")}
				</button>
				<button type="button" onClick={newFromDialog.close}>
					{t("dialog.cancel")}
				</button>
			</DialogButtons>
		</div>
	);
}

/** Asks for the theme and variant, or the template, that a new presentation starts from. `onClosed` puts the focus back where it was. */
export function NewPresentationDialog(props: DialogProps & { onClosed: () => void }) {
	return (
		<ModalDialog
			title={t("new-from.title")}
			class="new-presentation-dialog"
			isOpen={newFromDialog.isOpen()}
			firstField="[role='option'][tabindex='0']"
			onCancel={newFromDialog.close}
			onClosed={props.onClosed}
		>
			<Choices openware={props.openware} session={props.session} slideView={props.slideView} />
		</ModalDialog>
	);
}
