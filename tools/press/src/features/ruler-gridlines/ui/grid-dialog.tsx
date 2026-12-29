import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal, type JSX } from "solid-js";
import {
	type GridMeasure,
	type GridSettings,
	type GridViewSetting,
	gridSettings,
	measureRange,
} from "../../../model/drawing-grid.ts";
import { lengthUnit } from "../../../model/length-unit.ts";
import { DefaultButton } from "../../../shared/ui/default-button.tsx";
import { DefineDialog } from "../../../shared/ui/define-dialog.tsx";
import { LengthField } from "../../../shared/ui/length-field.tsx";
import { TickBox } from "../../../shared/ui/tick-box.tsx";
import { t } from "../../../text.ts";
import { acceptGrid, acceptGridDefault, closeGrid, isSettingGrid } from "../state.ts";
import "./grid-dialog.css";

/** What the parts of the dialog show, and what they hand on. */
interface PartProps {
	readonly settings: GridSettings;
	readonly onChange: (changed: Partial<GridSettings>) => void;
}

/** A part of the dialog under its heading. */
function Part(props: { heading: string; children: JSX.Element }) {
	return (
		<fieldset class="grid-dialog__part">
			<legend>{props.heading}</legend>
			{props.children}
		</fieldset>
	);
}

function Tick(props: PartProps & { name: GridViewSetting | "useMargins"; disabled?: boolean }) {
	return (
		<TickBox
			label={t(`ruler-gridlines.${props.name}`)}
			checked={props.settings[props.name]}
			disabled={props.disabled ?? false}
			onChange={(checked) => props.onChange({ [props.name]: checked })}
		/>
	);
}

/** A number of the grid under its name: a length, or how many lines go to one that shows. */
function Measure(props: PartProps & { name: GridMeasure; isCount?: boolean; disabled?: boolean }) {
	return (
		<LengthField
			label={t(`ruler-gridlines.${props.name}`)}
			unit={props.isCount ? "" : lengthUnit().sign}
			value={props.settings[props.name]}
			range={measureRange(props.name)}
			scale={props.isCount ? 1 : lengthUnit().points}
			step={props.isCount ? 1 : lengthUnit().step}
			disabled={props.disabled ?? false}
			onType={(value) => props.onChange({ [props.name]: value })}
		/>
	);
}

function GuideParts(props: PartProps) {
	const hasNone = () => !props.settings.alignmentGuides;
	return (
		<>
			<Part heading={t("ruler-gridlines.guides")}>
				<Tick {...props} name="alignmentGuides" />
				<div class="grid-dialog__choices">
					<Tick {...props} name="pageGuides" disabled={hasNone()} />
					<Tick {...props} name="marginGuides" disabled={hasNone()} />
					<Tick {...props} name="paragraphGuides" disabled={hasNone()} />
				</div>
			</Part>
			<Part heading={t("ruler-gridlines.snapping")}>
				<Tick {...props} name="snapToObjects" />
			</Part>
		</>
	);
}

function GridParts(props: PartProps) {
	const isHidden = () => !props.settings.displayGridlines;
	return (
		<>
			<Part heading={t("ruler-gridlines.spacing")}>
				<div class="grid-dialog__row">
					<Measure {...props} name="horizontalSpacing" />
					<Measure {...props} name="verticalSpacing" />
				</div>
			</Part>
			<Part heading={t("ruler-gridlines.origin")}>
				<Tick {...props} name="useMargins" />
				<div class="grid-dialog__row">
					<Measure {...props} name="horizontalOrigin" disabled={props.settings.useMargins} />
					<Measure {...props} name="verticalOrigin" disabled={props.settings.useMargins} />
				</div>
			</Part>
			<Part heading={t("ruler-gridlines.shown")}>
				<Tick {...props} name="displayGridlines" />
				<div class="grid-dialog__row">
					<Measure {...props} name="verticalEvery" isCount={true} disabled={isHidden()} />
					<Measure {...props} name="horizontalEvery" isCount={true} disabled={isHidden()} />
				</div>
				<Tick {...props} name="snapToGrid" />
			</Part>
		</>
	);
}

/** Asks how the grid lies on the pages and what objects snap to, and stays open on a problem with it. */
export function GridDialog(props: { session: HeadlessSession }) {
	const [settings, setSettings] = createSignal(gridSettings());
	const change = (changed: Partial<GridSettings>) => setSettings({ ...settings(), ...changed });
	return (
		<DefineDialog
			open={isSettingGrid()}
			title={t("ruler-gridlines.title")}
			isWide={true}
			onOpen={() => {
				setSettings(gridSettings());
			}}
			onAccept={() => void acceptGrid(props.session, settings())}
			onClose={closeGrid}
			others={
				<DefaultButton
					question={t("ruler-gridlines.default-question")}
					onAccept={() => void acceptGridDefault(props.session, settings())}
				/>
			}
		>
			<div class="grid-dialog">
				<GuideParts settings={settings()} onChange={change} />
				<GridParts settings={settings()} onChange={change} />
			</div>
		</DefineDialog>
	);
}
