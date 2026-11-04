import argparse
import logging
import os
import sys

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from suite_chain.chain import Chain
from suite_indexer.follow import follow


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="suite-indexer", description="Record subnet chain events in the coordinator database"
    )
    parser.add_argument("--database", default=os.environ.get("SUITE_DATABASE_URL"))
    parser.add_argument("--chain", default=os.environ.get("SUITE_CHAIN_URL"))
    parser.add_argument("--netuid", type=int, default=int(os.environ.get("SUITE_NETUID", "0")))
    parser.add_argument(
        "--start-block",
        type=int,
        default=int(os.environ.get("SUITE_INDEXER_START_BLOCK", "-1")),
        help="First block to record when the database is empty (default: the finalized head)",
    )
    args = parser.parse_args(argv)
    if not args.database or not args.chain or not args.netuid:
        parser.error("--database, --chain and --netuid are required (or SUITE_* variables)")
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(message)s")
    chain = Chain(args.chain, args.netuid)
    start = args.start_block if args.start_block >= 0 else chain.finalized_block()
    follow(sessionmaker(create_engine(args.database)), chain, start)
    return 0


if __name__ == "__main__":
    sys.exit(main())
