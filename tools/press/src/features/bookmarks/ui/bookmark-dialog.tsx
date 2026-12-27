import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { isReadOnly } from "../../../model/document.ts";
import { findNamed } from "../../../model/find-named.ts";
import { DefineDialog } from "../../../shared/ui/define-dialog.tsx";
import { NameList } from "../../../shared/ui/name-list.tsx";
import { RadioChoices } from "../../../shared/ui/radio-choices.tsx";
import { TickBox } from "../../../shared/ui/tick-box.tsx";
import { t } from "../../../text.ts";
import {
	acceptBookmark,
	closeBookmarks,
	dropBookmark,
	isBookmarking,
	type ListSettings,
	listedNames,
	ORDERS,
	visitBookmark,
} from "../state.ts";
import "./bookmark-dialog.css";

const OPENING: ListSettings = { sortBy: "Name", hidden: false };

/** The name typed in the dialog, and the bookmarks that it lists. */
function createBookmarkForm() {
	const [name, setName] = createSignal("");
	const [settings, setSettings] = createSignal(OPENING);
	const names = () => listedNames(settings());
	/** The name of the bookmark that is meant, hidden ones too, or undefined where there is none. */
	const known = () => {
		const all = listedNames({ sortBy: "Location", hidden: true });
		return findNamed(
			all.map((each) => ({ name: each })),
			name(),
		)?.name;
	};
	return {
		...{ name, setName, settings, names, known },
		chosen: () => names().indexOf(known() ?? ""),
		change: (changed: Partial<ListSettings>) => setSettings({ ...settings(), ...changed }),
		open: () => {
			setName("");
			setSettings(OPENING);
		},
	};
}

type BookmarkForm = ReturnType<typeof createBookmarkForm>;

/** The order of the list, and whether hidden bookmarks are in it. */
function ListOptions(props: { form: BookmarkForm }) {
	const { form } = props;
	return (
		<div class="bookmark-dialog__options">
			<RadioChoices
				label={t("bookmarks.sort-by")}
				hasHeading={true}
				choices={ORDERS.map((each) => [each, t(`bookmarks.sort-by-${each}`)] as const)}
				chosen={form.settings().sortBy}
				onChoose={(sortBy) => form.change({ sortBy })}
			/>
			<TickBox
				label={t("bookmarks.hidden")}
				checked={form.settings().hidden}
				onChange={(hidden) => form.change({ hidden })}
			/>
		</div>
	);
}

/** Names what is selected, and lists the document's bookmarks to delete them or go to them. */
export function BookmarkDialog(props: { session: HeadlessSession }) {
	const form = createBookmarkForm();
	let field: HTMLInputElement | undefined;
	const cannotAdd = () => form.name() === "" || isReadOnly();
	const add = () => {
		if (!cannotAdd()) void acceptBookmark(props.session, form.name());
	};
	const visit = () => {
		const name = form.known();
		if (name !== undefined) void visitBookmark(props.session, name);
	};
	const drop = () => {
		const name = form.known();
		if (name === undefined) return;
		void dropBookmark(props.session, name, () => {
			form.setName("");
			// The button that was pressed is disabled now, and would lose the focus.
			field?.focus();
		});
	};
	const otherButtons = () => (
		<>
			<button type="button" disabled={form.known() === undefined || isReadOnly()} onClick={drop}>
				{t("bookmarks.delete")}
			</button>
			<button type="button" disabled={form.known() === undefined} onClick={visit}>
				{t("bookmarks.go-to")}
			</button>
		</>
	);
	return (
		<DefineDialog
			open={isBookmarking()}
			title={t("bookmarks.title")}
			acceptLabel={t("bookmarks.add")}
			isIncomplete={cannotAdd()}
			others={otherButtons()}
			onOpen={form.open}
			onAccept={add}
			onClose={closeBookmarks}
		>
			<label class="field">
				{t("bookmarks.name")}
				<input
					ref={field}
					type="text"
					autocomplete="off"
					spellcheck={false}
					value={form.name()}
					onInput={(event) => form.setName(event.currentTarget.value)}
				/>
			</label>
			<NameList
				label={t("bookmarks.list")}
				names={form.names()}
				at={form.chosen()}
				onChoose={form.setName}
				onAccept={visit}
			/>
			<ListOptions form={form} />
		</DefineDialog>
	);
}
