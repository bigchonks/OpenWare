import json
from pathlib import Path

import pytest

from openware_harness.bench.fuel import TICK_NS, ProgramError, _FixedRandom, count
from openware_harness.bench.runner import _executable
from openware_harness.bench.stats import exact

IMPORTS = """
  (import "wasi_snapshot_preview1" "environ_sizes_get" (func $environ_sizes_get (param i32 i32) (result i32)))
  (import "wasi_snapshot_preview1" "random_get" (func $random_get (param i32 i32) (result i32)))
  (import "wasi_snapshot_preview1" "clock_time_get" (func $clock_time_get (param i32 i64 i32) (result i32)))
  (import "wasi_snapshot_preview1" "fd_write" (func $fd_write (param i32 i32 i32 i32) (result i32)))
  (import "wasi_snapshot_preview1" "path_open" (func $path_open (param i32 i32 i32 i32 i32 i64 i64 i32 i32) (result i32)))
  (import "wasi_snapshot_preview1" "fd_read" (func $fd_read (param i32 i32 i32 i32) (result i32)))
  (import "wasi_snapshot_preview1" "proc_exit" (func $proc_exit (param i32)))
  (memory (export "memory") 1)
"""
SPIN = 6  # instructions per spin; loop markers cost no fuel
# Spins 1,000 times as setup, stops there when any environment variable is set, then spins as many
# times as its first random byte and prints its random bytes and the clock.
RANDOM_WORK = f"""(module {IMPORTS}
  (func $spin (param $n i32)
    (loop $again
      (local.set $n (i32.sub (local.get $n) (i32.const 1)))
      (br_if $again (local.get $n))))
  (func (export "_start")
    (call $spin (i32.const 1000))
    (drop (call $environ_sizes_get (i32.const 0) (i32.const 4)))
    (if (i32.load (i32.const 0)) (then (return)))
    (drop (call $random_get (i32.const 16) (i32.const 4)))
    (drop (call $clock_time_get (i32.const 0) (i64.const 1) (i32.const 20)))
    (call $spin (i32.add (i32.load8_u (i32.const 16)) (i32.const 1)))
    (i32.store (i32.const 32) (i32.const 16))
    (i32.store (i32.const 36) (i32.const 12))
    (drop (call $fd_write (i32.const 1) (i32.const 32) (i32.const 1) (i32.const 40)))))
"""
# Opens input.txt in the first preopened directory and prints up to 64 bytes of it.
READ_INPUT = f"""(module {IMPORTS}
  (data (i32.const 100) "input.txt")
  (func (export "_start")
    (if (call $path_open (i32.const 3) (i32.const 0) (i32.const 100) (i32.const 9)
          (i32.const 0) (i64.const 2) (i64.const 0) (i32.const 0) (i32.const 0))
      (then (call $proc_exit (i32.const 2))))
    (i32.store (i32.const 200) (i32.const 300))
    (i32.store (i32.const 204) (i32.const 64))
    (drop (call $fd_read (i32.load (i32.const 0)) (i32.const 200) (i32.const 1) (i32.const 208)))
    (i32.store (i32.const 204) (i32.load (i32.const 208)))
    (drop (call $fd_write (i32.const 1) (i32.const 200) (i32.const 1) (i32.const 212)))))
"""


def program(tmp_path: Path, text: str) -> Path:
    path = tmp_path / "program.wat"
    path.write_text(text)
    return path


def test_the_same_program_counts_the_same_fuel_with_fixed_random_numbers_and_clocks(
    tmp_path: Path,
) -> None:
    path = program(tmp_path, RANDOM_WORK)
    first, second = count(path, []), count(path, [])
    assert first == second
    expected = _FixedRandom().take(4) + TICK_NS.to_bytes(8, "little")
    assert first["output"] == expected.decode(errors="replace")
    spins = expected[0] + 1
    assert SPIN * spins <= first["fuel"] < SPIN * spins + 50, "setup is not counted"
    assert first["setup_fuel"] >= SPIN * 1000


def test_inputs_are_readable_through_their_directory(tmp_path: Path) -> None:
    (tmp_path / "input.txt").write_text("page data")
    assert count(program(tmp_path, READ_INPUT), [str(tmp_path / "input.txt")])["output"] == (
        "page data"
    )


@pytest.mark.parametrize(
    ("body", "message"),
    [("unreachable", "unreachable"), ("(call $proc_exit (i32.const 3))", "exit code 3")],
)
def test_a_failing_program_is_reported(tmp_path: Path, body: str, message: str) -> None:
    path = program(tmp_path, f'(module {IMPORTS} (func (export "_start") {body}))')
    with pytest.raises(ProgramError, match=message):
        count(path, [])


def test_the_program_is_found_in_cargo_messages() -> None:
    def artifact(name: str, executable: str | None) -> str:
        target = {"name": name, "kind": ["bench"]}
        return json.dumps(
            {"reason": "compiler-artifact", "target": target, "executable": executable}
        )

    messages = "\n".join(
        [
            artifact("example-core", None),
            "   Compiling example-core",
            artifact("adler32", "/w/base/target/adler32-1.wasm"),
        ]
    )
    assert _executable(messages.encode(), "adler32") == "/w/base/target/adler32-1.wasm"
    assert _executable(messages.encode(), "other") is None


def test_an_exact_count_has_no_noise() -> None:
    faster = exact(200, 100)
    assert (faster.ratio, faster.p_value) == (2.0, 0.0)
    assert faster.faster(1.05, 0.01)
    same = exact(100, 100)
    assert (same.ratio, same.p_value) == (1.0, 1.0)
    assert not same.worse(0.05, 0.01)
