# Magic Vale

Mapa interativo e passeio panorâmico para navegador, com PHP e arquivos estáticos. A aplicação abre a implantação corrigida fornecida como referência visual. O link **Explorar planta original** abre a planta original com geometria e passeio próprios.

## Recursos

- Mapa com zoom, deslocamento, seleção de estações, percursos e cortes horizontais.
- Passeio 3D em WebGL com visão livre, setas entre estações, bússola aproximada e minimapa.
- Exportação de panorama equiretangular PNG de 2048 × 1024 em cada estação.
- Exportação em lote dos panoramas em ZIP com `manifest.json`, coordenadas locais e conexões entre estações. A geração usa memória do navegador e pode levar vários minutos.
- Conferência da planta original sobre o terreno, com opacidade, escala uniforme, norte fixo, ajuste por pontos e exportação do encaixe.
- Medição entre dois pontos e calibração local da escala e do rumo. A configuração pode ser exportada.
- Editor de vértices, alturas, coberturas e raios para revisar caminhos, construções e atrações. A edição valida a conexão dos caminhos e a passagem pelas estruturas cadastradas.
- Na planta original, **Sobrepor no terreno** mostra a imagem recortada sobre a captura do Google Earth, com o limite amarelo. O mapa permite usar o ajuste salvo em **Conferir encaixe no terreno**. **Usar escala do encaixe** aplica a escala estimada ao passeio da planta original neste navegador.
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

`assets/data/park-original.json` usa os pixels da planta original de 1206 × 898. Seu fator inicial de aproximadamente 0,316 m/px vem do ajuste visual de três marcos ao terreno. As duas geometrias são independentes porque as imagens apresentam diferenças. A sobreposição permite conferir essas diferenças e os limites. Alterações e calibrações locais de cada mapa são salvas separadamente.

A referência de implantação recebida é uma composição visual. Os contornos e percursos foram digitalizados aproximadamente sobre ela. As alturas, fachadas, materiais, vegetação e superfícies 3D são estimativas de prévia. O terreno é plano na cena. O passeio é renderizado em tempo real e os panoramas exportados representam essa cena. A precisão de uma visita construída exige levantamento, plantas dimensionadas, cotas e referências de fachadas aprovadas.

Em **Conferir encaixe no terreno**, a planta original recortada pode ser comparada à captura do Google Earth e à referência corrigida. O recorte do contorno é aproximado. **Encaixar no limite** busca uma escala uniforme que caiba no polígono com o norte fixo. O encaixe pode diferir da referência visual e reduzir bastante a escala. O valor calculado exige conferência com medidas reais. **Ajustar por pontos** permite marcar correspondências e calcular um ajuste de escala e posição. A exportação salva a transformação em pixels da captura original.

O ajuste de sobreposição fica neste navegador e serve à conferência. Na implantação corrigida, mapa e cena usam `park.json`. Na planta original, usam `park-original.json`. Para publicar uma revisão, atualize os dados e as geometrias após aprovar o levantamento. A calibração por distância altera a escala e o rumo do mapa e do passeio no navegador local. Os campos exportados `metersPerPixel` e `northYawDegrees` podem ser copiados para o respectivo `coordinateSystem` após revisão.

Em **Editar elementos**, selecione um elemento e arraste seus vértices. Os vértices compartilhados dos caminhos se movem juntos. Aplicar salva a geometria no navegador e atualiza o passeio local. Exporte o JSON para compartilhar ou importar uma revisão. Para publicar, copie os campos exportados para `park.json`, regenere as imagens com `tools/prepare_images.py` e execute os testes.

O projeto preserva a referência recebida em `assets/images/referencia-implantacao.png`, a captura do terreno em `terreno-google-earth.png` e a planta original em `planta-original.jpeg`. Verifique os direitos de publicação das imagens antes de divulgar o site. A imagem de satélite tem atribuição ao Google Earth na captura original.

## Desenvolvimento e testes

Com Node.js instalado, execute `npm ci` e `npm test`. Para o smoke de navegador, inicie um servidor PHP e execute `npm run smoke`. A variável `BASE_URL` informa a URL e `CHROME_PATH` permite apontar para o executável do Chrome. O padrão no Windows usa o Chrome instalado em Program Files.

As imagens e a lista de candidatos à vegetação já estão preparadas. Para regenerá-las após editar os dados, execute `python tools/prepare_images.py` e `python tools/prepare_original.py` com Pillow, NumPy e OpenCV instalados. Revise os resultados antes de publicar.

O teste completo de exportação pode ser executado com `npm run batch-smoke`, usando `BASE_URL` e `BATCH_OUTPUT` para indicar o servidor e o arquivo ZIP de saída.

Consulte `docs/QA.md` para os testes executados e as limitações conhecidas.

Three.js 0.170.0 está incluído localmente sob licença MIT em `assets/vendor/THREE-LICENSE.txt`.
