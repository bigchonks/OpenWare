"""The development sim's sandbox for the commands of its checks.

With the sandbox on, a command whose working folder lies in the sim's work folder runs as an
unprivileged user, in namespaces of its own: a process namespace that ends every process the command
leaves behind, private /tmp, /var/tmp and /dev/shm, a /proc that shows only its own processes, and a
network namespace with loopback only. The owner's files under /root stay out of reach, and so does
the network. Installing dependencies keeps the machine's network, as the sandbox user.

The work folder is read-only to a command but for the tree it runs in and the folders it writes its
output to (`writable`): built bases, the package store, other checks and the sim's records stay as
they are, whatever a submission's code does. A command without the network gets a home folder of its
own, empty, so nothing it leaves there reaches a later command.

The sim turns it on from sandbox.json in its data folder (`configure`). A miner's own check and the
tests leave it off, and every command then runs as the caller.
"""

import os
import shlex
import shutil
import stat
import subprocess
import sys
from collections.abc import Collection, Iterable, Iterator, Sequence
from contextlib import contextmanager
from dataclasses import dataclass
from enum import Enum
from pathlib import Path

from openware_shared.errors import ErrorCode, HarnessError

NAMESPACE = "openware-sandbox"
NETNS = Path("/run/netns")
PRIVATE_FOLDERS = ("/tmp", "/var/tmp", "/dev/shm")
NETWORK_COMMANDS = frozenset({("pnpm", "install"), ("bash", "scripts/native-vendor.sh")})
"""Commands that fetch dependencies the owner's lockfiles name. They run no code of the tree."""
DROPPED = frozenset(
    {
        "VIRTUAL_ENV",
        "UV",
        "UV_RUN_RECURSION_DEPTH",
        "INVOCATION_ID",
        "JOURNAL_STREAM",
        "SYSTEMD_EXEC_PID",
        "MEMORY_PRESSURE_WATCH",
        "MEMORY_PRESSURE_WRITE",
        "XDG_RUNTIME_DIR",
        "TMPDIR",
    }
)
SYSTEM_PATH = ("/usr/local/bin", "/usr/bin", "/bin")
UMASK = 0o002
"""Files the sim writes in its work folder stay writable for the sandbox user's group."""


class Access(Enum):
    HOST = "host"
    """As the caller, as without a sandbox."""
    NETWORK = "network"
    """As the sandbox user, with the machine's network."""
    ISOLATED = "isolated"
    """As the sandbox user, with loopback only."""


@dataclass(frozen=True, slots=True)
class Sandbox:
    user: str
    uid: int
    gid: int
    work: Path
    """Commands whose working folder lies here run sandboxed."""
    rustup: Path
    cargo_bin: Path
    browsers: Path
    programs: dict[str, str]
    """Absolute paths of nsenter, unshare and setpriv."""

    @property
    def home(self) -> Path:
        return self.work / "home"

    @property
    def path(self) -> str:
        return os.pathsep.join((str(self.cargo_bin), *SYSTEM_PATH))


_active: Sandbox | None = None


def active() -> Sandbox | None:
    return _active


def _config_error(message: str) -> HarnessError:
    return HarnessError(ErrorCode.VALIDATOR_CONFIG, f"Sandbox: {message}")


def reachable(path: Path, gid: int) -> bool:
    """Whether a user that is neither root nor the owner can reach `path`: every folder above it
    lets others, or the user's group, pass through."""
    for folder in (path, *path.parents):
        mode = folder.stat()
        if not (
            mode.st_mode & stat.S_IXOTH or (mode.st_gid == gid and mode.st_mode & stat.S_IXGRP)
        ):
            return False
    return True


def _toolchain(variable: str, default: Path) -> Path:
    return Path(os.environ.get(variable) or default).resolve()


def ensure_namespace() -> None:
    """The network namespace the isolated commands share, with loopback up and nothing else. It
    lives under /run, so a restart of the machine removes it and the next command makes it again."""
    if (NETNS / NAMESPACE).exists():
        return
    subprocess.run(["ip", "netns", "add", NAMESPACE], capture_output=True, check=False)
    made = subprocess.run(
        ["ip", "-n", NAMESPACE, "link", "set", "lo", "up"],
        capture_output=True,
        text=True,
        check=False,
    )
    if made.returncode != 0:
        raise _config_error(f"cannot make the network namespace {NAMESPACE}: {made.stderr}")


def configure(user: str, work: Path) -> Sandbox:
    """Turns the sandbox on for this process: commands in `work` run as `user`. The toolchains are
    the caller's own, found as its Cargo, rustup and Playwright find them, and must be reachable by
    `user`, as scripts/devsim-sandbox.sh leaves them."""
    global _active  # noqa: PLW0603
    if sys.platform != "linux":
        raise _config_error("runs on Linux only")
    if os.geteuid() != 0:
        raise _config_error("must be started by root")
    import pwd  # noqa: PLC0415

    try:
        entry = pwd.getpwnam(user)
    except KeyError:
        raise _config_error(f"no user named {user}; run scripts/devsim-sandbox.sh") from None
    home = Path.home()
    cargo_home = _toolchain("CARGO_HOME", home / ".cargo")
    sandbox = Sandbox(
        user=user,
        uid=entry.pw_uid,
        gid=entry.pw_gid,
        work=work.resolve(),
        rustup=_toolchain("RUSTUP_HOME", home / ".rustup"),
        cargo_bin=(cargo_home / "bin").resolve(),
        browsers=_toolchain("PLAYWRIGHT_BROWSERS_PATH", home / ".cache" / "ms-playwright"),
        programs={name: shutil.which(name) or "" for name in ("nsenter", "unshare", "setpriv")},
    )
    missing = [name for name, found in sandbox.programs.items() if not found]
    if missing:
        raise _config_error(f"{', '.join(missing)} not found")
    needed = (sandbox.work, sandbox.home, sandbox.rustup, sandbox.cargo_bin, sandbox.browsers)
    hidden = [
        str(path) for path in needed if not path.exists() or not reachable(path, entry.pw_gid)
    ]
    if hidden:
        raise _config_error(
            f"{user} cannot reach {', '.join(hidden)}; run scripts/devsim-sandbox.sh"
        )
    os.umask(UMASK)
    ensure_namespace()
    _active = sandbox
    return sandbox


def deconfigure() -> None:
    """Turns the sandbox off again, for tests."""
    global _active  # noqa: PLW0603
    _active = None


def access_for(argv: Sequence[str], cwd: Path) -> Access:
    """How a command runs: sandboxed when its working folder lies in the sandbox's work folder,
    with the network only to fetch dependencies."""
    sandbox = _active
    if sandbox is None or not cwd.resolve().is_relative_to(sandbox.work):
        return Access.HOST
    return Access.NETWORK if tuple(argv[:2]) in NETWORK_COMMANDS else Access.ISOLATED


def find_program(argv: Sequence[str], path: str | None = None) -> list[str]:
    """argv with its program found on `path`, or on the caller's PATH when None, so `pnpm` finds
    pnpm.cmd on Windows."""
    found = shutil.which(argv[0], path=path)
    if found is None:
        raise HarnessError(ErrorCode.VALIDATOR_CONFIG, f"{argv[0]} is not installed or not on PATH")
    return [found, *argv[1:]]


def environment(sandbox: Sandbox, env: dict[str, str]) -> dict[str, str]:
    """The caller's settings for the command, with the sandbox user's home and toolchains."""
    home = sandbox.home
    inside = {key: value for key, value in env.items() if key not in DROPPED}
    inside.update(
        HOME=str(home),
        USER=sandbox.user,
        LOGNAME=sandbox.user,
        PATH=sandbox.path,
        CARGO_HOME=str(home / ".cargo"),
        RUSTUP_HOME=str(sandbox.rustup),
        PLAYWRIGHT_BROWSERS_PATH=str(sandbox.browsers),
        XDG_CONFIG_HOME=str(home / ".config"),
        XDG_CACHE_HOME=str(home / ".cache"),
        XDG_DATA_HOME=str(home / ".local/share"),
        XDG_STATE_HOME=str(home / ".local/state"),
    )
    return inside


def writable(sandbox: Sandbox, how: Access, cwd: Path, writes: Iterable[Path] = ()) -> list[Path]:
    """The folders of the work folder that a sandboxed command may write: the tree it runs in, the
    folders it writes its output to, and for a command with the network the sandbox user's home,
    where installers keep what they fetched. Never the work folder itself. A folder inside another
    of them is left out, as the outer one holds it."""
    found = {path.resolve() for path in (cwd, *writes)}
    if how is Access.NETWORK:
        found.add(sandbox.home)
    inside = sorted(
        path for path in found if path.is_relative_to(sandbox.work) and path != sandbox.work
    )
    return [
        path
        for path in inside
        if not any(path.is_relative_to(other) for other in inside if other != path)
    ]


def _inner_script(sandbox: Sandbox, how: Access, writes: list[Path]) -> str:
    """Run as root inside the new namespaces: empty private folders, the work folder read-only but
    for `writes`, a home of its own for a command without the network, then the command as the
    sandbox user, with no capabilities and no way to gain any."""
    work, home = shlex.quote(str(sandbox.work)), shlex.quote(str(sandbox.home))
    steps = [
        f"mount -t tmpfs -o mode=1777,nosuid,nodev tmpfs {folder}" for folder in PRIVATE_FOLDERS
    ]
    steps.append(f"mount --bind {work} {work}")
    steps += [f"mount --bind {shlex.quote(str(path))} {shlex.quote(str(path))}" for path in writes]
    if how is Access.ISOLATED:
        owner = f"uid={sandbox.uid},gid={sandbox.gid}"
        steps.append(f"mount -t tmpfs -o mode=700,{owner},nosuid,nodev tmpfs {home}")
        # Trees are the sim's, so git would refuse them as another user's.
        steps.append(f"printf '[safe]\\n\\tdirectory = *\\n' >{home}/.gitconfig")
    steps.append(f"mount -o remount,bind,ro {work}")
    drop = (
        f"exec {sandbox.programs['setpriv']} --reuid={sandbox.uid} --regid={sandbox.gid} "
        "--clear-groups --inh-caps=-all --bounding-set=-all --no-new-privs --"
    )
    return " && ".join(steps) + f' && {drop} "$@"'


def command(
    argv: Sequence[str],
    cwd: Path,
    env: dict[str, str],
    access: Access | None = None,
    writes: Iterable[Path] = (),
) -> tuple[list[str], dict[str, str]]:
    """The program and settings that run `argv` in `cwd` as `access` says, or as `access_for` does
    when it is None. A sandboxed command may write `cwd` and the folders in `writes`, which are
    made if missing, and nothing else of the work folder."""
    how = access_for(argv, cwd) if access is None else access
    sandbox = _active
    if how is Access.HOST or sandbox is None:
        return find_program(argv), env
    network = []
    if how is Access.ISOLATED:
        ensure_namespace()
        network = [sandbox.programs["nsenter"], f"--net={NETNS / NAMESPACE}", "--"]
    folders = writable(sandbox, how, cwd, writes)
    for folder in folders:
        folder.mkdir(parents=True, exist_ok=True)
    wrapped = [
        *network,
        sandbox.programs["unshare"],
        "--pid", "--fork", "--kill-child", "--mount-proc",
        "--",
        "/bin/sh", "-c", _inner_script(sandbox, how, folders), NAMESPACE,
        *find_program(argv, sandbox.path),
    ]  # fmt: skip
    return wrapped, environment(sandbox, env)


def _sandboxed(path: Path) -> Sandbox | None:
    """The active sandbox when `path` lies in its work folder."""
    sandbox = _active
    if sandbox is None or not path.resolve().is_relative_to(sandbox.work):
        return None
    return sandbox


def _own(path: Path, uid: int, gid: int) -> None:
    if sys.platform != "win32":
        os.chown(path, uid, gid, follow_symlinks=False)


def _make_roots(path: Path, sandbox: Sandbox) -> None:
    """One file or folder made root's, readable by the sandbox user's group and writable by
    nobody else. A link is left as it is: what it leads to has its own owner."""
    found = path.lstat()
    if stat.S_ISLNK(found.st_mode):
        return
    _own(path, 0, sandbox.gid)
    kept = 0o3755 if stat.S_ISDIR(found.st_mode) else 0o755
    path.chmod(found.st_mode & kept)


def _make_tree_roots(folder: Path, sandbox: Sandbox, skipped: Collection[str] = ()) -> None:
    """`folder` and everything in it made root's, but its entries named in `skipped`. The folder
    goes last, so a folder that is root's has nothing left to seal."""
    for top, folders, files in os.walk(folder):
        if Path(top) == folder:
            folders[:] = [name for name in folders if name not in skipped]
        for name in (*folders, *files):
            if Path(top) != folder or name not in skipped:
                _make_roots(Path(top) / name, sandbox)
    _make_roots(folder, sandbox)


def sealed(folder: Path) -> bool:
    """Whether `folder` is root's and closed to its group, as `seal` leaves it."""
    found = folder.stat()
    return found.st_uid == 0 and not found.st_mode & stat.S_IWGRP


def seal(folder: Path, keep: Collection[str] = ()) -> None:
    """Makes a finished folder of the work folder, such as a base's installed dependencies,
    read-only to the sandbox user: it and everything in it become root's, which the sandbox
    user's group still reads. The entries named in `keep` stay writable, and are made when
    missing: caches that the tree's own tools write later. Nothing happens without the sandbox,
    outside its work folder, or for a folder sealed already."""
    sandbox = _sandboxed(folder)
    if sandbox is None or not folder.is_dir():
        return
    for name in keep:
        cache = folder / name
        if not cache.exists():
            cache.mkdir()
            _own(cache, 0, sandbox.gid)
            cache.chmod(0o2775)
    if not sealed(folder):
        _make_tree_roots(folder, sandbox, keep)


def seal_entries(folder: Path) -> None:
    """Makes each entry of a shared cache folder read-only to the sandbox user while the folder
    takes new ones, as each base build adds to the turbo cache. The folder becomes root's with
    the sticky bit: the sandbox user's group adds entries but cannot remove or replace one."""
    sandbox = _sandboxed(folder)
    if sandbox is None or not folder.is_dir():
        return
    for entry in folder.iterdir():
        if entry.is_symlink():
            continue
        if entry.is_dir():
            if not sealed(entry):
                _make_tree_roots(entry, sandbox)
        elif entry.stat().st_uid != 0 or entry.stat().st_mode & 0o022:
            _make_roots(entry, sandbox)
    _own(folder, 0, sandbox.gid)
    folder.chmod(0o3775)


def hand_over(folder: Path) -> None:
    """Makes `folder` itself, not what is in it, the sandbox user's. The sandbox user writes the
    trees the sim lays out through its group; Docker packaging, which runs as that user too,
    counts a tree whose folder is the user's as given, and so leaves the owners of the files in
    it, such as sealed dependencies, as they are."""
    sandbox = _sandboxed(folder)
    if sandbox is not None and folder.is_dir():
        _own(folder, sandbox.uid, sandbox.gid)


@contextmanager
def network_of(cwd: Path) -> Iterator[None]:
    """This thread in the network of the commands run in `cwd`, so it reaches a server one of them
    started on loopback. Only the calling thread moves; the rest of the process stays put."""
    if sys.platform != "linux" or access_for(("",), cwd) is not Access.ISOLATED:
        yield
        return
    ensure_namespace()
    with Path("/proc/thread-self/ns/net").open() as own, (NETNS / NAMESPACE).open() as sandboxed:
        os.setns(sandboxed.fileno(), os.CLONE_NEWNET)
        try:
            yield
        finally:
            os.setns(own.fileno(), os.CLONE_NEWNET)
