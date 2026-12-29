import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal, createUniqueId, Match, Switch } from "solid-js";
import type { Arguments } from "../../../model/command.ts";
import { typedSettings } from "../../../model/typed-settings.ts";
import { DefineDialog } from "../../../shared/ui/define-dialog.tsx";
import { DialogTabs } from "../../../shared/ui/dialog-tabs.tsx";
import { t } from "../../../text.ts";
import { acceptOptions, closeOptions, isSettingOptions, shownOptions } from "../state.ts";
import { AdvancedTab } from "./advanced-tab.tsx";
import { DisplayTab } from "./display-tab.tsx";
import { GeneralTab } from "./general-tab.tsx";
import { ProofingTab } from "./proofing-tab.tsx";
import "./options-dialog.css";

const TABS = ["general", "display", "proofing", "advanced"] as const;

/** The tabs with the options. `typed` holds those that changed, by the names the command takes. */
function OptionsForm(props: { typed: Arguments; onType: (typed: Arguments) => void }) {
	const id = createUniqueId();
	const [tab, setTab] = createSignal<(typeof TABS)[number]>("general");
	const options = typedSettings(shownOptions, () => props.typed);
	const change = (changed: Arguments) => props.onType({ ...props.typed, ...changed });
	return (
		<>
			<span id={`${id}-tabs`} class="visually-hidden">
				{t("options.open")}
			</span>
			<DialogTabs
				id={id}
				labelledBy={`${id}-tabs`}
				tabs={TABS.map((key) => ({ key, label: t(`options.${key}`) }))}
				chosen={tab()}
				onChoose={setTab}
			/>
			<div
				id={`${id}-panel`}
				class="options-dialog__panel"
				role="tabpanel"
				aria-labelledby={`${id}-${tab()}`}
			>
				<Switch>
					<Match when={tab() === "general"}>
						<GeneralTab options={options()} onChange={change} />
					</Match>
					<Match when={tab() === "display"}>
						<DisplayTab options={options()} onChange={change} />
					</Match>
					<Match when={tab() === "proofing"}>
						<ProofingTab options={options()} onChange={change} />
					</Match>
					<Match when={tab() === "advanced"}>
						<AdvancedTab options={options()} onChange={change} />
					</Match>
				</Switch>
			</div>
		</>
	);
}

/** Asks for the options of Press, and stays open on a problem with them. */
export function OptionsDialog(props: { session: HeadlessSession }) {
	const [typed, setTyped] = createSignal<Arguments>({});
	return (
		<DefineDialog
			open={isSettingOptions()}
			title={t("options.open")}
			isWide={true}
			onOpen={() => setTyped({})}
			onAccept={() => void acceptOptions(props.session, typed())}
			onClose={closeOptions}
		>
			<OptionsForm typed={typed()} onType={setTyped} />
		</DefineDialog>
	);
}
