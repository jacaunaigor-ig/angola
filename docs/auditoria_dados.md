# Auditoria dos dados populacionais e eleitorais

**Data:** 21 de Dezembro de 2026 · **Escopo:** `data/raw/`, `geo_angola/`, `angola_populacional/`, `database/*.sql` e o código que os consome (`backend/app/territorio.py`, `war_room/`).
**Método:** leitura de cada ficheiro, recálculo das percentagens e dos totais, e confronto entre ficheiros. Reproduzível com `python scripts/auditar_dados.py` (só lê; `--strict` devolve erro para uso em CI).
**Limite desta auditoria:** foi feita sem acesso à internet aos portais da CNE e do INE. Ela prova **coerência interna** (os números batem entre si?), não **exactidão** (os números são os da acta?). Onde digo «não verificado», é isso.

## 0. Estado das correcções (PR #29)

| Achado | Estado |
| --- | --- |
| C3 fórmula divergente | **Corrigido**: README, interface e `formula_aplicada` mostram a fórmula calculada (média ÷ custo^0,65 × 1,35). |
| A1 valores inventados | **Corrigido**: abstenção e juventude em falta saem do potencial (pesos redistribuídos) e ficam em `componentes_ausentes`; a sala avisa. Custo logístico padrão fica assinalado. |
| C2 KPI de população | **Mitigado**: mostra «população (n de 18 prov.)» e o eleitorado passa a «Σ províncias» com selo ESTIMADO. A cobertura INE continua por completar. |
| A2 malha DPA 2024 | **Rotulado**: `aviso_geometria` no ficheiro, na API e na sala. Geometria real por obter. |
| A4 / M1 rótulos | **Corrigido**: cabeçalho do `03_*.sql` («SIMULADO»), cabeçalho do SQL gerado pelo ETL («MISTA»), README de `data/raw/`. |
| C1 votos provinciais | **Aviso adicionado** (JSON, README). **Por resolver**: precisa das actas da CNE. |
| A3, M3, M4, B1 | Por resolver (dependem de dados externos ou de decisão). |

Efeito no score: as 10 províncias sem juventude INE deixam de receber o 60 % inventado e a sua pontuação desce (ex.: Cunene 8,5 em vez de 10,9).

## 1. Resumo

| Veredicto | Itens |
| --- | --- |
| **Fiável** | Série histórica nacional 2012–2022 (`serie_historica_eleicoes_cne.json`): fontes citadas, somas e percentagens batem. Contorno nacional e malha provincial (geoBoundaries, domínio público). Regra de grão (município/comuna/bairro sem votos oficiais) cumprida de forma consistente. |
| **Não fiável como «OFICIAL»** | Resultados por província de 2022 (`resultados_eleitorais_cne_2022.json`): não somam o total nacional. Eleitorado de 14 228 650 mostrado como OFICIAL difere do oficial (14 399 391). |
| **Incompleto** | População INE: 8 de 18 províncias. O KPI «População total» (23,7 M) soma só essas 8. |
| **Placeholder** | Malha DPA 2024: 21 rectângulos desenhados à mão, não fronteiras. |
| **Fórmula divergente** | A interface e o README mostram `Potencial × Competitividade`; o código calcula uma média. |

**Resultado do script:** 10 erros, 3 avisos (secção 6).

## 2. Inventário

Utilização: **Z** zonamento · **H** Hondt · **P** prioridade/score · **M** mapa · **S** painel de série histórica · **—** não usado.

| Ficheiro | Conteúdo | Rótulo no repositório | Auditado | Usado em |
| --- | --- | --- | --- | --- |
| `data/raw/resultados_eleitorais_cne_2022.json` | 18 províncias: registados, votantes, abstenção, votos MPLA/UNITA, deputados | OFICIAL | **Inconsistente com o total nacional** → tratar como ESTIMADO | Z, H, P, KPI «Eleitorado» |
| `data/raw/serie_historica_eleicoes_cne.json` | Totais nacionais 2012/2017/2022; 5 recortes provinciais 2017 | OFICIAL / PROVISORIO | **Coerente** (secção 3.2) | S |
| `data/raw/populacao_projecoes_ine.json` | População total, 18+, jovens 18–35 por província; 19 municípios de 8 províncias | OFICIAL | **Incompleto e com erro** (secção 3.3) | P (juventude), KPI «População» |
| `data/raw/municipios_operacao.json` | 36 municípios: centróide, população, juventude | estrutura OFICIAL, população ESTIMADO, votos AUSENTE | 17/36 sem população | M (vizinhos) |
| `data/raw/malha_angola_dpa2016.geojson` | 18 províncias (540 kB de geometria) | OFICIAL | Origem real: geoBoundaries/US Census (`origem: geo_angola`), não o IGCA citado | M, Z |
| `data/raw/malha_angola_dpa2024.geojson` | 21 «províncias» | OFICIAL/ESTIMADO | **21 rectângulos de 5 vértices (≈ 0,3°)**: placeholders | M (modo 2024) |
| `data/raw/de_para_dpa_2016_2024.json` | Correspondência 18 → 21 províncias, 164 → 325 municípios | OFICIAL | Estrutura plausível; não verificada contra o diploma | Z (2024) |
| `data/raw/malha_local.json` | Comunas/bairros de Luanda | OSM, votos AUSENTE | Cobre só Luanda (declarado) | M |
| `geo_angola/*.geojson` | ADM1 (18), ADM2 (158 municípios), ADM3 (558 comunas), 428 bairros OSM, contorno | OFICIAL | ADM2 tem 158, não 164 (declarado em `lacunas`) | M |
| `angola_populacional/populated_places.geojson` | 31 149 lugares OSM, 26 MB | OFICIAL / COLABORATIVO | **Não é usado** por nenhum código | — |
| `database/02_seed_angola_data.sql` | 4 locais de voto de exemplo | (cabeçalho: seed de testes) | Códigos `CNE-…` inventados | testes |
| `database/03_seed_municipios_angola.sql` | 18 assembleias em 9 municípios | cabeçalho diz «CARGA OFICIAL CONSOLIDADA» | **Rótulo falso**: códigos e contagens inventados | demo |
| `database/04_carga_territorial_oficial.sql` | Gerado pelo ETL a partir dos ficheiros acima | cabeçalho diz «Proveniência: OFICIAL» | Herda os problemas dos ficheiros de origem | BD |
| `data/relatorio_qualidade_carga.json` | Relatório do ETL: «APROVADO_COM_RESTRICOES» | — | O controlo só vê nulos, duplicados e SRID; não vê nenhum problema abaixo | — |

## 3. Achados

### 3.1 Críticos

**C1. Os resultados provinciais de 2022 não somam o total nacional publicado.** Os ficheiros `resultados_eleitorais_cne_2022.json` e `serie_historica_eleicoes_cne.json` contradizem-se:

| Grandeza | Σ 18 províncias | Nacional (série histórica) | Diferença |
| --- | --- | --- | --- |
| Eleitores registados | 14 228 650 | 14 399 391 | −1,2 % |
| Votantes | 7 117 128 | 6 454 109 | **+10,3 %** |
| Votos válidos | 6 863 900 | 6 272 104 | **+9,4 %** |
| Votos MPLA | 3 421 478 | 3 209 429 | +6,6 % |
| Votos UNITA | 3 139 250 | 2 756 786 | **+13,9 %** |

As províncias têm mais votos do que o país inteiro. Com esta soma a abstenção nacional seria ≈ 50 %, não 55,18 %. Os totais nacionais da série histórica batem entre si (votantes = válidos + brancos + nulos). O defeito está nas linhas provinciais.

**Indícios de reconstrução.** Cada província é internamente perfeita (percentagens, margem e deputados recalculados batem), o que é típico de dados gerados a partir de percentagens e não copiados da acta. Nas 18 províncias a abstenção é um número inteiro (48,0; 50,0; 51,0…); 5 têm votantes exactamente iguais a 50 % dos registados; vários valores são redondos (Huíla 1 250 000 registados e 600 000 votantes).

**Porque importa.** O produto central, o zonamento por margem (bastião ≥ +15, oposição ≤ −15), assenta neste ficheiro. A ordenação das províncias pode estar certa e as margens exactas não são garantidas. A margem de Luanda (−29,28 pontos) e a de Cunene (+69) são as que mais pesam. O ficheiro é apresentado com o selo OFICIAL na sala, em `/api/territorio/*` e no SQL gerado.

**Acção.** (1) Substituir as 18 linhas pelas da acta de apuramento geral da CNE, ou (2) rebaixar o rótulo para ESTIMADO até haver acta. Em ambos os casos, adicionar ao CI um teste de «Σ províncias = nacional» (o script já o faz).

**C2. O KPI «População total» mostra 23 700 000.** Soma as 8 províncias que têm dados no ficheiro INE (Luanda, Huambo, Benguela, Huíla, Cabinda, Bié, Malanje, Uíge). O total nacional declarado no mesmo ficheiro é 35 121 734 (2024); o KPI mostra 67 % dele. Faltam Zaire, Cuanza Sul, Cunene, Cuanza Norte, Bengo, Namibe, Moxico, Cuando Cubango, Lunda Norte e Lunda Sul. O selo é ESTIMADO, mas a soma parece um total nacional.

**C3. A fórmula mostrada ao utilizador não é a calculada.** README, painel e `formula_aplicada` apresentam `(Potencial × Competitividade) ÷ Custo^0,65`. O código (`war_room/custo_logistico.py`) calcula `(0,5·Potencial + 0,5·Competitividade) ÷ Custo^0,65 × 1,35`. Confirmado com Luanda: potencial 80,4, competitividade 26,7, score 72,3 = (80,4 + 26,7)/2 × 1,35. O princípio «Matemática auditável» do README fica violado, e o fator 1,35 é «empírico», sem fonte.

### 3.2 Altos

**A1. Valores inventados em silêncio quando faltam dados.** Em `custo_logistico.py`: juventude em falta → 60; abstenção em falta → 50; território sem matriz → custo 2,50. Como o INE só tem juventude para 8 províncias, **10 das 18 pontuações usam 60 % inventado**, e `or` trata 0 como «em falta». O campo `componentes_ausentes` não regista este caso.

**A2. A malha DPA 2024 é um conjunto de placeholders.** Cada «província» é um rectângulo de 5 vértices (por exemplo Luanda: 13,1–13,4 E, −9,0 a −8,7 N). O rótulo é «OFICIAL/ESTIMADO» e o README fala em «fronteiras vetoriais refinadas». Ver o mapa de 2024 mostra caixas, não o país.

**A3. Municípios de Luanda somam mais do que Luanda.** Em `populacao_projecoes_ine.json`, os 7 municípios listados somam 10,2 M; a província tem 9,3 M. Há também 17 dos 36 municípios operacionais sem população (as províncias novas, Bengo e Moxico).

**A4. Rótulo «CARGA OFICIAL» em dados sintéticos.** `03_seed_municipios_angola.sql` tem códigos tipo `CNE-LUA-TAL-001`, contagens de mesas e eleitores estimados. O cabeçalho diz «CARGA OFICIAL CONSOLIDADA». Já tinha sido apontado em `docs/auditoria.md` (Out 2026) e continua por corrigir.

### 3.3 Verificados e aceites

- **Série histórica 2012/2017/2022**: para cada ano, votos válidos + brancos + nulos = votantes; deputados somam 220; percentagens recalculadas coincidem; abstenção declarada coincide. Cada ano cita URL de fonte. Os recortes provinciais de 2017 estão separados como PROVISORIO e fora do zonamento, e a nota diz porquê (97,82 % das mesas).
- **Hondt provincial**: simulado a partir dos votos MPLA/UNITA, reproduz exactamente os deputados declarados em todas as 18 províncias (57 MPLA / 33 UNITA nos 90 provinciais). O motor está certo; a verificação é circular, porque os votos de entrada são os do achado C1.
- **Regra de grão**: município, comuna e bairro nunca recebem votos OFICIAL. O README, o de-para e os dados concordam.
- **Zonamento**: limiares ±15 definidos em `regras_zonamento` e mostrados na interface. É uma escolha metodológica declarada, não um dado.

### 3.4 Médios e baixos

- **M1. Proveniência da malha provincial.** O README atribui-a a «OpenStreetMap / HDX / IGCA»; o ficheiro diz `origem: geo_angola` e os metadados dizem geoBoundaries (US Census Bureau, 2021, domínio público). É uma compilação de terceiros, não um dado oficial angolano. O rótulo OFICIAL é discutível.
- **M2. Licença.** `ATTRIBUTION.md` diz CC BY 4.0; `geoBoundaries-AGO-ADM1-metaData.json` diz Public Domain. Manter a atribuição CC BY é seguro; vale uniformizar o texto.
- **M3. Referência não verificável.** O JSON de 2022 cita «Diário da República I Série n.º 164». Não consegui confirmá-lo.
- **M4. Base censitária antiga.** A população declara base RGPH 2014 e projecção publicada em 2023. **Confirmado:** o INE publicou os Resultados Definitivos do RGPH-2024 (população residente a 19-09-2024: **36 604 681**, 21 províncias da Lei 14/24). A projecção do repositório (35 121 734) fica 4,1 % abaixo. O Quadro 11 está transcrito em `data/raw/populacao_rgph2024_ine.json` (OFICIAL; Σ das 21 províncias = total nacional) e `scripts/auditar_dados.py` compara-o com a projecção. Falta migrar a sala para esta base.
- **B1. 26 MB sem uso.** `populated_places.geojson` pesa 26 MB no repositório e não é importado por nenhum código.
- **B2. Controlo de qualidade do ETL cego.** `relatorio_qualidade_carga.json` aprova com restrições sem testar somas nem coerência entre ficheiros. O script desta auditoria cobre esse vazio.

## 4. Recomendações, por ordem

1. **Corrigir C1**: carregar as 18 linhas da acta definitiva da CNE e voltar a correr `python scripts/auditar_dados.py --strict`. Até lá, mudar o selo para ESTIMADO no ficheiro, no ETL e no KPI «Eleitorado 2022».
2. **Corrigir C2**: completar o INE para as 18 províncias, ou mostrar «8 de 18 províncias» e esconder a soma quando a cobertura é parcial.
3. **Corrigir C3**: escolher a fórmula (produto ou média), alinhar código, README e `formula_aplicada`, e documentar o fator 1,35.
4. **A1**: devolver `null` em vez de 60/50/2,5 e marcar o componente como ausente; o score mostra «dados insuficientes».
5. **A2**: remover a malha DPA 2024 da interface até haver geometria real, ou rotulá-la «ESQUEMÁTICA».
6. **A4 / M1 / M2**: corrigir cabeçalhos SQL e rótulos; uniformizar a licença.
7. **CI**: acrescentar `python scripts/auditar_dados.py --strict` ao workflow. Hoje falharia com 10 erros, por isso só deve entrar depois dos pontos 1–3.
8. **B1**: remover `populated_places.geojson` ou movê-lo para armazenamento externo (Git LFS).

## 5. O que esta auditoria não prova

- Não compara nenhum número com a CNE ou o INE: sem acesso aos portais, só confronta ficheiros entre si.
- Não audita a tabela de custos logísticos (`MATRIZ_CUSTO_LOGISTICO_PROVINCIAL`, 21 entradas): é juízo de especialista sem fonte, deve ficar rotulada ESTIMADO.
- Não audita comunas e bairros nem as 31 149 localidades OSM.
- Os totais nacionais da série histórica parecem-me consistentes com o que se conhece dos resultados de 2022, mas isso não substitui conferir a acta.

## 6. Saída do script (21 Dez 2026)

```
OK    CNE-INT   Cada província é internamente coerente …
ERRO  CNE-NAC   Σ províncias eleitores registados = 14 228 650 vs nacional 14 399 391 (-1.2%).
ERRO  CNE-NAC   Σ províncias votantes = 7 117 128 vs nacional 6 454 109 (+10.3%).
ERRO  CNE-NAC   Σ províncias votos válidos = 6 863 900 vs nacional 6 272 104 (+9.4%).
ERRO  CNE-NAC   Σ províncias votos MPLA = 3 421 478 vs nacional 3 209 429 (+6.6%).
ERRO  CNE-NAC   Σ províncias votos UNITA = 3 139 250 vs nacional 2 756 786 (+13.9%).
AVISO CNE-ROUND 18/18 províncias têm abstenção inteira; 5 têm votantes múltiplos de 1000.
OK    SERIE     2012, 2017, 2022: somas, 220 deputados e percentagens.
ERRO  POP-COB   População só cobre 8/18 províncias.
ERRO  POP-KPI   O KPI «População total» soma 23 700 000 (67% do nacional declarado 35 121 734).
ERRO  POP-MUN   Luanda: municípios somam 10 200 000 > província 9 300 000.
ERRO  GEO-2024  21/21 polígonos da DPA 2024 são rectângulos de 5 vértices (placeholders).
AVISO GEO-MUN   17/36 municípios operacionais sem população.
ERRO  FORMULA   O score usa a MÉDIA …, mas a interface e o README mostram um PRODUTO.
AVISO DEFAULTS  custo_logistico.py inventa valores em falta: juventude=60, abstenção=50, custo logístico=2,50.
```


## Pesquisa de fontes oficiais (CNE / INE)

- **INE (obtido):** relatório «Resultados Definitivos RGPH-2024», <https://ine.gov.ao/Arquivos/arquivosCarregados/Carregados/Publicacao_638996687409619846.pdf>. Total 36 604 681 (homens 17 931 985; mulheres 18 672 696); censo de 2014: 25 789 024. Quadro 11 transcrito (ver acima).
- **Luanda:** 8 816 297 na divisão de 2024 (sem Icolo e Bengo, 1 372 670); 10 188 967 na divisão antiga. A soma dos municípios do repositório (10 200 000) bate com a divisão antiga, não com os 9 300 000 da província, o que explica o erro POP-MUN: a província está desactualizada, não os municípios.
- **Nova divisão:** 21 províncias (Icolo e Bengo, Moxico Leste, Cubango e Cuando são novas). A sala e a malha DPA 2024 devem ser reconciliadas com esta lista.
- **CNE (não obtido):** `resultados2022eleicoesgerais.cne.ao` recusa a ligação a partir desta sessão (connection reset), pelo que o erro C1 (votos provinciais de 2022) continua por resolver. Os totais nacionais definitivos de notícias (MPLA 51,17 %, UNITA 43,95 %) são coerentes com a série; uma fonte jornalística cita 3 162 801 votos MPLA contra 3 209 429 no repositório, sem confirmação oficial. Para fechar C1 é preciso o edital/acta por província da CNE.

## Migração para o RGPH-2024

A API (`/api/territorio/unidades`) passa a servir `populacao_total` do censo definitivo com `proveniencia_populacao: OFICIAL`: 21 províncias na malha DPA 2024 e 18 na DPA 2016 (Quadro 12, divisão antiga; Luanda 10 188 967 inclui Icolo e Bengo). Ambas somam 36 604 681. O KPI da sala diz «População Censo 2024» e mostra o selo OFICIAL quando todas as linhas o são. `populacao_18_mais` e `juventude_perc` continuam da projecção de 2023 (ESTIMADO, só 8 províncias); o censo publica a estrutura etária a nível nacional neste relatório, não por província, pelo que não foram recalculados.

## Panorama e cenários 2027

Nova aba «Panorama» e `GET /api/eleicoes/panorama`: deputados, votos e % de todos os partidos com cadeira (CNE 2012, 2017, 2022; OFICIAL) e três cenários para 2027 (continuidade, tendência amortecida, tendência plena) mais um personalizado por deslocamento em pontos percentuais (ESTIMADO). Código em `war_room/projecao_2027.py`. A conversão em assentos é Hondt nacional sobre 220 lugares, porque não há votos por partido e província; o retroteste mostra que subestima o MPLA em ~12 lugares e sobrestima a UNITA em ~8 face ao resultado real, e é exibido na própria aba. Não se projecta abstenção nem recenseamento de 2027.

## Actas por província (pesquisa)

- O portal da CNE continua inacessível (ligação recusada). A ANGOP também não respondeu ao pedido de página. Obtive a tabela «Results» da Wikipédia, que cita a CNE: percentagem por partido e deputados por círculo, guardada em `data/raw/resultados_cne_2022_provincias_partidos.json` (fonte secundária, 1 casa decimal, sem votos absolutos).
- Verificações: cada círculo soma 5 deputados; MPLA 57 + UNITA 33 = 90 (os 90 provinciais); Luanda, Cabinda e Zaire coincidem com o ficheiro do repositório e com notícias; a distribuição de cadeiras reproduz-se por Hondt a partir dessas percentagens.
- **Achado:** só Luanda, Cabinda e Zaire do ficheiro `resultados_eleitorais_cne_2022.json` batem com a tabela. As outras 15 províncias têm percentagens diferentes (Huambo 49,3/47,7 vs 56,9/39,0; Malanje 58,2/38,0 vs 61,2/32,9; Namibe 60/35 vs 65,6/30,7), e Cuanza Norte e Namibe têm cadeiras trocadas (4/1 vs 3/2 e 3/2 vs 4/1). Sugere reconstrução, não cópia de acta, e altera o zonamento (Huambo passa de disputa a bastião por margem).
- Luanda na tabela é o valor provisório (62,6/33,3); o definitivo noticiado é 62,25/33,62.
- `scripts/auditar_dados.py` passa a assinalar estas diferenças (CNE-PCT, CNE-DEP).
- Falta: confirmar contra o portal da CNE ou a acta; os votos absolutos por província continuam sem fonte.

## Votos absolutos por província (2022)

- Fonte: tabelas por província da Wikipédia em português (citando a CNE), confrontadas com o Novo Jornal de 26-08-2022 (<https://novojornal.co.ao/politica/detalhe/eleicoes-a-votacao-dos-angolanos-provincia-a-provincia-segundo-a-cne-30431.html>): os votos de MPLA e UNITA coincidem em 16 das 18 províncias (Luanda e Cabinda diferem porque o jornal usa valores provisórios com 93,7 % apurado). O portal da CNE continua inacessível.
- `resultados_eleitorais_cne_2022.json` passa a ter, por província, votos MPLA/UNITA, votantes, votos válidos (= votantes − inválidos), eleitorado e abstenção da tabela. Percentagem = votos/válidos. Cabinda e Bengo: a fonte repete aí o número de votantes no lugar do eleitorado, que foi derivado de votantes ÷ participação (ESTIMADO).
- Auditoria (antes → depois): Σ votos MPLA +6,6 % → −0,9 %; UNITA +13,9 % → −0,5 %; votantes +10,3 % → −1,2 %; votos válidos +9,4 % → −1,5 %; eleitorado −1,2 % → −3,0 % (pior porque Cabinda e Bengo são derivados; o resto vem da fonte). Os consulados (5 613 MPLA; 5 201 UNITA; 11 445 votantes) estão em `metadados.consulados`.
- Resíduo: Σ votantes é 6,38 M contra 6,45 M no total nacional da série (diferença de 1,2 %), e os válidos 1,5 % abaixo. Não explicado sem a acta; pode ser a definição de votantes (brancos e nulos).
- Luanda: % sobre válidos dá 34,2/63,3; a % definitiva publicada é 33,62/62,25 (denominador diferente). Não altera o zonamento.
