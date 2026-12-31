<?php
declare(strict_types=1);
header('Content-Type: text/html; charset=UTF-8');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: strict-origin-when-cross-origin');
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
<body>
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
        </div>
        <div class="map-scale" id="mapScale"></div>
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
      <div class="selection">
        <span class="eyebrow">PONTO SELECIONADO</span>
        <strong id="pointName">Entrada de pedestres</strong>
        <span id="pointDetails"></span>
      </div>
      <button class="primary" id="startWalk">Entrar no passeio 360° <span>→</span></button>
      <button class="secondary" id="backMap" hidden>Voltar ao mapa</button>
      <button class="secondary" id="savePanorama" hidden>Salvar panorama 360°</button>
      <h2>Locais do parque</h2>
      <div id="places" class="places"></div>
      <button class="secondary" id="original">Consultar planta original</button>
      <p class="notice">Prévia 3D com alturas e percursos estimados. A implantação segue a referência enviada. A escala e as fachadas aguardam levantamento e aprovação.</p>
    </aside>
  </main>
  <dialog id="planDialog">
    <div class="dialog-head"><strong>Planta original</strong><button id="closeDialog" aria-label="Fechar">×</button></div>
    <img src="assets/images/planta-original.jpeg" alt="Planta original de implantação do Magic Vale">
  </dialog>
  <p id="error" class="error" role="alert" hidden></p>
  <script type="module" src="assets/js/app.js"></script>
</body>
</html>
