import { type ComponentProps, Show } from "solid-js";
import { AdvancedFind, BoxFormat, FormatDialogs } from "../features/advanced-find/index.ts";
import { FindDialog, ResultsPanel, SearchBox } from "../features/find/index.ts";
import { GoToPanel } from "../features/go-to/index.ts";
import { IndentMarkers } from "../features/indents/index.ts";
import { NavigationPane } from "../features/navigation-pane/index.ts";
import {
	ColumnMarkers,
	HorizontalRuler,
	VerticalRuler,
} from "../features/ruler-gridlines/index.ts";
import { ApplyStylesDialog } from "../features/styles-pane/index.ts";
import { SymbolDialog } from "../features/symbols/index.ts";
import { RulerTabs, TabAlignmentButton } from "../features/tabs/index.ts";
import { PagePicture } from "../features/workspace/index.ts";
import type { PressSessionState } from "../headless.ts";
import { navigationShown } from "../model/navigation.ts";
import { rulerShown, verticalRulerShown } from "../model/rulers.ts";
import { Workspace } from "./workspace.tsx";
import "./document-area.css";

/** The document between its rulers, and those between the Navigation pane and the dialogs that stay open beside it. */
export function DocumentArea(
	props: ComponentProps<typeof Workspace> & { state: PressSessionState },
) {
	return (
		<div class="document-area">
			<Show when={navigationShown()}>
				<NavigationPane
					session={props.session}
					search={<SearchBox session={props.session} />}
					results={() => <ResultsPanel session={props.session} state={props.state} />}
					picture={(page, number) => <PagePicture page={page()} number={number} />}
				/>
			</Show>
			<div class="document-area__document">
				<Show when={rulerShown()}>
					<HorizontalRuler corner={<TabAlignmentButton />}>
						<RulerTabs session={props.session} />
						<ColumnMarkers session={props.session} />
						<IndentMarkers session={props.session} />
					</HorizontalRuler>
				</Show>
				<div class="document-area__pages">
					<Workspace
						session={props.session}
						onHeader={props.onHeader}
						proofing={props.proofing}
						clipboard={props.clipboard}
						menu={props.menu}
						contents={props.contents}
						wrapping={props.wrapping}
					/>
					<Show when={verticalRulerShown()}>
						<VerticalRuler session={props.session} />
					</Show>
				</div>
			</div>
			<FindDialog
				session={props.session}
				state={props.state}
				goTo={(parts) => <GoToPanel session={props.session} {...parts} />}
				advanced={(parts) => <AdvancedFind session={props.session} {...parts} />}
				formatOf={(box) => <BoxFormat box={box} />}
			/>
			<FormatDialogs session={props.session} />
			<SymbolDialog session={props.session} state={props.state} />
			<ApplyStylesDialog session={props.session} state={props.state} />
		</div>
	);
}
