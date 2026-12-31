<?php
declare(strict_types=1);
header('Content-Type: text/html; charset=UTF-8');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: strict-origin-when-cross-origin');
$originalLayout = ($_GET['layout'] ?? '') === 'original';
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
  <main>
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
          <label><input type="checkbox" id="showSections"> Cortes de 10 m</label>
          <?php if ($originalLayout): ?>
          <label><input type="checkbox" id="showOverlay"> Sobrepor no terreno</label>
          <?php endif; ?>
        </div>
        <div class="map-scale" id="mapScale"></div>
        <div class="measure-hint" id="measureHint" hidden></div>
      </div>
      <div id="walkView" class="view" hidden>
        <div id="scene"></div>
        <div id="hotspots"></div>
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
      <a class="secondary layout-link" href="<?= $originalLayout ? './' : '?layout=original' ?>"><?= $originalLayout ? 'Ver implantação no terreno' : 'Explorar planta original' ?></a>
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
      <button class="secondary" id="savePanorama" hidden>Salvar panorama 360°</button>
      <button class="secondary" id="batchPanoramas" hidden>Exportar todos os panoramas</button>
      <h2>Locais do parque</h2>
      <div id="places" class="places"></div>
      <button class="secondary" id="original">Consultar planta original</button>
      <button class="secondary" id="registration">Conferir encaixe no terreno</button>
      <button class="secondary" id="editGeometry">Editar elementos</button>
      <button class="secondary" id="measure">Medir e calibrar</button>
      <p id="calibrationStatus" class="notice">Escala estimada.</p>
      <p class="notice">Prévia 3D com alturas e percursos estimados. A implantação segue a referência enviada. A escala e as fachadas aguardam levantamento e aprovação.</p>
    </aside>
  </main>
  <dialog id="planDialog">
    <div class="dialog-head"><strong>Planta original</strong><button id="closeDialog" aria-label="Fechar">×</button></div>
    <img src="assets/images/planta-original.jpeg" alt="Planta original de implantação do Magic Vale">
  </dialog>
  <dialog id="batchDialog">
    <strong>Exportação de panoramas</strong>
    <p id="batchStatus" role="status"></p>
    <progress id="batchProgress" value="0" max="1"></progress>
    <button class="secondary" id="cancelBatch">Cancelar exportação</button>
  </dialog>
  <dialog id="editorDialog">
    <div class="dialog-head"><strong>Editar geometria da prévia</strong><button id="closeEditor" aria-label="Fechar">×</button></div>
    <p>Selecione um elemento e arraste seus pontos. As mudanças são locais até a exportação.</p>
    <div class="registration-layout">
      <canvas id="editorCanvas" width="820" height="520" aria-label="Editor de pontos do parque"></canvas>
      <div class="registration-tools">
        <label>Elemento <select id="editorItem"></select></label>
        <label id="editorHeightLabel">Altura em metros <input id="editorHeight" type="number" min="0.1" max="149" step="0.1"></label>
        <label id="editorRoofLabel">Cobertura
          <select id="editorRoof"><option value="flat">Plana</option><option value="tile">Telha</option><option value="open">Pavilhão aberto</option></select>
        </label>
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
        <label>Escala da planta <input id="planScale" type="range" min="0.5" max="1.5" step="0.001"></label>
        <p>Arraste a planta no terreno para deslocá-la.</p>
        <button class="secondary" id="matchPoints">Ajustar por pontos</button>
        <button class="secondary" id="fitBoundary">Encaixar no limite</button>
        <canvas id="sourceCanvas" width="1206" height="898" aria-label="Selecionar ponto na planta original" hidden></canvas>
        <p id="matchHint" hidden></p>
        <button class="secondary" id="finishMatch" hidden>Aplicar pontos</button>
        <button class="secondary" id="resetRegistration">Restaurar encaixe inicial</button>
        <button class="secondary" id="exportRegistration">Exportar encaixe</button>
        <p id="registrationResult" role="status"></p>
      </div>
    </div>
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
