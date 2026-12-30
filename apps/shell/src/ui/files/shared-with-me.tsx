import { createEffect, createMemo, createSignal, For, on, Show } from "solid-js";
import { formatEdited } from "../../format.ts";
import { releases } from "../../releases.ts";
import { account } from "../../services/account.ts";
import { modalState } from "../../services/modal.ts";
import { sessionHref } from "../../services/sessions.ts";
import { type SharedDocument, sharingApi } from "../../services/sharing.ts";
import { SHELL } from "../../services/source.ts";
import { INVITED } from "../../services/work-sessions.ts";
import { AppTile } from "../app-tile.tsx";
import { CloseIcon } from "../icons.tsx";
import { Link } from "../link.tsx";
import { attempt, focusAfterDelete } from "./file-parts.tsx";

const PANEL = "shared-list";

const signedIn = () => account.state().status === "signed-in";

/** The documents other people invited the account to, of the apps there are. */
export function createShared() {
	const [held, setHeld] = createSignal<SharedDocument[]>([]);
	const load = async () => {
		// The rest of the page works without the list, and the next visit asks again.
		setHeld(signedIn() ? await sharingApi.withMe().catch(() => []) : []);
	};
	createEffect(on(account.who, ({ status }) => status !== "loading" && void load()));
	const documents = createMemo(() =>
		held().flatMap((document) => {
			const tool = releases.find(document.tool);
			return tool === undefined ? [] : [{ ...document, tool }];
		}),
	);
	return { documents, load };
}

type Shared = ReturnType<ReturnType<typeof createShared>["documents"]>[number];

function Row(props: { document: Shared; onLeave: () => void }) {
	const { id, tool, title, owner, modifiedAt } = props.document;
	const changed = formatEdited(modifiedAt);
	return (
		<tr>
			<td>
				<Link
					href={sessionHref({ id, tool, viewed: { shared: INVITED } })}
					class="file-name file-name--link"
				>
					<AppTile name={tool.name} project={tool.project} size="small" />
					<span class="file-name__text">
						<span class="file-name__label">{title}</span>
						<span class="file-name__meta">{`${owner.name} · ${changed}`}</span>
					</span>
				</Link>
			</td>
			<td class="file-table__detail file-table__date" title={owner.email}>
				{owner.name}
			</td>
			<td class="file-table__detail file-table__date">{changed}</td>
			<td class="file-table__actions">
				<div class="file-actions">
					<button
						type="button"
						class="button button--small button--quiet"
						title="Take it off this list"
						onClick={() => props.onLeave()}
					>
						<CloseIcon />
						<span class="file-actions__label">Remove</span>
						<span class="visually-hidden"> {title}</span>
					</button>
				</div>
			</td>
		</tr>
	);
}

/** What other people share with the person. `shown` is what the search leaves of it. */
export function SharedWithMe(props: { shown: Shared[]; onChange: () => Promise<void> }) {
	async function leave(document: Shared): Promise<void> {
		const confirmed = await modalState.open({
			kind: "confirm",
			source: SHELL,
			request: {
				title: `Remove ${document.title}?`,
				message: `You can no longer open it, unless ${document.owner.name} shares it with you again.`,
				confirmLabel: "Remove",
				tone: "danger",
			},
		});
		if (!confirmed) return;
		const index = props.shown.findIndex(({ id }) => id === document.id);
		attempt(`Could not remove ${document.title}`, async () => {
			await sharingApi.leave(document.id);
			await props.onChange();
			focusAfterDelete(PANEL, index);
		});
	}
	return (
		<Show when={props.shown.length > 0}>
			<section class="files-section" aria-labelledby="shared-heading">
				<header class="files-section__head">
					<div>
						<h2 id="shared-heading">Shared with me</h2>
						<p>Documents other people let you view.</p>
					</div>
				</header>
				<div id={PANEL} class="files-list" tabindex="-1">
					<table class="file-table">
						<thead>
							<tr>
								<th scope="col">Name</th>
								<th scope="col" class="file-table__detail">
									Owner
								</th>
								<th scope="col" class="file-table__detail">
									Changed
								</th>
								<th scope="col">
									<span class="visually-hidden">Actions</span>
								</th>
							</tr>
						</thead>
						<tbody>
							<For each={props.shown}>
								{(document) => <Row document={document} onLeave={() => void leave(document)} />}
							</For>
						</tbody>
					</table>
				</div>
			</section>
		</Show>
	);
}
