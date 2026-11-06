import type { Handlers } from "@suite/tool-sdk/protocol";
import { createServiceHandlers, createServiceState } from "@suite/tool-sdk/testing";
import type { ShellTool } from "../releases.ts";
import { account } from "../services/account.ts";
import { listCloudFiles, openCloudFile, saveCloudFile } from "../services/cloud.ts";
import { openFilesFor, saveFileFor } from "../services/files.ts";
import { modalState } from "../services/modal.ts";
import { createScratch } from "../services/scratch.ts";
import { record, send } from "../services/telemetry.ts";
import { toastState } from "../services/toasts.ts";

// Entitlements and rendering answer from the SDK test double until Phase 8.
const services = createServiceState({ pickCloudFile: () => null });
const serviceHandlers = createServiceHandlers(services);

export function createHandlers(tool: ShellTool): Handlers {
	const scratch = createScratch(tool.id);
	return {
		"files.open": (options) => openFilesFor(tool, options),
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
			toastState.show(tool.name, message, kind);
			return null;
		},
		"ui.dialog": async (request) => ({
			confirmed: await modalState.open({ kind: "confirm", source: tool.name, request }),
		}),
		"telemetry.event": ({ name, props }) => {
			record(tool.id, name, props);
			send(tool.id, name, props);
			return null;
		},
		"entitlements.check": serviceHandlers["entitlements.check"],
		"render.submit": serviceHandlers["render.submit"],
		"user.current": () => account.currentUser(),
		"cloud.list": ({ accept }) => listCloudFiles(accept),
		"cloud.save": (request) => saveCloudFile(request),
		"cloud.open": async ({ id }) => {
			if (id !== undefined) return openCloudFile(id);
			const files = await listCloudFiles();
			const chosen = await modalState.open({ kind: "choose-cloud", source: tool.name, files });
			return chosen === null ? null : openCloudFile(chosen);
		},
	};
}
