import type { BuildFile } from "@openware/platform/build-id";

export const TOKEN = "test-token";

export function uploadForm(buildFiles: BuildFile[]): FormData {
	const form = new FormData();
	for (const file of buildFiles) form.append(file.path, new Blob([file.data]), file.path);
	return form;
}
