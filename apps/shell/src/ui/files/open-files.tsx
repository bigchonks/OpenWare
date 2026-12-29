import { createMemo, createSignal, For, Show } from "solid-js";
import { formatBytes, formatDay } from "../../format.ts";
import type { StoredFile } from "../../services/cloud.ts";
import { inside } from "../../services/drive.ts";
import { modalState } from "../../services/modal.ts";
import { DeviceIcon } from "../icons.tsx";
import { CancelButton, Frame, initialFocus, type Of } from "../modal-parts.tsx";
import { createDrive, FolderLines, Line, Trail, WindowAccount, WithDrive } from "./folders.tsx";
import { Thumb } from "./thumb.tsx";

const NONE = { files: [], folders: [] };

/** Files for an app: from the cloud, or from this device. */
export function OpenFilesBody(props: { request: Of<"open-files"> }) {
	const { accept, multiple, device, source } = props.request;
	const drive = createDrive(accept);
	const [at, setAt] = createSignal<string | null>(null);
	const [chosen, setChosen] = createSignal<StoredFile[]>([]);
	const here = createMemo(() => inside(drive.drive() ?? NONE, at()));
	const answer = (files: StoredFile[]) => modalState.close({ from: "cloud", files }, props.request);
	const toggle = (file: StoredFile) =>
		setChosen((now) =>
			now.includes(file) ? now.filter((other) => other !== file) : [...now, file],
		);
	const fromDevice = async () => {
		const files = (await device?.()) ?? [];
		if (files.length > 0) modalState.close({ from: "device", files }, props.request);
	};
	const empty = () =>
		accept.length > 0 ? "Nothing here that this opens." : "No cloud files here yet.";
	return (
		<Frame
			request={props.request}
			title={device === undefined ? "Open from cloud" : multiple ? "Open files" : "Open a file"}
			description={`Choose ${multiple ? "files" : "a file"} to open in ${source.name}.`}
			actions={
				<>
					<CancelButton request={props.request} focus={device === undefined} />
					<Show when={device !== undefined}>
						<button
							type="button"
							class="button button--secondary"
							data-autofocus=""
							onClick={() => void fromDevice()}
						>
							<DeviceIcon size={18} />
							From this device
						</button>
					</Show>
					<Show when={multiple && chosen().length > 0}>
						<button
							type="button"
							class="button button--primary modal__confirm"
							onClick={() => answer(chosen())}
						>
							Open {chosen().length === 1 ? "1 file" : `${chosen().length} files`}
						</button>
					</Show>
				</>
			}
		>
			<WindowAccount request={props.request} />
			<WithDrive from={drive} loading="Loading your cloud files...">
				{(loaded) => (
					<>
						<Trail folders={loaded().folders} at={at()} go={setAt} />
						<Show
							when={here().files.length + here().folders.length > 0}
							fallback={<p class="empty-state empty-state--compact">{empty()}</p>}
						>
							<ul class="row-list cloud-files">
								<FolderLines folders={here().folders} go={setAt} />
								<For each={here().files}>
									{(file, index) => (
										<Line
											icon={<Thumb file={file} />}
											details={
												<>
													<span>{formatBytes(file.size)}</span>
													<span>{formatDay(file.modifiedAt)}</span>
												</>
											}
										>
											<button
												type="button"
												class="cloud-file__open"
												title={file.name}
												aria-pressed={multiple ? chosen().includes(file) : undefined}
												data-autofocus={initialFocus(device === undefined && index() === 0)}
												onClick={() => (multiple ? toggle(file) : answer([file]))}
											>
												{file.name}
											</button>
										</Line>
									)}
								</For>
							</ul>
						</Show>
					</>
				)}
			</WithDrive>
		</Frame>
	);
}
