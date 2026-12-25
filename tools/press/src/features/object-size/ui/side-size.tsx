import { createUniqueId, For } from "solid-js";
import type { Arguments } from "../../../model/command.ts";
import { MOST_POINTS } from "../../../model/size-objects.ts";
import { POINTS_PER_CENTIMETRE } from "../../../model/units.ts";
import { NumberBox } from "../../../shared/ui/number-box.tsx";
import { t } from "../../../text.ts";
import { percentOnPage, type RelativeTo, SIDES, type Side } from "../state.ts";
import "./side-size.css";

/** The most a relative size can be typed as, in per cent. */
const MOST_PERCENT = 1000;

/** How one side of the selected objects is set: by a length of its own, or as a share of something on the page. */
export function SideSize(props: {
	side: Side;
	/** The length in points. */
	length: number;
	/** The share in per cent, or undefined for a side with a length of its own. */
	percent: number | undefined;
	relativeTo: RelativeTo;
	canFollowPage: boolean;
	/** Whether the focus starts in its length. */
	isFirst?: boolean;
	onChange: (changed: Arguments) => void;
}) {
	const name = createUniqueId();
	const isRelative = () => props.percent !== undefined;
	const setLength = (length: number) => props.onChange({ [props.side]: length });
	const follow = (percent: number, relativeTo: RelativeTo) => {
		const { relative, relativeTo: from } = SIDES[props.side];
		props.onChange({ [relative]: percent, [from]: relativeTo });
	};
	const startFollowing = () =>
		follow(percentOnPage(props.side, props.relativeTo, props.length), props.relativeTo);
	return (
		<fieldset class="side-size">
			<legend>{t(`object-size.${props.side}`)}</legend>
			<div class="side-size__choice">
				<label>
					<input
						type="radio"
						name={name}
						checked={!isRelative()}
						onChange={() => setLength(props.length)}
					/>
					{t("object-size.absolute")}
				</label>
				<NumberBox
					label={t(`object-size.absolute-${props.side}`)}
					unit={t("object-size.centimetres")}
					value={props.length / POINTS_PER_CENTIMETRE}
					least={0}
					most={MOST_POINTS / POINTS_PER_CENTIMETRE}
					step={0.1}
					disabled={isRelative()}
					autofocus={props.isFirst}
					onType={(length) => setLength(length * POINTS_PER_CENTIMETRE)}
				/>
			</div>
			<div class="side-size__choice">
				<label>
					<input
						type="radio"
						name={name}
						checked={isRelative()}
						disabled={!props.canFollowPage}
						onChange={startFollowing}
					/>
					{t("object-size.relative")}
				</label>
				<NumberBox
					label={t(`object-size.relative-${props.side}`)}
					unit={t("object-size.percent")}
					value={props.percent}
					least={1}
					most={MOST_PERCENT}
					step={1}
					disabled={!isRelative()}
					onType={(percent) => follow(percent, props.relativeTo)}
				/>
				<span aria-hidden="true">{t("object-size.relative-to")}</span>
				<select
					aria-label={t(`object-size.relative-${props.side}-to`)}
					disabled={!isRelative()}
					onChange={(event) => {
						const chosen = SIDES[props.side].choices[event.currentTarget.selectedIndex];
						if (chosen !== undefined) follow(props.percent ?? 0, chosen);
					}}
				>
					<For each={SIDES[props.side].choices}>
						{(choice) => (
							<option value={choice} selected={choice === props.relativeTo}>
								{t(`object-size.${choice}`)}
							</option>
						)}
					</For>
				</select>
			</div>
		</fieldset>
	);
}
