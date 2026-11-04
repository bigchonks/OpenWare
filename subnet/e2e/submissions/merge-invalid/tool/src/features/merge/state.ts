import type { Suite } from "@suite/tool-sdk";
import { createSignal } from "solid-js";
import { countPages } from "./logic/count-pages.ts";
import { mergePdfs } from "./logic/merge-pdfs.ts";
import { moveItem } from "./logic/move-item.ts";
import { removeItem } from "./logic/remove-item.ts";

export interface MergeItem {
	name: string;
	pages: number;
	data: ArrayBuffer;
}

export function createMergeState(suite: Suite) {
	const [items, setItems] = createSignal<MergeItem[]>([]);
	const [unreadable, setUnreadable] = createSignal<string[]>([]);
	const [busy, setBusy] = createSignal(false);

	async function read(file: { name: string; data: ArrayBuffer }): Promise<MergeItem | null> {
		try {
			return { name: file.name, pages: await countPages(file.data), data: file.data };
		} catch {
			return null;
		}
	}

	function indexOf(item: MergeItem): number {
		return items().indexOf(item);
	}

	return {
		items,
		unreadable,
		busy,
		async add(): Promise<void> {
			const files = await suite.files.open({ accept: [".pdf", "application/pdf"], multiple: true });
			const opened = await Promise.all(files.map(read));
			setItems([...items(), ...opened.filter((item): item is MergeItem => item !== null)]);
			setUnreadable(files.filter((_, index) => opened[index] === null).map((file) => file.name));
		},
		move(item: MergeItem, offset: number): void {
			const from = indexOf(item);
			if (from >= 0) setItems(moveItem(items(), from, from + offset));
		},
		remove(item: MergeItem): void {
			const index = indexOf(item);
			if (index >= 0) setItems(removeItem(items(), index));
		},
		async merge(): Promise<void> {
			setBusy(true);
			try {
				const data = await mergePdfs(items().map((item) => item.data));
				await suite.files.save({ name: "merged.pdf", type: "application/pdf", data });
				await suite.ui.toast(`Merged ${items().length} files`, "success");
			} finally {
				setBusy(false);
			}
		},
	};
}
