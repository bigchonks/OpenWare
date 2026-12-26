import { createSignal } from "solid-js";
import { SCOPES, type Scope } from "../../model/default-command.ts";
import { t } from "../../text.ts";
import { RadioChoices } from "./radio-choices.tsx";
import { SettingDialog } from "./setting-dialog.tsx";

const [USUAL_SCOPE] = SCOPES;

/** Asks which documents take the settings of a dialog as their default. */
export function SetDefaultDialog(props: {
	open: boolean;
	title: string;
	question: string;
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
			title={props.title}
			onOpen={onOpen}
			onAccept={() => props.onAccept(scope())}
			onClose={props.onClose}
		>
			<RadioChoices
				label={props.question}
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
