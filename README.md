# GPS de Marketing Político — Angola 2027

Plataforma B2B de inteligência territorial para campanhas eleitorais angolanas: zonamento por margem, simulador do método de Hondt, operação de campo offline, apuramento paralelo com assinatura digital e canal do eleitor por WhatsApp.

[![CI](https://github.com/jacaunaigor-ig/angola/actions/workflows/ci.yml/badge.svg)](https://github.com/jacaunaigor-ig/angola/actions)

## Princípios

1. **Honestidade dos dados.** Todo número mostra a origem: `OFICIAL` (CNE, INE), `ESTIMADO` (projecção documentada), `SIMULADO` (demonstração ou cenário) ou `PROVISORIO`. Nada é inventado para preencher lacunas; as lacunas ficam declaradas nos próprios ficheiros e no painel.
2. **Privacidade (Lei n.º 22/11).** Coordenadas de campo são perturbadas em ~110 m, não se gravam nomes, BI nem preferências individuais, e o canal do eleitor **nunca** consulta o caderno eleitoral. Telefones são mascarados e guardados só como hash.
3. **IA propõe, pessoa decide.** Qualquer texto gerado é `RASCUNHO` e exige revisão humana.
4. **Matemática auditável.** Zonamento: `margem = % partido − % oponente` (≥ 15 bastião, ≤ −15 oposição). Prioridade: `((potencial + competitividade) ÷ 2) ÷ custo logístico^0,65 × 1,35` (fator de escala empírico; dados em falta não são inventados, saem do cálculo e ficam assinalados). As fórmulas aparecem na interface.
5. **Prova com valor jurídico.** Cada ata é assinada com Ed25519 no aparelho do delegado, leva o SHA-256 da fotografia e é verificada pela API antes de entrar.

## Arquitectura

```mermaid
flowchart LR
  subgraph Clientes
    W["Sala de comando<br/>React + Leaflet"]
    M["App móvel<br/>Expo / React Native"]
    E["Eleitor<br/>WhatsApp Cloud API"]
  end
  W -->|/api| A
  M -->|JWT + outbox offline| A
  E -->|webhook| A
  A["API FastAPI<br/>JWT · RBAC · rate limit · OTel"]
  A --> P[("PostgreSQL 16 + PostGIS<br/>RLS por campanha")]
  A --> S[("Storage de evidências<br/>tickets HMAC, S3/R2 em produção")]
  A --> D["war_room/<br/>Hondt · custo logístico · Ed25519 · canal do eleitor"]
  A --> R["data/raw/ e geo_angola/<br/>CNE · INE · DPA · Malha Vetorial"]
```

Detalhes e decisões em [docs/arquitetura.md](docs/arquitetura.md). Superfícies de operação (consulta CNE, sala autenticada, laboratório `?lab=1`) em [docs/produto.md](docs/produto.md).

## Arranque rápido

**Mais simples (um comando):** `python scripts/iniciar_local.py` (Windows: `py scripts\iniciar_local.py` ou duplo clique em `iniciar_local.bat`). Atenção: `npm run dev` sozinho arranca só a sala, sem API; no PowerShell 5.1 não use `&&`. Verifica Python 3.11–3.13 e Node 20+, instala o necessário, arranca API e sala e abre o browser em `http://localhost:5173`.

Requisitos: Python 3.11+, Node 20+ e, para as rotas de campanha, PostgreSQL 16 com PostGIS.

```bash
# 1. API (as rotas de cartografia, Hondt e série histórica funcionam sem base de dados)
python -m venv .venv && source .venv/bin/activate      # Windows: .venv\Scripts\Activate.ps1
pip install -r backend/requirements-dev.txt
cp .env.example .env                                    # Windows: copy .env.example .env
cd backend && PYTHONPATH=.. uvicorn app.main:app --port 8000
```

```powershell
# Windows (PowerShell)
$env:PYTHONPATH = "C:\caminho\para\projeto_angola"
cd backend; python -m uvicorn app.main:app --port 8000
```

```bash
# 2. Sala de comando
cd web && npm install && npm run dev                    # http://localhost:5173
```

Execute o `uvicorn` a partir de `backend/` com `PYTHONPATH` na raiz. O cliente operacional é `web/`; o protótipo Streamlit está em `prototipo/` e não colide com o pacote `app` da API.

Com Docker: `cp .env.example .env`, defina `POSTGRES_PASSWORD` e `JWT_SECRET_KEY`, depois `docker compose up --build`. A sala de comando fica em `:3000`, a API em `:8000`.

## O que a plataforma faz

| Área | Entrega | Onde |
| --- | --- | --- |
| Território | Zonamento por margem, contorno nacional, malhas DPA 2016 (18) e 2024 (21) | `web/`, `GET /api/territorio/*` |
| Motor político | Hondt por círculo (5 cadeiras), votos para virar a cadeira, simulador com choques ±30 % | `war_room/motor_hondt.py`, `/api/eleicoes/hondt-*` |
| Priorização | Custo logístico por província integrado no score | `war_room/custo_logistico.py` |
| Histórico | Série nacional 2012–2022 com lacunas declaradas | `data/raw/serie_historica_eleicoes_cne.json` |
| Campo | Visitas offline com idempotência, outbox, geofence e jitter | `mobile/`, `/api/sincronizar-visitas` |
| Dia D | Ata com SHA-256 + Ed25519, evidência em storage desacoplado | `/api/dia-d/*`, `/api/evidencias/*` |
| Eleitor | Mesas de exemplo e queixas agregadas, sem caderno pessoal | `war_room/canal_eleitor.py`, `/api/whatsapp/*` |
| Comercial | Planos Municipal, Provincial e Nacional com entitlements | `/api/planos`, `war_room/planos_comerciais.py` |

## Testes e qualidade

```bash
python -m ruff check backend/app backend/tests war_room    # lint
python -m pytest backend/tests                              # contrato; integração se TEST_DATABASE_URL existir
cd web && npm run build                                     # compila a sala de comando
cd mobile && npm ci && npx expo export --platform android   # valida o bundle móvel
```

Os testes de integração exigem uma base PostGIS isolada cujo nome termina em `_test`. O CI corre tudo isto, mais a construção das imagens Docker.

## Estrutura

```text
backend/app/    API de produção (FastAPI)
war_room/       Núcleo analítico em Python, sem dependência de web
web/            Sala de comando React — cliente operacional
mobile/         App Expo: campo, Dia D, assinatura Ed25519
data/raw/       Dados com proveniência; ver data/raw/README.md
database/       Esquema PostGIS, seeds e migrations 01–11, por esta ordem
geo_angola/     Malha administrativa, municípios, comunas e bairros OSM
docs/           Arquitectura, roadmap, privacidade, legal, auditoria e demo
comercial/      HTML de apresentação (gerado por scripts/)
prototipo/      Streamlit antigo; não é o cliente operacional
arquivo/api-node/  API Express antiga, fora do CI
tests/          Testes do motor analítico, outbox móvel e arquivo Node
```

## Documentação

- [Arquitectura e decisões](docs/arquitetura.md)
- [Roadmap e lacunas conhecidas](docs/roadmap.md)
- [Privacidade e retenção](docs/privacidade.md)
- [Marco legal eleitoral](docs/legal.md)
- [Auditoria técnica](docs/auditoria.md)
- [Guia de demonstração B2B](docs/demo_guide.md)
- [Dicionário de dados brutos](data/raw/README.md)
- [Como contribuir](CONTRIBUTING.md)
- [Licença](LICENSE)
- [Atribuições cartográficas](ATTRIBUTION.md)


## Mídias (actualização diária)

A aba **Mídias** lê a imprensa pública (cinco pesquisas do Google Notícias), renova a cada 6 h e regista um ponto por dia em `data/cache/leitura_historico.json` (a API renova em segundo plano; `LEITURA_REFRESH_HORAS=0` desliga). Mostra manchetes de 24 h e 7 dias, presença de cada partido, temas do dia, evolução diária, pauta, calendário de conteúdo e desempenho por canal (inserido pela equipa; as plataformas não são lidas). Os módulos Planos, Discursos e Eleitor foram retirados da interface; os endpoints continuam na API.
