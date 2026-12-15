#!/usr/bin/env bash
# Runs a command in a desktop session for native tools: a virtual display with a window manager, the
# session and accessibility buses, and PulseAudio with the test devices the native specs name. Test Output is a
# sink that tests record, and Test Input a source that plays --input in a loop.
#
# With OPENWARE_SECURITY_OUT set, as the winner check sets it, the tool is watched: its programs,
# OPENWARE_NATIVE_APP and OPENWARE_HEADLESS, start under strace, which traces every connection they and
# each process they start attempt, and every program they start. When the session ends, the traces
# become findings in OPENWARE_SECURITY_OUT (recordTraces in interface-native-support.ts). A session
# that cannot watch the tool runs nothing, so the check counts as one that did not run.
# Usage: tests/harness/native-session.sh [--input FILE] [--] command [args...]
set -euo pipefail
shopt -s inherit_errexit

here="$(cd "$(dirname "$0")" && pwd)"

input=""
while [ $# -gt 0 ]; do
	case "$1" in
		--input) input="$2"; shift 2 ;;
		--) shift; break ;;
		*) break ;;
	esac
done
[ $# -gt 0 ] || { echo "usage: $0 [--input FILE] [--] command [args...]" >&2; exit 2; }

session="$(mktemp -d /tmp/native-session.XXXXXX)"
export XDG_RUNTIME_DIR="$session/run"
# Temporary files, such as each test's home folder, go with the session.
export TMPDIR="$session/tmp"
mkdir -p "$XDG_RUNTIME_DIR" "$TMPDIR"
chmod 700 "$XDG_RUNTIME_DIR"
pids=()
# The watched programs, their traces and the accessibility bus's address, once the tool is watched.
watched=""
a11y_bus=""

# Every process started in the session carries its XDG_RUNTIME_DIR, so one left behind, such as an
# app whose test process was killed, is found by it.
leftovers() {
	grep -lszFx "XDG_RUNTIME_DIR=$XDG_RUNTIME_DIR" /proc/[0-9]*/environ 2>/dev/null | cut -d/ -f3
}

# record FOLDER FILE: appends the findings in the traces of FOLDER to FILE.
record() {
	node --input-type=module -e '
		const [support, traces, out, folder, display, ...buses] = process.argv.slice(1);
		const { recordTraces } = await import(support);
		recordTraces(traces, out, { folder, display, buses });
	' "$here/interface-native-support.ts" "$1" "$2" "$session" "${DISPLAY:-}" \
		"${DBUS_SESSION_BUS_ADDRESS:-}" "$a11y_bus"
}

cleanup() {
	for pid in "${pids[@]}"; do kill "$pid" 2>/dev/null || true; done
	[ -n "${DBUS_SESSION_BUS_PID:-}" ] && kill "$DBUS_SESSION_BUS_PID" 2>/dev/null || true
	wait 2>/dev/null || true
	# strace among them: it has written each line as it traced it.
	for pid in $(leftovers || true); do kill -KILL "$pid" 2>/dev/null || true; done
	if [ -n "$watched" ]; then
		record "$watched/traces" "$OPENWARE_SECURITY_OUT" ||
			printf '%s\n' '{"test":"native session","findings":[{"kind":"record","detail":"the traces of the tool could not be read"}]}' \
				>>"$OPENWARE_SECURITY_OUT"
	fi
	rm -rf "$session" 2>/dev/null || true
}
trap cleanup EXIT

wait_for() {
	for _ in $(seq 1 100); do
		if "$@" >/dev/null 2>&1; then return 0; fi
		sleep 0.1
	done
	echo "native session: timed out waiting for: $*" >&2
	return 1
}

# Xvfb picks a free display and writes its number, so sessions started together never share one.
Xvfb -displayfd 3 -screen 0 1600x1000x24 -nolisten tcp 3>"$session/display" >"$session/xvfb.log" 2>&1 &
pids+=($!)
wait_for test -s "$session/display"
export DISPLAY=":$(tr -d '[:space:]' <"$session/display")"
wait_for xdpyinfo
# A window manager, so windows and dialogs take the keyboard focus when clicked, as on a desktop.
openbox >"$session/openbox.log" 2>&1 &
pids+=($!)

eval "$(dbus-launch --sh-syntax)"
/usr/libexec/at-spi-bus-launcher --launch-immediately >"$session/at-spi.log" 2>&1 &
pids+=($!)
a11y() {
	dbus-send --session --print-reply --dest=org.a11y.Bus /org/a11y/bus "$@"
}
wait_for a11y org.a11y.Bus.GetAddress
a11y_bus="$(a11y org.a11y.Bus.GetAddress | sed -n 's/^ *string "\(.*\)"$/\1/p')"
a11y org.freedesktop.DBus.Properties.Set string:org.a11y.Status string:IsEnabled variant:boolean:true >/dev/null

pulseaudio --daemonize=no --exit-idle-time=-1 -n \
	--load="module-native-protocol-unix socket=$XDG_RUNTIME_DIR/pulse-native" \
	--load="module-null-sink sink_name=test_output sink_properties='device.description=\"Test Output\"'" \
	--load="module-null-sink sink_name=test_input_feed sink_properties='device.description=\"Test Input feed\"'" \
	--load="module-remap-source master=test_input_feed.monitor source_name=test_input source_properties='device.description=\"Test Input\"'" \
	>"$session/pulse.log" 2>&1 &
pids+=($!)
export PULSE_SERVER="unix:$XDG_RUNTIME_DIR/pulse-native"
wait_for pactl info
pactl set-default-sink test_output
pactl set-default-source test_input

if [ -n "$input" ]; then
	(while true; do paplay --device=test_input_feed "$input" || sleep 1; done) &
	pids+=($!)
fi

# ALSA devices named as the specs name them, routed to PulseAudio. The app launcher copies this file
# into each test's home folder as .asoundrc, so the session never touches the real one.
cat >"$session/asoundrc" <<'EOF'
pcm.!default { type pulse }
ctl.!default { type pulse }
pcm."Test Output" { type pulse; device test_output; hint { show on; description "Test Output" } }
pcm."Test Input" { type pulse; device test_input; hint { show on; description "Test Input" } }
EOF
export OPENWARE_ALSA_CONFIG="$session/asoundrc"

# What strace traces of a watched program, and how. The program keeps the process id it was started
# with (-D), so a test finds its window by it; strace follows every process it starts (-f), and only
# the traced calls stop it (--seccomp-bpf). Where strace has --kill-on-exit (6.3 on), every process it
# traced ends when strace ends, so a program cannot go on unwatched by ending its strace.
strace_options=(-D -f --seccomp-bpf -qq -e signal=none -s 1024
	-e trace=connect,bind,getsockname,execve,execveat)

# watch NAME PROGRAM FOLDER: writes $watched/bin/NAME, which starts PROGRAM under strace with its trace in
# a new file of FOLDER.
watch() {
	local name="$1" program="$2" folder="$3"
	{
		printf '#!/usr/bin/env bash\n'
		printf 'trace="$(mktemp %q)"\n' "$folder/$name.XXXXXX"
		printf 'exec strace %s-o "$trace" -- %q "$@"\n' "$(printf '%q ' "${strace_options[@]}")" "$program"
	} >"$watched/bin/$name"
	chmod +x "$watched/bin/$name"
}

if [ -n "${OPENWARE_SECURITY_OUT:-}" ]; then
	watched="$session/watched"
	mkdir -p "$watched/bin" "$watched/traces" "$watched/probe"
	# A probe first, through the same strace and the same record: a program that connects to a
	# loopback port and starts another. Without both findings the tool could not be watched.
	unwatched() {
		echo "native session: the tool's connections and programs cannot be watched, so nothing runs: $1" >&2
		cat "$watched/probe.log" 2>/dev/null >&2 || true
		watched=""
		exit 3
	}
	command -v strace >/dev/null || unwatched "strace is not installed"
	if strace --kill-on-exit -o /dev/null -- true 2>/dev/null; then
		strace_options+=(--kill-on-exit)
	fi
	watch probe /bin/bash "$watched/probe"
	"$watched/bin/probe" -c ': </dev/tcp/127.0.0.1/9; exec /bin/true' >"$watched/probe.log" 2>&1 || true
	record "$watched/probe" "$watched/probe.jsonl" >>"$watched/probe.log" 2>&1 || true
	grep -qF '"kind":"connection","detail":"127.0.0.1 port 9"' "$watched/probe.jsonl" 2>/dev/null &&
		grep -qF '"kind":"program","detail":"/bin/true"' "$watched/probe.jsonl" ||
		unwatched "a probe's connection and program start were not recorded"
	if [ -n "${OPENWARE_NATIVE_APP:-}" ]; then
		watch app "$OPENWARE_NATIVE_APP" "$watched/traces"
		export OPENWARE_NATIVE_APP="$watched/bin/app"
	fi
	if [ -n "${OPENWARE_HEADLESS:-}" ]; then
		watch headless "$OPENWARE_HEADLESS" "$watched/traces"
		export OPENWARE_HEADLESS="$watched/bin/headless"
	fi
fi

"$@"
