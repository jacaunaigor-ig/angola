import logging
import os

import psycopg
import uvicorn
from app.settings import get_settings


def main() -> None:
    settings = get_settings()
    try:
        with psycopg.connect(
            settings.database_url,
            connect_timeout=settings.database_connect_timeout,
        ) as connection:
            connection.execute("SELECT PostGIS_Full_Version()").fetchone()
    except psycopg.Error as exc:
        logging.basicConfig(level=logging.ERROR)
        if os.environ.get("REQUIRE_POSTGIS_ON_BOOT", "").lower() in {"1", "true", "yes"}:
            logging.error("Boot interrompido: PostgreSQL/PostGIS indisponível: %s", exc)
            raise SystemExit(1) from exc
        # Cartografia, Hondt e série histórica não precisam de base de dados. Arrancar
        # em modo degradado deixa a sala mostrar dados enquanto o esquema não é aplicado.
        logging.error(
            "PostgreSQL/PostGIS indisponível (%s). A arrancar sem base de dados: "
            "rotas de campanha respondem 503 até o esquema ser aplicado.",
            exc,
        )

    uvicorn.run(
        "app.main:app",
        host=settings.api_host,
        port=settings.api_port,
        log_level=settings.log_level.lower(),
        proxy_headers=True,
    )


if __name__ == "__main__":
    main()
