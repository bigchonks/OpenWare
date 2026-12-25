import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createMemo, createSignal, createUniqueId, Match, Switch } from "solid-js";
import { SizeTab } from "../features/object-size/index.ts";
import { WrappingTab } from "../features/wrap-text/index.ts";
import type { Arguments } from "../model/command.ts";
import { asOneStep } from "../model/document.ts";
import { closeLayout, type LayoutTab, layoutTab, openLayoutTab } from "../model/layout-dialog.ts";
import { DefineDialog } from "../shared/ui/define-dialog.tsx";
import { DialogTabs } from "../shared/ui/dialog-tabs.tsx";
import { t } from "../text.ts";

/** What is typed in each tab, by the names that its command takes. */
type TypedTabs = Readonly<Record<LayoutTab, Arguments>>;

const NOTHING: TypedTabs = { wrapping: {}, size: {} };

/** The command of each tab in the order they run: only an object that floats can have a size relative to the page. */
const COMMANDS = [
	["wrapping", "arrange.wrap-options"],
	["size", "object.size"],
] as const;

/** The tabs of the dialog, of which Press can do the last two so far. */
function layoutTabs() {
	return [
		{ key: "position", label: t("layout.position"), disabled: true },
		{ key: "wrapping", label: t("layout.wrapping") },
		{ key: "size", label: t("layout.size") },
	] as const;
}

/** Sets what is typed in every tab as one step of Undo. On a problem nothing is set, and the dialog stays open. */
async function acceptLayout(session: HeadlessSession, typed: TypedTabs): Promise<void> {
	const changed = COMMANDS.filter(([tab]) => Object.keys(typed[tab]).length > 0);
	try {
		await asOneStep(async () => {
			for (const [tab, command] of changed) await session.run(command, typed[tab]);
		});
		closeLayout();
	} catch {
		// The dialog shows the problem that the session's state now holds.
	}
}

/** Asks how the selected objects are laid out, and stays open on a problem with it. */
export function LayoutDialog(props: { session: HeadlessSession }) {
	const id = createUniqueId();
	const [typed, setTyped] = createSignal(NOTHING);
	const type = (tab: LayoutTab) => (changed: Arguments) =>
		setTyped((before) => ({ ...before, [tab]: changed }));
	// Turning to another tab opens nothing anew, which would empty them.
	const isOpen = createMemo(() => layoutTab() !== null);
	const shown = () => layoutTab() ?? "size";
	return (
		<DefineDialog
			open={isOpen()}
			title={t("layout.title")}
			isWide={true}
			onOpen={() => setTyped(NOTHING)}
			onAccept={() => void acceptLayout(props.session, typed())}
			onClose={closeLayout}
		>
			<span id={`${id}-tabs`} class="visually-hidden">
				{t("layout.title")}
			</span>
			<DialogTabs
				id={id}
				labelledBy={`${id}-tabs`}
				tabs={layoutTabs()}
				chosen={shown()}
				onChoose={(tab) => tab !== "position" && openLayoutTab(tab)}
			/>
			<div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-${shown()}`}>
				<Switch>
					<Match when={shown() === "wrapping"}>
						<WrappingTab typed={typed().wrapping} onType={type("wrapping")} />
					</Match>
					<Match when={shown() === "size"}>
						<SizeTab typed={typed().size} onType={type("size")} />
					</Match>
				</Switch>
			</div>
		</DefineDialog>
	);
}
