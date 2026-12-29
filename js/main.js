"use strict";

const canvas = document.getElementById("gameCanvas");
const context = canvas.getContext("2d");
const startButton = document.getElementById("startButton");
const gameStatus = document.getElementById("gameStatus");

let animationFrameId;
let running = false;

function resizeCanvasForDisplay() {
  const ratio = window.devicePixelRatio || 1;
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;

  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  drawEnvironment();
}

function drawEnvironment() {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;

  const gradient = context.createLinearGradient(0, 0, 0, height);
  gradient.addColorStop(0, "#052e43");
  gradient.addColorStop(0.55, "#031827");
  gradient.addColorStop(1, "#010b16");
  context.fillStyle = gradient;
  context.fillRect(0, 0, width, height);

  context.fillStyle = "rgba(255, 255, 255, 0.12)";
  for (let index = 0; index < 28; index += 1) {
    const x = (index * 83) % width;
    const y = (index * 47) % height;
    context.beginPath();
    context.arc(x, y, index % 3 === 0 ? 2 : 1, 0, Math.PI * 2);
    context.fill();
  }

  context.fillStyle = "#0a2631";
  context.beginPath();
  context.moveTo(0, height);
  context.lineTo(0, height * 0.82);
  context.lineTo(width * 0.18, height * 0.74);
  context.lineTo(width * 0.34, height * 0.86);
  context.lineTo(width * 0.58, height * 0.78);
  context.lineTo(width * 0.76, height * 0.89);
  context.lineTo(width, height * 0.81);
  context.lineTo(width, height);
  context.closePath();
  context.fill();
}

function gameLoop() {
  drawEnvironment();
  animationFrameId = requestAnimationFrame(gameLoop);
}

function startGame() {
  if (running) {
    return;
  }

  running = true;
  startButton.hidden = true;
  gameStatus.textContent = "Dive in progress";
  gameLoop();
}

startButton.addEventListener("click", startGame);
window.addEventListener("resize", resizeCanvasForDisplay);

resizeCanvasForDisplay();
