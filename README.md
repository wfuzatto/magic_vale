# Magic Vale

Aplicação PHP e JavaScript para consultar a planta, conferir o encaixe no terreno e preparar um passeio 360° a partir de uma única cena. A planta original é a referência de desenho. A imagem corrigida é uma referência visual de posicionamento e permanece disponível na abertura.

A página inicial abre a planta original. A referência corrigida pode ser consultada pelo link lateral ou por `?layout=implantation`. Em **Sobrepor no terreno**, a planta original é exibida sobre a captura do Google Earth.

Para ver os cortes, marque **Faixas métricas**. A linha amarela mostra o corte horizontal selecionado e a faixa colorida mostra os intervalos atravessados. Use a barra ou os botões para avançar e voltar. Selecione um elemento para consultar seus intervalos no eixo leste. As posições e os contornos ainda são estimativas para revisão.

## Estado da implantação

Os contornos cadastrados, as regiões extraídas das imagens e os caminhos são aproximações para revisão. As alturas não fornecidas permanecem pendentes. A vista técnica projeta a planta no piso e mostra volumes apenas a partir de malhas fornecidas e aprovadas. O panorama técnico recebe uma marca visível. A produção fica bloqueada enquanto houver pendências.

A captura informa 32.691,45 m² e 892,95 m. A escala pela área é aproximadamente 0,307325 m/px da captura. A barra e o perímetro produzem valores diferentes. A escala real da prancha ainda precisa de uma medida independente. O ensaio de 0,43, o ajuste por marcos e a busca numérica de encaixe são opções de conferência, sem aprovação automática.

**Reproduzir referência corrigida** usa correspondências SIFT entre a planta, a referência e a captura do Google Earth. O registro preserva a direção fixa de 15° estimada para a captura e ajusta apenas escala uniforme e translação. `reference-registration.json` registra os erros por região e os hashes das imagens. Foram encontrados 1.466 pontos consistentes da planta, com erro RMS de aproximadamente 1,52 px da captura. A escala inicial de 0,321648 m/px continua estimada a partir da referência visual. A posição reproduzida pode ultrapassar o limite amarelo e exige decisão do responsável.

**Encaixar no limite** calcula uma escala viável e um limite superior numérico para a maior escala uniforme, mantendo o norte fixo. A busca subdivide o espaço de translação e escala e usa a distância assinada ao limite para descartar regiões impossíveis. A diferença é informada na interface e na exportação. Se o limite de busca for atingido, a interface informa a diferença restante. Os limites se referem aos polígonos traçados e à escala estimada da captura, sujeitos à precisão numérica e à revisão dos contornos.

**Propor posições nesta escala** apresenta até quatro translações válidas, com contornos tracejados para comparação. A busca amostra posições e verifica as bordas completas de cada opção. A lista pode omitir opções entre pontos da grade.

Quando um rumo real é informado em **Medir e calibrar**, a sobreposição usa esse norte da planta e mantém o norte estimado da captura. O tamanho de referência permanece constante ao mudar o rumo, deixando visíveis eventuais conflitos com a imagem corrigida.

Em **Conferir encaixe no terreno → Conferir levantamento KML, KMZ ou coordenadas**, importe o contorno WGS84 e associe os vértices aos pontos A–J da captura. O cálculo usa uma projeção local leste/norte e uma transformação de similaridade para mostrar escala, rumo e resíduos. O contorno estimado aparece em ciano. O relatório pode ser exportado em JSON. A leitura ocorre no navegador e ignora altitudes KML. O resultado é diagnóstico e não altera o norte, a planta ou as aprovações. Confira a correspondência dos pontos e solicite cotas de levantamento separadamente. Arquivos KMZ exigem suporte a descompressão no navegador.

## Uso

1. Abra **Conferir encaixe no terreno**. Ajuste a opacidade, confira a grade e amplie as regiões críticas. **Reproduzir ensaio 0,43** reproduz o ensaio da especificação. As linhas magenta indicam cortes externos propostos.
2. Abra **Explorar planta original** e ative **Sobrepor no terreno**. Confira a implantação inteira. **Usar escala do encaixe** aplica a escala estimada ao passeio local. Uma medida real independente pode ser informada em **Medir e calibrar**.
3. Em **Revisão técnica e aprovações**, registre a medida real e a referência usada. Resolva conflitos de limite e escala antes de aprovar a sobreposição. O encaixe altera somente escala uniforme e translação, com norte fixo.
4. Revise os recortes, a largura proposta das faixas e a tolerância. Exporte os cortes métricos. A largura inicial de 1 m é uma proposta editável, independente do intervalo de 10 m entre câmeras.
5. Revise caminhos caminháveis, bordas, larguras e cotas por vértice. Informe malhas, materiais e referências dos elementos. Confira as estações adicionais e finais, inclusive a conectividade por cota. A cobertura vetorizada e os cortes externos precisam de conferência humana. O piso plano é apenas uma prévia aprovada separadamente.

Cada caminho exige uma malha de piso com material. A aprovação confere a projeção do contorno e a cobertura contínua do eixo pelas faces, incluindo as cotas interpoladas. O modelo de superfície pode ser preparado a partir do contorno confirmado.
6. Informe o azimute do sol a partir do norte e sua altura acima do horizonte. Aprove a direção da iluminação e das sombras. Sem esses dados a iluminação é apenas técnica.
7. Após aprovar as etapas, selecione um ponto próximo de uma curva e bifurcação para gerar o piloto técnico. Confira a ida, a volta e a sincronização. A produção só é liberada depois da aprovação do piloto e de todos os elementos. Alterações invalidam as aprovações afetadas.

As revisões ficam no IndexedDB do navegador. Exporte a revisão em JSON para transferência e arquivamento. Ao importar, os dados são preservados e as aprovações precisam ser refeitas. Alterações de geometria, escala, referência visual ou tolerância exigem nova revisão. A imagem original permanece bloqueada como referência.

## Coordenadas e dados

- `assets/data/park-original.json` contém os traçados iniciais e identificadores. As coordenadas u,v são pixels da imagem original de 1206 × 898. O centro aproximado da rotatória superior é a origem métrica proposta.
- `assets/data/park.json` contém a referência corrigida. Ela serve para comparação visual e não libera produção.
- `access-original.json` e `plan-cuts.json` registram os acessos e cortes propostos. `plan-outline.json` contém o contorno aproximado completo.
- `surfaces*.json` contém regiões vetorizadas por cor, incluindo vazios. Na planta original, os contornos seguem as células das máscaras provisórias, inclusive regiões de um pixel. A revisão deve conferir se as máscaras correspondem aos elementos reais da planta.
- **Conferir máscaras e contornos** sobrepõe as máscaras e os vetores à planta original. `surface-audit.json` mede faltantes e extras na rasterização pelos centros dos pixels. A auditoria compara com as máscaras por cor e não comprova a classificação visual.
- As transformações em `review-data.js` convertem pixels em coordenadas locais leste e norte, com inversa. As cotas Z vêm das referências fornecidas.
- A amostragem dos caminhos mantém distâncias acumuladas de 10 m, incluindo desníveis informados. Junções e finais podem acrescentar estações identificadas no manifesto. Caminhos com cotas diferentes não se conectam pelo mesmo ponto visual.
- As malhas aprovadas são cortadas em faixas métricas na montagem da cena. As emendas interpolam cotas, coordenadas de textura e normais. Os cortes preservam a geometria contínua entre faixas.
- **Comparar projeção ortográfica** mostra a projeção geométrica sobre a planta e exporta uma imagem e os desvios amostrados por elemento. Elementos sem malha ou contorno confirmado permanecem sem comparação.

### Malhas fornecidas

Na revisão de cada elemento, **Preparar modelo de cotas** cria um formulário JSON com valores pendentes. Preencha com dados confirmados e use **Gerar geometria para revisão**. A geração não aprova o resultado. Para superfícies, informe `mode: "surface"`, `elevations` com uma lista de cotas por anel na ordem dos vértices da planta ou do contorno confirmado, e `material`. Para o terreno base, informe `rings` com anéis de pontos `[u,v,z]`. Para volumes simples, informe `mode: "volume"`, `base` com pontos `[u,v,z]`, `roofZ` com cotas na ordem dos vértices do contorno superior, `roofMaterial` e `walls` com um material por aresta. Os anéis não devem repetir o primeiro vértice no final. Cada material usa `{"color":"#RRGGBB"}` ou `{"texture":"data:image/...;base64,..."}`. Contornos complexos, trilhos e fachadas detalhadas podem exigir malhas externas. O gerador não deduz alturas, portas ou materiais da imagem aérea.

O arquivo JSON de cada elemento usa `vertices` com listas `[u,v,z]`, sendo u,v pixels da planta original e z metros no datum local. `triangles` contém trios de índices a partir de zero. Informe `color` como `#RRGGBB` ou `texture` como uma URL de dados PNG, JPEG ou WebP e `uv` com pares entre 0 e 1 por vértice. Exemplo mínimo de formato

```json
{"vertices":[[10,10,0],[20,10,0],[10,20,0]],"triangles":[[0,1,2]],"color":"#777777"}
```

O exemplo ilustra o formato e não representa uma construção do parque. Para o ambiente de fundo, envie um panorama equiretangular 2:1. Para caminhos, trilhos e marcações circulares, informe também os contornos confirmados em pixels como uma lista de pares ou de anéis. O verde mostra o contorno fornecido e o magenta mostra a malha. Para construções, atrações, vegetação e demais superfícies, use referências aprovadas. A projeção ortográfica é comparada com os polígonos por amostragem. A tolerância não substitui levantamento ou revisão visual.

Malhas importadas também aceitam `materials` e `materialIndices`, com um índice de material por triângulo. Texturas exigem `uv` por vértice. A geração de volumes simples interpola a cobertura entre vértices fornecidos e cria faces laterais entre os pontos da base e da cobertura. Use uma malha detalhada quando essa forma não representar o projeto aprovado.

O manifesto de exportação contém identificador, pixels, coordenadas locais, altura da câmera, distância acumulada por percurso, tipo de estação e vizinhos. A câmera fica 1,60 m acima do piso local informado. A exportação usa imagens equiretangulares de 2048 × 1024 a partir da mesma cena.

### Publicar o passeio aprovado

Depois de aprovar e exportar a produção, extraia o conteúdo de `magic-vale-producao.zip` em `assets/tour/`, substituindo `manifest.json` e mantendo a pasta `panoramas/`. O site passa a abrir o mapa e os panoramas publicados automaticamente em qualquer navegador. As setas usam as posições e verificações de visibilidade exportadas. A lista de percursos oferece navegação pelas curvas quando a seta fica oculta. O ZIP do piloto não habilita publicação.

Para voltar à revisão local com um passeio publicado, abra `?editor=1&layout=original`. A revisão fica no navegador usado para preparar a exportação. Restrinja o acesso à área de edição no servidor se necessário. Faça backup da pasta `assets/tour/` antes de substituir uma publicação. Ao atualizar a aplicação, preserve essa pasta para manter o passeio publicado.

## XAMPP e Locaweb

Copie `index.php`, `.htaccess` e `assets/` para `C:\xampp\htdocs\magic_vale\` e abra `http://localhost/magic_vale/`. Na Locaweb, envie os mesmos arquivos para a pasta pública e habilite PHP 8.2 ou compatível. Os caminhos são relativos e funcionam em subdiretórios. O servidor deve servir JavaScript e JSON corretamente. A aplicação não exige banco de dados, Node ou serviço externo em execução.

O navegador precisa de WebGL 2 para a vista 3D. A publicação real na Locaweb e a validação em dispositivos de destino dependem de acesso à hospedagem. Confira também os direitos de uso das imagens da planta e da captura.

## Desenvolvimento

Execute `npm ci`, `npm test` e `npm run smoke` com um servidor PHP/Apache ativo. Configure `BASE_URL` e, se necessário, `CHROME_PATH`. Para testar o fluxo completo de aprovação e exportação, execute `npm run batch-smoke` com `BATCH_OUTPUT` apontando para um ZIP de teste. Esse teste usa uma revisão sintética isolada no navegador de QA.

As máscaras e os polígonos provisórios podem ser regenerados com `python tools/prepare_images.py`, `python tools/prepare_original.py` e `python tools/vectorize_surfaces.py`. São necessários Pillow, NumPy e OpenCV. Revise os resultados após a regeneração. Consulte `docs/QA.md`.

Depois de vetorizar, execute `python tools/audit_surfaces.py` e `python -m unittest discover -s tests -p test_pixel_contours.py` para conferir a cobertura das máscaras originais.

Para refazer o registro visual das três imagens, execute `python tools/register_reference.py`. O script atualiza o relatório e os parâmetros usados na interface. Uma alteração nas imagens exige nova conferência dos resultados.

Three.js 0.170.0 está incluído localmente sob licença MIT em `assets/vendor/THREE-LICENSE.txt`.
