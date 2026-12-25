import { createMemo, Show } from "solid-js";
import type { Arguments } from "../../../model/command.ts";
import { POINTS_PER_CENTIMETRE } from "../../../model/units.ts";
import { t } from "../../../text.ts";
import { withSetting } from "../logic/with-setting.ts";
import {
	LEAST_SCALE,
	MOST_DEGREES,
	MOST_SCALE,
	SIDES,
	type Side,
	type SizeSettings,
	sizeChoices,
	sizeSettings,
} from "../state.ts";
import { NumberBox } from "./number-box.tsx";
import { SideSize } from "./side-size.tsx";
import "./size-tab.css";

const SIDE_ORDER: readonly Side[] = ["height", "width"];

function centimetres(points: number): string {
	return (points / POINTS_PER_CENTIMETRE).toFixed(2);
}

/** What the tab shows once `typed` is set in it: while something typed is no size, all but that as it was before. */
function createShown(typed: () => Arguments) {
	const settings = createMemo<SizeSettings>((before) => {
		try {
			return sizeSettings(typed());
		} catch {
			return before;
		}
	}, sizeSettings({}));
	return createMemo<SizeSettings>(() => ({ ...settings(), ...typed() }));
}

/** A box to tick with its name after it. */
function TickBox(props: {
	label: string;
	checked: boolean;
	disabled?: boolean;
	onChange: (checked: boolean) => void;
}) {
	return (
		<label>
			<input
				type="checkbox"
				checked={props.checked}
				disabled={props.disabled}
				onChange={(event) => props.onChange(event.currentTarget.checked)}
			/>
			{props.label}
		</label>
	);
}

/** The scales, and what they and the sizes are kept in proportion to. */
function ScaleFields(props: {
	settings: SizeSettings;
	isPicture: boolean;
	onChange: (changed: Arguments) => void;
}) {
	const scale = (side: Side) => {
		const { scale: name } = SIDES[side];
		return (
			<div class="size-tab__field">
				<span aria-hidden="true">{t(`object-size.scale-${side}`)}</span>
				<NumberBox
					label={t(`object-size.scale-${side}`)}
					unit={t("object-size.percent")}
					value={props.settings[name]}
					least={LEAST_SCALE}
					most={MOST_SCALE}
					step={1}
					onType={(percent) => props.onChange({ [name]: percent })}
				/>
			</div>
		);
	};
	return (
		<fieldset>
			<legend>{t("object-size.scale")}</legend>
			<div class="size-tab__fields">{SIDE_ORDER.map(scale)}</div>
			<TickBox
				label={t("object-size.lock")}
				checked={props.settings.lockAspectRatio}
				onChange={(lockAspectRatio) => props.onChange({ lockAspectRatio })}
			/>
			<TickBox
				label={t("object-size.to-original")}
				checked={props.isPicture && props.settings.relativeToOriginal}
				disabled={!props.isPicture}
				onChange={(relativeToOriginal) => props.onChange({ relativeToOriginal })}
			/>
		</fieldset>
	);
}

/** The Size tab of the Layout dialog. `typed` holds the settings changed in it, by the names the command takes. */
export function SizeTab(props: { typed: Arguments; onType: (typed: Arguments) => void }) {
	const settings = createShown(() => props.typed);
	const choices = sizeChoices();
	const change = (changed: Arguments) =>
		props.onType(withSetting(props.typed, changed, settings().lockAspectRatio));
	const sideSize = (side: Side) => (
		<SideSize
			side={side}
			length={settings()[side]}
			percent={settings()[SIDES[side].relative]}
			relativeTo={settings()[SIDES[side].relativeTo]}
			canFollowPage={choices.canFollowPage}
			isFirst={side === "height"}
			onChange={change}
		/>
	);
	return (
		<div class="size-tab">
			{SIDE_ORDER.map(sideSize)}
			<fieldset>
				<legend>{t("object-size.rotate")}</legend>
				<div class="size-tab__field">
					<span aria-hidden="true">{t("object-size.rotation")}</span>
					<NumberBox
						label={t("object-size.rotation")}
						unit={t("object-size.degrees")}
						value={settings().rotation}
						least={-MOST_DEGREES}
						most={MOST_DEGREES}
						step={1}
						disabled={!choices.canTurn}
						onType={(rotation) => change({ rotation })}
					/>
				</div>
			</fieldset>
			<ScaleFields
				settings={settings()}
				isPicture={choices.original !== undefined}
				onChange={change}
			/>
			<fieldset>
				<legend>{t("object-size.original")}</legend>
				<div class="size-tab__original">
					<Show when={choices.original} fallback={<p>{t("object-size.no-original")}</p>}>
						{(original) => (
							<p>
								{t("object-size.original-size", {
									height: centimetres(original().height),
									width: centimetres(original().width),
								})}
							</p>
						)}
					</Show>
					<button
						type="button"
						disabled={choices.original === undefined}
						onClick={() => change({ reset: true })}
					>
						{t("object-size.reset")}
					</button>
				</div>
			</fieldset>
		</div>
	);
}
