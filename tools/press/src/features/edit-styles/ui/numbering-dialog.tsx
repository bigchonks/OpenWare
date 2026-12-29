import { createSignal } from "solid-js";
import { BULLET_LIBRARY } from "../../../model/bullet-library.ts";
import { NO_LIST } from "../../../model/list-names.ts";
import { NUMBER_LIBRARY } from "../../../model/number-library.ts";
import { RadioChoices } from "../../../shared/ui/radio-choices.tsx";
import { SettingDialog } from "../../../shared/ui/setting-dialog.tsx";
import { t } from "../../../text.ts";
import type { StyleForm } from "../state.ts";
import "./numbering-dialog.css";

/** The lists that a style can put its paragraphs in, each with what it reads. A list of the document's own stays there to be kept. */
function listChoices(now: string): (readonly [name: string, label: string])[] {
	const bullets = BULLET_LIBRARY.map(({ name, label }) => {
		const text = t("edit-styles.bullet", { bullet: label, name: t(`bullets.${name}`) });
		return [name, text] as const;
	});
	const numbers = NUMBER_LIBRARY.map(({ name }) => [name, name] as const);
	const listed = [[NO_LIST, t("bullets.none")] as const, ...bullets, ...numbers];
	return listed.some(([name]) => name === now) ? listed : [...listed, [now, now]];
}

/** Asks which bullets or numbers the paragraphs of a style have, and hands them back to its form. */
export function NumberingDialog(props: { form: StyleForm; open: boolean; onClose: () => void }) {
	const now = () => props.form.draft().settings.numbering;
	const [chosen, setChosen] = createSignal(NO_LIST);
	const accept = () => {
		if (chosen() !== now()) props.form.change({ numbering: chosen() });
	};
	return (
		<SettingDialog
			open={props.open}
			title={t("edit-styles.numbering")}
			onOpen={() => setChosen(now())}
			onAccept={accept}
			onClose={props.onClose}
		>
			<div class="numbering-dialog">
				<RadioChoices
					label={t("edit-styles.numbering")}
					choices={listChoices(now())}
					chosen={chosen()}
					onChoose={setChosen}
					onAccept={() => {
						accept();
						props.onClose();
					}}
				/>
			</div>
		</SettingDialog>
	);
}
