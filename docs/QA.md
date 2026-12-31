# QA

## Verificações automatizadas

- `npm test` verifica distâncias, amostragem, conectividade, simetria, limites das coordenadas, orientação e colisões entre ligações e estruturas de prévia.
- Os testes de cortes verificam intervalos separados e conservação da área de triângulos recortados.
- `npm run smoke` usa Chrome e verifica carregamento, zoom, camadas, planta original, entrada no passeio, avanço, exportação PNG, retorno ao mapa, seleção de locais e visualização móvel.
- O smoke registra erros de JavaScript, mensagens de console e respostas HTTP com status de erro.
- `php -l index.php` verifica a sintaxe PHP.

## Execução local

Em 30/12/2026, os 8 testes automatizados passaram com Node.js 24.19.0. A sintaxe PHP passou no PHP 8.2.12 do XAMPP. O smoke passou no Chrome em resoluções de desktop e celular, com o servidor de desenvolvimento PHP e com Apache 2.4.58 do XAMPP em configuração isolada. A resposta PHP foi HTTP 200.

## Conferência visual

Confira cada trajeto com a planta original e a imagem de implantação aprovada. O teste geométrico de colisão usa os contornos aproximados cadastrados. A referência visual pode conter diferenças em relação à planta original.

Confira o panorama em um visualizador equiretangular, inclusive a emenda horizontal. Em dispositivos sem WebGL 2, o mapa permanece disponível e a interface informa a limitação.

## Pendências de levantamento

- Obter KML ou coordenadas geográficas do perímetro e pontos de controle da implantação.
- Confirmar escala, orientação geográfica, cotas e caminhos caminháveis.
- Aprovar contornos, alturas, fachadas, materiais e vegetação de cada elemento.
- Validar a implantação no domínio Locaweb com HTTPS e os navegadores de destino.

O teste local não certifica a correspondência dimensional com o terreno nem a configuração da conta de hospedagem.
