import {
	Baseline,
	Image,
	PaintBucket,
	Scaling,
	Sparkles,
	SquareText,
	WandSparkles,
} from "lucide-solid";
import { createMemo, For, type JSX, Match, Show, Switch } from "solid-js";
import { AltTextFields } from "../features/alt-text/index.ts";
import { CropSection } from "../features/crop/index.ts";
import { FillSection, fillShown } from "../features/fill/index.ts";
import { shapeFill } from "../features/fill-effects/index.ts";
import { PositionSection, SizeSection } from "../features/format-pane/index.ts";
import { OutlineSection } from "../features/outline/index.ts";
import { TextBoxSection } from "../features/paragraph/index.ts";
import { AdjustmentSection } from "../features/picture-adjust/index.ts";
import { EffectSection } from "../features/shape-effects/index.ts";
import { TextLayoutFields } from "../features/text-layout/index.ts";
import type { EffectName } from "../model/effect-galleries.ts";
import { isPictureSelection } from "../model/object-selection.ts";
import type { Session } from "../model/session.ts";
import {
	choosePage,
	PANE_PAGES,
	type PanePage,
	type PaneTab,
	PICTURE_PAGE,
	tabOfPage,
	taskPane,
} from "../model/task-pane.ts";
import { shownPage, taskPaneName } from "../model/task-pane-name.ts";
import { type FillEffectMenu, FillEffectSettings } from "../shared/ui/fill-effect-settings.tsx";
import { PaneSection } from "../shared/ui/pane-section.tsx";
import { TabList } from "../shared/ui/tab-list.tsx";
import { t } from "../text.ts";
import { MenuButton } from "./menu-button.tsx";
import type { MenuEntry } from "./menu-list.tsx";
import { TaskPane } from "./task-pane.tsx";
import "./format-shape-pane.css";

/** The ids of what the two rows of tabs show, which those of the tabs start with. */
const TAB_PANEL = "format-shape-tab";
const PAGE_PANEL = "format-shape-page";

const PAGE_ICONS: Readonly<Record<PanePage, typeof Baseline>> = {
	"fill-line": PaintBucket,
	effects: Sparkles,
	"size-properties": Scaling,
	picture: Image,
	"text-fill-outline": Baseline,
	"text-effects": WandSparkles,
	"text-box": SquareText,
};

/** The sections of an object's effects. */
const EFFECTS = ["shadow", "reflection", "glow", "soft-edges"] as const;

/** The sections of effects that Slides does not have what they set of yet: an object's, and its text's. */
const DEPTH_EFFECTS = ["3-d-format", "3-d-rotation"] as const;
const TEXT_EFFECTS = ["shadow", "reflection", "glow", ...DEPTH_EFFECTS] as const;

/** What the buttons of the settings of gradients, textures and patterns offer, in this pane and the Format Background pane. */
export interface FillEffectMenus extends Readonly<Record<FillEffectMenu, readonly MenuEntry[]>> {
	/** Asks for a picture to fill with. */
	insertPicture(): void;
}

/** What the buttons of the pane that open menus offer. */
export interface PaneMenus {
	/** The Colour of a solid fill, and of a solid line. */
	readonly fillColours: readonly MenuEntry[];
	readonly lineColours: readonly MenuEntry[];
	/** What sets a gradient, a texture or a pattern. */
	readonly fillEffects: FillEffectMenus;
	/** The Presets of an effect, and its Colour. */
	readonly effectPresets: (name: EffectName) => readonly MenuEntry[];
	readonly effectColours: (name: EffectName) => readonly MenuEntry[];
	/** The Presets of a picture's settings, and its Recolour. */
	readonly pictures: Readonly<
		Record<"corrections" | "colour" | "recolour" | "transparency", () => readonly MenuEntry[]>
	>;
}

interface PaneProps {
	readonly session: Session;
	readonly menus: PaneMenus;
	readonly isDisabled: (command: string) => boolean;
}

/** Sections whose features Slides does not have yet, so they never open. */
function LaterSections(props: { names: readonly (typeof TEXT_EFFECTS)[number][] }) {
	return (
		<For each={props.names}>
			{(name) => <PaneSection name={name} title={t(`format-shape.${name}`)} disabled />}
		</For>
	);
}

/** How the text of the selected objects is laid out in them. Both Size & Properties and Text Box hold it. */
function TextBox(props: PaneProps) {
	return (
		<TextBoxSection session={props.session} disabled={props.isDisabled("text.align-text")}>
			<TextLayoutFields session={props.session} isDisabled={props.isDisabled} />
		</TextBoxSection>
	);
}

/** The sections of the effects that the selected objects are drawn with. */
function EffectSections(props: PaneProps) {
	const isDisabled = () => props.isDisabled("shape.shadow");
	const menu = (label: string, entries: readonly MenuEntry[]) => (
		<MenuButton label={label} hasArrow disabled={isDisabled()} entries={entries} />
	);
	return (
		<For each={EFFECTS}>
			{(name) => (
				<EffectSection
					session={props.session}
					name={name}
					disabled={isDisabled()}
					presets={menu(t("shape-effects.presets"), props.menus.effectPresets(name))}
					colourMenu={menu(t("fill.colour"), props.menus.effectColours(name))}
				/>
			)}
		</For>
	);
}

/** The kinds of the selected shapes' fill, with the settings of the one they have. */
function Fill(props: PaneProps) {
	return (
		<FillSection
			session={props.session}
			colourMenu={
				<MenuButton label={t("fill.colour")} hasArrow entries={props.menus.fillColours} />
			}
		>
			<FillEffectSettings
				session={props.session}
				editor={shapeFill}
				kind={fillShown().kind}
				menu={(name, label) => (
					<MenuButton label={label} hasArrow entries={props.menus.fillEffects[name]} />
				)}
				onInsert={() => props.menus.fillEffects.insertPicture()}
			/>
		</FillSection>
	);
}

/** The sections of the page for pictures alone: how the image is adjusted, and how it is cropped. */
function PictureSections(props: PaneProps) {
	const presets = (name: "corrections" | "colour" | "transparency") => (
		<MenuButton
			label={t("shape-effects.presets")}
			hasArrow
			entries={props.menus.pictures[name]()}
		/>
	);
	return (
		<>
			<AdjustmentSection
				session={props.session}
				name="picture-corrections"
				presets={presets("corrections")}
			/>
			<AdjustmentSection session={props.session} name="picture-colour" presets={presets("colour")}>
				<MenuButton
					label={t("picture.recolour")}
					hasArrow
					entries={props.menus.pictures.recolour()}
				/>
			</AdjustmentSection>
			<AdjustmentSection
				session={props.session}
				name="picture-transparency"
				presets={presets("transparency")}
			/>
			<CropSection session={props.session} />
		</>
	);
}

/** The sections of the page that shows. */
function PageSections(props: PaneProps) {
	const isUnplaced = () => props.isDisabled("object.size");
	return (
		<Switch>
			<Match when={shownPage() === "fill-line"}>
				<Fill {...props} />
				<OutlineSection
					session={props.session}
					colourMenu={
						<MenuButton label={t("fill.colour")} hasArrow entries={props.menus.lineColours} />
					}
				/>
			</Match>
			<Match when={shownPage() === "effects"}>
				<EffectSections {...props} />
				<LaterSections names={DEPTH_EFFECTS} />
			</Match>
			<Match when={shownPage() === "size-properties"}>
				<SizeSection session={props.session} disabled={isUnplaced()} />
				<PositionSection session={props.session} disabled={isUnplaced()} />
				<TextBox {...props} />
				<PaneSection name="alt-text" title={t("format-shape.alt-text")}>
					<AltTextFields session={props.session} />
				</PaneSection>
			</Match>
			<Match when={shownPage() === PICTURE_PAGE}>
				<PictureSections {...props} />
			</Match>
			<Match when={shownPage() === "text-fill-outline"}>
				<PaneSection name="fill" title={t("format-shape.text-fill")} disabled />
				<PaneSection name="line" title={t("format-shape.text-outline")} disabled />
			</Match>
			<Match when={shownPage() === "text-effects"}>
				<LaterSections names={TEXT_EFFECTS} />
			</Match>
			<Match when={shownPage() === "text-box"}>
				<TextBox {...props} />
			</Match>
		</Switch>
	);
}

/** The icon tabs of a tab's pages, and the sections of the one that shows. */
function Pages(props: PaneProps) {
	const tab = createMemo(() => tabOfPage(shownPage()));
	// Made anew for another tab alone, so that a page's tab keeps the focus once it is chosen.
	const tabs = createMemo(() => {
		const own: readonly PanePage[] = isPictureSelection() ? [PICTURE_PAGE] : [];
		const pages: readonly PanePage[] = [...PANE_PAGES[tab()], ...own];
		return pages.map((id) => ({ id, label: t(`format-shape.${id}`), icon: PAGE_ICONS[id] }));
	});
	return (
		<>
			<TabList
				label={t("format-shape.pages")}
				tabs={tabs()}
				selected={shownPage()}
				panel={PAGE_PANEL}
				onSelect={choosePage}
			/>
			<div
				id={PAGE_PANEL}
				class="format-shape-pane__panel"
				role="tabpanel"
				aria-labelledby={`${PAGE_PANEL}-${shownPage()}`}
			>
				<PageSections {...props} />
			</div>
		</>
	);
}

/** Shape Options beside Text Options, with the pages of the one chosen. */
function OptionTabs(props: { children: JSX.Element }) {
	const tab = () => tabOfPage(shownPage());
	const tabs = (Object.keys(PANE_PAGES) as PaneTab[]).map((id) => ({
		id,
		label: t(`format-shape.${id}`),
	}));
	return (
		<>
			<TabList
				label={t("format-shape.title")}
				tabs={tabs}
				selected={tab()}
				panel={TAB_PANEL}
				onSelect={(id) => choosePage(PANE_PAGES[id][0])}
			/>
			<div
				id={TAB_PANEL}
				class="format-shape-pane__panel"
				role="tabpanel"
				aria-labelledby={`${TAB_PANEL}-${tab()}`}
			>
				{props.children}
			</div>
		</>
	);
}

/**
 * The Format Shape pane, while it is open: how the selected objects look and where they lie. Pictures
 * have no text, so for them it shows the pages of Shape Options and one of their own.
 */
export function FormatShapePane(props: PaneProps) {
	return (
		<Show when={taskPane() === "format-shape"}>
			<TaskPane title={taskPaneName() ?? ""}>
				<Show
					when={isPictureSelection()}
					fallback={
						<OptionTabs>
							<Pages {...props} />
						</OptionTabs>
					}
				>
					<Pages {...props} />
				</Show>
			</TaskPane>
		</Show>
	);
}
