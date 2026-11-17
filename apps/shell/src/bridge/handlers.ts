import type { Handlers } from "@suite/tool-sdk/protocol";
import type { ShellTool } from "../releases.ts";
import { account } from "../services/account.ts";
import { listCloudFiles, openCloudFile, saveCloudFile } from "../services/cloud.ts";
import { openFilesFor, saveFileFor } from "../services/files.ts";
import { type ModalOwner, modalState } from "../services/modal.ts";
import { createScratch } from "../services/scratch.ts";
import { appSource } from "../services/source.ts";
import { record, send } from "../services/telemetry.ts";
import { toastState } from "../services/toasts.ts";

// Until Phase 8 no plan includes a feature, and render jobs get an id but are neither kept nor run.
let renderJobs = 0;

/**
 * Answers one app's bridge calls. `session` marks the dialogs the app asks for, so the host can
 * cancel them when the app's frame goes.
 */
export function createHandlers(tool: ShellTool, session: ModalOwner = {}): Handlers {
	const scratch = createScratch(tool.id);
	const source = appSource(tool);
	return {
		"files.open": (options) => openFilesFor(tool, options, session),
		"files.save": async (request) => ({ saved: await saveFileFor(tool, request) }),
		"storage.scratch.read": ({ path }) => scratch.read(path),
		"storage.scratch.write": async ({ path, data }) => {
			await scratch.write(path, data);
			return null;
		},
		"storage.scratch.delete": async ({ path }) => {
			await scratch.delete(path);
			return null;
		},
		"storage.scratch.list": () => scratch.list(),
		"storage.scratch.usage": () => scratch.usage(),
		"ui.toast": ({ message, kind }) => {
			toastState.show(source, message, kind);
			return null;
		},
		"ui.dialog": async (request) => ({
			confirmed: await modalState.open({ kind: "confirm", source, request }, session),
		}),
		"telemetry.event": ({ name, props }) => {
			record(tool.id, name, props);
			send(tool.id, name, props);
			return null;
		},
		"entitlements.check": () => ({ allowed: false }),
		"render.submit": () => {
			renderJobs += 1;
			return { jobId: `render-${renderJobs}` };
		},
		"user.current": () => account.currentUser(),
		"cloud.list": ({ accept }) => listCloudFiles(accept),
		"cloud.save": (request) => saveCloudFile(request),
		"cloud.open": async ({ id }) => {
			if (id !== undefined) return openCloudFile(id);
			const files = await listCloudFiles();
			const chosen = await modalState.open({ kind: "choose-cloud", source, files }, session);
			return chosen === null ? null : openCloudFile(chosen);
		},
	};
}
