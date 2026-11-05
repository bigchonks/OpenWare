import { For, Show } from "solid-js";
import { formatBytes } from "../format.ts";
import { modalState } from "../services/modal.ts";
import { createScratch, type StoredFile } from "../services/scratch.ts";
import { createStoredFiles } from "../stored-files.ts";

async function download(file: StoredFile): Promise<void> {
	const data = await createScratch(file.tool).read(file.path);
	if (data === null) return;
	const url = URL.createObjectURL(new Blob([data]));
	const link = document.createElement("a");
	link.href = url;
	link.download = file.path.split("/").at(-1) ?? file.path;
	link.click();
	setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function FilesPage() {
	const { files, refetch } = createStoredFiles();

	async function remove(file: StoredFile, toolName: string): Promise<void> {
		const confirmed = await modalState.open({
			kind: "confirm",
			source: "Suite",
			request: {
				title: "Delete file",
				message: `Delete ${file.path} from ${toolName}? This cannot be undone.`,
				confirmLabel: "Delete",
				tone: "danger",
			},
		});
		if (!confirmed) return;
		await createScratch(file.tool).delete(file.path);
		await refetch();
	}

	return (
		<section class="page" aria-labelledby="files-heading">
			<h1 id="files-heading">Files</h1>
			<p class="lead">
				Working files that tools keep in this browser. They never leave this device.
			</p>
			<Show when={files()} fallback={<p class="muted">Loading files...</p>}>
				{(groups) => (
					<Show
						when={groups().length > 0}
						fallback={<p class="muted">No tool has stored any files.</p>}
					>
						<For each={groups()}>
							{(group) => (
								<section class="file-group" aria-labelledby={`files-${group.tool}`}>
									<h2 id={`files-${group.tool}`}>{group.name}</h2>
									<table class="file-table">
										<thead>
											<tr>
												<th scope="col">Name</th>
												<th scope="col">Size</th>
												<th scope="col">
													<span class="visually-hidden">Actions</span>
												</th>
											</tr>
										</thead>
										<tbody>
											<For each={group.files}>
												{(file) => (
													<tr>
														<td>{file.path}</td>
														<td>{formatBytes(file.size)}</td>
														<td class="file-table__actions">
															<button type="button" onClick={() => void download(file)}>
																Download<span class="visually-hidden"> {file.path}</span>
															</button>
															<button type="button" onClick={() => void remove(file, group.name)}>
																Delete<span class="visually-hidden"> {file.path}</span>
															</button>
														</td>
													</tr>
												)}
											</For>
										</tbody>
									</table>
								</section>
							)}
						</For>
					</Show>
				)}
			</Show>
		</section>
	);
}
