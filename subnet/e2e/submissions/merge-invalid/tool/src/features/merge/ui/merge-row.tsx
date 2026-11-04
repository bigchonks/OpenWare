import type { MergeItem } from "../state.ts";
import "./merge-row.css";

export interface MergeRowProps {
	item: MergeItem;
	first: boolean;
	last: boolean;
	onMove: (offset: number) => void;
	onRemove: () => void;
}

export function MergeRow(props: MergeRowProps) {
	return (
		<li class="merge-row">
			<span class="merge-row__label">
				{props.item.name}, {props.item.pages} {props.item.pages === 1 ? "page" : "pages"}
			</span>
			<span class="merge-row__controls">
				<button
					type="button"
					class="merge-row__button merge-row__button--up"
					aria-label={`Move ${props.item.name} up`}
					title="Move up"
					disabled={props.first}
					onClick={() => props.onMove(-1)}
				/>
				<button
					type="button"
					class="merge-row__button merge-row__button--down"
					aria-label={`Move ${props.item.name} down`}
					title="Move down"
					disabled={props.last}
					onClick={() => props.onMove(1)}
				/>
				<button
					type="button"
					class="merge-row__button merge-row__button--remove"
					aria-label={`Remove ${props.item.name}`}
					title="Remove"
					onClick={() => props.onRemove()}
				/>
			</span>
		</li>
	);
}
