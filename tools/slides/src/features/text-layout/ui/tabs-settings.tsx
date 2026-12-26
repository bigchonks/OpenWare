import { createSignal, For } from "solid-js";
import type { Session } from "../../../model/session.ts";
import { acceptOnEnter } from "../../../shared/accept-on-enter.ts";
import { lengthUnit } from "../../../shared/length-unit.ts";
import { DialogProblem } from "../../../shared/ui/dialog-problem.tsx";
import { NumberField } from "../../../shared/ui/number-field.tsx";
import { OkCancel } from "../../../shared/ui/ok-cancel.tsx";
import { RadioGroup } from "../../../shared/ui/radio-group.tsx";
import { t } from "../../../text.ts";
import { changedStops, type StopChange } from "../logic/changed-stops.ts";
import {
	ALIGNMENT_NAMES,
	LEAST_TAB,
	MOST_TAB,
	type NamedStop,
	type StopAlignment,
	tabsDialog,
	tabsShown,
} from "../state.ts";
import "./tabs-settings.css";

/** The names that the alignments show. */
const LABELS = {
	Left: "text-layout.tab-left",
	Centre: "text-layout.tab-centre",
	Right: "text-layout.tab-right",
	Decimal: "text-layout.tab-decimal",
} as const satisfies Record<StopAlignment, string>;

/** A stop as the list names it, such as 7.62 cm, Right. */
function nameOf({ position, alignment }: NamedStop): string {
	const unit = lengthUnit(navigator.language);
	return t("text-layout.tab-stop", {
		position: String(Math.round((position / unit.points) * 100) / 100),
		unit: t(`unit.${unit.name}`),
		alignment: t(LABELS[alignment]),
	});
}

/** The change that clears some stops, or all of them, after another change. */
function thenCleared(
	{ clear, set }: StopChange<NamedStop>,
	cleared: number | "all",
): StopChange<NamedStop> {
	if (clear === "all" || cleared === "all") {
		const kept = cleared === "all" ? [] : changedStops(set, { clear: [cleared], set: [] });
		return { clear: "all", set: kept };
	}
	return {
		clear: [...clear, cleared],
		set: changedStops(set, { clear: [cleared], set: [] }),
	};
}

/** The changes to the tab stops that a person makes in the dialog, which OK applies. The stop in the fields is set by Set, and by OK. */
function stopChanges() {
	const shown = tabsShown();
	const [change, setChange] = createSignal<StopChange<NamedStop>>({ clear: [], set: [] });
	const [position, setPosition] = createSignal<number | null>(null);
	const [alignment, setAlignment] = createSignal<StopAlignment>("Left");
	/** The changes with the stop in the fields set too. */
	const withTyped = (): StopChange<NamedStop> => {
		const at = position();
		if (at === null) return change();
		const { clear, set } = change();
		const added = { position: at, alignment: alignment() };
		return { clear, set: changedStops(set, { clear: [], set: [added] }) };
	};
	const clear = (cleared: number | "all") => {
		setChange((before) => thenCleared(before, cleared));
		setPosition(null);
	};
	return {
		shown,
		position,
		setPosition,
		alignment,
		setAlignment,
		withTyped,
		stops: () => changedStops(shown.stops, change()),
		canSet: () => {
			const at = position();
			return at !== null && at >= 0 && at <= MOST_TAB;
		},
		set: () => void setChange(withTyped()),
		clear,
		/** Puts a stop of the list in the fields. */
		choose(stop: NamedStop | undefined) {
			if (stop === undefined) return;
			setPosition(stop.position);
			setAlignment(stop.alignment);
		},
	};
}

/** The position and alignment of a stop to set. */
function StopFields(props: { changes: ReturnType<typeof stopChanges> }) {
	const { changes } = props;
	return (
		<div class="tabs-settings__side">
			<NumberField
				label={t("text-layout.tab-position")}
				value={changes.position()}
				most={MOST_TAB}
				unit={lengthUnit(navigator.language)}
				onChange={(at) => changes.setPosition(at ?? null)}
			/>
			<RadioGroup
				label={t("text-layout.tab-alignment")}
				value={changes.alignment()}
				choices={ALIGNMENT_NAMES.map((value) => ({ value, label: t(LABELS[value]) }))}
				onChange={changes.setAlignment}
			/>
			<div class="tabs-settings__buttons">
				<button type="button" disabled={!changes.canSet()} onClick={changes.set}>
					{t("text-layout.set")}
				</button>
				<button
					type="button"
					disabled={!changes.canSet()}
					onClick={() => changes.clear(changes.position() ?? 0)}
				>
					{t("text-layout.clear")}
				</button>
				<button
					type="button"
					disabled={changes.stops().length === 0}
					onClick={() => changes.clear("all")}
				>
					{t("text-layout.clear-all")}
				</button>
			</div>
		</div>
	);
}

/** The stops that are set, one of which can be chosen to change or clear it. */
function StopList(props: { changes: ReturnType<typeof stopChanges> }) {
	const { changes } = props;
	const isChosen = ({ position }: NamedStop) => position === changes.position();
	return (
		<label class="field">
			{t("text-layout.tab-stops")}
			<select
				class="tabs-settings__stops"
				size={6}
				onChange={(event) => changes.choose(changes.stops()[event.currentTarget.selectedIndex])}
			>
				<For each={changes.stops()}>
					{(stop) => <option selected={isChosen(stop)}>{nameOf(stop)}</option>}
				</For>
			</select>
		</label>
	);
}

/** The dialog's settings, which start as the paragraphs have them. Only those a person changes are applied. */
export function TabsSettings(props: { session: Session }) {
	const changes = stopChanges();
	const [every, setEvery] = createSignal<number | undefined>();
	const accept = () => {
		const { clear, set } = changes.withTyped();
		const defaultStops = every() ?? changes.shown.defaultStops ?? undefined;
		void tabsDialog.run(props.session, "format.tabs", { stops: set, clear, defaultStops });
	};
	return (
		<div class="tabs-settings" role="none" onKeyDown={acceptOnEnter(accept)}>
			<StopFields changes={changes} />
			<div class="tabs-settings__side">
				<StopList changes={changes} />
				<NumberField
					label={t("text-layout.default-tabs")}
					value={changes.shown.defaultStops}
					least={LEAST_TAB}
					most={MOST_TAB}
					unit={lengthUnit(navigator.language)}
					onChange={(typed) => setEvery(typed ?? Number.NaN)}
				/>
			</div>
			<div class="tabs-settings__foot">
				<DialogProblem text={tabsDialog.problem()} />
				<OkCancel onOk={accept} onCancel={tabsDialog.close} />
			</div>
		</div>
	);
}
