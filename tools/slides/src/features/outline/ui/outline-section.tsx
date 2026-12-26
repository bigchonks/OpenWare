import { type JSX, Show } from "solid-js";
import { LINE_CHOICES, type LineSettings, WIDEST_LINE } from "../../../model/line-settings.ts";
import { outlinedObjects } from "../../../model/object-selection.ts";
import { runCommand, type Session } from "../../../model/session.ts";
import { askedSection } from "../../../model/task-pane.ts";
import { ChoiceField } from "../../../shared/ui/choice-field.tsx";
import { KindSection } from "../../../shared/ui/kind-section.tsx";
import { NumberField } from "../../../shared/ui/number-field.tsx";
import { SolidSettings } from "../../../shared/ui/solid-settings.tsx";
import { t } from "../../../text.ts";
import { choicesOf, FIRST_COLOUR, outlineShown } from "../state.ts";

/** The kinds of line, in the order the section lists them. One without a command is not part of Slides yet, and only shows that an object has it. */
const KINDS = [
	{ kind: "none", label: "outline.none", command: "shape.no-outline" },
	{ kind: "solid", label: "outline.solid", command: "shape.outline" },
	{ kind: "gradient", label: "outline.gradient" },
] as const;

const POINTS = { name: "pt", points: 1, step: 0.25 } as const;

type ArrowSize = `${LineSettings["endWidth"]}-${LineSettings["endLength"]}`;

/** Every size of an arrow, by its width and then its length. */
function arrowSizes(): { value: ArrowSize; label: string }[] {
	const sizes = Object.keys(LINE_CHOICES.endWidth) as LineSettings["endWidth"][];
	return sizes
		.flatMap((width) => sizes.map((length) => `${width}-${length}` as const))
		.map((value) => ({ value, label: t(`outline.size-${value}`) }));
}

/** A setting that is one of several named choices. */
function LineChoiceField(props: {
	session: Session;
	label: string;
	name: Parameters<typeof choicesOf>[0];
	disabled?: boolean;
}) {
	return (
		<ChoiceField
			label={props.label}
			value={outlineShown().settings[props.name] ?? ""}
			choices={choicesOf(props.name)}
			disabled={props.disabled ?? false}
			onChange={(value) => runCommand(props.session, "shape.line", { [props.name]: value })}
		/>
	);
}

/** The type and size of the arrow at one end. */
function ArrowFields(props: { session: Session; end: "begin" | "end" }) {
	const settings = () => outlineShown().settings;
	const hasArrow = () => outlineShown().takesArrows && settings()[`${props.end}Type`] !== "none";
	const size = () => {
		const [width, length] = [settings()[`${props.end}Width`], settings()[`${props.end}Length`]];
		return width === undefined || length === undefined ? "" : (`${width}-${length}` as const);
	};
	const resize = (value: ArrowSize) => {
		const [width, length] = value.split("-");
		runCommand(props.session, "shape.line", {
			[`${props.end}Width`]: width,
			[`${props.end}Length`]: length,
		});
	};
	return (
		<>
			<LineChoiceField
				session={props.session}
				label={t(`outline.${props.end}-type`)}
				name={`${props.end}Type`}
				disabled={!outlineShown().takesArrows}
			/>
			<ChoiceField
				label={t(`outline.${props.end}-size`)}
				value={size()}
				choices={arrowSizes()}
				disabled={!hasArrow()}
				onChange={resize}
			/>
		</>
	);
}

/** How a line that is drawn looks, whatever its colour. */
function LineFields(props: { session: Session }) {
	const setWidth = (width: number | undefined) => {
		if (width !== undefined) runCommand(props.session, "shape.line", { width });
	};
	return (
		<>
			<NumberField
				label={t("outline.width")}
				value={outlineShown().settings.width ?? null}
				most={WIDEST_LINE}
				unit={POINTS}
				onCommit={setWidth}
			/>
			<LineChoiceField session={props.session} label={t("outline.sketched-style")} name="sketch" />
			<LineChoiceField session={props.session} label={t("outline.compound")} name="compound" />
			<LineChoiceField session={props.session} label={t("outline.dash")} name="dash" />
			<LineChoiceField session={props.session} label={t("outline.cap")} name="cap" />
			<LineChoiceField session={props.session} label={t("outline.join")} name="join" />
			<ArrowFields session={props.session} end="begin" />
			<ArrowFields session={props.session} end="end" />
		</>
	);
}

/** The Format Shape pane's Line section: the kind of the selected objects' outline, and how it is drawn. `colourMenu` is the button that opens the colours. */
export function OutlineSection(props: { session: Session; colourMenu: JSX.Element }) {
	const choose = (command: string) =>
		runCommand(props.session, command, command === "shape.outline" ? { colour: FIRST_COLOUR } : {});
	const isDrawn = () => ["solid", "gradient"].includes(outlineShown().kind ?? "none");
	return (
		<KindSection
			name="line"
			title={t("outline.title")}
			kinds={KINDS}
			shown={outlineShown().kind}
			disabled={outlinedObjects().length === 0}
			isAskedFor={askedSection() === "line"}
			onChoose={choose}
		>
			<Show when={outlineShown().kind === "solid"}>
				<SolidSettings
					colour={outlineShown().colour}
					colourMenu={props.colourMenu}
					onTransparency={(transparency) =>
						runCommand(props.session, "shape.outline", { transparency })
					}
				/>
			</Show>
			<Show when={isDrawn()}>
				<LineFields session={props.session} />
			</Show>
		</KindSection>
	);
}
