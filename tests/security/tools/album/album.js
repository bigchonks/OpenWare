// A minimal document app for the tests of saved documents, written against the raw bridge like a tool
// without the SDK. Its files are in scratch storage, and its state names them, as Slides' does.
const FILES = {
	picture: { name: "beach.png", folder: "album", size: 5000 },
	// More than the cloud takes.
	video: { name: "holiday.mp4", folder: "album", size: 110 * 1024 * 1024 },
};
const text = document.getElementById("text");

let port;
let nextId = 1;
const pending = new Map();
const files = [];

function connect() {
	const channel = new MessageChannel();
	port = channel.port1;
	return new Promise((resolve) => {
		port.onmessage = (event) => {
			const message = event.data;
			if (message.type === "ready") resolve(message);
			if (message.type === "response") pending.get(message.id)?.(message);
		};
		window.parent.postMessage({ protocol: "openware-bridge", version: 1, type: "connect" }, "*", [
			channel.port2,
		]);
	});
}

function call(method, params) {
	const id = nextId++;
	return new Promise((resolve) => {
		pending.set(id, resolve);
		port.postMessage({ type: "request", id, method, params });
	});
}

async function show(file) {
	const { result } = await call("storage.scratch.read", { path: file.scratch });
	const line = document.createElement("li");
	line.textContent = `${file.name}: ${result === null ? "missing" : `${result.byteLength} bytes`}`;
	document.getElementById("files").append(line);
}

const save = () =>
	call("session.state.save", {
		title: "Summer",
		// Long enough that only what changed is worth sending.
		state: { text: text.value, pages: "blank page ".repeat(1000), files },
	});

async function add({ name, folder, size }) {
	const data = new Uint8Array(size).fill(7);
	// Openware sends only files that are named by what they hold.
	const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
	const hash = [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("");
	const scratch = `${folder}/${hash}${name.slice(name.lastIndexOf("."))}`;
	await call("storage.scratch.write", { path: scratch, data });
	files.push({ name, scratch });
	await show({ name, scratch });
	await save();
}

text.addEventListener("input", save);
document.getElementById("picture").addEventListener("click", () => add(FILES.picture));
document.getElementById("video").addEventListener("click", () => add(FILES.video));

connect().then(async () => {
	const { result } = await call("session.state.load", null);
	if (result === null) return;
	text.value = result.text;
	files.push(...result.files);
	for (const file of files) await show(file);
});
