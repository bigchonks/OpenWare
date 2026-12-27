import type { Openware } from "@openware/tool-sdk";
import { createMemo, createSignal } from "solid-js";
import type { Session } from "../../../model/session.ts";
import { acceptOnEnter } from "../../../shared/accept-on-enter.ts";
import { DialogProblem } from "../../../shared/ui/dialog-problem.tsx";
import { OkCancel } from "../../../shared/ui/ok-cancel.tsx";
import { SettingsDialog } from "../../../shared/ui/settings-dialog.tsx";
import { t } from "../../../text.ts";
import { isSilent, shownTiming, type TypedTiming, timingDialog } from "../state.ts";
import { AdvanceFields } from "./advance-fields.tsx";
import { TransitionFields } from "./transition-fields.tsx";
import "./timing-dialog.css";

/** The dialog's settings, which start as the current slide has them. Only those that a person changes are applied. */
function Settings(props: { openware: Openware; session: Session }) {
	const [typed, setTyped] = createSignal<TypedTiming>({});
	const timing = createMemo(() => shownTiming(typed()));
	const type = (changed: TypedTiming) => setTyped((before) => ({ ...before, ...changed }));
	const chooseSound = (chosen: Pick<TypedTiming, "sound" | "files">) =>
		setTyped(({ sound: _, files: __, ...others }) => ({ ...others, ...chosen }));
	const accept = () => {
		const { loop, ...others } = typed();
		const args = loop === undefined || isSilent(timing().sound) ? others : { ...others, loop };
		void timingDialog.run(props.session, "transition.timing", args);
	};
	return (
		<div class="timing-dialog__settings" role="none" onKeyDown={acceptOnEnter(accept)}>
			<TransitionFields
				openware={props.openware}
				timing={timing()}
				onType={type}
				onSound={chooseSound}
			/>
			<AdvanceFields timing={timing()} onType={type} />
			<DialogProblem text={timingDialog.problem()} />
			<OkCancel onOk={accept} onCancel={timingDialog.close} />
		</div>
	);
}

/** Asks how long the transition of the selected slides lasts, what it sounds like, and when the show goes on from them. `onClosed` puts the focus back where it was. */
export function TimingDialog(props: {
	openware: Openware;
	session: Session;
	onClosed: () => void;
}) {
	return (
		<SettingsDialog
			title={t("transition.timing")}
			class="timing-dialog"
			dialog={timingDialog}
			firstField="input:not(:disabled)"
			onClosed={props.onClosed}
		>
			<Settings openware={props.openware} session={props.session} />
		</SettingsDialog>
	);
}
