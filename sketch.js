// ═══════════════════════════════════════════════════════════════════════
//  Air Quality Survival — 1st-Person POV Breathing Mechanic
//  Halftone-filtered scene driven by subway air quality data.
//  Drag the slider to "breathe in" — hold your breath too long and
//  you'll blur out. PM2.5 concentration controls how fast O2 drains.
// ═══════════════════════════════════════════════════════════════════════

// ── globals ────────────────────────────────────────────────────────────
let sceneImg;           // scene9.webp loaded in preload
let csvData;            // nyc_subway.csv table

const GRID_SIZE = 10;   // halftone sampling interval in pixels

// Scene-9 data pulled from CSV in setup()
let scenePM     = 0;
let sceneStatus = '';
let sceneAQI    = '';

// Oxygen & breathing
let oxygenLevel  = 100; // 0–100
let gamma        = 1.0; // controls halftone dot curve
let autoGamma    = 1.0; // passive sin() oscillation value

// Custom slider state
let sliderX;            // current handle X position (set in setup)
let sliderDragging = false;
const SLIDER_H      = 6;
const HANDLE_R      = 12;
let sliderTrackY, sliderMinX, sliderMaxX;

// ── preload — load all assets before setup runs ───────────────────────
function preload() {
  sceneImg = loadImage('scene9.webp');
  csvData  = loadTable('nyc_subway.csv', 'csv', 'header');
}

// ── setup — canvas, font, parse CSV row for scene 9 ──────────────────
function setup() {
  createCanvas(windowWidth, windowHeight);
  pixelDensity(1);
  textFont('Helvetica');
  noStroke();

  // Parse scene 9 from CSV (Scene column value = 9)
  for (let r = 0; r < csvData.getRowCount(); r++) {
    if (csvData.getNum(r, 'Scene') === 9) {
      sceneStatus = csvData.getString(r, 'Status');
      scenePM     = csvData.getNum(r, 'PM');
      sceneAQI    = csvData.getString(r, 'AQI');
      break;
    }
  }

  // Initialise slider geometry (centred at bottom of canvas)
  sliderMinX  = width * 0.15;
  sliderMaxX  = width * 0.85;
  sliderTrackY = height - 60;
  sliderX      = sliderMinX; // start at leftmost = exhaled
}

// ── draw — main loop ──────────────────────────────────────────────────
function draw() {
  background(255, 220, 160);

  // 1. Passive gamma oscillation (gentle breathing when idle)
  autoGamma = map(sin(frameCount * 0.015), -1, 1, 0.6, 1.4);

  // 2. Slider → gamma + O2
  updateBreathing();

  // 3. Canvas shake / sway when O2 is low — simulates blacking out
  push();
  if (oxygenLevel < 40) {
    let severity = map(oxygenLevel, 40, 0, 0, 1);
    let shakeX = sin(frameCount * 0.08) * severity * 25;
    let shakeY = cos(frameCount * 0.06) * severity * 12;
    let sway   = sin(frameCount * 0.03) * severity * 0.06;
    translate(width / 2 + shakeX, height / 2 + shakeY);
    rotate(sway);
    translate(-width / 2, -height / 2);
  }

  // 4. Halftone render of the scene image
  drawHalftone();

  // 5. Blur overlay if oxygen is critically low
  if (oxygenLevel < 25) {
    filter(BLUR, map(oxygenLevel, 25, 0, 1, 8));
  }

  pop();

  // 6. HUD + slider drawn AFTER pop() so they stay sharp and stable
  drawHUD();
  drawSlider();
}

// ═══════════════════════════════════════════════════════════════════════
//  HALFTONE RENDERING
//  Samples the source image in a grid, drawing brightness-scaled
//  black circles on a white background. Gamma (g) bends the
//  brightness curve — higher g makes dots smaller → image clearer.
// ═══════════════════════════════════════════════════════════════════════
function drawHalftone() {
  // Scale the image to cover the canvas while preserving aspect ratio
  let dw, dh, dx, dy;
  const iar = sceneImg.width / sceneImg.height;
  const car = width / height;
  if (iar > car) {
    dh = height; dw = height * iar;
    dx = (width - dw) / 2; dy = 0;
  } else {
    dw = width; dh = width / iar;
    dx = 0; dy = (height - dh) / 2;
  }

  // We need to read pixels from the image directly
  sceneImg.loadPixels();
  const g = gamma;

  fill(180, 70, 0);
  noStroke();

  for (let x = 0; x < width; x += GRID_SIZE) {
    for (let y = 0; y < height; y += GRID_SIZE) {
      // Map canvas position back to image pixel coordinates
      let imgX = floor(map(x, dx, dx + dw, 0, sceneImg.width));
      let imgY = floor(map(y, dy, dy + dh, 0, sceneImg.height));
      imgX = constrain(imgX, 0, sceneImg.width  - 1);
      imgY = constrain(imgY, 0, sceneImg.height - 1);

      // Read pixel colour from source image
      let idx = (imgY * sceneImg.width + imgX) * 4;
      let r = sceneImg.pixels[idx];
      let gv = sceneImg.pixels[idx + 1];
      let b = sceneImg.pixels[idx + 2];
      let br = r * 0.299 + gv * 0.587 + b * 0.114; // perceived brightness

      // Gamma-adjusted dot size: higher gamma → smaller dots → sharper image
      let dotSize = pow(br / 255, g) * GRID_SIZE * 1.2;

      // Invert: dark areas get large dots, light areas get small dots
      let finalSize = GRID_SIZE * 1.2 - dotSize;

      if (finalSize > 0.4) {
        circle(x + GRID_SIZE / 2, y + GRID_SIZE / 2, finalSize);
      }
    }
  }
}

// ═══════════════════════════════════════════════════════════════════════
//  BREATHING MECHANIC — BALLOON WITH A HOLE
//  O2 leaks constantly (the hole). Each pump stroke pushes air in.
//  Wider strokes = bigger pump = more air. You must keep pumping
//  or the balloon goes flat. Higher PM = bigger hole.
// ═══════════════════════════════════════════════════════════════════════
let prevSliderT  = 0;
let prevDir      = 0;      // -1 left, +1 right, 0 still
let strokeStart  = 0;      // where the current stroke began

function updateBreathing() {
  let sliderT = map(sliderX, sliderMinX, sliderMaxX, 0, 1);

  // THE HOLE — air leaks out every frame, bigger hole with worse air
  let leak = map(scenePM, 0, 60, 0.15, 0.6);
  oxygenLevel = max(0, oxygenLevel - leak);

  if (sliderDragging) {
    gamma = map(sliderT, 0, 1, 0.5, 2.8);

    let delta = sliderT - prevSliderT;
    let dir   = delta > 0.001 ? 1 : (delta < -0.001 ? -1 : prevDir);

    // THE PUMP — each direction reversal completes a stroke
    if (prevDir !== 0 && dir !== 0 && dir !== prevDir) {
      let strokeWidth = abs(sliderT - strokeStart);
      // One full-width pump ≈ 12 O2, delivered instantly
      oxygenLevel = min(100, oxygenLevel + strokeWidth * 12);
      strokeStart = sliderT;
    }

    if (dir !== prevDir && dir !== 0) strokeStart = sliderT;
    if (dir !== 0) prevDir = dir;
  } else {
    gamma = autoGamma;
    sliderX = lerp(sliderX, sliderMinX, 0.06);
    prevDir = 0;
  }

  prevSliderT = sliderT;
}

// ═══════════════════════════════════════════════════════════════════════
//  HEADS-UP DISPLAY
//  Status, PM2.5, and an O2 progress bar rendered in the top-left.
// ═══════════════════════════════════════════════════════════════════════
function drawHUD() {
  let barW = 120;
  let barH = 12;
  let stripH = 36;

  // Just the values, no labels
  let items = [
    sceneStatus,
    scenePM + ' µg/m³',
    sceneAQI,
    'O2'
  ];

  // Measure total width to centre everything
  textSize(13);
  let gap = 30;
  let totalW = 0;
  for (let i = 0; i < items.length; i++) {
    totalW += textWidth(items[i]) + gap;
  }
  totalW += barW - gap;

  // Black background strip
  noStroke();
  fill(0);
  rect(0, 0, width, stripH);

  // White text, centred horizontally
  fill(255);
  textAlign(LEFT, CENTER);
  let cx = (width - totalW) / 2;
  let cy = stripH / 2;
  for (let i = 0; i < items.length; i++) {
    text(items[i], cx, cy);
    cx += textWidth(items[i]) + gap;
  }

  // O2 bar inline
  let barX = cx;
  let barY = cy - barH / 2;

  fill(60);
  rect(barX, barY, barW, barH);

  fill(255);
  rect(barX, barY, barW * (oxygenLevel / 100), barH);

  fill(0);
  textSize(10);
  textAlign(CENTER, CENTER);
  text(floor(oxygenLevel) + '%', barX + barW / 2, cy);
}

// ═══════════════════════════════════════════════════════════════════════
//  CUSTOM SLIDER
//  A draggable handle on a horizontal track at the bottom of the canvas.
//  Drag right to inhale; it drifts back left when released.
// ═══════════════════════════════════════════════════════════════════════
function drawSlider() {
  let trackW = sliderMaxX - sliderMinX;

  // Track line
  stroke(0, 80);
  strokeWeight(SLIDER_H);
  line(sliderMinX, sliderTrackY, sliderMaxX, sliderTrackY);

  // Filled portion (left of handle)
  stroke(0);
  strokeWeight(SLIDER_H);
  line(sliderMinX, sliderTrackY, sliderX, sliderTrackY);

  // Handle circle
  noStroke();
  fill(0);
  circle(sliderX, sliderTrackY, HANDLE_R * 2);

  // Inner white dot for visibility
  fill(255);
  circle(sliderX, sliderTrackY, HANDLE_R * 0.8);

  // Labels
  noStroke();
  fill(0, 140);
  textSize(10);
  textAlign(CENTER, TOP);
  text('← inhale', sliderMinX, sliderTrackY + 22);
  text('exhale →', sliderMaxX, sliderTrackY + 22);
}

// ═══════════════════════════════════════════════════════════════════════
//  MOUSE INTERACTION
//  Detect whether the user clicked on the slider handle, then track
//  horizontal drag to move it along the rail.
// ═══════════════════════════════════════════════════════════════════════

// Called once when the mouse button is pressed
function mousePressed() {
  let d = dist(mouseX, mouseY, sliderX, sliderTrackY);
  if (d < HANDLE_R + 8) {
    sliderDragging = true;
  }
}

// Called every frame the mouse moves while pressed
function mouseDragged() {
  if (sliderDragging) {
    sliderX = constrain(mouseX, sliderMinX, sliderMaxX);
  }
}

// Called once when the mouse button is released
function mouseReleased() {
  sliderDragging = false;
}

// ── handle window resize ──────────────────────────────────────────────
function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
  sliderMinX   = width * 0.15;
  sliderMaxX   = width * 0.85;
  sliderTrackY = height - 60;
  sliderX      = constrain(sliderX, sliderMinX, sliderMaxX);
}
