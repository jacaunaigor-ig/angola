# Locais povoados de Angola (OpenStreetMap)

O arquivo `populated_places.geojson` (cerca de 26 MB, 31.149 elementos, snapshot de 10/05/2026) deixou de ser versionado neste repositório. Nenhum código o lê; é usado apenas como contexto demográfico (ver `docs/auditoria.md`).

- **Fonte:** OpenStreetMap contributors, via HDX (Humanitarian Data Exchange).
- **Licença:** ODbL 1.0 (https://opendatacommons.org/licenses/odbl/1-0/).
- **Como obter de novo:** os parâmetros da extração estão em `config.yaml` e `metadata.json` (país AGO, categoria `populated_places`, formato GeoJSON). A ferramenta usada foi o [oex](https://github.com/osgeonepal/oex). O arquivo gerado deve ser colocado nesta pasta com o mesmo nome; o `.gitignore` o mantém fora do Git.
- **Atenção:** o arquivo continua no histórico do Git. Quem clonar o repositório ainda baixa esse peso, a menos que use `git clone --depth 1`.
