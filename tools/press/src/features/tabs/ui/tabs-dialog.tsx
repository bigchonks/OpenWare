import type { HeadlessSession, PressTabStop } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { formatTarget } from "../../../model/format-target.ts";
import { lengthUnit } from "../../../model/length-unit.ts";
import {
	isStopAt,
	TAB_ALIGNMENTS,
	TAB_LEADERS,
	WRITTEN_LEADERS,
} from "../../../model/paragraph-tabs.ts";
import { MOST_POSITION } from "../../../model/tab-arguments.ts";
import { closeTabsDialog, openTabs } from "../../../model/tabs-dialog.ts";
import { leaderStyle } from "../../../shared/leader-style.ts";
import { DefineDialog } from "../../../shared/ui/define-dialog.tsx";
import { LengthField } from "../../../shared/ui/length-field.tsx";
import { RadioChoices } from "../../../shared/ui/radio-choices.tsx";
import { t } from "../../../text.ts";
import {
	acceptTabs,
	DEFAULT_STOPS_RANGE,
	NO_CHANGES,
	shownTabs,
	type TabChanges,
} from "../state.ts";
import { StopList } from "./stop-list.tsx";
import "./tabs-dialog.css";

/** What the dialog's fields show of a tab stop, whose position is null while its box is empty. */
interface StopFields extends Omit<PressTabStop, "position"> {
	readonly position: number | null;
}

const EMPTY_FIELDS: StopFields = { position: null, alignment: "Left", leader: "None" };

/** The changes with a tab stop set, in place of another one set at its position. */
function withStop(changes: TabChanges, stop: PressTabStop): TabChanges {
	const others = changes.stops.filter((each) => !isStopAt(each, stop.position));
	return { ...changes, stops: [...others, stop] };
}

/** The changes with the tab stop at a position cleared. */
function withoutStop(changes: TabChanges, position: number): TabChanges {
	const stops = changes.stops.filter((each) => !isStopAt(each, position));
	const clear = changes.clear === "all" ? changes.clear : [...changes.clear, position];
	return { ...changes, stops, clear };
}

/** The changes with the tab stop in the fields set, where they hold one. */
function withFields(changes: TabChanges, { position, ...others }: StopFields): TabChanges {
	return position === null ? changes : withStop(changes, { ...others, position });
}

/** The index of the tab stop at a position, or -1 where there is none. */
function indexAt(stops: readonly PressTabStop[], position: number | null): number {
	return position === null ? -1 : stops.findIndex((stop) => isStopAt(stop, position));
}

/** The changes made in the dialog, and what its fields show. */
function createTabsForm() {
	const [changes, setChanges] = createSignal<TabChanges>(NO_CHANGES);
	const [fields, setFields] = createSignal<StopFields>(EMPTY_FIELDS);
	/** Whether the fields hold something that Set has not put in the list. */
	const [isPending, setIsPending] = createSignal(false);
	const stops = () => shownTabs(changes()).stops;
	const show = (stop: StopFields) => {
		setFields(stop);
		setIsPending(false);
	};
	return {
		fields,
		stops,
		show,
		chosen: () => indexAt(stops(), fields().position),
		defaultStops: () => shownTabs(changes()).defaultStops,
		open: (position: number | null) => {
			setChanges(NO_CHANGES);
			show(stops()[indexAt(stops(), position)] ?? EMPTY_FIELDS);
		},
		type: (typed: Partial<StopFields>) => {
			setFields((before) => ({ ...before, ...typed }));
			setIsPending(true);
		},
		typeDefaultStops: (defaultStops: number) =>
			setChanges((before) => ({ ...before, defaultStops })),
		set: () => {
			setChanges((before) => withFields(before, fields()));
			setIsPending(false);
		},
		clear: () => {
			const { position } = fields();
			if (position !== null) setChanges((before) => withoutStop(before, position));
			show(EMPTY_FIELDS);
		},
		clearAll: () => {
			setChanges(({ defaultStops }) => ({ clear: "all", stops: [], defaultStops }));
			show(EMPTY_FIELDS);
		},
		/** What OK sets, which takes the fields along as they are. */
		accepted: () => (isPending() ? withFields(changes(), fields()) : changes()),
	};
}

type TabsForm = ReturnType<typeof createTabsForm>;

/** The position of the tab stop to set or clear, those there are, and the buttons that change them. */
function StopSettings(props: { form: TabsForm }) {
	const { form } = props;
	return (
		<div class="tabs-dialog__part">
			<LengthField
				label={t("tabs.position")}
				unit={lengthUnit().sign}
				value={form.fields().position}
				range={[-MOST_POSITION, MOST_POSITION]}
				scale={lengthUnit().points}
				step={lengthUnit().step}
				onType={(position) => form.type({ position: Number.isNaN(position) ? null : position })}
			/>
			<StopList stops={form.stops()} at={form.chosen()} onChoose={form.show} />
			<div class="tabs-dialog__buttons">
				<button type="button" disabled={form.fields().position === null} onClick={form.set}>
					{t("tabs.set")}
				</button>
				<button type="button" disabled={form.chosen() < 0} onClick={form.clear}>
					{t("tabs.clear")}
				</button>
				<button type="button" disabled={form.stops().length === 0} onClick={form.clearAll}>
					{t("tabs.clear-all")}
				</button>
			</div>
		</div>
	);
}

/** How far apart the default tab stops are, and the kind and the leader of the one to set. */
function KindSettings(props: { form: TabsForm }) {
	const { form } = props;
	return (
		<div class="tabs-dialog__part">
			<LengthField
				label={t("tabs.default-stops")}
				unit={lengthUnit().sign}
				value={form.defaultStops()}
				range={DEFAULT_STOPS_RANGE}
				scale={lengthUnit().points}
				step={lengthUnit().step}
				disabled={formatTarget() !== null}
				onType={form.typeDefaultStops}
			/>
			<RadioChoices
				label={t("tabs.alignment")}
				hasHeading={true}
				choices={TAB_ALIGNMENTS.map((each) => [each, t(`tabs.alignment-${each}`)] as const)}
				chosen={form.fields().alignment}
				onChoose={(alignment) => form.type({ alignment })}
			/>
			<RadioChoices
				label={t("tabs.leader")}
				hasHeading={true}
				choices={TAB_LEADERS.map((each) => [each, t(`tabs.leader-${each}`)] as const)}
				chosen={form.fields().leader}
				sampleOf={(leader) => (
					<span class="tabs-dialog__leader" style={leaderStyle(WRITTEN_LEADERS[leader])} />
				)}
				onChoose={(leader) => form.type({ leader })}
			/>
		</div>
	);
}

/** Asks for the tab stops of the selected paragraphs, and stays open on a problem with one. */
export function TabsDialog(props: { session: HeadlessSession }) {
	const form = createTabsForm();
	return (
		<DefineDialog
			open={openTabs() !== null}
			title={t("tabs.title")}
			onOpen={() => form.open(openTabs()?.position ?? null)}
			onAccept={() => void acceptTabs(props.session, form.accepted())}
			onClose={closeTabsDialog}
		>
			<div class="tabs-dialog">
				<StopSettings form={form} />
				<KindSettings form={form} />
			</div>
		</DefineDialog>
	);
}
