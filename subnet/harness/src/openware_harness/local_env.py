"""The loader lives in openware_shared so that programs without the harness can read the same file."""

from openware_shared.local_env import LOCAL_ENV, load_local_env, parse_env

__all__ = ["LOCAL_ENV", "load_local_env", "parse_env"]
