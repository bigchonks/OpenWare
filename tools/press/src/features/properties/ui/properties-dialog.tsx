import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal, For, Show } from "solid-js";
import type { Arguments } from "../../../model/command.ts";
import { DefineDialog } from "../../../shared/ui/define-dialog.tsx";
import { t } from "../../../text.ts";
import {
	acceptProperties,
	closeProperties,
	isShowingProperties,
	PROPERTY_NAMES,
	type PropertyName,
	shownProperties,
} from "../state.ts";
import { StatisticsList } from "./statistics-list.tsx";
import "./properties-dialog.css";

/** The box for one property; that for the comments has room for several lines. */
function PropertyField(props: {
	name: PropertyName;
	value: string;
	onType: (value: string) => void;
}) {
	return (
		<label class="field" classList={{ "properties-dialog__comments": props.name === "comments" }}>
			{t(`properties.${props.name}`)}
			<Show
				when={props.name === "comments"}
				fallback={
					<input
						type="text"
						autocomplete="off"
						value={props.value}
						onInput={(event) => props.onType(event.currentTarget.value)}
					/>
				}
			>
				<textarea
					rows={2}
					value={props.value}
					onInput={(event) => props.onType(event.currentTarget.value)}
				/>
			</Show>
		</label>
	);
}

/** Asks for the properties of the document, and shows its counts and dates. */
export function PropertiesDialog(props: { session: HeadlessSession }) {
	const [typed, setTyped] = createSignal<Arguments>({});
	return (
		<DefineDialog
			open={isShowingProperties()}
			title={t("properties.heading")}
			isWide={true}
			onOpen={() => setTyped({})}
			onAccept={() => void acceptProperties(props.session, typed())}
			onClose={closeProperties}
		>
			<div class="properties-dialog__fields">
				<For each={PROPERTY_NAMES}>
					{(name) => (
						<PropertyField
							name={name}
							value={shownProperties()[name]}
							onType={(value) => setTyped({ ...typed(), [name]: value })}
						/>
					)}
				</For>
			</div>
			<StatisticsList />
		</DefineDialog>
	);
}
