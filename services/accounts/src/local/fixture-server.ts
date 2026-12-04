#!/usr/bin/env node
import { createServer } from "node:http";
import { parseArgs } from "node:util";
import { nodeListener } from "@openware/platform/node-http";
import { IdentityFixtures } from "./identity-fixtures.ts";

// Serves the stand-ins for Google sign-in, the email API and the breached-password list, so a
// throwaway stack offers every way to sign in without real credentials. With --env it prints the
// settings that point the accounts service at this server, in the format of an env file.
//   node src/local/fixture-server.ts [--port 4179] [--env]

const { values: options } = parseArgs({
	options: { port: { type: "string", default: "4179" }, env: { type: "boolean", default: false } },
});
const port = Number(options.port);
const fixtures = new IdentityFixtures(`http://127.0.0.1:${port}`);

if (options.env) {
	for (const [name, value] of Object.entries(fixtures.vars)) console.log(`${name}=${value}`);
} else {
	createServer(nodeListener((request) => fixtures.handle(request), port)).listen(port, "127.0.0.1");
}
