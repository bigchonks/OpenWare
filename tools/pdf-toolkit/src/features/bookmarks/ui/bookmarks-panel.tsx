import type { HeadlessSession, PdfState } from "@openware/tool-sdk/headless";
import { BookmarkPlus, Trash2 } from "lucide-solid";
import { For, Show } from "solid-js";
import { documentName } from "../../../model/document.ts";
import { IconButton } from "../../../shared/ui/icon-button.tsx";
import { t } from "../../../text.ts";
import {
	cancelRename,
	chosen,
	editing,
	isSecondTap,
	placedBookmarks,
	startRename,
} from "../state.ts";
import "./bookmarks-panel.css";

type Session = HeadlessSession<PdfState>;

/** Keeps the typed name on Enter or cancels on Escape, then gives focus back to the bookmark. */
async function onNameKey(event: KeyboardEvent, session: Session, input: HTMLInputElement) {
	if (event.key !== "Enter" && event.key !== "Escape") return;
	event.preventDefault();
	event.stopPropagation();
	const list = input.closest("[role=listbox]");
	if (event.key === "Enter") await session.run("bookmarks.rename", { title: input.value });
	else cancelRename();
	list?.querySelector<HTMLElement>("[aria-selected=true]")?.focus();
}

function onOptionClick(session: Session, id: number, bookmark: number) {
	if (isSecondTap(id)) startRename(id);
	else void session.run("bookmarks.go-to", { bookmark });
}

function onOptionKey(event: KeyboardEvent, session: Session, id: number, bookmark: number) {
	if (event.key === "F2") startRename(id);
	else if (event.key === "Delete") void session.run("bookmarks.delete");
	else if (event.key === "Enter" || event.key === " ")
		void session.run("bookmarks.go-to", { bookmark });
	else return;
	event.preventDefault();
}

function NameBox(props: { title: string; session: Session }) {
	return (
		<input
			ref={(input) => queueMicrotask(() => input.select())}
			class="bookmarks__name"
			aria-label={t("bookmarks.name")}
			value={props.title}
			onKeyDown={(event) => void onNameKey(event, props.session, event.currentTarget)}
			onBlur={cancelRename}
		/>
	);
}

/** The document's bookmarks, in the side panel. Every change runs through `session`. */
export function BookmarksPanel(props: { session: Session }) {
	return (
		<section class="bookmarks" aria-labelledby="bookmarks-heading">
			<h2 id="bookmarks-heading">{t("bookmarks.heading")}</h2>
			<Show when={documentName() !== null} fallback={<p>{t("panel.no-document")}</p>}>
				<div class="bookmarks__actions">
					<IconButton label={t("bookmarks.add")} session={props.session} command="bookmarks.add">
						<BookmarkPlus aria-hidden="true" />
					</IconButton>
					<IconButton
						label={t("bookmarks.delete")}
						shortcut={t("key.delete")}
						session={props.session}
						command="bookmarks.delete"
					>
						<Trash2 aria-hidden="true" />
					</IconButton>
				</div>
				<div class="bookmarks__list" role="listbox" aria-label={t("bookmarks.heading")}>
					<For each={placedBookmarks()}>
						{(bookmark, index) => (
							<Show
								when={editing() !== bookmark.id}
								fallback={<NameBox title={bookmark.title} session={props.session} />}
							>
								<div
									class="bookmarks__item"
									role="option"
									tabIndex={0}
									aria-selected={chosen() === bookmark.id}
									onClick={() => onOptionClick(props.session, bookmark.id, index() + 1)}
									onDblClick={() => startRename(bookmark.id)}
									onKeyDown={(event) => onOptionKey(event, props.session, bookmark.id, index() + 1)}
								>
									{t("bookmarks.item", { title: bookmark.title, page: bookmark.page })}
								</div>
							</Show>
						)}
					</For>
				</div>
			</Show>
		</section>
	);
}
