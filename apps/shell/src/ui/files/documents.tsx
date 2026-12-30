import { createMemo, createSignal, For, Show } from "solid-js";
import { formatBytes, formatEdited } from "../../format.ts";
import { releases, type ShellTool } from "../../releases.ts";
import { modalState } from "../../services/modal.ts";
import { sessionHref, sessions } from "../../services/sessions.ts";
import { openShare } from "../../services/sharing.ts";
import { SHELL } from "../../services/source.ts";
import { AppTile } from "../app-tile.tsx";
import { ShareIcon, TrashIcon } from "../icons.tsx";
import { Link } from "../link.tsx";
import { attempt, focusAfterDelete } from "./file-parts.tsx";

const PANEL = "documents-list";
/** How many show before the person asks for all of them. */
const FEW = 5;

/** Work in an app: kept in the account, or for as long as this tab is open. */
export interface Document {
	id: string;
	name: string;
	tool: ShellTool;
	saved: boolean;
	modifiedAt: number;
	size: number | undefined;
	/** Whether anyone else can open it. */
	shared: boolean;
}

/** Every document, those open and not saved first, then the last changed. */
export function documents(): Document[] {
	const saved = sessions.saved();
	const unsaved = sessions
		.open()
		.filter(({ id, viewed }) => viewed === undefined && !saved.some((other) => other.id === id));
	return [
		...unsaved.map((session) => ({
			id: session.id,
			name: session.title(),
			tool: session.tool,
			saved: false,
			modifiedAt: Number.POSITIVE_INFINITY,
			size: undefined,
			shared: false,
		})),
		...saved
			.flatMap((session) => {
				const tool = releases.find(session.tool);
				if (tool === undefined) return [];
				const { id, title: name, modifiedAt, size, shared = false } = session;
				return [{ id, name, tool, saved: true, modifiedAt, size, shared }];
			})
			.sort((a, b) => b.modifiedAt - a.modifiedAt),
	];
}

function changed(document: Document): string {
	if (!document.saved) return "Open, not saved";
	const edited = formatEdited(document.modifiedAt);
	return document.shared ? `${edited} · Shared` : edited;
}

function Row(props: { document: Document; onDelete: () => void }) {
	const { id, name, tool, saved, size } = props.document;
	return (
		<tr>
			<td>
				<Link href={sessionHref({ id, tool })} class="file-name file-name--link">
					<AppTile name={tool.name} project={tool.project} size="small" />
					<span class="file-name__text">
						<span class="file-name__label">{name}</span>
						<span class="file-name__meta">{`${tool.name} · ${changed(props.document)}`}</span>
					</span>
				</Link>
			</td>
			<td class="file-table__detail file-table__date">{tool.name}</td>
			<td class="file-table__detail file-table__date">{changed(props.document)}</td>
			<td class="table__number file-table__detail">
				{size === undefined ? "" : formatBytes(size)}
			</td>
			<td class="file-table__actions">
				<Show when={saved}>
					<div class="file-actions">
						<button
							type="button"
							class="button button--small button--secondary"
							title="Share"
							onClick={() => void openShare({ id, title: name, tool: tool.id })}
						>
							<ShareIcon />
							<span class="file-actions__label">Share</span>
							<span class="visually-hidden"> {name}</span>
						</button>
						<button
							type="button"
							class="button button--small button--quiet file-actions__delete"
							title="Delete"
							onClick={() => props.onDelete()}
						>
							<TrashIcon />
							<span class="file-actions__label">Delete</span>
							<span class="visually-hidden"> {name}</span>
						</button>
					</div>
				</Show>
			</td>
		</tr>
	);
}

/** The work a person has going in the apps. `shown` is what the search leaves of it. */
export function Documents(props: { shown: Document[]; searching: boolean }) {
	const [all, setAll] = createSignal(false);
	const rows = createMemo(() =>
		all() || props.searching ? props.shown : props.shown.slice(0, FEW),
	);

	async function remove(document: Document): Promise<void> {
		const confirmed = await modalState.open({
			kind: "confirm",
			source: SHELL,
			request: {
				title: `Delete ${document.name}?`,
				message:
					"It is removed from your account with the pictures, sound and video in it. This cannot be undone.",
				confirmLabel: "Delete",
				tone: "danger",
			},
		});
		if (!confirmed) return;
		// By its id: the list may have loaded again while the question was open.
		const index = rows()
			.filter((other) => other.saved)
			.findIndex((other) => other.id === document.id);
		attempt(`Could not delete ${document.name}`, async () => {
			await sessions.remove(document.id);
			focusAfterDelete(PANEL, index);
		});
	}

	return (
		<Show when={props.shown.length > 0}>
			<section class="files-section" aria-labelledby="documents-heading">
				<header class="files-section__head">
					<div>
						<h2 id="documents-heading">Documents</h2>
						<p>What you are working on in the apps.</p>
					</div>
				</header>
				<div id={PANEL} class="files-list" tabindex="-1">
					<table class="file-table">
						<thead>
							<tr>
								<th scope="col">Name</th>
								<th scope="col" class="file-table__detail">
									App
								</th>
								<th scope="col" class="file-table__detail">
									Changed
								</th>
								<th scope="col" class="table__number file-table__detail">
									Size
								</th>
								<th scope="col">
									<span class="visually-hidden">Actions</span>
								</th>
							</tr>
						</thead>
						<tbody>
							<For each={rows()}>
								{(document) => <Row document={document} onDelete={() => void remove(document)} />}
							</For>
						</tbody>
					</table>
				</div>
				<Show when={rows().length < props.shown.length}>
					<button
						type="button"
						class="button button--small button--quiet"
						onClick={() => setAll(true)}
					>
						Show all {props.shown.length} documents
					</button>
				</Show>
			</section>
		</Show>
	);
}
