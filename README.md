# Magic Vale

Mapa interativo e passeio panorâmico para navegador, com PHP e arquivos estáticos. A aplicação usa a imagem de implantação corrigida fornecida como referência visual e mantém a planta original disponível para consulta.

## Recursos

- Mapa com zoom, deslocamento, seleção de estações, percursos e cortes horizontais.
- Passeio 3D em WebGL com visão livre, setas entre estações, bússola aproximada e minimapa.
- Exportação de panorama equiretangular PNG de 2048 × 1024 em cada estação.
- Rede de percursos amostrada a cada 10 m, com estações adicionais nos encontros e finais. Câmera a 1,60 m do piso plano de prévia.
- Interface adaptada para mouse, teclado e toque. A navegação 3D requer WebGL 2.

## XAMPP

1. Copie os arquivos de produção para `C:\xampp\htdocs\magic_vale\`.
2. Inicie o Apache no painel do XAMPP.
3. Abra `http://localhost/magic_vale/`.

Não é necessário banco de dados, Composer, Node.js ou serviço externo para executar. PHP 8.2 e Apache foram usados na validação local. O navegador carrega os módulos JavaScript e as imagens do próprio site.

## Locaweb

Envie `index.php`, `.htaccess` e a pasta `assets/` para a pasta pública do domínio ou subdiretório. Ative PHP 8.2 ou versão compatível no painel. Abra a URL publicada e confira o mapa, o passeio e a exportação. O aplicativo usa caminhos relativos e funciona em subdiretórios.

O servidor precisa servir arquivos `.js` como JavaScript e `.json` como JSON. Em uma hospedagem que restrinja diretivas de `.htaccess`, ajuste as regras com o provedor caso ocorra erro 500. Não é necessário enviar `node_modules/`, `tests/`, `tools/`, `package*.json` ou documentação para a pasta pública.

## Dados e fidelidade

`assets/data/park.json` contém os caminhos, pontos de interesse, contornos e alturas de prévia. As coordenadas usam pixels da imagem `implantacao-mapa.png`, recortada da referência enviada. O fator inicial é 0,455 m/px, estimado pela área informada e pela escala da captura do Google Earth. A escala, a orientação da bússola e o relevo precisam de levantamento para validação métrica.

A referência de implantação recebida é uma composição visual. Os contornos e percursos foram digitalizados aproximadamente sobre ela. As alturas, fachadas, materiais, vegetação e superfícies 3D são estimativas de prévia. O terreno é plano na cena. O passeio é renderizado em tempo real e os panoramas exportados representam essa cena. A precisão de uma visita construída exige levantamento, plantas dimensionadas, cotas e referências de fachadas aprovadas.

O projeto preserva a referência recebida em `assets/images/referencia-implantacao.png`, a captura do terreno em `terreno-google-earth.png` e a planta original em `planta-original.jpeg`. Verifique os direitos de publicação das imagens antes de divulgar o site. A imagem de satélite tem atribuição ao Google Earth na captura original.

## Desenvolvimento e testes

Com Node.js instalado, execute `npm ci` e `npm test`. Para o smoke de navegador, inicie um servidor PHP e execute `npm run smoke`. A variável `BASE_URL` informa a URL e `CHROME_PATH` permite apontar para o executável do Chrome. O padrão no Windows usa o Chrome instalado em Program Files.

As imagens e a lista de candidatos à vegetação já estão preparadas. Para regenerá-las após editar os dados, execute `python tools/prepare_images.py` com Pillow, NumPy e OpenCV instalados. Revise os resultados antes de publicar.

Consulte `docs/QA.md` para os testes executados e as limitações conhecidas.

Three.js 0.170.0 está incluído localmente sob licença MIT em `assets/vendor/THREE-LICENSE.txt`.
