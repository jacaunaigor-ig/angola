import logging
import time
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from psycopg_pool import ConnectionPool

from .database import create_pool
from .observability import configure_observability, logger, request_logging_middleware
from .routers import auth, health, legacy, leitura, plans, visits, whatsapp
from .settings import Settings, get_settings


def _iniciar_refresco_leitura():
    """Renova a leitura de mídias em segundo plano, para o histórico diário crescer sem ninguém abrir a página.
    LEITURA_REFRESH_HORAS=0 desliga (testes)."""
    import asyncio
    import os

    from .leitura_semanal import montar_leitura

    horas = float(os.environ.get("LEITURA_REFRESH_HORAS", "6") or 0)
    if horas <= 0:
        return None

    async def ciclo() -> None:
        await asyncio.sleep(5)
        while True:
            try:
                await asyncio.to_thread(montar_leitura)
            except Exception:
                logger.warning("Leitura de mídias: renovação em segundo plano falhou.", exc_info=False)
            await asyncio.sleep(horas * 3600)

    return asyncio.create_task(ciclo())


def create_app(
    settings: Settings | None = None,
    pool: ConnectionPool | None = None,
    *,
    require_database: bool = True,
) -> FastAPI:
    configured = settings or get_settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        async with _lifespan_base(app):
            tarefa = _iniciar_refresco_leitura()
            try:
                yield
            finally:
                if tarefa:
                    tarefa.cancel()

    @asynccontextmanager
    async def _lifespan_base(app: FastAPI) -> AsyncIterator[None]:
        if not require_database and pool is None:
            app.state.db_pool = None
            app.state.db_ready = False
            yield
            return
        active_pool = pool or create_pool(
            configured.database_url,
            configured.database_pool_min_size,
            configured.database_pool_max_size,
        )
        app.state.db_pool = active_pool
        if pool is None:
            app.state.db_pool_factory = lambda: create_pool(
                configured.database_url,
                configured.database_pool_min_size,
                configured.database_pool_max_size,
            )
        db_ready = False
        try:
            active_pool.open(wait=True, timeout=configured.database_connect_timeout)
            with active_pool.connection() as connection:
                connection.execute("SELECT 1").fetchone()
            db_ready = True
        except Exception as exc:
            logger.warning(
                "PostgreSQL indisponível (%s). Normal em local: o mapa, o Panorama, o Hondt e as Mídias "
                "funcionam sem base de dados; só as rotas de campanha precisam dela.",
                str(exc).strip().splitlines()[0] if str(exc).strip() else type(exc).__name__,
            )
            try:
                active_pool.close()
            except Exception:
                pass
            app.state.db_pool = None
            app.state.db_retry_at = time.monotonic() + 30
        app.state.db_ready = db_ready
        try:
            yield
        finally:
            if app.state.db_pool is not None:
                app.state.db_pool.close()

    application = FastAPI(
        title=configured.app_name,
        version="3.0.0",
        debug=configured.debug,
        lifespan=lifespan,
    )
    application.state.settings = configured
    application.state.logger = logger
    application.state.rate_limit_windows = {}
    application.state.request_duration, application.state.request_errors = configure_observability(
        configured.otel_exporter_otlp_endpoint
    )
    application.dependency_overrides[get_settings] = lambda: configured
    if pool is not None:
        application.state.db_pool = pool

    application.add_middleware(
        CORSMiddleware,
        allow_origins=configured.cors_origins,
        allow_credentials=configured.cors_allow_credentials,
        allow_methods=configured.cors_methods,
        allow_headers=configured.cors_headers,
        expose_headers=["X-Request-ID"],
    )
    application.middleware("http")(request_logging_middleware)

    @application.exception_handler(RequestValidationError)
    async def validation_exception_handler(request: Request, exc: RequestValidationError):
        return JSONResponse(
            status_code=422,
            headers={"X-Request-ID": getattr(request.state, "request_id", "")},
            content={
                "sucesso": False,
                "erro": "Payload inválido.",
                "detalhes": exc.errors(),
                "request_id": getattr(request.state, "request_id", None),
            },
        )

    @application.exception_handler(Exception)
    async def unhandled_exception_handler(request: Request, exc: Exception):
        logging.getLogger("angola.api").exception("Unhandled application exception")
        return JSONResponse(
            status_code=500,
            headers={"X-Request-ID": getattr(request.state, "request_id", "")},
            content={
                "sucesso": False,
                "erro": "Erro interno da API.",
                "request_id": getattr(request.state, "request_id", None),
            },
        )

    application.include_router(health.router)
    application.include_router(auth.router)
    application.include_router(plans.router)
    application.include_router(visits.router)
    application.include_router(legacy.router)
    application.include_router(leitura.router)
    application.include_router(whatsapp.router)
    return application


app = create_app()
