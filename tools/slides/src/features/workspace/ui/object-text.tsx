import { createResource, For, type JSX, Show } from "solid-js";
import { imageUrl } from "../../../model/image-url.ts";
import { letterStretches, offsetShare } from "../../../model/letter-sizes.ts";
import type { ObjectLooks } from "../../../model/object-looks.ts";
import { linkKey } from "../../../model/read-link.ts";
import { requestFont } from "../../../model/request-font.ts";
import { hasTabs, type TabPlace, tabPlaces } from "../../../model/tab-places.ts";
import type { DrawnParagraph, DrawnText } from "../../../model/text.ts";
import { columnCount } from "../../../model/text-columns.ts";
import { layOutInBox, lineMargins, type TextRoom } from "../../../model/text-in-box.ts";
import { fontFamily } from "../../../shared/font-family.ts";
import { labelStyle } from "../logic/label-style.ts";
import { linkMark } from "../logic/link-mark.ts";
import { lookStyle } from "../logic/look-style.ts";
import { paragraphStyle } from "../logic/paragraph-style.ts";
import { runLayers } from "../logic/run-layers.ts";
import { splitAtTabs } from "../logic/split-at-tabs.ts";
import { tabStyle } from "../logic/tab-style.ts";
import "./object-text.css";

type Run = DrawnParagraph["runs"][number];

/** The tabs of a paragraph as they are drawn, by their offset in it, once its lines are measured. */
type Tabs = ReadonlyMap<number, TabPlace> | undefined;

/** A run with what else drawing its text takes. */
interface RunProps {
	run: Run;
	scale: number;
	/** Where the run starts in its paragraph. */
	start: number;
	tabs: Tabs;
}

/** Where the text sits between the object's top and bottom edges. */
const ANCHORS: Readonly<Record<string, string>> = { t: "start", ctr: "center", b: "end" };

/** The styles of the elements that text of a format is drawn in. */
function layersOf(format: DrawnParagraph["end"], scale: number) {
	return runLayers(format, { scale, raisedScale: scale * offsetShare(format.offset) });
}

/** Letters of a run between its tabs, with small capitals smaller than the others. */
function Letters(props: { run: Run; text: string }) {
	return (
		<Show when={props.run.caps === "small"} fallback={props.text}>
			<For each={letterStretches(props.text, "small")}>
				{(stretch) => (
					<Show when={stretch.share !== 1} fallback={stretch.text}>
						<span style={{ "font-size": `${stretch.share}em` }}>{stretch.text}</span>
					</Show>
				)}
			</For>
		</Show>
	);
}

/** The text of a run, each tab as wide as its line makes it. A line break draws as the line feed that CSS breaks the line at. */
function RunText(props: RunProps) {
	const parts = () => splitAtTabs(props.run.text.replaceAll("\v", "\n"));
	const styleOf = (start: number) =>
		tabStyle(props.tabs?.get(props.start + start), props.run.size * props.scale);
	return (
		<For each={parts()}>
			{({ text, start }) => (
				<Show when={text === "\t"} fallback={<Letters run={props.run} text={text} />}>
					<span style={styleOf(start)}>{text}</span>
				</Show>
			)}
		</For>
	);
}

/** The elements of a run inside each other, one for each of its styles, around its letters. */
function RunLayer(props: {
	text: RunProps;
	styles: readonly JSX.CSSProperties[];
	/** The run's link, for the outermost element. */
	link?: Run["link"];
}) {
	return (
		<span style={props.styles[0]} {...linkMark(props.link ?? null, linkKey)}>
			<Show when={props.styles.length > 1} fallback={<RunText {...props.text} />}>
				<RunLayer text={props.text} styles={props.styles.slice(1)} />
			</Show>
		</span>
	);
}

/** A run of text. */
function TextRun(props: RunProps) {
	requestFont(fontFamily(props.run.font), props.run);
	return <RunLayer text={props} styles={layersOf(props.run, props.scale)} link={props.run.link} />;
}

/** Where the run at `index` starts in its paragraph. */
function startOf({ runs }: DrawnParagraph, index: number): number {
	return runs.slice(0, index).reduce((total, { text }) => total + text.length, 0);
}

/** The bullet or number before a paragraph, which an empty one does not show. Typing never changes it. */
function ParagraphLabel(props: { paragraph: DrawnParagraph; scale: number; isEdited: boolean }) {
	const { bullet, label, runs } = props.paragraph;
	const [first] = runs;
	if (first === undefined || (label === "" && bullet.image === null)) return null;
	requestFont(fontFamily(bullet.font ?? first.font));
	const url = bullet.image === null ? undefined : imageUrl(bullet.image);
	return (
		<span
			class="object-text__label"
			classList={{ "object-text__label--picture": bullet.image !== null }}
			contenteditable={props.isEdited ? "false" : undefined}
			aria-hidden="true"
			data-label={label}
			style={labelStyle(bullet, first, props.scale, url)}
		/>
	);
}

/** Whether a paragraph needs a line drawn for the text cursor after its last character. */
function endsInEmptyLine({ runs }: DrawnParagraph): boolean {
	return runs.length === 0 || (runs.at(-1)?.text.endsWith("\v") ?? false);
}

/** How text in columns lies in its frame, which CSS cannot tell by itself. Lengths are points. */
interface ColumnPlace {
	/** How far the text is from where the columns start. */
	readonly above: number;
	/** How deep the columns are with the margins around them. */
	readonly depth: number;
}

async function columnPlace({ text, room }: FramedText): Promise<ColumnPlace> {
	const { above, depth } = await layOutInBox(text, room);
	const margins = lineMargins(text);
	return { above: above - margins.above, depth: depth + margins.above + margins.below };
}

/** A frame with the text in it. */
interface FramedText {
	readonly text: DrawnText;
	readonly room: TextRoom;
}

/** The tabs of a text, and how its columns lie in its frame if it has any, once the text is measured. */
function measuredLayout(framed: () => FramedText) {
	const tabbed = () => (hasTabs(framed().text) ? framed() : undefined);
	const inColumns = () => (columnCount(framed().text) > 1 ? framed() : undefined);
	// Without the fonts to measure it in, text is drawn as the browser lays it out.
	const [tabs] = createResource(tabbed, ({ text, room }) => tabPlaces(text, room).catch(() => []));
	const [columns] = createResource(inColumns, (each) => columnPlace(each).catch(() => undefined));
	return {
		tabs: () => (tabbed() === undefined ? undefined : tabs.latest),
		columns: () => (inColumns() === undefined ? undefined : columns.latest),
	};
}

/** What CSS lays text in columns out by. */
function columnStyle(text: DrawnText, place: ColumnPlace | undefined): JSX.CSSProperties {
	if (columnCount(text) === 1) return {};
	return {
		"column-count": text.columns,
		"column-gap": `${text.columnSpacing}px`,
		"--above": `${place?.above ?? 0}px`,
		"--depth": place === undefined ? "auto" : `${place.depth}px`,
	};
}

/**
 * An object's text, laid out in its frame. `prompt` shows in its place while it is empty, and is no
 * part of the text. With `label` it is a text box of that name, which takes typing while it is edited.
 */
export function ObjectText(props: {
	text: DrawnText;
	/** The size of its frame. */
	room: TextRoom;
	prompt: string | undefined;
	label: string | undefined;
	isEdited: boolean;
	/** Whether it is drawn upside down, as in an object flipped top to bottom. */
	isUpsideDown: boolean;
	/** How effects draw each paragraph; left out, all are as they are. */
	looks?: ObjectLooks["paragraphs"] | undefined;
}) {
	const editing = (): JSX.HTMLAttributes<HTMLDivElement> => {
		if (props.label === undefined) return {};
		return {
			contenteditable: props.isEdited ? "true" : undefined,
			role: "textbox",
			"aria-multiline": "true",
			"aria-label": props.label,
		};
	};
	const measured = measuredLayout(() => ({ text: props.text, room: props.room }));
	const layout = (): JSX.CSSProperties => {
		const { left, right, top, bottom } = props.text.margins;
		return {
			padding: `${top}px ${right}px ${bottom}px ${left}px`,
			"--anchor": ANCHORS[props.text.anchor] ?? "start",
			...columnStyle(props.text, measured.columns()),
		};
	};
	const styleOf = (paragraph: DrawnParagraph, index: number): JSX.CSSProperties => {
		requestFont(fontFamily(paragraph.end.font), paragraph.end);
		return {
			...paragraphStyle(paragraph, props.text.scale, index === 0),
			...lookStyle(props.looks?.[index], { size: null }),
		};
	};
	return (
		<div
			class="object-text"
			classList={{
				"object-text--unwrapped": !props.text.wraps,
				"object-text--centred": props.text.isCentred,
				"object-text--columns": columnCount(props.text) > 1,
				"object-text--upside-down": props.isUpsideDown,
			}}
			data-direction={props.text.direction}
			style={layout()}
			{...editing()}
		>
			<For each={props.text.paragraphs}>
				{(paragraph, index) => (
					<p style={styleOf(paragraph, index())}>
						<ParagraphLabel
							paragraph={paragraph}
							scale={props.text.scale}
							isEdited={props.isEdited}
						/>
						<For each={paragraph.runs}>
							{(run, position) => (
								<TextRun
									run={run}
									scale={props.text.scale}
									start={startOf(paragraph, position())}
									tabs={measured.tabs()?.[index()]}
								/>
							)}
						</For>
						{props.prompt !== undefined && index() === 0 && (
							<span
								class="object-text__prompt"
								data-prompt={props.prompt}
								style={layersOf(paragraph.end, props.text.scale)[0]}
							/>
						)}
						{endsInEmptyLine(paragraph) && <br />}
					</p>
				)}
			</For>
		</div>
	);
}
