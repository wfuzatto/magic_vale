# QA

## Cobertura

- A validação dos caminhos verifica cobertura contínua por triângulos e concordância das cotas, incluindo um teste com uma lacuna entre vértices.

- A importação de levantamento é verificada com KML e KMZ armazenado e compactado, CRC inválido, projeção WGS84, transformação inversa e associações no navegador. Os dados de teste são sintéticos.

- `npm test` verifica transformação reversível, interseção de polígonos côncavos, escala, cortes com vazios, amostragem acumulada e cotas, identificadores, projeção de malhas e bloqueio de produção.
- Os testes de geração verificam superfícies com vazios, cotas por vértice, materiais por face e rejeição de dados incompletos. O smoke também gera e aprova um volume sintético no navegador.
- `npm run smoke` verifica carregamento, zoom, revisão, cortes exportados, ensaio de encaixe, edição, calibração, aprovação da prévia plana, navegação e bloqueio de produção. Inclui desktop e celular.
- `npm run batch-smoke` cria dados sintéticos apenas no navegador de teste. Verifica o piloto, sua aprovação e a exportação de produção. Os dados sintéticos não fazem parte do pacote de implantação.
- `npm run published-smoke` exige uma exportação de produção extraída em `assets/tour/`. Verifica a visita publicada, giro, avanço, retorno ao mapa e celular. Um gráfico equiretangular conhecido verifica a orientação vertical e horizontal. Uma cena sintética verifica também a orientação e a emenda da exportação.
- A comparação ortográfica permite salvar a sobreposição e exportar os desvios amostrados por elemento. A direção solar precisa de aprovação para o piloto e a produção.
- A busca de escala testa limites conhecidos, contenção em reentrâncias e alternativas de translação. O smoke executa a busca em segundo plano e seleciona uma alternativa. O diagnóstico da captura compara barra, perímetro e área, preservando os dois intervalos na seção v=500.
- A auditoria das máscaras originais limitadas ao contorno compara os centros dos pixels com os vetores. Foram registrados 14.711 pixels de água e 115.724 de vegetação, sem faltantes ou extras nessa comparação. O teste Python cobre máscaras aleatórias, ilhas e vazios. A classificação por cor continua provisória.
- O registro visual das imagens foi reproduzido com SIFT e rejeição de correspondências discrepantes. O ajuste de norte fixo usa 1.466 correspondências consistentes e obteve RMS de 1,52 px da captura. O relatório registra erros por região e hashes das fontes. O resultado depende da direção norte estimada e da escala da captura.
- `php -l index.php` verifica a sintaxe PHP.

## Execução local

O pacote da revisão `a9065a5` foi extraído em duas pastas de uma instalação Apache isolada, uma com o passeio sintético publicado e outra com a edição habilitada. Os caminhos usados foram `/magic_vale/` e `/magic_vale_editor/`. Com Apache 2.4.58 e PHP 8.2.12 do XAMPP, passaram `npm run published-smoke` e `npm run smoke` nos respectivos endereços. A resposta da página foi HTTP 200 com `X-Content-Type-Options: nosniff`. O acesso a `package.json` retornou HTTP 403. A exportação sintética continha 44 estações e 44 imagens.

Para repetir, extraia o ZIP de instalação em uma pasta vazia do servidor. Na cópia destinada ao teste de publicação, extraia também um ZIP de produção aprovado em `assets/tour/`. Configure `BASE_URL` com a URL da pasta, incluindo a barra final, e execute `npm run published-smoke` a partir do repositório com as dependências instaladas. Em uma cópia sem passeio publicado, execute `npm run smoke`. O teste sintético não substitui a aprovação do passeio real.

Os testes foram executados com Node.js, Chrome e Apache/PHP do XAMPP em configuração isolada. A exportação sintética do fluxo de aprovação gerou 44 PNGs de 2048 × 1024. A leitura independente confirmou CRC, dimensões, conexões simétricas, distância máxima de 10 m e câmera a 1,60 m do piso sintético.

## Limites da verificação

A validação sintética prova o funcionamento do fluxo, incluindo as travas. Ela não comprova a fidelidade de volumes ainda não fornecidos. A escala, os cortes externos, as bases ocultas, as cotas, os materiais, os percursos e o piloto real continuam sujeitos à revisão do responsável.

A exportação sintética também foi extraída em uma instalação Apache separada e aberta como passeio publicado. Foram verificados os 44 panoramas do ZIP, o giro da visão, a navegação e a sincronização do mapa.

O contorno aproximado e o ajuste visual inicial apresentam conflito com o limite da captura. A busca de encaixe é numérica e pode reduzir a escala. O tamanho real deve ser confirmado por medida independente. O cálculo de área usa os contornos traçados e a escala estimada da captura.

A publicação em uma conta real da Locaweb e a validação nos dispositivos finais ainda dependem de acesso à hospedagem e aos equipamentos.
