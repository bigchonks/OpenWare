import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal, createUniqueId, Show } from "solid-js";
import type { GivenBox } from "../../../model/box-settings.ts";
import { boxScopes } from "../../../model/format-box.ts";
import { typedSettings } from "../../../model/typed-settings.ts";
import { DefineDialog } from "../../../shared/ui/define-dialog.tsx";
import { DialogTabs } from "../../../shared/ui/dialog-tabs.tsx";
import { ListSetting } from "../../../shared/ui/list-setting.tsx";
import { t } from "../../../text.ts";
import { acceptBox, closeBoxDialog, isFraming, shownBox } from "../state.ts";
import { BordersTab } from "./borders-tab.tsx";
import { FromTextDialog } from "./from-text-dialog.tsx";
import { ShadingTab } from "./shading-tab.tsx";
import "./borders-dialog.css";

const TABS = ["borders", "shading"] as const;

type Tab = (typeof TABS)[number];

/** The tabs and what they are for. `typed` holds the settings changed. */
function BoxForm(props: {
	typed: GivenBox;
	onType: (typed: GivenBox) => void;
	/** Opens the dialog for the space between text and border. */
	onOptions: () => void;
}) {
	const [tab, setTab] = createSignal<Tab>("borders");
	const id = createUniqueId();
	const settings = typedSettings(shownBox, () => ({ ...props.typed }));
	const change = (changed: GivenBox) => props.onType({ ...props.typed, ...changed });
	return (
		<div class="borders-dialog">
			<span id={`${id}-tabs`} class="visually-hidden">
				{t("borders.title")}
			</span>
			<DialogTabs
				id={id}
				labelledBy={`${id}-tabs`}
				tabs={[
					{ key: "borders", label: t("borders.borders") },
					{ key: "shading", label: t("shading.shading") },
				]}
				chosen={tab()}
				onChoose={setTab}
			/>
			<div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-${tab()}`}>
				<Show
					when={tab() === "borders"}
					fallback={<ShadingTab settings={settings()} onChange={change} />}
				>
					<BordersTab settings={settings()} onChange={change} onOptions={props.onOptions} />
				</Show>
			</div>
			<ListSetting
				label={t("borders.apply-to")}
				choices={boxScopes()}
				chosen={settings().applyTo}
				nameOf={(scope) => t(`borders.scope-${scope}`)}
				onChoose={(applyTo) => change({ applyTo })}
			/>
		</div>
	);
}

/** Asks which borders and shading what is selected gets, and stays open on a problem with them. */
export function BordersDialog(props: { session: HeadlessSession }) {
	const [typed, setTyped] = createSignal<GivenBox>({});
	const [isSpacing, setIsSpacing] = createSignal(false);
	const open = () => {
		setTyped({});
		setIsSpacing(false);
	};
	return (
		<DefineDialog
			open={isFraming()}
			title={t("borders.title")}
			onOpen={open}
			onAccept={() => void acceptBox(props.session, { ...typed() })}
			onClose={closeBoxDialog}
			nested={
				<FromTextDialog
					open={isSpacing()}
					fromText={shownBox({ ...typed() }).fromText}
					onAccept={(fromText) => setTyped({ ...typed(), fromText })}
					onClose={() => setIsSpacing(false)}
				/>
			}
		>
			<BoxForm typed={typed()} onType={setTyped} onOptions={() => setIsSpacing(true)} />
		</DefineDialog>
	);
}
