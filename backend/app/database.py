import logging
import threading
import time
from collections.abc import Iterator

from fastapi import HTTPException, Request
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool


def create_pool(database_url: str, min_size: int, max_size: int) -> ConnectionPool:
    return ConnectionPool(
        conninfo=database_url,
        min_size=min_size,
        max_size=max_size,
        timeout=5,
        kwargs={"row_factory": dict_row},
        open=False,
    )


_RELIGAR_SEGUNDOS = 30
_religar = threading.Lock()


def obter_pool(app) -> ConnectionPool | None:
    """Pool activo. Se a base estava em baixo no arranque, tenta religar no máximo a cada 30 s,
    para a API recuperar sozinha em vez de ficar sem base até ser reiniciada."""
    pool = getattr(app.state, "db_pool", None)
    fabrica = getattr(app.state, "db_pool_factory", None)
    if pool is not None or fabrica is None:
        return pool
    if time.monotonic() < getattr(app.state, "db_retry_at", 0.0) or not _religar.acquire(blocking=False):
        return None
    novo = None
    try:
        app.state.db_retry_at = time.monotonic() + _RELIGAR_SEGUNDOS
        novo = fabrica()
        novo.open(wait=True, timeout=2)
        app.state.db_pool = novo
        app.state.db_ready = True
        logging.getLogger("angola.api").info("PostgreSQL religado.")
        return novo
    except Exception:
        if novo is not None:
            novo.close()
        return None
    finally:
        _religar.release()


def ligacao(request: Request):
    """Ligação do pool, ou 503 legível quando não há base de dados."""
    pool = obter_pool(request.app)
    if pool is None:
        raise HTTPException(status_code=503, detail="Base de dados indisponível. Tente de novo dentro de momentos.")
    return pool.connection()


def fixar_campanha(connection, campaign_id) -> None:
    """Identifica a campanha nesta transacção. Sem isto o RLS esconde todas as linhas."""
    connection.execute("SELECT set_config('app.current_campanha_id', %s, true)", (str(campaign_id),))


def set_campaign_context(connection, campaign_id: str | None, is_local: bool = True) -> None:
    """Configura o identificador da campanha ativa na sessão para aplicação de Row-Level Security (RLS)."""
    if campaign_id:
        connection.execute(
            "SELECT set_config('app.current_campanha_id', %s, %s)",
            (str(campaign_id), is_local),
        )


def get_connection(request: Request) -> Iterator:
    with ligacao(request) as connection:
        yield connection

