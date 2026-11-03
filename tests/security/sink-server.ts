#!/usr/bin/env node
import { createServer } from "node:http";

// Stands in for an attacker's server. Records every request so tests can assert nothing got through.

const PORT = 4175;
const hits: { method: string; host: string; url: string }[] = [];

const server = createServer((request, response) => {
	if (request.url === "/health") {
		response.writeHead(200).end("ok");
		return;
	}
	if (request.url === "/__hits") {
		if (request.method === "DELETE") hits.length = 0;
		response.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(hits));
		return;
	}
	hits.push({
		method: request.method ?? "",
		host: request.headers.host ?? "",
		url: request.url ?? "",
	});
	response
		.writeHead(200, { "Access-Control-Allow-Origin": "*", "Content-Type": "text/plain" })
		.end("leak");
});

server.on("upgrade", (request, socket) => {
	hits.push({ method: "UPGRADE", host: request.headers.host ?? "", url: request.url ?? "" });
	socket.destroy();
});

server.listen(PORT, "127.0.0.1");
