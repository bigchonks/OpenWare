import { createSignal } from "solid-js";
import { RadioChoices } from "../../../shared/ui/radio-choices.tsx";
import { SettingDialog } from "../../../shared/ui/setting-dialog.tsx";
import { t } from "../../../text.ts";
import { defaultQuestion, SCOPES, type Scope } from "../state.ts";

const [USUAL_SCOPE] = SCOPES;

/** Asks which documents take the Paragraph dialog's settings as their default. */
export function SetDefaultDialog(props: {
	open: boolean;
	onAccept: (scope: Scope) => void;
	onClose: () => void;
}) {
	const [scope, setScope] = createSignal<Scope>(USUAL_SCOPE);
	const onOpen = (dialog: HTMLDialogElement) => {
		setScope(USUAL_SCOPE);
		dialog.querySelector<HTMLInputElement>("input:checked")?.focus();
	};
	return (
		<SettingDialog
			open={props.open}
			title={t("paragraph.default-title")}
			onOpen={onOpen}
			onAccept={() => props.onAccept(scope())}
			onClose={props.onClose}
		>
			<RadioChoices
				label={defaultQuestion()}
				hasHeading={true}
				choices={SCOPES.map((each) => [each, t(`paragraph.default-${each}`)] as const)}
				chosen={scope()}
				onChoose={setScope}
				onAccept={() => {
					props.onAccept(scope());
					props.onClose();
				}}
			/>
		</SettingDialog>
	);
}
