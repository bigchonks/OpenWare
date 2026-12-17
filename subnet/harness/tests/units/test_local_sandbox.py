from collections.abc import Iterator
from pathlib import Path

import pytest

from openware_harness.local import sandbox
from openware_harness.local.sandbox import Access, Sandbox


@pytest.fixture
def active(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[Sandbox]:
    work = tmp_path / "work"
    (work / "home").mkdir(parents=True)
    found = Sandbox(
        user="openware-sandbox",
        uid=1500,
        gid=1500,
        work=work,
        rustup=Path("/opt/toolchains/rustup"),
        cargo_bin=Path("/opt/toolchains/cargo/bin"),
        browsers=Path("/opt/toolchains/ms-playwright"),
        programs={"nsenter": "/x/nsenter", "unshare": "/x/unshare", "setpriv": "/x/setpriv"},
    )
    monkeypatch.setattr(sandbox, "_active", found)
    monkeypatch.setattr(sandbox, "ensure_namespace", lambda: None)
    monkeypatch.setattr(
        sandbox, "find_program", lambda argv, path=None: [f"/bin/{argv[0]}", *argv[1:]]
    )
    yield found


def test_without_a_sandbox_commands_run_as_the_caller(tmp_path: Path) -> None:
    sandbox.deconfigure()
    argv, env = sandbox.command(("node", "x.js"), tmp_path, {"A": "1"})
    assert argv[1:] == ["x.js"] and env == {"A": "1"}
    assert sandbox.access_for(("node",), tmp_path) is Access.HOST


def test_commands_outside_the_work_folder_run_as_the_caller(
    active: Sandbox, tmp_path: Path
) -> None:
    owner = tmp_path / "owner"
    owner.mkdir()
    assert sandbox.access_for(("node", "x.js"), owner) is Access.HOST
    argv, env = sandbox.command(("node", "x.js"), owner, {"HOME": "/root"})
    assert argv == ["/bin/node", "x.js"] and env == {"HOME": "/root"}


def test_a_tree_command_runs_isolated_as_the_sandbox_user(active: Sandbox) -> None:
    tree = active.work / "cache/bases/abc/repo"
    tree.mkdir(parents=True)
    argv, env = sandbox.command(("node", "x.js"), tree, {"HOME": "/root", "UV": "1", "LANG": "C"})
    assert argv[:3] == ["/x/nsenter", "--net=/run/netns/openware-sandbox", "--"]
    assert argv[3:9] == ["/x/unshare", "--pid", "--fork", "--kill-child", "--mount-proc", "--"]
    script = argv[11]
    assert "mount -t tmpfs" in script and "/tmp" in script and "/dev/shm" in script
    assert "--reuid=1500 --regid=1500 --clear-groups" in script and "--no-new-privs" in script
    assert argv[-2:] == ["/bin/node", "x.js"]
    assert env["HOME"] == str(active.home) and env["USER"] == "openware-sandbox"
    assert env["PATH"].startswith("/opt/toolchains/cargo/bin")
    assert env["RUSTUP_HOME"] == "/opt/toolchains/rustup"
    assert env["CARGO_HOME"] == str(active.home / ".cargo")
    assert env["LANG"] == "C" and "UV" not in env


@pytest.mark.parametrize(
    "argv",
    [("pnpm", "install", "--frozen-lockfile"), ("bash", "scripts/native-vendor.sh")],
)
def test_fetching_dependencies_keeps_the_network(active: Sandbox, argv: tuple[str, ...]) -> None:
    assert sandbox.access_for(argv, active.work) is Access.NETWORK
    wrapped, _ = sandbox.command(argv, active.work, {})
    assert wrapped[0] == "/x/unshare" and "/x/nsenter" not in wrapped


def test_an_explicit_access_wins(active: Sandbox) -> None:
    argv, _ = sandbox.command(("claude",), active.work, {}, Access.HOST)
    assert argv == ["/bin/claude"]


def test_reachable_needs_every_folder_open_to_others(tmp_path: Path) -> None:
    hidden = tmp_path / "hidden"
    inside = hidden / "inside"
    inside.mkdir(parents=True)
    hidden.chmod(0o700)
    try:
        assert not sandbox.reachable(inside, gid=4242)
    finally:
        hidden.chmod(0o755)
    assert sandbox.reachable(Path("/usr/bin"), gid=4242)


def test_a_command_writes_only_its_tree_and_its_output_folders(active: Sandbox) -> None:
    tree = active.work / "cache/work/7/tree"
    cache = active.work / "cache/work/7/check/vitest-cache"
    tree.mkdir(parents=True)
    argv, _ = sandbox.command(("node", "x.js"), tree, {}, writes=(cache, cache / "inner"))
    script = argv[11]
    binds = [
        f"mount --bind {active.work} {active.work}",
        f"mount --bind {cache} {cache}",
        f"mount --bind {tree} {tree}",
        f"mount -o remount,bind,ro {active.work}",
    ]
    assert [
        step for step in script.split(" && ") if "mount --bind" in step or "ro " in step
    ] == binds
    assert cache.is_dir(), "a folder a command writes to is made for it"
    assert f"mount --bind {cache / 'inner'}" not in script
    assert f"tmpfs {active.home}" in script and ".gitconfig" in script


def test_a_command_with_the_network_writes_the_shared_home_and_no_other_place(
    active: Sandbox,
) -> None:
    repo = active.work / "cache/bases/abc/repo"
    store = active.work / "cache/pnpm-store"
    repo.mkdir(parents=True)
    argv, _ = sandbox.command(("pnpm", "install"), repo, {}, writes=(store,))
    script = argv[8]
    assert f"mount --bind {active.home} {active.home}" in script
    assert f"mount --bind {store} {store}" in script and f"tmpfs {active.home}" not in script


def test_the_work_folder_itself_and_paths_outside_it_are_never_writable(
    active: Sandbox, tmp_path: Path
) -> None:
    tree = active.work / "cache/work/1/tree"
    found = sandbox.writable(
        active, Access.ISOLATED, tree, (active.work, tmp_path / "elsewhere", tree / "dist")
    )
    assert found == [tree]


def test_a_finished_folder_is_sealed_but_for_the_caches_it_keeps(
    active: Sandbox, monkeypatch: pytest.MonkeyPatch
) -> None:
    owned: list[tuple[Path, int, int]] = []
    monkeypatch.setattr(sandbox, "_own", lambda path, uid, gid: owned.append((path, uid, gid)))
    folder = active.work / "cache/bases/abc/repo/node_modules"
    package = folder / ".pnpm/x/index.js"
    package.parent.mkdir(parents=True)
    package.write_text("x")
    package.chmod(0o6775)
    (folder / ".pnpm").chmod(0o2775)
    (folder / "x").symlink_to(".pnpm/x")
    folder.chmod(0o2775)

    sandbox.seal(folder, (".cache",))
    assert package.stat().st_mode & 0o7777 == 0o755, "no group write, and no set-ID bit"
    assert (folder / ".pnpm").stat().st_mode & 0o7777 == 0o2755
    assert folder.stat().st_mode & 0o7777 == 0o2755
    assert (folder / ".cache").stat().st_mode & 0o020, "a cache stays writable"
    sealed = {folder, folder / ".pnpm", package.parent, package}
    assert {path for path, _, _ in owned} == {*sealed, folder / ".cache"}
    assert {(uid, gid) for _, uid, gid in owned} == {(0, active.gid)}


def test_nothing_is_sealed_without_the_sandbox_or_outside_its_work_folder(
    active: Sandbox, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    outside = tmp_path / "outside"
    outside.mkdir()
    outside.chmod(0o775)
    sandbox.seal(outside)
    assert outside.stat().st_mode & 0o020
    monkeypatch.setattr(sandbox, "_active", None)
    inside = active.work / "cache/x"
    inside.mkdir(parents=True)
    inside.chmod(0o775)
    sandbox.seal(inside)
    assert inside.stat().st_mode & 0o020


def test_a_shared_cache_takes_new_entries_and_keeps_the_sealed_ones(
    active: Sandbox, monkeypatch: pytest.MonkeyPatch
) -> None:
    owned: list[Path] = []
    monkeypatch.setattr(sandbox, "_own", lambda path, uid, gid: owned.append(path))
    turbo = active.work / "cache/turbo"
    turbo.mkdir(parents=True)
    entry = turbo / "abc.tar.zst"
    entry.write_text("x")
    entry.chmod(0o664)
    sandbox.seal_entries(turbo)
    assert entry.stat().st_mode & 0o777 == 0o644
    assert turbo.stat().st_mode & 0o7777 == 0o3775, "the group adds entries; the sticky bit keeps"
    assert turbo in owned


def test_a_tree_is_handed_over_without_the_files_in_it(
    active: Sandbox, monkeypatch: pytest.MonkeyPatch
) -> None:
    owned: list[tuple[Path, int, int]] = []
    monkeypatch.setattr(sandbox, "_own", lambda path, uid, gid: owned.append((path, uid, gid)))
    repo = active.work / "cache/bases/abc/repo"
    (repo / "node_modules").mkdir(parents=True)
    sandbox.hand_over(repo)
    assert owned == [(repo, active.uid, active.gid)]
