# QA

## Verificações automatizadas

- `npm test` verifica distâncias, amostragem, conectividade, simetria, limites das coordenadas, orientação e colisões entre ligações e estruturas de prévia.
- Os testes de cortes verificam intervalos separados e conservação da área de triângulos recortados.
- O ajuste de registro verifica norte fixo, escala uniforme e contenção do contorno em um polígono côncavo.
- O smoke verifica a sobreposição, o encaixe no limite, a exportação e a calibração persistida no navegador.
- `npm run smoke` usa Chrome e verifica carregamento, zoom, camadas, planta original, entrada no passeio, avanço, exportação PNG, retorno ao mapa, seleção de locais e visualização móvel.
- O smoke registra erros de JavaScript, mensagens de console e respostas HTTP com status de erro.
- `php -l index.php` verifica a sintaxe PHP.

## Execução local

Na revisão atual, os 22 testes automatizados passaram com Node.js. A sintaxe PHP passou no PHP 8.2.12 do XAMPP. O smoke passou no Chrome em resoluções de desktop e celular com Apache 2.4.58 do XAMPP em configuração isolada. Ele inclui a troca de mapas, a sobreposição, a aplicação da escala, o editor e a navegação da planta original. A resposta PHP foi HTTP 200.

A exportação completa gerou 95 panoramas de 2048 × 1024 e um manifesto. A leitura do ZIP confirmou CRC, dimensões dos PNGs, conexões entre estações e altura de 1,60 m. O lote foi gerado em Chrome com renderização por software.

O passeio da planta original gerou 78 panoramas de 2048 × 1024. A leitura do ZIP confirmou CRC, dimensões, conexões simétricas, distância máxima de 10 m e altura de 1,60 m. O teste visual da sobreposição foi realizado no Chrome.

## Conferência geométrica preliminar

A leitura dos dez vértices da captura produz 346.128,5 px². A área informada de 32.691,45 m² resulta em 0,307325 m/px. A escala é uma estimativa da captura.

O ajuste com norte de 15° à esquerda da vertical e três marcos visuais produz escala de 1,0282 px da captura por pixel da planta. Os resíduos dos três marcos são cerca de 1,5 m, 0,5 m e 1,8 m. O contorno aproximado da implantação, incluindo as rotatórias, apresenta afastamento máximo de aproximadamente 72,7 m fora do limite nessa transformação. A medição usa o contorno traçado em `plan-outline.json`.

A busca de encaixe uniforme com norte fixo encontrou uma escala aproximada de 0,4923 px/px e nenhuma amostra externa no contorno traçado. Essa redução altera substancialmente o tamanho visual da implantação. A busca é numérica e depende do contorno e do rumo estimados. As duas opções exigem conferência com a planta dimensionada e o levantamento do terreno.

## Conferência visual

Confira cada trajeto com a planta original e a imagem de implantação aprovada. O teste geométrico de colisão usa os contornos aproximados cadastrados. A referência visual pode conter diferenças em relação à planta original.

Confira o panorama em um visualizador equiretangular, inclusive a emenda horizontal. Em dispositivos sem WebGL 2, o mapa permanece disponível e a interface informa a limitação.

## Pendências de levantamento

- Obter KML ou coordenadas geográficas do perímetro e pontos de controle da implantação.
- Confirmar escala, orientação geográfica, cotas e caminhos caminháveis.
- Aprovar contornos, alturas, fachadas, materiais e vegetação de cada elemento.
- Validar a implantação no domínio Locaweb com HTTPS e os navegadores de destino.

O teste local não certifica a correspondência dimensional com o terreno nem a configuração da conta de hospedagem.
