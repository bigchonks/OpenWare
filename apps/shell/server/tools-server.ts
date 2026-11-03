#!/usr/bin/env node
import { existsSync, readFileSync, statSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { extname, join, resolve, sep } from "node:path";
import { parseArgs } from "node:util";
import { toolHeaders } from "@suite/tool-build/headers";

// Serves every built tool on its own origin, <tool-id>.<host>, with the headers production uses.
// Local stand-in for the tools CDN.

const REPO_ROOT = resolve(import.meta.dirname, "../../..");

const TYPES: Record<string, string> = {
	".html": "text/html; charset=utf-8",
	".js": "text/javascript; charset=utf-8",
	".mjs": "text/javascript; charset=utf-8",
	".css": "text/css; charset=utf-8",
	".json": "application/json",
	".wasm": "application/wasm",
	".svg": "image/svg+xml",
	".png": "image/png",
	".woff2": "font/woff2",
};

const { values: options } = parseArgs({
	options: {
		port: { type: "string", default: "4174" },
		host: { type: "string", default: "tools.localhost" },
		shell: { type: "string", default: "http://app.localhost:4173" },
		fixtures: { type: "boolean", default: process.env.SUITE_TEST_TOOLS === "1" },
	},
});

function toolRoot(id: string): string | null {
	const built = join(REPO_ROOT, "tools", id, "dist");
	if (existsSync(built)) return built;
	const fixture = join(REPO_ROOT, "tests/security/tools", id);
	return options.fixtures && existsSync(fixture) ? fixture : null;
}

function toolId(host: string | undefined): string | null {
	const name = host?.split(":")[0] ?? "";
	const suffix = `.${options.host}`;
	if (!name.endsWith(suffix)) return null;
	const id = name.slice(0, -suffix.length);
	return /^[a-z][a-z0-9-]*$/.test(id) ? id : null;
}

function resolveFile(root: string, url: string): string | null {
	let pathname: string;
	try {
		pathname = decodeURIComponent(new URL(url, "http://x").pathname);
	} catch {
		return null;
	}
	const target = resolve(root, `.${pathname.endsWith("/") ? `${pathname}index.html` : pathname}`);
	if (target !== root && !target.startsWith(root + sep)) return null;
	return existsSync(target) && statSync(target).isFile() ? target : null;
}

function handle(request: IncomingMessage, response: ServerResponse): void {
	if (request.url === "/health") {
		response.writeHead(200).end("ok");
		return;
	}
	const id = toolId(request.headers.host);
	const root = id === null ? null : toolRoot(id);
	const file = root === null ? null : resolveFile(root, request.url ?? "/");
	if (file === null || (request.method !== "GET" && request.method !== "HEAD")) {
		response.writeHead(404, { "Content-Type": "text/plain" }).end("Not found");
		return;
	}
	response.writeHead(200, {
		...toolHeaders(`http://${id}.${options.host}:${options.port}`, options.shell),
		"Content-Type": TYPES[extname(file)] ?? "application/octet-stream",
		"Cache-Control": "no-cache",
	});
	response.end(request.method === "HEAD" ? undefined : readFileSync(file));
}

createServer(handle).listen(Number(options.port), "127.0.0.1", () => {
	console.log(`Tools served at http://<tool-id>.${options.host}:${options.port}`);
});
