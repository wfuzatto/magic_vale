<?php
declare(strict_types=1);
header('Content-Type: text/html; charset=UTF-8');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: strict-origin-when-cross-origin');
$originalLayout = ($_GET['layout'] ?? '') !== 'implantation';
?>
<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#17392f">
  <title>Magic Vale | Mapa e passeio 360°</title>
  <link rel="icon" type="image/svg+xml" href="assets/icon.svg">
  <link rel="stylesheet" href="assets/css/app.css">
</head>
<body data-layout="<?= $originalLayout ? 'original' : 'implantation' ?>">
  <header class="topbar">
    <a class="brand" href="./" aria-label="Magic Vale, início"><span class="brand-icon">✦</span><span>Magic Vale<small>Mapa do parque</small></span></a>
    <nav aria-label="Modos de visualização">
      <button id="mapMode" class="selected" aria-pressed="true">Mapa 2D</button>
      <button id="walkMode" aria-pressed="false">Passeio 360°</button>
    </nav>
  </header>
  <main inert>
    <section class="viewer" aria-label="Visualizador do parque">
      <div id="mapView" class="view">
        <canvas id="mapCanvas" aria-label="Mapa interativo do parque" tabindex="0"></canvas>
        <div class="map-controls">
          <button id="zoomIn" aria-label="Aproximar">+</button>
          <button id="zoomOut" aria-label="Afastar">−</button>
          <button id="resetMap" aria-label="Centralizar mapa">⌖</button>
        </div>
        <div class="map-layers">
          <label><input type="checkbox" id="showPaths" checked> Percursos</label>
          <label><input type="checkbox" id="showSections"> Faixas métricas</label>
          <?php if ($originalLayout): ?>
          <label id="overlayToggle"><input type="checkbox" id="showOverlay"> Sobrepor no terreno</label>
          <?php endif; ?>
        </div>
        <div class="map-scale" id="mapScale"></div>
        <section id="sectionInspector" class="section-inspector" aria-label="Inspeção de corte horizontal" hidden>
          <strong>Corte horizontal</strong> <span id="sectionLabel" role="status"></span>
          <div class="section-controls">
            <button id="sectionPrev" aria-label="Corte anterior">−</button>
            <input id="sectionPosition" type="range" aria-label="Posição norte do corte em metros">
            <button id="sectionNext" aria-label="Próximo corte">+</button>
          </div>
          <canvas id="sectionChart" width="900" height="44" aria-label="Intervalos do corte no eixo leste"></canvas>
          <div id="sectionEnds" class="section-ends"></div>
          <label>Elemento <select id="sectionFeature"></select></label>
          <div id="sectionIntervals"></div>
          <small>Amarelo no mapa indica o corte. As cores mostram os elementos atravessados. Contornos estimados.</small>
        </section>
        <div class="measure-hint" id="measureHint" hidden></div>
      </div>
      <div id="walkView" class="view" hidden>
        <div id="scene"></div>
        <div id="hotspots"></div>
        <div class="technical-label" id="technicalLabel">Vista técnica · elementos pendentes sem volume</div>
        <div class="compass" id="compass">N ↑</div>
        <div class="mini-map">
          <button id="miniToggle" aria-expanded="true">Mapa do passeio</button>
          <canvas id="miniCanvas" aria-label="Mapa do passeio. Use os locais do painel para selecionar uma estação." width="410" height="260"></canvas>
        </div>
        <div class="walk-help">Arraste para olhar ao redor · selecione uma seta para avançar</div>
      </div>
      <div id="loading" class="loading" role="status">Carregando mapa…</div>
    </section>
    <aside class="panel">
      <div class="eyebrow">VISITA VIRTUAL</div>
      <h1>Explore o Magic Vale</h1>
      <p>Selecione um ponto no percurso para iniciar a visita panorâmica.</p>
      <a class="secondary layout-link" href="<?= $originalLayout ? '?layout=implantation' : '?layout=original' ?>"><?= $originalLayout ? 'Consultar referência corrigida' : 'Explorar planta original' ?></a>
      <p class="notice"><?= $originalLayout ? 'Planta original em coordenadas próprias. Percursos e alturas são estimativas.' : 'Implantação de referência sobre o terreno.' ?></p>
      <?php if ($originalLayout): ?>
      <div id="overlayTools" hidden>
        <p id="overlayStatus" class="notice" role="status"></p>
        <button class="secondary" id="useOverlayScale">Usar escala do encaixe</button>
      </div>
      <?php endif; ?>
      <div class="selection">
        <span class="eyebrow">PONTO SELECIONADO</span>
        <strong id="pointName">Entrada de pedestres</strong>
        <span id="pointDetails"></span>
      </div>
      <button class="primary" id="startWalk">Entrar no passeio 360° <span>→</span></button>
      <button class="secondary" id="backMap" hidden>Voltar ao mapa</button>
      <button class="secondary" id="savePanorama" hidden>Salvar prévia técnica 360°</button>
      <button class="secondary" id="pilotPanoramas" hidden>Exportar piloto técnico</button>
      <button class="secondary" id="batchPanoramas" hidden>Exportar produção aprovada</button>
      <div id="routeChoices" hidden><h2>Continuar pelo percurso</h2><div id="routeButtons" class="places"></div></div>
      <h2>Locais do parque</h2>
      <div id="places" class="places"></div>
      <button class="secondary" id="original">Consultar planta original</button>
      <button class="secondary" id="registration">Conferir encaixe no terreno</button>
      <button class="secondary" id="editGeometry">Editar elementos</button>
      <button class="secondary" id="reviewOpen">Revisão técnica e aprovações</button>
      <button class="secondary" id="measure">Medir e calibrar</button>
      <p id="calibrationStatus" class="notice">Escala estimada.</p>
      <p class="notice">Vista técnica com contornos estimados. Volumes e materiais aparecem somente quando fornecidos e aprovados. A produção depende da revisão e do piloto.</p>
    </aside>
  </main>
  <dialog id="planDialog">
    <div class="dialog-head"><strong>Planta original</strong><button id="closeDialog" aria-label="Fechar">×</button></div>
    <img src="assets/images/planta-original.jpeg" alt="Planta original de implantação do Magic Vale">
  </dialog>
  <dialog id="reviewDialog">
    <div class="dialog-head"><strong>Revisão técnica</strong><button id="reviewClose" aria-label="Fechar">×</button></div>
    <p id="reviewProgress" role="status"></p>
    <div class="review-grid">
      <div>
        <label>Elemento <select id="reviewItem"></select></label>
        <canvas id="reviewCrop" width="560" height="340" aria-label="Recorte do elemento na planta"></canvas>
        <p id="reviewSummary"></p><p id="reviewQuestion"></p>
      </div>
      <div>
        <label>Referências e decisões <textarea id="reviewNotes" rows="4"></textarea></label>
        <div id="reviewPathFields" hidden>
          <label>Largura confirmada em metros <input id="reviewWidth" type="number" min="0.01" step="any"></label>
          <label>Cotas do piso por vértice, em metros, como lista JSON <textarea id="reviewElevations" rows="3"></textarea></label>
        </div>
        <label id="reviewOutlineFields" hidden>Contorno confirmado em pixels, como lista JSON de pares u,v ou de anéis
          <textarea id="reviewOutline" rows="4"></textarea>
        </label>
        <label id="reviewMeshFields">Malha fornecida em JSON <input id="reviewMesh" type="file" accept=".json,application/json"></label>
        <div id="reviewBuilderFields" hidden>
          <button class="secondary" id="meshTemplate" type="button">Preparar modelo de cotas</button>
          <label>Cotas e materiais fornecidos em JSON <textarea id="reviewBuildSpec" rows="6" spellcheck="false"></textarea></label>
          <button class="secondary" id="generateMesh" type="button">Gerar geometria para revisão</button>
        </div>
        <label id="reviewImageField" hidden>Panorama do ambiente <input id="reviewImage" type="file" accept="image/png,image/jpeg,image/webp"></label>
        <p id="reviewAssetStatus" role="status"></p>
        <label><input id="reviewApproveItem" type="checkbox"> Aprovo este elemento e seus dados</label>
      </div>
    </div>
    <h2>Etapas de aprovação</h2>
    <label>Largura proposta das faixas em metros <input id="bandMeters" type="number" min="0.1" max="20" step="0.1"></label>
    <label>Tolerância proposta em metros <input id="toleranceMeters" type="number" min="0.001" step="any"></label>
    <p id="resolutionNote"></p>
    <label>Medida real e referência usadas para calibrar a planta <textarea id="scaleEvidence" rows="2"></textarea></label>
    <p id="overlapStatus"></p>
    <label>Azimute do sol a partir do norte, em graus <input id="sunAzimuth" type="number" min="0" max="359.999" step="any"></label>
    <label>Altura do sol acima do horizonte, em graus <input id="sunAltitude" type="number" min="0.001" max="89.999" step="any"></label>
    <button class="secondary" id="reviewSections">Exportar cortes horizontais</button>
    <button class="secondary" id="openOrthographic">Comparar projeção ortográfica</button>
    <button class="secondary" id="openSurfaceAudit">Conferir máscaras e contornos</button>
    <div class="review-checks">
      <label><input id="approve-overlap" type="checkbox"> Aprovo a sobreposição, os cortes externos e a escala</label>
      <label><input id="approve-sections" type="checkbox"> Aprovo as faixas e tolerâncias propostas</label>
      <label><input id="approve-flat" type="checkbox"> Aprovo a prévia plana onde não há cotas levantadas</label>
      <label><input id="approve-coverage" type="checkbox"> Conferi a cobertura dos elementos, contornos e limites</label>
      <label><input id="approve-lighting" type="checkbox" disabled> Aprovo a direção da iluminação e das sombras</label>
      <label><input id="approve-exceptions" type="checkbox" disabled> Aprovo as estações adicionais e finais do percurso</label>
      <label><input id="approve-pilot" type="checkbox" disabled> Aprovo o piloto exportado</label>
    </div>
    <details><summary>Estações adicionais propostas</summary><pre id="exceptionList"></pre></details>
    <p id="pilotReviewStatus"></p>
    <button class="secondary" id="reviewExport">Exportar revisão</button>
    <label>Importar revisão <input id="reviewImport" type="file" accept=".json,application/json"></label>
    <p id="reviewStatus" role="status"></p>
  </dialog>
  <dialog id="orthoDialog">
    <div class="dialog-head"><strong>Projeção ortográfica da cena</strong><button id="closeOrtho" aria-label="Fechar">×</button></div>
    <label>Elemento <select id="orthoItem"></select></label>
    <label>Opacidade da projeção <input id="orthoOpacity" type="range" min="0" max="100" value="60"></label>
    <canvas id="orthoCanvas" aria-label="Comparação da planta e da projeção"></canvas>
    <p id="orthoStatus" role="status"></p>
    <button class="secondary" id="orthoPng">Salvar comparação PNG</button>
    <button class="secondary" id="orthoReport">Exportar desvios por elemento</button>
  </dialog>
  <dialog id="surfaceAuditDialog">
    <div class="dialog-head"><strong>Conferência de água e vegetação</strong><button id="closeSurfaceAudit" aria-label="Fechar">×</button></div>
    <label>Camada <select id="auditKind"><option value="agua">Água</option><option value="vegetacao">Vegetação</option></select></label>
    <label><input type="checkbox" id="auditMask" checked> Máscara provisória</label>
    <label><input type="checkbox" id="auditVectors" checked> Contornos vetoriais</label>
    <label><input type="checkbox" id="auditDiff" checked> Diferenças</label>
    <button class="secondary" id="auditReset">Restaurar ampliação</button>
    <canvas id="auditCanvas" width="1206" height="898" aria-label="Comparação das máscaras sobre a planta"></canvas>
    <p id="auditStatus" role="status"></p>
  </dialog>
  <dialog id="batchDialog">
    <strong>Exportação de panoramas</strong>
    <p id="batchStatus" role="status"></p>
    <progress id="batchProgress" value="0" max="1"></progress>
    <button class="secondary" id="cancelBatch">Cancelar exportação</button>
  </dialog>
  <dialog id="pilotDialog">
    <div class="dialog-head"><strong>Trecho-piloto proposto</strong><button id="closePilot" aria-label="Fechar">×</button></div>
    <p id="pilotSummary"></p>
    <p>Confira as estações no mapa e selecione outro ponto se desejar outro trecho.</p>
    <button class="primary" id="confirmPilot">Gerar piloto técnico</button>
  </dialog>
  <dialog id="editorDialog">
    <div class="dialog-head"><strong>Editar geometria da prévia</strong><button id="closeEditor" aria-label="Fechar">×</button></div>
    <p>Selecione um elemento e arraste seus pontos. As mudanças são locais até a exportação.</p>
    <div class="registration-layout">
      <canvas id="editorCanvas" width="820" height="520" aria-label="Editor de pontos do parque"></canvas>
      <div class="registration-tools">
        <label>Elemento <select id="editorItem"></select></label>
        <label id="editorRadiusLabel">Raio em pixels <input id="editorRadius" type="number" min="1" max="300" step="1"></label>
        <button class="secondary" id="addVertex">Adicionar ponto</button>
        <button class="secondary" id="removeVertex">Remover ponto</button>
        <button class="secondary" id="undoEdit">Desfazer</button>
        <button class="primary" id="applyEdit">Aplicar neste navegador</button>
        <button class="secondary" id="exportEdit">Exportar geometria</button>
        <label>Importar geometria <input id="importEdit" type="file" accept=".json,application/json"></label>
        <button class="secondary" id="resetEdit">Restaurar original</button>
        <p id="editorStatus" role="status"></p>
      </div>
    </div>
  </dialog>
  <dialog id="registrationDialog">
    <div class="dialog-head"><strong>Sobreposição da planta no terreno</strong><button id="closeRegistration" aria-label="Fechar">×</button></div>
    <p>Confira a planta original sobre o terreno. O norte permanece alinhado. A posição inicial é uma estimativa.</p>
    <div class="registration-layout">
      <canvas id="registrationCanvas" width="1040" height="780" aria-label="Sobreposição do terreno"></canvas>
      <div class="registration-tools">
        <label>Fundo <select id="registrationBase"><option value="earth">Google Earth</option><option value="reference">Referência corrigida</option></select></label>
        <label>Opacidade da planta <input id="planOpacity" type="range" min="0" max="100" value="65"></label>
        <label>Escala da planta <input id="planScale" type="range" min="0.1" max="2" step="0.001"></label>
        <label><input id="registrationGrid" type="checkbox" checked> Grade métrica</label>
        <p>Arraste a planta no terreno para deslocá-la.</p>
        <button class="secondary" id="fitRegistrationView">Ajustar vista ao contorno</button>
        <button class="secondary" id="testRegistration">Reproduzir ensaio 0,43</button>
        <button class="secondary" id="referenceRegistration">Reproduzir referência corrigida</button>
        <p id="referenceMetrics" class="notice"></p>
        <details><summary>Desvios da referência por região</summary><pre id="referenceRegions"></pre></details>
        <button class="secondary" id="matchPoints">Ajustar por pontos</button>
        <button class="secondary" id="fitBoundary">Encaixar no limite</button>
        <button class="secondary" id="proposePlacements">Propor posições nesta escala</button>
        <label id="placementOptions" hidden>Posição proposta <select id="placementChoice"></select></label>
        <p id="placementOptionsStatus" role="status"></p>
        <canvas id="sourceCanvas" width="1206" height="898" aria-label="Selecionar ponto na planta original" hidden></canvas>
        <p id="matchHint" hidden></p>
        <button class="secondary" id="finishMatch" hidden>Aplicar pontos</button>
        <button class="secondary" id="resetRegistration">Restaurar encaixe inicial</button>
        <button class="secondary" id="exportRegistration">Exportar encaixe</button>
        <p id="registrationResult" role="status"></p>
        <p id="fitBoundsStatus" role="status"></p>
      </div>
    </div>
    <h2>Medidas estimadas do contorno</h2>
    <details><summary>Conferir escalas da captura</summary><div id="captureDiagnostics"></div></details>
    <details id="surveyDetails"><summary>Conferir levantamento KML, KMZ ou coordenadas</summary>
      <p>Os dados são processados neste navegador. Associe os vértices do levantamento aos pontos A–J da captura. O cálculo não altera a planta nem aprova o encaixe.</p>
      <label>Arquivo <input id="surveyFile" type="file" accept=".kml,.kmz"></label>
      <label>Ou coordenadas KML (longitude,latitude,altitude opcional) <textarea id="surveyCoordinates" rows="3"></textarea></label>
      <button class="secondary" id="surveyPaste">Ler coordenadas</button>
      <label>Polígono <select id="surveyPolygon" disabled></select></label>
      <div id="surveyMappings" class="survey-mappings"></div>
      <button class="secondary" id="surveyFit" disabled>Calcular desvios</button>
      <label><input type="checkbox" id="surveyOverlay" disabled> Mostrar levantamento em ciano</label>
      <p id="surveyStatus" role="status"></p><pre id="surveyReport"></pre>
      <button class="secondary" id="surveyExport" disabled>Exportar relatório do levantamento</button>
    </details>
    <p id="placementMetrics"></p>
    <label>Ampliar região <select id="registrationFocus"><option value="outline">Contorno completo</option></select></label>
    <p id="focusMetrics"></p>
    <canvas id="criticalCrop" width="640" height="280" aria-label="Ampliação do ponto crítico"></canvas>
    <p>Linhas magenta indicam cortes externos propostos para aprovação. A ampliação destaca o maior afastamento externo ou a menor folga da região.</p>
  </dialog>
  <dialog id="calibrationDialog">
    <form id="calibrationForm">
      <div class="dialog-head"><strong>Calibrar pelo terreno</strong><button type="button" id="cancelCalibration" aria-label="Fechar">×</button></div>
      <p id="measuredDistance"></p>
      <label>Distância real entre os pontos, em metros
        <input id="realDistance" type="number" min="0.01" step="any" required>
      </label>
      <label>Rumo verdadeiro de A para B, em graus, se conhecido
        <input id="trueHeading" type="number" min="0" max="359.999" step="any">
      </label>
      <p>A calibração é salva neste navegador. Use a exportação para compartilhar a configuração.</p>
      <button class="primary" type="submit">Aplicar calibração</button>
      <button class="secondary" type="button" id="exportCalibration">Exportar configuração atual</button>
      <button class="secondary" type="button" id="resetCalibration">Restaurar estimativa</button>
    </form>
  </dialog>
  <p id="error" class="error" role="alert" hidden></p>
  <script type="module" src="assets/js/app.js"></script>
  <script type="module" src="assets/js/registration-ui.js"></script>
</body>
</html>
