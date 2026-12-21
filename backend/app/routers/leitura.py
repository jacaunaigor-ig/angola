from fastapi import APIRouter, HTTPException, Query

from ..leitura_semanal import leitura_rapida, montar_leitura

router = APIRouter(prefix="/api", tags=["leitura-semanal"])


@router.get("/midias/diario")
def midias_diario(forcar: bool = Query(False)):
    """Não bloqueia: devolve a leitura guardada (e renova em segundo plano) ou o estado «em preparação»."""
    return leitura_rapida(forcar=forcar)


@router.get("/leitura-semanal")
def leitura_semanal(forcar: bool = Query(False)):
    try:
        return montar_leitura(forcar=forcar)
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
