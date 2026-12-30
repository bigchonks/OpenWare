import { createEffect, createMemo, createSignal, on, onMount, Show } from "solid-js";
import { router } from "../../router.ts";
import { account } from "../../services/account.ts";
import { carriedOver, type Drive, readDrive, trail } from "../../services/drive.ts";
import { sessions } from "../../services/sessions.ts";
import { openSignIn } from "../../services/sign-in.ts";
import type { Page } from "../files/cloud-actions.ts";
import { CLOUD_PANEL, CloudFiles, fileKind } from "../files/cloud-files.tsx";
import { Documents, documents } from "../files/documents.tsx";
import { createShared, SharedWithMe } from "../files/shared-with-me.tsx";
import { focusAfterRemoval } from "../focus.ts";
import { FileIcon, SearchIcon } from "../icons.tsx";
import { Link } from "../link.tsx";
import { LoadError } from "../load-error.tsx";
import { Loading } from "../loading.tsx";
import { StorageMeter } from "../storage-meter.tsx";

const signedIn = () => account.state().status === "signed-in";

function SignInLine() {
	const unavailable = () => account.state().status === "unavailable";
	return (
		<Show when={!signedIn() && account.state().status !== "loading"}>
			<div class="files-sign-in">
				<p>
					{unavailable()
						? "Accounts are not available right now, so your saved files cannot be shown."
						: "Sign in to see the files in your account and keep what you make. A free account holds 1 GB."}
				</p>
				<button type="button" class="button button--primary" onClick={() => void openSignIn()}>
					Sign in
				</button>
				<button
					type="button"
					class="button button--secondary"
					onClick={() => void openSignIn("sign-up")}
				>
					Create free account
				</button>
			</div>
		</Show>
	);
}

/** What a signed-out person with nothing open sees. */
function NothingOpen() {
	return (
		<div class="empty-state">
			<FileIcon size={32} />
			<p class="empty-state__title">No files yet</p>
			<p>What you make in the apps appears here.</p>
			<Link href="/" class="button button--secondary">
				Make something
			</Link>
		</div>
	);
}

/** The account's drive, read again after each sign-in and change. */
function createDrive() {
	const [drive, setDrive] = createSignal<Drive | undefined>();
	const [failure, setFailure] = createSignal<string | undefined>();
	async function load(): Promise<void> {
		setFailure(undefined);
		if (!signedIn()) {
			setDrive(undefined);
			return;
		}
		try {
			const next = await readDrive();
			setDrive((before) => carriedOver(before, next));
		} catch (error) {
			setFailure(error instanceof Error ? error.message : "Cloud storage is not available");
			// A session that ended shows the way to sign in instead.
			void account.refresh();
		}
	}
	createEffect(on(account.who, ({ status }) => status !== "loading" && void load()));
	return { drive, failure, load };
}

/** The words of a search, and whether a text has them all. */
function createSearch() {
	const [query, setQuery] = createSignal("");
	const words = createMemo(() => query().toLowerCase().split(/\s+/).filter(Boolean));
	const matches = (...parts: string[]) => {
		const text = parts.join(" ").toLowerCase();
		return words().every((word) => text.includes(word));
	};
	return { query, setQuery, searching: () => words().length > 0, matches };
}

/** The Files page at /files: the documents a person works on, and their cloud files in folders. */
export function FilesPage() {
	const { drive, failure, load } = createDrive();
	const { query, setQuery, searching, matches } = createSearch();
	onMount(() => void sessions.refresh());
	const all = createMemo(documents);
	const shared = createShared();
	const foundShared = createMemo(() =>
		shared.documents().filter(({ title, tool, owner }) => matches(title, tool.name, owner.name)),
	);
	const found = createMemo(() => all().filter(({ name, tool }) => matches(name, tool.name)));
	/** The folder the address names, or the top when there is no such folder. */
	const at = createMemo(() => {
		const id = router.param("folder");
		return trail(drive()?.folders ?? [], id).length > 0 ? id : null;
	});
	const foundInCloud = createMemo<Drive | undefined>(() => {
		const held = drive();
		if (held === undefined || !searching()) return undefined;
		return {
			files: held.files.filter((file) => matches(file.name, fileKind(file.name))),
			folders: held.folders.filter((folder) => matches(folder.name)),
		};
	});
	const page: Page = {
		drive: () => drive() ?? { files: [], folders: [] },
		// A changed row is drawn again, or gone, so focus goes to the menu in its place.
		change: async (work) => {
			const menus = `#${CLOUD_PANEL} .row-menu__toggle`;
			const focused = document.activeElement as Element;
			const index = [...document.querySelectorAll(menus)].indexOf(focused);
			await work?.();
			await Promise.all([load(), account.refresh()]);
			if (index !== -1) focusAfterRemoval(menus, index, `#${CLOUD_PANEL}`);
		},
	};
	const anything = () => all().length > 0 || drive() !== undefined;

	return (
		<section class="page files-page" aria-labelledby="files-heading">
			<header class="files-page__head">
				<h1 id="files-heading">Files</h1>
				<Show when={account.state().storage}>
					{(storage) => (
						<StorageMeter
							compact
							used={storage().used}
							limit={storage().limit}
							label="Cloud storage used"
						/>
					)}
				</Show>
			</header>
			<SignInLine />
			<Show when={anything()}>
				<span class="input-icon files-search">
					<SearchIcon />
					<input
						type="search"
						aria-label="Search files"
						placeholder="Search files"
						autocomplete="off"
						value={query()}
						onInput={(event) => setQuery(event.currentTarget.value)}
					/>
				</span>
			</Show>
			<Show when={at() === null || searching()}>
				<Documents shown={found()} searching={searching()} />
				<SharedWithMe shown={foundShared()} onChange={shared.load} />
			</Show>
			<Show when={failure()}>
				{(message) => (
					<LoadError message={`Cloud files could not be loaded. ${message()}`} onRetry={load} />
				)}
			</Show>
			<Show
				when={drive() !== undefined}
				fallback={
					<Show when={failure() === undefined}>
						<Show
							when={signedIn() || account.state().status === "loading"}
							fallback={
								<Show when={all().length === 0}>
									<NothingOpen />
								</Show>
							}
						>
							<Loading label="Loading files..." />
						</Show>
					</Show>
				}
			>
				<CloudFiles at={at()} found={foundInCloud()} page={page} />
			</Show>
		</section>
	);
}
