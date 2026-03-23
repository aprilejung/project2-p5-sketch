// ═══════════════════════════════════════════════════════════════════════
//  Air Quality Survival — Subway Descent
//  Halftone-filtered scenes from the NYC subway. Auto-breathing
//  oscillation speed, dot size, and colour all respond to PM2.5 data.
//  Click to advance through scenes.
// ═══════════════════════════════════════════════════════════════════════

// ── scene sequence & assets ────────────────────────────────────────────
const SCENE_ORDER = [1, 2, 3, 4, 5, 13];
let sceneImages = {};  // keyed by scene number
let csvData;
let sceneIndex = 0;    // index into SCENE_ORDER

// Current scene data (pulled from CSV)
let scenePM     = 0;
let sceneStatus = '';
let sceneAQI    = '';
let sceneDepth  = 0;

const BASE_GRID = 10;  // halftone grid size for "Good" AQI

// ── colour palettes per AQI category ───────────────────────────────────
// [background R,G,B], [dot R,G,B]
const AQI_COLORS = {
  'Good':       { bg: [200, 240, 200], dot: [0, 100, 30]   },
  'Moderate':   { bg: [245, 230, 160], dot: [140, 110, 0]   },
  'Unhealthy for Sensitive Individuals': { bg: [255, 220, 160], dot: [180, 70, 0] }
};

// ── breathing ──────────────────────────────────────────────────────────
let gamma = 1.0;

// ── transition state ───────────────────────────────────────────────────
let transStart    = 0;      // frameCount when scene changed
let transDuration = 30;     // frames to complete the lerp (1000ms at 30fps)
let prevAQI       = 'Good'; // AQI of the scene we came from

// ── preload — load all scene images + CSV ──────────────────────────────
function preload() {
  csvData = loadTable('nyc_subway.csv', 'csv', 'header');
  for (let i = 0; i < SCENE_ORDER.length; i++) {
    let num = SCENE_ORDER[i];
    sceneImages[num] = loadImage('scenes/scene' + num + '.webp');
  }
}

// ── setup ──────────────────────────────────────────────────────────────
function setup() {
  createCanvas(windowWidth, windowHeight);
  pixelDensity(1);
  textFont('Helvetica');
  noStroke();
  loadSceneData(SCENE_ORDER[sceneIndex]);
}

// Reads the CSV row for a given scene number into globals.
// Every scene change triggers a smooth lerp from old AQI to new AQI.
function loadSceneData(sceneNum) {
  prevAQI    = sceneAQI; // remember where we came from
  transStart = frameCount;

  for (let r = 0; r < csvData.getRowCount(); r++) {
    if (csvData.getNum(r, 'Scene') === sceneNum) {
      sceneStatus = csvData.getString(r, 'Status');
      scenePM     = csvData.getNum(r, 'PM');
      sceneAQI    = csvData.getString(r, 'AQI');
      sceneDepth  = csvData.getNum(r, 'Depth');
      break;
    }
  }
}

// ── draw ───────────────────────────────────────────────────────────────
function draw() {
  let colors = getDisplayColors();
  background(colors.bg[0], colors.bg[1], colors.bg[2]);

  // Auto-breathing: rate interpolates during transitions
  let breathRate = getDisplayBreathRate();
  gamma = map(sin(frameCount * breathRate), -1, 1, 0.8, 1.6);

  drawHalftone(colors);
  drawHUD();
}

// Transition lerp factor (0–1), eased
function getTransT() {
  let t = constrain((frameCount - transStart) / transDuration, 0, 1);
  return t * t * (3 - 2 * t); // ease in-out
}

// Returns the current bg/dot colors, lerping from prevAQI → sceneAQI on every click
function getDisplayColors() {
  let t    = getTransT();
  let from = AQI_COLORS[prevAQI]  || AQI_COLORS['Good'];
  let to   = AQI_COLORS[sceneAQI] || AQI_COLORS['Good'];

  return {
    bg: [
      lerp(from.bg[0], to.bg[0], t),
      lerp(from.bg[1], to.bg[1], t),
      lerp(from.bg[2], to.bg[2], t)
    ],
    dot: [
      lerp(from.dot[0], to.dot[0], t),
      lerp(from.dot[1], to.dot[1], t),
      lerp(from.dot[2], to.dot[2], t)
    ]
  };
}

// Breath rate lerps from previous AQI to current AQI
function getDisplayBreathRate() {
  let t = getTransT();
  return lerp(breathRateForAQI(prevAQI), breathRateForAQI(sceneAQI), t);
}

// Grid size lerps from previous AQI to current AQI
function getDisplayGridSize() {
  let t = getTransT();
  return round(lerp(gridSizeForAQI(prevAQI), gridSizeForAQI(sceneAQI), t));
}

// ═══════════════════════════════════════════════════════════════════════
//  BREATHING RATE + GRID SIZE lookups (used by lerping display functions)
// ═══════════════════════════════════════════════════════════════════════
function breathRateForAQI(aqi) {
  if (aqi === 'Unhealthy for Sensitive Individuals') return 0.157;
  if (aqi === 'Moderate') return 0.079;
  return 0.026; // Good
}

function gridSizeForAQI(aqi) {
  if (aqi === 'Unhealthy for Sensitive Individuals') return 32;
  if (aqi === 'Moderate') return 20;
  return 8;
}

// ═══════════════════════════════════════════════════════════════════════
//  HALFTONE RENDERING
//  Samples the current scene image in a grid, draws coloured dots
//  whose size is controlled by gamma. Dot size & colour adapt to AQI.
// ═══════════════════════════════════════════════════════════════════════
function drawHalftone(colors) {
  let currentImg = sceneImages[SCENE_ORDER[sceneIndex]];
  let gridSize = getDisplayGridSize();

  // Cover-fit the image to the canvas
  let dw, dh, dx, dy;
  let iar = currentImg.width / currentImg.height;
  let car = width / height;
  if (iar > car) {
    dh = height; dw = height * iar;
    dx = (width - dw) / 2; dy = 0;
  } else {
    dw = width; dh = width / iar;
    dx = 0; dy = (height - dh) / 2;
  }

  currentImg.loadPixels();
  let g = gamma;

  fill(colors.dot[0], colors.dot[1], colors.dot[2]);
  noStroke();

  for (let x = 0; x < width; x += gridSize) {
    for (let y = 0; y < height; y += gridSize) {
      let imgX = floor(map(x, dx, dx + dw, 0, currentImg.width));
      let imgY = floor(map(y, dy, dy + dh, 0, currentImg.height));
      imgX = constrain(imgX, 0, currentImg.width  - 1);
      imgY = constrain(imgY, 0, currentImg.height - 1);

      let idx = (imgY * currentImg.width + imgX) * 4;
      let r   = currentImg.pixels[idx];
      let gv  = currentImg.pixels[idx + 1];
      let b   = currentImg.pixels[idx + 2];
      let br  = r * 0.299 + gv * 0.587 + b * 0.114;

      let dotSize   = pow(br / 255, g) * gridSize * 1.2;
      let finalSize = gridSize * 1.2 - dotSize;

      if (finalSize > 0.4) {
        circle(x + gridSize / 2, y + gridSize / 2, finalSize);
      }
    }
  }
}

// ═══════════════════════════════════════════════════════════════════════
//  HUD — scene info displayed in a horizontal bar at the top
// ═══════════════════════════════════════════════════════════════════════
function drawHUD() {
  let stripH = 36;

  let items = [
    sceneStatus,
    scenePM + ' µg/m³',
    sceneAQI
  ];

  textSize(13);
  let gap = 30;
  let totalW = 0;
  for (let i = 0; i < items.length; i++) {
    totalW += textWidth(items[i]) + gap;
  }
  totalW -= gap;

  // Black background strip
  noStroke();
  fill(0);
  rect(0, 0, width, stripH);

  // White text, centred
  fill(255);
  textAlign(LEFT, CENTER);
  let cx = (width - totalW) / 2;
  let cy = stripH / 2;
  for (let i = 0; i < items.length; i++) {
    text(items[i], cx, cy);
    cx += textWidth(items[i]) + gap;
  }
}

// ═══════════════════════════════════════════════════════════════════════
//  CLICK TO ADVANCE SCENE
// ═══════════════════════════════════════════════════════════════════════
function mousePressed() {
  sceneIndex++;
  if (sceneIndex >= SCENE_ORDER.length) {
    sceneIndex = 0; // loop back to start
  }
  loadSceneData(SCENE_ORDER[sceneIndex]);
}

// ── handle window resize ──────────────────────────────────────────────
function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
}
