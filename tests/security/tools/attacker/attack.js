// Raw bridge client, as a hostile tool would write it, without the SDK.
window.bridge = (() => {
	let port;
	let nextId = 1;
	const pending = new Map();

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

	return { connect, call };
})();

window.leaveTo = (url) => {
	window.location.href = url;
};
