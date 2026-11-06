#!/usr/bin/env node
import postgres from "postgres";
import { migrate } from "./migrate.ts";

// Applies pending migrations to the database in DATABASE_URL, such as the local stack's Postgres
// or the hosted Neon database before a deploy.

const url = process.env.DATABASE_URL;
if (url === undefined || url === "") {
	console.error("Set DATABASE_URL");
	process.exit(1);
}
const sql = postgres(url, { max: 1, onnotice: () => {} });
try {
	const applied = await migrate(sql);
	console.log(applied.length === 0 ? "Up to date" : `Applied ${applied.join(", ")}`);
} finally {
	await sql.end();
}
