import { createMemo, createSignal, onCleanup, onMount, Show } from "solid-js";
import { formatBytes, formatDay } from "../../format.ts";
import { downloadCloudFile } from "../../services/cloud.ts";
import { within } from "../../services/drive.ts";
import { modalState } from "../../services/modal.ts";
import { LoadError } from "../load-error.tsx";
import { Loading } from "../loading.tsx";
import { CancelButton, Frame, type Of } from "../modal-parts.tsx";
import { FolderChoice, messageOf, Problem } from "./folders.tsx";

/** The folder a file or folder is moved to. */
export function MoveToBody(props: { request: Of<"move-to"> }) {
	const { name, from, moving } = props.request;
	const [folders, setFolders] = createSignal(props.request.folders);
	const [at, setAt] = createSignal(from);
	const [problem, setProblem] = createSignal<string>();
	// A folder cannot go into itself, so it is not offered.
	const offered = createMemo(() => {
		if (moving === undefined) return folders();
		const own = within({ files: [], folders: folders() }, moving).folders;
		return folders().filter((folder) => folder.id !== moving && !own.includes(folder));
	});
	return (
		<Frame
			request={props.request}
			title={`Move ${name}`}
			description="Open the folder it should go to."
			actions={
				<>
					<CancelButton request={props.request} />
					<button
						type="button"
						class="button button--primary modal__confirm"
						data-autofocus=""
						disabled={at() === from}
						onClick={() => modalState.close({ folder: at() }, props.request)}
					>
						Move here
					</button>
				</>
			}
		>
			<FolderChoice
				folders={offered()}
				at={at()}
				go={setAt}
				made={(folder) => {
					setFolders((now) => [...now, folder]);
					setAt(folder.id);
				}}
				failed={setProblem}
			/>
			<Problem text={problem()} />
		</Frame>
	);
}

/** A name for a new folder, or a new one for a file or folder. */
export function NameBody(props: { request: Of<"name"> }) {
	const { title, label, value, confirmLabel } = props.request;
	const [name, setName] = createSignal(value);
	const good = () => name().trim() !== "" && name().trim() !== value;
	const stem = value.lastIndexOf(".") > 0 ? value.lastIndexOf(".") : value.length;
	return (
		<Frame
			request={props.request}
			title={title}
			description=""
			actions={
				<>
					<CancelButton request={props.request} />
					<button
						type="submit"
						form="name-form"
						class="button button--primary modal__confirm"
						disabled={!good()}
					>
						{confirmLabel}
					</button>
				</>
			}
		>
			<form
				id="name-form"
				class="stack"
				onSubmit={(event) => {
					event.preventDefault();
					if (good()) modalState.close(name().trim(), props.request);
				}}
			>
				<label for="name-field">{label}</label>
				<input
					id="name-field"
					type="text"
					autocomplete="off"
					spellcheck={false}
					maxLength={255}
					data-autofocus=""
					value={name()}
					onFocus={(event) => event.currentTarget.setSelectionRange(0, stem)}
					onInput={(event) => setName(event.currentTarget.value)}
				/>
			</form>
		</Frame>
	);
}

/** A picture from the cloud, as large as the window allows. */
export function PreviewBody(props: { request: Of<"preview"> }) {
	const { file } = props.request;
	const [address, setAddress] = createSignal<string>();
	const [failure, setFailure] = createSignal<string>();
	let gone = false;
	const load = async () => {
		setFailure(undefined);
		try {
			const { data } = await downloadCloudFile(file.id);
			if (!gone) setAddress(URL.createObjectURL(new Blob([data], { type: file.type })));
		} catch (error) {
			setFailure(messageOf(error));
		}
	};
	onMount(() => void load());
	onCleanup(() => {
		gone = true;
		const made = address();
		if (made !== undefined) URL.revokeObjectURL(made);
	});
	return (
		<Frame
			request={props.request}
			title={file.name}
			description={`${formatBytes(file.size)}, changed ${formatDay(file.modifiedAt)}`}
			actions={<CancelButton request={props.request} label="Close" focus />}
		>
			<Show
				when={address()}
				fallback={
					<Show when={failure()} fallback={<Loading label="Loading the picture..." />}>
						{(reason) => <LoadError message={reason()} onRetry={load} />}
					</Show>
				}
			>
				{(source) => <img class="file-preview" src={source()} alt={file.name} />}
			</Show>
		</Frame>
	);
}
