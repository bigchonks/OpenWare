import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { input, type NativeApp, type NativeLocator, type Role } from "@openware/e2e/native";
import { soon } from "./interface-support.ts";

// How the owner's interface check finds and uses a native tool's control. The check of a tool
// (interface-native.spec.ts) and the check of Openware's own controls (native-controls.spec.ts) both
// use it, so a tool built from those controls is used exactly as the controls were proven.

export interface Target {
	role: string;
	name: string;
	menu: string[];
	dialog?: string | null;
}

/** Opens the menus on the way to a control and returns it. */
export async function reach(app: NativeApp, target: Target): Promise<NativeLocator> {
	const [first, ...submenus] = target.menu;
	if (first !== undefined) {
		await app.getByRole("button", { name: first }).click();
		for (const name of submenus) await app.getByRole("menuitem", { name }).click();
	}
	const scope = target.dialog ? app.getByRole("dialog", { name: target.dialog }) : app;
	return scope.getByRole(target.role as Role, { name: target.name });
}

/**
 * Uses a control as a person would: types into a text box, steps a slider with the Right arrow and
 * a number field with the Up arrow, picks from a list. A number field that Up does not change gets
 * the Right arrow as well, which tools built before this check used Up answer to.
 */
export async function activate(
	control: NativeLocator,
	role: string,
	ran: () => Promise<boolean>,
): Promise<void> {
	if (role === "textbox") {
		await control.fill("Interface check");
	} else if (role === "slider") {
		await control.press("Right");
	} else if (role === "spinbutton") {
		await control.press("Up");
		if (!(await soon(ran))) await control.press("Right");
	} else if (role === "combobox") {
		await control.click();
		await input.press("Down");
		await input.press("Return");
	} else {
		await control.click();
	}
}

/** What a tool call of an MCP server came back with: its first piece of content, and whether it failed. */
export interface McpCalled {
	type: string;
	text?: string;
	data?: string;
	failed: boolean;
}

/** The tool's program as an MCP server, to ask as an agent's client does. */
export interface McpClient {
	request(method: string, params?: Record<string, unknown>): Promise<Record<string, unknown>>;
	call(name: string, args?: Record<string, unknown>): Promise<McpCalled>;
	close(): void;
}

/** How long the program has to answer one request. */
const MCP_ANSWER_MS = 20_000;

/** Starts `binary mcp` in `folder` with `env` added to this process's own. */
export function mcpClient(binary: string, folder: string, env: Record<string, string>): McpClient {
	const child = spawn(binary, ["mcp"], {
		cwd: folder,
		env: { OPENWARE_LANGUAGE: "en", ...process.env, ...env },
	});
	const waiting = new Map<number, (message: Record<string, unknown>) => void>();
	let next = 1;
	createInterface({ input: child.stdout }).on("line", (line) => {
		const message = JSON.parse(line) as Record<string, unknown>;
		waiting.get(message.id as number)?.(message);
		waiting.delete(message.id as number);
	});
	const request = async (method: string, params: Record<string, unknown> = {}) => {
		const id = next++;
		const answer = new Promise<Record<string, unknown>>((resolve, reject) => {
			waiting.set(id, resolve);
			// A program that opens its window instead of serving never answers.
			const late = `${binary} mcp did not answer ${method} within ${MCP_ANSWER_MS / 1000} seconds`;
			setTimeout(() => reject(new Error(late)), MCP_ANSWER_MS);
		});
		child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
		const message = await answer;
		if (message.error !== undefined) throw new Error(JSON.stringify(message.error));
		return message.result as Record<string, unknown>;
	};
	return {
		request,
		call: async (name, args = {}) => {
			const result = await request("tools/call", { name, arguments: args });
			const [content] = result.content as Omit<McpCalled, "failed">[];
			return { type: "text", ...content, failed: result.isError === true };
		},
		close: () => {
			child.kill();
		},
	};
}
