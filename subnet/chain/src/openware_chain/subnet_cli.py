"""openware-subnet: registers the subnet and keeps it on the settings in product/chain.yaml."""

import argparse
import sys
from pathlib import Path

import bittensor as bt

from openware_chain.chain import ChainCallError
from openware_chain.keys import Keys, dev_keys, wallet_keys
from openware_chain.subnet_setup import SetupError, SubnetOwner, Validator, setup, status
from openware_shared.chain_settings import load_hyperparameters
from openware_shared.repo import find_root


def _owner_keys(args: argparse.Namespace) -> Keys:
    """`setup` signs with the owner coldkey; `status` only reads, so it leaves the coldkey locked."""
    if args.dev_uri:
        return dev_keys(args.dev_uri)
    if not args.wallet_name:
        raise SetupError("Pass --wallet-name or, on a local chain, --dev-uri")
    return wallet_keys(
        args.wallet_name, args.wallet_hotkey, args.wallet_path, coldkey=args.command == "setup"
    )


def _validator(args: argparse.Namespace) -> Validator | None:
    if args.validator_ss58:
        return Validator(args.validator_ss58, args.validator_stake, args.max_validator_cost)
    if args.validator_hotkey:
        hotkey = wallet_keys(args.wallet_name, args.validator_hotkey, args.wallet_path)
        return Validator(hotkey.hotkey_ss58, args.validator_stake, args.max_validator_cost)
    return None


def parser() -> argparse.ArgumentParser:
    common = argparse.ArgumentParser(add_help=False)
    common.add_argument(
        "--network", required=True, help="test, finney, local, or a ws:// or wss:// endpoint"
    )
    common.add_argument("--wallet-name", help="The owner's wallet")
    common.add_argument(
        "--wallet-hotkey", default="default", help="The hotkey that becomes the subnet owner hotkey"
    )
    common.add_argument("--wallet-path", type=Path, help="Wallet directory (default: ~/.bittensor)")
    common.add_argument("--dev-uri", help="Owner keys from a development URI, local chains only")
    common.add_argument("--netuid", type=int, help="Needed only if the coldkey owns several")

    main = argparse.ArgumentParser(prog="openware-subnet", description=__doc__)
    commands = main.add_subparsers(dest="command", required=True)
    commands.add_parser(
        "status", parents=[common], help="Balance, costs, and how the subnet differs from settings"
    )
    run = commands.add_parser(
        "setup",
        parents=[common],
        help="Register and activate the subnet if needed, then apply product/chain.yaml",
    )
    run.add_argument(
        "--max-cost",
        type=float,
        required=True,
        help="The most TAO to spend on subnet registration; the price moves with demand",
    )
    validator = run.add_mutually_exclusive_group()
    validator.add_argument("--validator-hotkey", help="A hotkey in the owner's wallet to register")
    validator.add_argument("--validator-ss58", help="A hotkey address to register")
    run.add_argument(
        "--validator-stake",
        type=float,
        default=0.1,
        help="TAO the owner coldkey stakes to the validator hotkey once (default 0.1)",
    )
    run.add_argument(
        "--max-validator-cost",
        type=float,
        default=0.1,
        help="The most TAO to spend on registering the validator hotkey (default 0.1); the price "
        "moves with demand, and `status` shows it",
    )
    return main


def main(argv: list[str] | None = None) -> int:
    args = parser().parse_args(argv)
    try:
        wanted = load_hyperparameters(find_root())
        owner = SubnetOwner(bt.Subtensor(args.network), _owner_keys(args))
        if args.command == "status":
            lines = status(owner, wanted, args.netuid)
        else:
            netuid, lines = setup(owner, wanted, args.max_cost, args.netuid, _validator(args))
            lines.append(f"OPENWARE_NETUID={netuid}")
    except (SetupError, ChainCallError) as error:
        print(error, file=sys.stderr)
        return 1
    print("\n".join(lines))
    return 0


if __name__ == "__main__":
    sys.exit(main())
