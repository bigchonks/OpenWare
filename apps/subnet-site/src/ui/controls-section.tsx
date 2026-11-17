import { For } from "solid-js";
import type { Controls } from "../api.ts";
import { ControlForm, type ControlKind } from "./control-form.tsx";
import { targetOptions } from "./target-field.tsx";

interface Entry {
	kind: ControlKind;
	active: (controls: Controls) => string[];
	/** True when the target is one of the spec's projects, so it is chosen rather than typed. */
	ofProjects: boolean;
}

const KINDS: Entry[] = [
	{
		kind: {
			action: "pause",
			title: "Project merges",
			noun: "project",
			targetLabel: "Project ID",
			onLabel: "Pause",
			offLabel: "Resume",
			onState: "paused",
			offState: "active",
			activeLabel: "Paused projects",
			typedHint:
				"No project list is available, so this ID is not checked. Type it exactly as the spec names it.",
		},
		active: (controls) => controls.paused_projects,
		ofProjects: true,
	},
	{
		kind: {
			action: "ban",
			title: "Coldkeys",
			noun: "coldkey",
			targetLabel: "Coldkey",
			onLabel: "Ban",
			offLabel: "Unban",
			onState: "banned",
			offState: "not banned",
			activeLabel: "Banned coldkeys",
		},
		active: (controls) => controls.banned_coldkeys,
		ofProjects: false,
	},
];

export function ControlsSection(props: {
	controls: Controls;
	/** The spec's project IDs; null until they have loaded. */
	projects: string[] | null;
	canEdit: boolean;
	onDone: () => void;
}) {
	const options = (entry: Entry) => {
		if (!entry.ofProjects || props.projects === null) return null;
		const listed = targetOptions(props.projects, entry.active(props.controls));
		return listed.length > 0 ? listed : null;
	};
	return (
		<div class="card-grid">
			<For each={KINDS}>
				{(entry) => (
					<ControlForm
						kind={entry.kind}
						active={entry.active(props.controls)}
						options={options(entry)}
						canEdit={props.canEdit}
						onDone={props.onDone}
					/>
				)}
			</For>
		</div>
	);
}
