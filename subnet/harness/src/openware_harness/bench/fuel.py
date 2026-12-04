"""Counts the fuel of a WebAssembly benchmark program inside the sandbox:
`python -m openware_harness.bench.fuel <out.json> <program.wasm> [input ...]`.

Fuel is the number of WebAssembly instructions wasmtime runs. WASI's random numbers and clocks are
fixed, so the same program counts the same fuel on every machine."""

import hashlib
import json
import sys
import tempfile
from dataclasses import dataclass
from pathlib import Path
from typing import TypedDict

import wasmtime

WASI = "wasi_snapshot_preview1"
SETUP_ONLY = "OPENWARE_SETUP_ONLY"
MAX_FUEL = 10**13
OUTPUT_LIMIT = 100_000
TICK_NS = 1_000_000


class ProgramError(Exception):
    pass


class _FixedRandom:
    """A fixed byte stream in place of WASI's random numbers, which seed Rust's HashMap."""

    def __init__(self) -> None:
        self.block = 0

    def take(self, length: int) -> bytes:
        out = bytearray()
        while len(out) < length:
            out += hashlib.sha256(self.block.to_bytes(8, "little")).digest()
            self.block += 1
        return bytes(out[:length])


def _fixed_wasi(linker: wasmtime.Linker) -> None:
    random, clock = _FixedRandom(), [0]
    i32, i64 = wasmtime.ValType.i32(), wasmtime.ValType.i64()

    def random_get(caller: wasmtime.Caller, pointer: int, length: int) -> int:
        memory = caller.get("memory")
        assert isinstance(memory, wasmtime.Memory)
        memory.write(caller, random.take(length), pointer)
        return 0

    def clock_time_get(caller: wasmtime.Caller, _clock: int, _precision: int, pointer: int) -> int:
        clock[0] += TICK_NS
        memory = caller.get("memory")
        assert isinstance(memory, wasmtime.Memory)
        memory.write(caller, clock[0].to_bytes(8, "little"), pointer)
        return 0

    linker.allow_shadowing = True
    linker.define_func(
        WASI, "random_get", wasmtime.FuncType([i32, i32], [i32]), random_get, access_caller=True
    )
    linker.define_func(
        WASI,
        "clock_time_get",
        wasmtime.FuncType([i32, i64, i32], [i32]),
        clock_time_get,
        access_caller=True,
    )


class Count(TypedDict):
    fuel: int
    setup_fuel: int
    output: str


@dataclass(frozen=True, slots=True)
class Run:
    fuel: int
    output: str


def run(engine: wasmtime.Engine, module: wasmtime.Module, inputs: list[str], setup: bool) -> Run:
    linker = wasmtime.Linker(engine)
    linker.define_wasi()
    _fixed_wasi(linker)
    store = wasmtime.Store(engine)
    with tempfile.TemporaryDirectory() as scratch:
        wasi = wasmtime.WasiConfig()
        wasi.argv = ["bench", *inputs]
        wasi.env = [(SETUP_ONLY, "1")] if setup else []
        for directory in sorted({str(Path(p).parent) for p in inputs}):
            wasi.preopen_dir(directory, directory, fs_mutable=False)
        stdout, stderr = Path(scratch, "stdout"), Path(scratch, "stderr")
        wasi.stdout_file, wasi.stderr_file = str(stdout), str(stderr)
        store.set_wasi(wasi)
        store.set_fuel(MAX_FUEL)
        try:
            start = linker.instantiate(store, module).exports(store)["_start"]
            assert isinstance(start, wasmtime.Func)
            start(store)
        except wasmtime.ExitTrap as exit_trap:
            if exit_trap.code != 0:
                raise ProgramError(f"exit code {exit_trap.code}: {_tail(stderr)}") from None
        except (wasmtime.Trap, wasmtime.WasmtimeError) as error:
            raise ProgramError(f"{error}\n{_tail(stderr)}") from None
        output = stdout.read_bytes()[:OUTPUT_LIMIT].decode(errors="replace")
    return Run(MAX_FUEL - store.get_fuel(), output)


def _tail(path: Path) -> str:
    return path.read_bytes()[-2000:].decode(errors="replace") if path.exists() else ""


def count(program: Path, inputs: list[str]) -> Count:
    """The fuel of the work after setup: a full run less a run that stops after setup."""
    config = wasmtime.Config()
    config.consume_fuel = True
    engine = wasmtime.Engine(config)
    module = wasmtime.Module.from_file(engine, str(program))
    setup = run(engine, module, inputs, setup=True)
    full = run(engine, module, inputs, setup=False)
    return {"fuel": full.fuel - setup.fuel, "setup_fuel": setup.fuel, "output": full.output}


def main() -> None:
    out, program, *inputs = sys.argv[1:]
    try:
        result = count(Path(program), inputs)
    except ProgramError as error:
        sys.exit(f"The benchmark program failed: {error}")
    Path(out).write_text(json.dumps(result))


if __name__ == "__main__":
    main()
