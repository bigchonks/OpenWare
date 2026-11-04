import { For } from "solid-js";
import type { Controls } from "../api.ts";
import { ControlForm, type ControlKind } from "./control-form.tsx";

const KINDS: { kind: ControlKind; active: (controls: Controls) => string[] }[] = [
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
		},
		active: (controls) => controls.paused_projects,
	},
	{
		kind: {
			action: "disable_tool",
			title: "Tools",
			noun: "tool",
			targetLabel: "Tool ID",
			onLabel: "Turn off",
			offLabel: "Turn on",
			onState: "off",
			offState: "on",
			activeLabel: "Tools turned off",
		},
		active: (controls) => controls.disabled_tools,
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
	},
];

export function ControlsSection(props: {
	controls: Controls;
	canEdit: boolean;
	onDone: () => void;
}) {
	return (
		<div class="card-grid">
			<For each={KINDS}>
				{(entry) => (
					<ControlForm
						kind={entry.kind}
						active={entry.active(props.controls)}
						canEdit={props.canEdit}
						onDone={props.onDone}
					/>
				)}
			</For>
		</div>
	);
}
