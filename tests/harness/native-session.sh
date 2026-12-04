#!/usr/bin/env bash
# Runs a command in a desktop session for native tools: a virtual display with a window manager, the
# session and accessibility buses, and PulseAudio with the test devices the native specs name. Test Output is a
# sink that tests record, and Test Input a source that plays --input in a loop.
# Usage: tests/harness/native-session.sh [--input FILE] [--] command [args...]
set -euo pipefail
shopt -s inherit_errexit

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

# Every process started in the session carries its XDG_RUNTIME_DIR, so one left behind, such as an
# app whose test process was killed, is found by it.
leftovers() {
	grep -lszFx "XDG_RUNTIME_DIR=$XDG_RUNTIME_DIR" /proc/[0-9]*/environ 2>/dev/null | cut -d/ -f3
}

cleanup() {
	for pid in "${pids[@]}"; do kill "$pid" 2>/dev/null || true; done
	[ -n "${DBUS_SESSION_BUS_PID:-}" ] && kill "$DBUS_SESSION_BUS_PID" 2>/dev/null || true
	wait 2>/dev/null || true
	for pid in $(leftovers || true); do kill -KILL "$pid" 2>/dev/null || true; done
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

"$@"
