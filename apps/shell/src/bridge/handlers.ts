import type { Handlers } from "@suite/tool-sdk/protocol";
import { createServiceHandlers, createServiceState } from "@suite/tool-sdk/testing";
import type { RegisteredTool } from "../registry.ts";
import { openFiles, saveFile } from "../services/files.ts";
import { modalState } from "../services/modal.ts";
import { createScratch } from "../services/scratch.ts";
import { record } from "../services/telemetry.ts";
import { toastState } from "../services/toasts.ts";

// Accounts, cloud storage, entitlements and rendering answer from the SDK test double until Phase 5.
const services = createServiceState({ pickCloudFile: () => null });
const serviceHandlers = createServiceHandlers(services);

export function createHandlers(tool: RegisteredTool): Handlers {
	const scratch = createScratch(tool.id);
	return {
		"files.open": (options) => openFiles(tool.name, options),
		"files.save": async (request) => ({ saved: await saveFile(request) }),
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
			return null;
		},
		...serviceHandlers,
		"cloud.open": async ({ id }) => {
			if (id !== undefined) return serviceHandlers["cloud.open"]({ id });
			const files = await serviceHandlers["cloud.list"]({});
			const chosen = await modalState.open({ kind: "choose-cloud", source: tool.name, files });
			return chosen === null ? null : serviceHandlers["cloud.open"]({ id: chosen });
		},
	};
}
