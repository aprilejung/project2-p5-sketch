function setup() {
  createCanvas(windowWidth, windowHeight);
}

function draw() {
  background(220);
  ellipse(width / 2, height / 2, 100, 300);
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
}

