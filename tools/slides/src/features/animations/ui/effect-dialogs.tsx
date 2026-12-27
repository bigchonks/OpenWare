import { createSignal, For, Show } from "solid-js";
import {
	EFFECT_CLASSES,
	type EffectChoice,
	type EffectClass,
} from "../../../model/effect-gallery.ts";
import { effectLabel } from "../../../model/effect-label.ts";
import { endPreview } from "../../../model/preview.ts";
import { EFFECT_GROUPS } from "../../../model/reveal-effects.ts";
import type { Session } from "../../../model/session.ts";
import { acceptOnEnter } from "../../../shared/accept-on-enter.ts";
import { CheckField } from "../../../shared/ui/check-field.tsx";
import { DialogProblem } from "../../../shared/ui/dialog-problem.tsx";
import { OkCancel } from "../../../shared/ui/ok-cancel.tsx";
import { type GridOption, OptionGrid } from "../../../shared/ui/option-grid.tsx";
import { SettingsDialog } from "../../../shared/ui/settings-dialog.tsx";
import { t } from "../../../text.ts";
import { animationChoices, effectDialogs, offeredEffects, previewChoice } from "../state.ts";
import "./effect-dialogs.css";

function gridOption({ name }: EffectChoice): GridOption {
	const label = effectLabel("effect", name);
	return {
		id: name,
		label,
		sample: () => <span class="effect-dialog__name">{label}</span>,
	};
}

/** The effects of a class in their groups, of which one is chosen, and whether each plays as it is chosen. */
function Settings(props: { session: Session; kind: EffectClass }) {
	const dialog = () => effectDialogs[props.kind];
	const offered = offeredEffects(props.kind);
	const shown = animationChoices(props.kind).find(({ isChosen }) => isChosen)?.name;
	const first = offered.find(({ name }) => name === shown) ?? offered[0];
	const [chosen, setChosen] = createSignal(first?.name ?? "");
	const [isPlayed, setIsPlayed] = createSignal(true);
	const choose = ({ id }: GridOption) => {
		setChosen(id);
		const choice = offered.find(({ name }) => name === id);
		if (isPlayed() && choice !== undefined) previewChoice(choice);
	};
	const accept = () => {
		endPreview();
		void dialog().run(props.session, "animation.apply", { class: props.kind, effect: chosen() });
	};
	const cancel = () => {
		endPreview();
		dialog().close();
	};
	return (
		<div class="effect-dialog__settings" role="none" onKeyDown={acceptOnEnter(accept)}>
			<div class="effect-dialog__groups">
				<For each={EFFECT_GROUPS}>
					{(group) => {
						const effects = offered.filter((each) => each.group === group).map(gridOption);
						return (
							<Show when={effects.length > 0}>
								<h3>{t(`animation.group.${group}`)}</h3>
								<OptionGrid
									label={t(`animation.group.${group}`)}
									options={effects}
									selected={chosen()}
									columns={2}
									onSelect={choose}
									onAccept={accept}
								/>
							</Show>
						);
					}}
				</For>
			</div>
			<CheckField
				label={t("animation.preview-effect")}
				checked={isPlayed()}
				onChange={setIsPlayed}
			/>
			<DialogProblem text={dialog().problem()} />
			<OkCancel onOk={accept} onCancel={cancel} />
		</div>
	);
}

/** The dialogs that give the selected objects any entrance, emphasis or exit effect. `onClosed` puts the focus back where it was. */
export function EffectDialogs(props: { session: Session; onClosed: () => void }) {
	return (
		<For each={EFFECT_CLASSES}>
			{(kind) => (
				<SettingsDialog
					title={t(`animation.change-${kind}`)}
					class="effect-dialog"
					dialog={effectDialogs[kind]}
					firstField="[role='option'][aria-selected='true']"
					onClosed={props.onClosed}
				>
					<Settings session={props.session} kind={kind} />
				</SettingsDialog>
			)}
		</For>
	);
}
