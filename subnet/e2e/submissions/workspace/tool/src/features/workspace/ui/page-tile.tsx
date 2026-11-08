import type { DocumentPage } from "../../../model/document.ts";
import { tileRatio } from "../logic/tile-ratio.ts";
import "./page-tile.css";

interface TileProps {
	page: DocumentPage;
	selected: boolean;
	focusable: boolean;
	onPick: (event: MouseEvent) => void;
	onToggle: () => void;
	onFocus: () => void;
}

/** One page in the Pages list: its shape, its position in the document, drawn by the stylesheet,
 * and its file. Space or Enter adds it to the selection or takes it out. */
export function PageTile(props: TileProps) {
	const shape = () => tileRatio(props.page);
	const onKeyDown = (event: KeyboardEvent) => {
		if (event.key !== " " && event.key !== "Enter") return;
		event.preventDefault();
		props.onToggle();
	};
	return (
		<div
			role="option"
			class="page-tile"
			data-key={props.page.key}
			aria-label={props.page.label}
			aria-selected={props.selected}
			tabIndex={props.focusable ? 0 : -1}
			onClick={(event) => props.onPick(event)}
			onKeyDown={onKeyDown}
			onFocus={() => props.onFocus()}
		>
			<span class="page-tile__frame">
				<span
					class="page-tile__sheet"
					classList={{ "page-tile__sheet--wide": shape().wide }}
					style={{ "aspect-ratio": shape().ratio }}
				/>
			</span>
			<span class="page-tile__name">{props.page.label}</span>
		</div>
	);
}
