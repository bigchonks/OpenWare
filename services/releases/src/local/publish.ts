#!/usr/bin/env node
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { publishWorkingTree } from "./publisher.ts";

// Publishes the working tree's builds to a running release service. See publisher.ts.

const { values: options } = parseArgs({
	options: {
		api: { type: "string", default: process.env.OPENWARE_RELEASE_API ?? "http://127.0.0.1:4176" },
		token: { type: "string", default: process.env.OPENWARE_RELEASE_TOKEN ?? "local-admin" },
		fixtures: { type: "boolean", default: process.env.OPENWARE_TEST_TOOLS === "1" },
		promote: { type: "boolean", default: false },
		// Publishes this tool alone and keeps the rest of the staging release. May be repeated.
		only: { type: "string", multiple: true },
	},
});

const published = await publishWorkingTree({
	root: resolve(import.meta.dirname, "../../../.."),
	...options,
});
console.log(`Published ${published.join(", ")}`);
