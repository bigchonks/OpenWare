from alembic import context
from sqlalchemy import create_engine

from openware_coordinator.models import Base
from openware_indexer.models import ChainBase

target_metadata = [Base.metadata, ChainBase.metadata]


def run() -> None:
    url = context.config.get_main_option("sqlalchemy.url")
    assert url
    if context.is_offline_mode():
        context.configure(url=url, target_metadata=target_metadata, literal_binds=True)
        with context.begin_transaction():
            context.run_migrations()
        return
    with create_engine(url).connect() as connection:
        context.configure(connection=connection, target_metadata=target_metadata)
        with context.begin_transaction():
            context.run_migrations()


run()
