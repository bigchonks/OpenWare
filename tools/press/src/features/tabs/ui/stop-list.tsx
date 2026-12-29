import type { PressTabStop } from "@openware/tool-sdk/headless";
import { Index } from "solid-js";
import { lengthText } from "../../../model/length-unit.ts";
import { LabelledList } from "../../../shared/ui/labelled-list.tsx";
import { ListOption } from "../../../shared/ui/list-option.tsx";
import { t } from "../../../text.ts";
import "./stop-list.css";

function stopText({ position, alignment, leader }: PressTabStop): string {
	return t("tabs.stop", {
		position: lengthText(position),
		alignment: t(`tabs.alignment-${alignment}`),
		leader: t(`tabs.leader-${leader}`),
	});
}

/** The tab stops of the Tabs dialog, by position, the one its fields show being chosen. */
export function StopList(props: {
	stops: readonly PressTabStop[];
	/** The index of the chosen one, or -1 for none. */
	at: number;
	onChoose: (stop: PressTabStop) => void;
}) {
	let holder: HTMLDivElement | undefined;
	const choose = (index: number) => {
		const stop = props.stops[index];
		if (stop === undefined) return;
		// The box that shows its position takes a new one only once it is left.
		holder?.querySelector<HTMLElement>('[role="listbox"]')?.focus();
		props.onChoose(stop);
	};
	return (
		<div ref={holder}>
			<LabelledList
				label={t("tabs.stops")}
				labelClass="stop-list__label"
				class="stop-list__stops"
				count={props.stops.length}
				at={props.at}
				onMove={choose}
			>
				{(optionId) => (
					<Index each={props.stops}>
						{(stop, index) => (
							<ListOption
								id={optionId(index)}
								class="stop-list__stop"
								isActive={index === props.at}
								onChoose={() => choose(index)}
							>
								{stopText(stop())}
							</ListOption>
						)}
					</Index>
				)}
			</LabelledList>
		</div>
	);
}
