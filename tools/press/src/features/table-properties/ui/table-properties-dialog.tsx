import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal, createUniqueId, Match, Switch } from "solid-js";
import type { Line } from "../../../model/next-table-cell.ts";
import type { PlaceChange } from "../../../model/table-place.ts";
import type { PropertiesChange } from "../../../model/table-properties.ts";
import { DefineDialog } from "../../../shared/ui/define-dialog.tsx";
import { DialogTabs } from "../../../shared/ui/dialog-tabs.tsx";
import { t } from "../../../text.ts";
import {
	acceptProperties,
	closeProperties,
	isSettingTable,
	shownProperties,
	turnToNext,
} from "../state.ts";
import { AltTextTab } from "./alt-text-tab.tsx";
import { CellTab } from "./cell-tab.tsx";
import { ColumnTab } from "./column-tab.tsx";
import { PositioningDialog } from "./positioning-dialog.tsx";
import { RowTab } from "./row-tab.tsx";
import { TableTab } from "./table-tab.tsx";
import "./table-properties-dialog.css";

const TABS = ["table", "row", "column", "cell", "alt-text"] as const;

/** What is typed in the dialog and in the one for the table's place. */
function createTyped() {
	const [typed, setTyped] = createSignal<PropertiesChange>({});
	const [place, setPlace] = createSignal<PlaceChange>({});
	const clear = () => {
		setTyped({});
		setPlace({});
	};
	/** Takes what is typed. A table that text no longer goes round has no place of its own. */
	const type = (changed: PropertiesChange) => {
		setTyped((before) => ({ ...before, ...changed }));
		if (changed.wrapping === "none" || changed.alignment !== undefined) setPlace({});
	};
	return { typed, place, setPlace, type, clear };
}

/** Asks for the properties of the cursor's table, and of the rows, columns and cells that are selected. */
export function TablePropertiesDialog(props: { session: HeadlessSession }) {
	const id = createUniqueId();
	const { typed, place, setPlace, type, clear } = createTyped();
	const [tab, setTab] = createSignal<(typeof TABS)[number]>("table");
	const [isPlacing, setIsPlacing] = createSignal(false);
	const shown = () => shownProperties(typed());
	const open = () => {
		clear();
		setTab("table");
		setIsPlacing(false);
	};
	const startPlacing = () => {
		type({ wrapping: "around" });
		setIsPlacing(true);
	};
	const turn = (line: Line) => async (step: 1 | -1) => {
		if (await turnToNext(props.session, typed(), { line, step })) clear();
	};
	return (
		<DefineDialog
			open={isSettingTable()}
			title={t("table-properties.title")}
			isWide={true}
			onOpen={open}
			onAccept={() => void acceptProperties(props.session, typed(), place())}
			onClose={closeProperties}
			nested={
				<PositioningDialog
					open={isPlacing()}
					typed={place()}
					onType={setPlace}
					onClose={() => setIsPlacing(false)}
				/>
			}
		>
			<span id={`${id}-tabs`} class="visually-hidden">
				{t("table-properties.title")}
			</span>
			<DialogTabs
				id={id}
				labelledBy={`${id}-tabs`}
				tabs={TABS.map((key) => ({ key, label: t(`table-properties.${key}`) }))}
				chosen={tab()}
				onChoose={setTab}
			/>
			<div
				id={`${id}-panel`}
				class="table-properties-dialog"
				role="tabpanel"
				aria-labelledby={`${id}-${tab()}`}
			>
				<Switch>
					<Match when={tab() === "table"}>
						<TableTab shown={shown()} onType={type} onPositioning={startPlacing} />
					</Match>
					<Match when={tab() === "row"}>
						<RowTab shown={shown()} onType={type} onTurn={turn("row")} />
					</Match>
					<Match when={tab() === "column"}>
						<ColumnTab shown={shown()} onType={type} onTurn={turn("column")} />
					</Match>
					<Match when={tab() === "cell"}>
						<CellTab shown={shown()} onType={type} />
					</Match>
					<Match when={tab() === "alt-text"}>
						<AltTextTab shown={shown()} onType={type} />
					</Match>
				</Switch>
			</div>
		</DefineDialog>
	);
}
