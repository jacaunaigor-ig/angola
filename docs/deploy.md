# Publicação web

A plataforma tem três peças: API FastAPI, sala de comando (React + nginx) e PostgreSQL/PostGIS. O `render.yaml` na raiz descreve as três.

## Render (recomendado)

1. No painel do Render: **New → Blueprint** e escolha este repositório.
2. Defina os segredos marcados `sync: false`:
   - `JWT_SECRET_KEY`: `python -c "import secrets; print(secrets.token_urlsafe(48))"`
   - `CORS_ALLOWED_ORIGINS`: URL pública da sala de comando (ex.: `https://angola-war-room-dashboard.onrender.com`).
3. Depois do primeiro arranque, crie o utilizador inicial com `backend/create_user.py` (shell do serviço da API).
4. Verifique `GET /health/live` na API e abra a sala. Sem base de dados a sala funciona em modo «consulta CNE» (cartografia, Hondt, série histórica).

## Verificação antes de publicar

```bash
python -m ruff check backend/app backend/tests war_room
python -m pytest backend/tests
cd web && npm ci && npm test && npm run build
```

## Notas

- O CSS do Leaflet vem do pacote npm (já não depende de unpkg), por isso a sala carrega em redes lentas ou com CDNs filtrados. Mosaicos do mapa continuam a vir do OpenStreetMap.
- O bundle inicial da sala baixou de ~410 kB para ~174 kB: cada separador e o mapa carregam sob demanda.
- `web/public/demo.html` é uma demonstração estática sem API.

## Sala abre mas sem dados

A faixa vermelha «A API não respondeu: …» diz onde falha:

- **«API indisponível: o servidor da sala não alcançou a API»**: o serviço `angola-geomarketing-api` não está a correr. Abra os logs dele no Render. As causas habituais são `JWT_SECRET_KEY` em falta ou com menos de 32 caracteres (o `render.yaml` já a gera sozinho) e `DATABASE_URL` inválido.
- **Outro erro HTTP**: a API está viva e respondeu; leia a mensagem.
- Sem faixa e sem dados: faça um hard refresh (Ctrl+Shift+R) para limpar a versão antiga em cache.

Sem PostgreSQL a API arranca na mesma (modo degradado) e o modo «consulta CNE» funciona.
