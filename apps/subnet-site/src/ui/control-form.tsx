import { createSignal, For, Show } from "solid-js";
import { type ControlAction, setControl } from "../api.ts";
import { settings } from "../settings.ts";
import { ConfirmForm } from "./confirm-form.tsx";
import { TargetField, targetProblem } from "./target-field.tsx";

export interface ControlKind {
	action: ControlAction;
	title: string;
	noun: string;
	targetLabel: string;
	onLabel: string;
	offLabel: string;
	onState: string;
	offState: string;
	activeLabel: string;
	/** Shown when a target that is normally chosen from a list has to be typed. */
	typedHint?: string;
}

interface ControlFormProps {
	kind: ControlKind;
	active: string[];
	/** The targets to choose from; null when the target is typed. */
	options: string[] | null;
	canEdit: boolean;
	onDone: () => void;
}

function ActiveList(props: { label: string; items: string[] }) {
	return (
		<div class="active-list">
			<h4>{props.label}</h4>
			<Show when={props.items.length > 0} fallback={<p>None</p>}>
				<ul>
					<For each={props.items}>
						{(item) => (
							<li>
								<code>{item}</code>
							</li>
						)}
					</For>
				</ul>
			</Show>
		</div>
	);
}

export function ControlForm(props: ControlFormProps) {
	const [target, setTarget] = createSignal("");
	const [on, setOn] = createSignal(true);
	const id = () => `control-${props.kind.action}`;
	const verb = () => (on() ? props.kind.onLabel : props.kind.offLabel);
	const run = async (reason: string) => {
		const change = { target: target().trim(), on: on(), reason };
		await setControl(settings.coordinator(), props.kind.action, change);
		setTarget("");
		const state = change.on ? props.kind.onState : props.kind.offState;
		return `The ${props.kind.noun} ${change.target} is now ${state}.`;
	};

	return (
		<section class="card" aria-labelledby={`${id()}-heading`}>
			<h3 id={`${id()}-heading`}>{props.kind.title}</h3>
			<ActiveList label={props.kind.activeLabel} items={props.active} />
			<Show when={props.canEdit}>
				<ConfirmForm
					id={id()}
					reviewLabel="Review change"
					confirmLabel={`${verb()} ${props.kind.noun}`}
					summary={() => `${verb()} ${props.kind.noun} ${target().trim()}.`}
					run={run}
					onDone={props.onDone}
					connection={settings.coordinator}
					validate={() => targetProblem(target().trim(), props.options, props.kind.noun)}
				>
					<TargetField
						label={props.kind.targetLabel}
						name={`${id()}-target`}
						noun={props.kind.noun}
						value={target()}
						options={props.options}
						typedHint={props.kind.typedHint}
						onChange={setTarget}
					/>
					<fieldset class="choice">
						<legend>Action</legend>
						<label>
							<input type="radio" name={`${id()}-on`} checked={on()} onChange={() => setOn(true)} />
							{props.kind.onLabel}
						</label>
						<label>
							<input
								type="radio"
								name={`${id()}-on`}
								checked={!on()}
								onChange={() => setOn(false)}
							/>
							{props.kind.offLabel}
						</label>
					</fieldset>
				</ConfirmForm>
			</Show>
		</section>
	);
}
