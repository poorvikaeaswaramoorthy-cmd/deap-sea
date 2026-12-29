"use strict";

const canvas = document.getElementById("gameCanvas");
const context = canvas.getContext("2d");
const startButton = document.getElementById("startButton");
const restartButton = document.getElementById("restartButton");
const audioButton = document.getElementById("audioButton");
const gameStatus = document.getElementById("gameStatus");
const oxygenValue = document.getElementById("oxygenValue");
const oxygenMeter = document.getElementById("oxygenMeter");
const pressureValue = document.getElementById("pressureValue");
const scoreValue = document.getElementById("scoreValue");
const timeValue = document.getElementById("timeValue");
const levelValue = document.getElementById("levelValue");

const WIDTH = 960;
const HEIGHT = 540;
let running = false;
let elapsed = 0;
let lastTime = performance.now();
let currentLevel = "level1";
let levelUnlocked = false;
let finalVictory = false;
let score = 0;
let remainingTime = 300;
let gameLoopQueued = false;
let levelTwoTransitionAwarded = false;
let animationFrameId = null;
let hudUpdateAccumulator = 0;
let ambientAudio = null;
let audioEnabled = false;
const hudCache = new Map();
const keys = new Set();
const player = {
  x: 480,
  y: 454,
  width: 44,
  height: 66,
  speed: 145,
  centered: true,
};
const playerBounds = {
  left: 70,
  right: 890,
  top: 400,
  bottom: 508,
};
const obstacles = [
  { x: 72, y: 402, width: 250, height: 96, type: "oxygen console" },
  { x: 638, y: 402, width: 250, height: 96, type: "pressure console" },
  { x: 357, y: 490, width: 246, height: 18, type: "control cable" },
];
const repairStations = [
  {
    x: 330,
    y: 438,
    width: 22,
    height: 58,
    type: "oxygen repair station",
    oxygenRepair: true,
    damaged: true,
    progress: 0,
    duration: 4,
  },
  {
    x: 608,
    y: 438,
    width: 22,
    height: 58,
    type: "pressure repair station",
    pressureRepair: true,
    damaged: true,
    progress: 0,
    duration: 4,
  },
];
const levelTwoObstacles = [
  { x: 95, y: 402, width: 165, height: 96, type: "cargo locker" },
  { x: 300, y: 402, width: 95, height: 42, type: "pipe junction" },
  { x: 565, y: 452, width: 95, height: 56, type: "equipment crate" },
  { x: 745, y: 402, width: 145, height: 96, type: "reactor casing" },
];
const levelTwoRepairStations = [
  {
    x: 280,
    y: 438,
    width: 22,
    height: 58,
    type: "oxygen repair station",
    oxygenRepair: true,
    damaged: true,
    progress: 0,
    duration: 5,
  },
  {
    x: 720,
    y: 438,
    width: 22,
    height: 58,
    type: "pressure repair station",
    pressureRepair: true,
    damaged: true,
    progress: 0,
    duration: 5,
  },
  {
    x: 485,
    y: 438,
    width: 22,
    height: 58,
    type: "hull repair station",
    hullRepair: true,
    damaged: true,
    progress: 0,
    duration: 5,
  },
];
let activeRepair = null;
const levelOne = {
  name: "Level 1: Restore Life Support",
  oxygenComplete: false,
  pressureComplete: false,
  complete: false,
  tutorialStep: 0,
  survivalFailed: false,
  failureReason: "",
};
const levelTwo = {
  oxygenComplete: false,
  pressureComplete: false,
  hullComplete: false,
  complete: false,
  survivalFailed: false,
  criticalTimer: 0,
  failureReason: "",
};
const oxygenSystem = {
  level: 78,
  drainPerSecond: 1.2,
  refillAmount: 28,
  refillCooldown: 1.5,
  cooldownRemaining: 0,
  messageTimer: 0,
};
const pressureSystem = {
  level: 24.8,
  target: 24.8,
  minimum: 22,
  maximum: 28,
  stabilizeAmount: 24.8,
  cooldownRemaining: 0,
  cooldown: 2.5,
  messageTimer: 0,
};
const environmentalHazards = [
  {
    centerX: 455,
    centerY: 420,
    width: 58,
    height: 28,
    amplitudeX: 95,
    amplitudeY: 0,
    speed: 1.15,
    phase: 0,
    pattern: "sweep",
    label: "moving vent",
  },
  {
    centerX: 210,
    centerY: 454,
    width: 34,
    height: 34,
    amplitudeX: 0,
    amplitudeY: 42,
    speed: 1.65,
    phase: 1.2,
    pattern: "vertical",
    label: "drifting mine",
  },
  {
    centerX: 735,
    centerY: 454,
    width: 42,
    height: 42,
    amplitudeX: 48,
    amplitudeY: 28,
    speed: 0.82,
    phase: 2.4,
    pattern: "orbit",
    label: "turbine debris",
  },
];
const hazardFeedback = {
  collisionCooldown: 0,
  slowdownRemaining: 0,
  warningTimer: 0,
  repairLockout: 0,
};
const repairFeedback = {
  particles: [],
  pulseTimer: 0,
  lastMilestone: 0,
};

function createUnderwaterAudio() {
  if (ambientAudio) {
    return ambientAudio;
  }

  const AudioContext = window.AudioContext || window.webkitAudioContext;
  if (!AudioContext) {
    return null;
  }

  const audioContext = new AudioContext();
  const master = audioContext.createGain();
  master.gain.value = 0.12;
  master.connect(audioContext.destination);

  const filter = audioContext.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 420;
  filter.Q.value = 0.7;
  filter.connect(master);

  [55, 82.4].forEach((frequency, index) => {
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = frequency;
    gain.gain.value = index === 0 ? 0.16 : 0.08;
    oscillator.connect(gain);
    gain.connect(filter);
    oscillator.start();
  });

  const noiseBuffer = audioContext.createBuffer(
    1,
    audioContext.sampleRate * 2,
    audioContext.sampleRate,
  );
  const noiseData = noiseBuffer.getChannelData(0);
  for (let index = 0; index < noiseData.length; index += 1) {
    noiseData[index] = (Math.random() * 2 - 1) * 0.035;
  }
  const noise = audioContext.createBufferSource();
  const noiseGain = audioContext.createGain();
  noise.buffer = noiseBuffer;
  noise.loop = true;
  noiseGain.gain.value = 0.34;
  noise.connect(noiseGain);
  noiseGain.connect(filter);
  noise.start();

  ambientAudio = { audioContext, master, filter };
  return ambientAudio;
}

function playTone(frequency, duration, volume = 0.08, type = "sine") {
  if (!audioEnabled || !ambientAudio) {
    return;
  }

  const { audioContext, master } = ambientAudio;
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  const now = audioContext.currentTime;
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, now);
  gain.gain.setValueAtTime(volume, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
  oscillator.connect(gain);
  gain.connect(master);
  oscillator.start(now);
  oscillator.stop(now + duration);
}

async function toggleAudio() {
  const audio = createUnderwaterAudio();
  if (!audio) {
    audioButton.textContent = "Sound Unavailable";
    return;
  }

  audioEnabled = !audioEnabled;
  if (audioEnabled) {
    await audio.audioContext.resume();
  } else {
    await audio.audioContext.suspend();
  }
  audioButton.textContent = audioEnabled ? "Sound On" : "Sound Off";
  audioButton.setAttribute(
    "aria-label",
    audioEnabled ? "Disable underwater audio" : "Enable underwater audio",
  );
}

function activeObstacles() {
  return currentLevel === "level1" ? obstacles : levelTwoObstacles;
}

function activeRepairStations() {
  return currentLevel === "level1" ? repairStations : levelTwoRepairStations;
}

function getHazardBounds(hazard) {
  let x = hazard.centerX;
  let y = hazard.centerY;
  const time = elapsed * hazard.speed + hazard.phase;

  if (hazard.pattern === "sweep") {
    x += Math.sin(time) * hazard.amplitudeX;
  } else if (hazard.pattern === "vertical") {
    y += Math.sin(time) * hazard.amplitudeY;
  } else if (hazard.pattern === "orbit") {
    x += Math.cos(time) * hazard.amplitudeX;
    y += Math.sin(time) * hazard.amplitudeY;
  }

  return {
    x: x - hazard.width / 2,
    y: y - hazard.height / 2,
    width: hazard.width,
    height: hazard.height,
    centered: false,
  };
}

function getHazardPolygon(hazard) {
  const bounds = getHazardBounds(hazard);
  if (hazard.pattern === "sweep") {
    return [
      { x: bounds.x, y: bounds.y },
      { x: bounds.x + bounds.width, y: bounds.y },
      { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height },
    ];
  }
  if (hazard.pattern === "vertical") {
    const centerX = bounds.x + bounds.width / 2;
    const centerY = bounds.y + bounds.height / 2;
    return [
      { x: centerX, y: bounds.y },
      { x: bounds.x + bounds.width, y: centerY },
      { x: centerX, y: bounds.y + bounds.height },
      { x: bounds.x, y: centerY },
    ];
  }
  return null;
}

function projectPolygon(polygon, axis) {
  const values = polygon.map(
    (point) => point.x * axis.x + point.y * axis.y,
  );
  return { min: Math.min(...values), max: Math.max(...values) };
}

function polygonsOverlap(first, second) {
  const axes = [];
  [first, second].forEach((polygon) => {
    for (let index = 0; index < polygon.length; index += 1) {
      const next = (index + 1) % polygon.length;
      const edge = {
        x: polygon[next].x - polygon[index].x,
        y: polygon[next].y - polygon[index].y,
      };
      axes.push({ x: -edge.y, y: edge.x });
    }
  });

  return axes.every((axis) => {
    const length = Math.hypot(axis.x, axis.y);
    const normalized = { x: axis.x / length, y: axis.y / length };
    const a = projectPolygon(first, normalized);
    const b = projectPolygon(second, normalized);
    return a.min <= b.max && b.min <= a.max;
  });
}

function hazardCollidesWithPlayer(hazard) {
  const bounds = getHazardBounds(hazard);
  const playerBoundsForCollision = getSpriteBounds(player);
  const playerPolygon = [
    { x: playerBoundsForCollision.left, y: playerBoundsForCollision.top },
    { x: playerBoundsForCollision.right, y: playerBoundsForCollision.top },
    { x: playerBoundsForCollision.right, y: playerBoundsForCollision.bottom },
    { x: playerBoundsForCollision.left, y: playerBoundsForCollision.bottom },
  ];

  if (hazard.pattern === "sweep" || hazard.pattern === "vertical") {
    return polygonsOverlap(getHazardPolygon(hazard), playerPolygon);
  }

  const center = {
    x: bounds.x + bounds.width / 2,
    y: bounds.y + bounds.height / 2,
  };
  const radius = Math.min(bounds.width, bounds.height) / 2;
  const nearestX = Math.max(
    playerBoundsForCollision.left,
    Math.min(center.x, playerBoundsForCollision.right),
  );
  const nearestY = Math.max(
    playerBoundsForCollision.top,
    Math.min(center.y, playerBoundsForCollision.bottom),
  );
  return Math.hypot(center.x - nearestX, center.y - nearestY) < radius;
}

function getSpriteBounds(sprite) {
  if (!sprite.centered) {
    return {
      left: sprite.x,
      right: sprite.x + sprite.width,
      top: sprite.y,
      bottom: sprite.y + sprite.height,
    };
  }

  return {
    left: sprite.x - sprite.width / 2,
    right: sprite.x + sprite.width / 2,
    top: sprite.y - sprite.height / 2,
    bottom: sprite.y + sprite.height / 2,
  };
}

function rectanglesOverlap(first, second) {
  const a = getSpriteBounds(first);
  const b = getSpriteBounds(second);

  return (
    a.left < b.right &&
    a.right > b.left &&
    a.top < b.bottom &&
    a.bottom > b.top
  );
}

function collidesWith(sprite, colliders) {
  return colliders.some((collider) => rectanglesOverlap(sprite, collider));
}

function resizeCanvasForDisplay() {
  const ratio = window.devicePixelRatio || 1;
  canvas.width = WIDTH * ratio;
  canvas.height = HEIGHT * ratio;
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
}

function roundedRect(x, y, width, height, radius) {
  context.beginPath();
  context.roundRect(x, y, width, height, radius);
}

function drawPanel(x, y, width, height, title) {
  context.fillStyle = "rgba(2, 17, 27, 0.92)";
  context.strokeStyle = "#2a7891";
  context.lineWidth = 2;
  roundedRect(x, y, width, height, 10);
  context.fill();
  context.stroke();

  context.fillStyle = "#65d7eb";
  context.font = "bold 13px system-ui";
  context.textAlign = "left";
  context.fillText(title, x + 14, y + 22);
}

function drawOcean() {
  const gradient = context.createLinearGradient(0, 0, 0, HEIGHT);
  gradient.addColorStop(0, "#08718a");
  gradient.addColorStop(0.45, "#06445f");
  gradient.addColorStop(1, "#021623");
  context.fillStyle = gradient;
  context.fillRect(0, 0, WIDTH, HEIGHT);

  context.fillStyle = "rgba(116, 239, 255, 0.12)";
  context.beginPath();
  context.arc(720, 95, 210, 0, Math.PI * 2);
  context.fill();

  context.fillStyle = "rgba(135, 240, 255, 0.35)";
  for (let index = 0; index < 24; index += 1) {
    const x = (index * 97 + elapsed * 5) % WIDTH;
    const y = (index * 53 + elapsed * 2) % 320;
    context.beginPath();
    context.arc(x, y, index % 4 === 0 ? 2.5 : 1.2, 0, Math.PI * 2);
    context.fill();
  }

  context.fillStyle = "#092a32";
  context.beginPath();
  context.moveTo(0, 405);
  context.quadraticCurveTo(170, 350, 330, 410);
  context.quadraticCurveTo(530, 465, 720, 385);
  context.quadraticCurveTo(850, 340, 960, 390);
  context.lineTo(960, 540);
  context.lineTo(0, 540);
  context.closePath();
  context.fill();

  context.strokeStyle = "rgba(90, 220, 180, 0.25)";
  context.lineWidth = 3;
  context.beginPath();
  context.moveTo(40, 460);
  context.quadraticCurveTo(90, 405, 145, 455);
  context.moveTo(820, 430);
  context.quadraticCurveTo(875, 375, 930, 435);
  context.stroke();

  drawFish(780, 190, 1.2);
  drawFish(835, 245, 0.75);
  drawFish(690, 290, 0.55);
}

function drawFish(x, y, scale) {
  context.save();
  context.translate(x, y);
  context.scale(scale, scale);
  context.fillStyle = "rgba(4, 31, 43, 0.72)";
  context.beginPath();
  context.ellipse(0, 0, 30, 12, 0, 0, Math.PI * 2);
  context.fill();
  context.beginPath();
  context.moveTo(-25, 0);
  context.lineTo(-48, -15);
  context.lineTo(-45, 15);
  context.closePath();
  context.fill();
  context.restore();
}

function drawViewport() {
  context.fillStyle = "#04131c";
  context.strokeStyle = "#3f8295";
  context.lineWidth = 8;
  roundedRect(235, 28, 490, 338, 26);
  context.fill();
  context.stroke();

  context.save();
  roundedRect(252, 45, 456, 304, 18);
  context.clip();
  drawOcean();
  context.restore();

  context.strokeStyle = "#76aabd";
  context.lineWidth = 5;
  context.beginPath();
  context.moveTo(480, 48);
  context.lineTo(480, 347);
  context.moveTo(253, 196);
  context.lineTo(707, 196);
  context.stroke();
}

function drawSubmarineInterior() {
  const gradient = context.createLinearGradient(0, 0, 0, HEIGHT);
  gradient.addColorStop(0, "#142f3a");
  gradient.addColorStop(1, "#081923");
  context.fillStyle = gradient;
  context.fillRect(0, 0, WIDTH, HEIGHT);

  context.fillStyle = "#1d4551";
  context.fillRect(0, 0, WIDTH, 18);
  context.fillRect(0, HEIGHT - 18, WIDTH, 18);

  context.strokeStyle = "#3d6874";
  context.lineWidth = 3;
  for (let x = 20; x < WIDTH; x += 78) {
    context.beginPath();
    context.moveTo(x, 18);
    context.lineTo(x - 30, 48);
    context.stroke();
  }

  drawViewport();

  context.fillStyle = "#102934";
  context.fillRect(50, 388, 860, 128);
  context.strokeStyle = "#3d6874";
  context.lineWidth = 3;
  context.strokeRect(50, 388, 860, 128);

  drawOxygenPanel();
  drawPressurePanel();
  drawSeatAndControls();
  drawObjectiveGuide();
}

function drawObjectiveGuide() {
  context.fillStyle = "rgba(2, 17, 27, 0.88)";
  context.strokeStyle = "#3a8da3";
  context.lineWidth = 2;
  roundedRect(28, 58, 190, 116, 10);
  context.fill();
  context.stroke();

  context.fillStyle = "#65d7eb";
  context.font = "bold 13px system-ui";
  context.textAlign = "left";
  context.fillText(currentLevel === "level1" ? "LEVEL 1" : "LEVEL 2", 44, 82);

  if (currentLevel === "level2") {
    context.font = "12px system-ui";
    context.fillStyle =
      oxygenSystem.level > 35
        ? levelTwo.oxygenComplete
          ? "#43d8a3"
          : "#77efff"
        : "#ff6b67";
    context.fillText(
      `OXYGEN ${Math.ceil(oxygenSystem.level)}% ${
        oxygenSystem.level <= 35 ? "• LOW" : ""
      }`,
      44,
      106,
    );
    context.fillStyle =
      getPressureStatus() === "CRITICAL"
        ? "#ff6b67"
        : levelTwo.pressureComplete
          ? "#43d8a3"
          : "#77efff";
    context.fillText(
      `PRESSURE ${pressureSystem.level.toFixed(1)} ATM • ${getPressureStatus()}`,
      44,
      128,
    );
    context.fillStyle = levelTwo.hullComplete ? "#43d8a3" : "#f3be63";
    context.fillText(
      `${levelTwo.hullComplete ? "DONE" : "OPTION"} Hull integrity`,
      44,
      150,
    );
    return;
  }

  context.font = "12px system-ui";
  context.fillStyle = levelOne.oxygenComplete ? "#43d8a3" : "#f3be63";
  context.fillText(
    `${levelOne.oxygenComplete ? "DONE" : "STEP 1"} Oxygen repair`,
    44,
    106,
  );

  context.fillStyle = levelOne.oxygenComplete
    ? levelOne.pressureComplete
      ? "#43d8a3"
      : "#f3be63"
    : "#78939c";
  context.fillText(
    `${levelOne.pressureComplete ? "DONE" : "STEP 2"} Pressure repair`,
    44,
    128,
  );

  context.fillStyle = "#dffaff";
  context.font = "11px system-ui";
  context.fillText(
    levelOne.oxygenComplete ? "Move right to repair pressure" : "Approach the left station",
    44,
    151,
  );
}

function drawTutorialCard() {
  if (levelOne.complete && currentLevel === "level1") {
    return;
  }

  if (currentLevel === "level2") {
    context.fillStyle = "rgba(2, 17, 27, 0.92)";
    context.strokeStyle = "#77efff";
    context.lineWidth = 2;
    roundedRect(615, 58, 315, 94, 10);
    context.fill();
    context.stroke();
    context.fillStyle = "#77efff";
    context.font = "bold 13px system-ui";
    context.textAlign = "left";
    context.fillText("LEVEL 2 • DUAL SURVIVAL", 632, 82);
    context.fillStyle = "#dffaff";
    context.font = "12px system-ui";
    context.fillText("Maintain oxygen and pressure at the same time.", 632, 106);
    context.fillStyle = "#87dbe9";
    context.font = "11px system-ui";
    context.fillText("Both stations are active; repair either one independently.", 632, 128);
    return;
  }

  const oxygenStep = levelOne.tutorialStep === 0;
  const pressureStep = levelOne.tutorialStep === 1;
  const title = oxygenStep
    ? "TUTORIAL • OXYGEN"
    : pressureStep
      ? "TUTORIAL • PRESSURE"
      : "TUTORIAL • COMPLETE";
  const instruction = oxygenStep
    ? "Move to the glowing left station. Hold E to repair oxygen."
    : pressureStep
      ? "Move to the glowing right station. Hold E to stabilize pressure."
      : "Both life-support systems are restored.";

  context.fillStyle = "rgba(2, 17, 27, 0.92)";
  context.strokeStyle = "#77efff";
  context.lineWidth = 2;
  roundedRect(615, 58, 315, 94, 10);
  context.fill();
  context.stroke();

  context.fillStyle = "#77efff";
  context.font = "bold 13px system-ui";
  context.textAlign = "left";
  context.fillText(title, 632, 82);
  context.fillStyle = "#dffaff";
  context.font = "12px system-ui";
  context.fillText(instruction, 632, 106);
  context.fillStyle = "#87dbe9";
  context.font = "11px system-ui";
  context.fillText(
    oxygenStep
      ? "Oxygen decreases over time. Repairs restore it."
      : "Pressure fluctuates. Repairs return it to normal.",
    632,
    128,
  );
}

function drawLevelComplete() {
  if (currentLevel === "level1" && !levelOne.complete) {
    return;
  }
  if (currentLevel === "level2" && !levelTwo.complete) {
    return;
  }
  if (levelTwo.survivalFailed) {
    return;
  }

  context.fillStyle = "rgba(1, 10, 18, 0.76)";
  context.fillRect(0, 0, WIDTH, HEIGHT);

  context.fillStyle = "#07151d";
  context.strokeStyle = "#43d8a3";
  context.lineWidth = 3;
  roundedRect(285, 170, 390, 150, 16);
  context.fill();
  context.stroke();

  context.textAlign = "center";
  context.fillStyle = "#43d8a3";
  context.font = "bold 28px system-ui";
  context.fillText(
    currentLevel === "level1"
      ? "LEVEL 1 COMPLETE"
      : finalVictory
        ? "FINAL VICTORY"
        : "LEVEL 2 COMPLETE",
    WIDTH / 2,
    225,
  );

  context.fillStyle = "#dffaff";
  context.font = "16px system-ui";
  context.fillText(
    currentLevel === "level1"
      ? "Oxygen and pressure restored"
      : "All survival systems and repair objectives secured",
    WIDTH / 2,
    258,
  );
  context.font = "13px system-ui";
  context.fillText(
    currentLevel === "level1"
      ? "Press Enter to begin Level 2"
      : "Mission complete • The submarine is secure",
    WIDTH / 2,
    284,
  );
  context.textAlign = "left";
}

function drawLevelFailure() {
  const failed =
    currentLevel === "level1"
      ? levelOne.survivalFailed
      : levelTwo.survivalFailed;
  if (!failed) {
    return;
  }

  context.fillStyle = "rgba(18, 4, 8, 0.78)";
  context.fillRect(0, 0, WIDTH, HEIGHT);

  context.fillStyle = "#07151d";
  context.strokeStyle = "#ff6b67";
  context.lineWidth = 3;
  roundedRect(285, 170, 390, 150, 16);
  context.fill();
  context.stroke();

  context.textAlign = "center";
  context.fillStyle = "#ff6b67";
  context.font = "bold 28px system-ui";
  context.fillText("MISSION FAILED", WIDTH / 2, 225);
  context.fillStyle = "#dffaff";
  context.font = "16px system-ui";
  context.fillText(
    currentLevel === "level1"
      ? levelOne.failureReason
      : levelTwo.failureReason,
    WIDTH / 2,
    258,
  );
  context.font = "13px system-ui";
  context.fillText(
    `Press Enter to retry Level ${currentLevel === "level1" ? "1" : "2"}`,
    WIDTH / 2,
    284,
  );
  context.textAlign = "left";
}

function drawOxygenPanel() {
  drawPanel(72, 402, 250, 96, "OXYGEN SYSTEM");
  context.fillStyle = "#07151d";
  roundedRect(88, 442, 170, 18, 9);
  context.fill();

  context.fillStyle = oxygenSystem.level > 35 ? "#43d8a3" : "#ff6b67";
  roundedRect(88, 442, 170 * oxygenSystem.level / 100, 18, 9);
  context.fill();
  context.fillStyle = "#dffaff";
  context.font = "bold 17px monospace";
  context.fillText(`${Math.ceil(oxygenSystem.level)}%`, 272, 457);
  context.font = "bold 11px monospace";
  context.fillStyle =
    oxygenSystem.level > 35
      ? "#43d8a3"
      : oxygenSystem.level > 15
        ? "#f3be63"
        : "#ff6b67";
  context.fillText(
    oxygenSystem.level > 35 ? "NOMINAL" : oxygenSystem.level > 15 ? "LOW" : "CRITICAL",
    88,
    480,
  );
}

function drawPressurePanel() {
  drawPanel(638, 402, 250, 96, "PRESSURE CONTROL");
  const status = getPressureStatus();

  context.fillStyle = "#07151d";
  context.strokeStyle = status === "CRITICAL" ? "#ff6b67" : "#66d8ea";
  context.lineWidth = 2;
  context.beginPath();
  context.arc(700, 459, 25, 0, Math.PI * 2);
  context.fill();
  context.stroke();

  context.save();
  context.translate(700, 459);
  const needleAngle =
    -1.25 +
    ((pressureSystem.level - pressureSystem.minimum) /
      (pressureSystem.maximum - pressureSystem.minimum)) *
      2.5;
  context.rotate(needleAngle);
  context.fillStyle = status === "CRITICAL" ? "#ff6b67" : "#f3be63";
  context.fillRect(-2, -18, 4, 23);
  context.restore();

  context.fillStyle = "#dffaff";
  context.font = "bold 17px monospace";
  context.fillText(`${pressureSystem.level.toFixed(1)} ATM`, 744, 456);
  context.font = "12px monospace";
  context.fillStyle = status === "CRITICAL" ? "#ff6b67" : "#66d8ea";
  context.fillText(status, 744, 475);
}

function drawSeatAndControls() {
  context.fillStyle = "#07151d";
  context.strokeStyle = "#315d68";
  context.lineWidth = 3;
  roundedRect(357, 410, 246, 82, 12);
  context.fill();
  context.stroke();

  context.fillStyle = "#173c49";
  roundedRect(382, 427, 196, 22, 8);
  context.fill();

  context.fillStyle = "#f3be63";
  context.beginPath();
  context.arc(405, 457, 10, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = "#43d8a3";
  context.beginPath();
  context.arc(445, 457, 10, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = "#ef6f67";
  context.beginPath();
  context.arc(485, 457, 10, 0, Math.PI * 2);
  context.fill();

  context.fillStyle = "#70d9ec";
  context.font = "bold 12px system-ui";
  context.textAlign = "center";
  context.fillText("DEPTH  1,420 m", 544, 462);
  context.textAlign = "left";
}

function drawRepairStations() {
  activeRepairStations().forEach((station, index) => {
    context.fillStyle = "#142f3a";
    const locked =
      currentLevel === "level1"
        ? station.pressureRepair && !levelOne.oxygenComplete
        : false;
    const highlighted =
      currentLevel === "level1"
        ? (station.oxygenRepair && levelOne.tutorialStep === 0) ||
          (station.pressureRepair &&
            levelOne.oxygenComplete &&
            levelOne.tutorialStep === 1)
        : station.damaged;
    context.strokeStyle = locked
      ? "#6d7f86"
      : station.damaged
        ? "#f3be63"
        : "#43d8a3";
    context.lineWidth = 2;
    roundedRect(station.x, station.y, station.width, station.height, 5);
    context.fill();
    context.stroke();

    if (highlighted) {
      context.strokeStyle = "#77efff";
      context.lineWidth = 3;
      context.setLineDash([5, 4]);
      roundedRect(station.x - 8, station.y - 8, station.width + 16, station.height + 16, 8);
      context.stroke();
      context.setLineDash([]);
    }

    context.fillStyle = locked ? "#6d7f86" : "#43d8a3";
    context.font = "bold 10px monospace";
    context.textAlign = "center";
    context.fillText(locked ? "LOCK" : "R", station.x + station.width / 2, station.y + 24);
    context.fillText(String(index + 1), station.x + station.width / 2, station.y + 42);

    if (!locked && station.damaged && station.progress > 0) {
      context.fillStyle = "#07151d";
      context.fillRect(station.x - 10, station.y - 12, 42, 7);
      context.fillStyle = "#f3be63";
      context.fillRect(
        station.x - 10,
        station.y - 12,
        42 * (station.progress / 100),
        7,
      );
    }
  });
  context.textAlign = "left";
}

function drawTutorialFeedback() {
  if (oxygenSystem.messageTimer > 0) {
    context.fillStyle = "#43d8a3";
    context.font = "bold 14px system-ui";
    context.textAlign = "center";
    context.fillText("OXYGEN REPAIR COMPLETE", 480, 370);
  }

  if (pressureSystem.messageTimer > 0) {
    context.fillStyle = "#43d8a3";
    context.font = "bold 14px system-ui";
    context.textAlign = "center";
    context.fillText("PRESSURE REPAIR COMPLETE", 480, 370);
  }
  context.textAlign = "left";
}

function drawEnvironmentalHazards() {
  if (currentLevel !== "level2") {
    return;
  }

  environmentalHazards.forEach((hazard) => {
    const bounds = getHazardBounds(hazard);
    context.save();
    context.shadowColor = "#ff6b67";
    context.shadowBlur = 14;
    context.fillStyle =
      hazardFeedback.collisionCooldown > 0.75
        ? "rgba(255, 180, 180, 0.95)"
        : "rgba(255, 90, 90, 0.72)";
    context.translate(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);

    if (hazard.pattern === "vertical") {
      context.rotate(Math.PI / 4);
      context.fillRect(
        -bounds.width / 2,
        -bounds.height / 2,
        bounds.width,
        bounds.height,
      );
    } else if (hazard.pattern === "orbit") {
      context.beginPath();
      context.arc(0, 0, bounds.width / 2, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = "#ffd0aa";
      context.lineWidth = 2;
      context.stroke();
    } else {
      context.beginPath();
      context.moveTo(-bounds.width / 2, -bounds.height / 2);
      context.lineTo(bounds.width / 2, -bounds.height / 2);
      context.lineTo(0, bounds.height / 2);
      context.closePath();
      context.fill();
    }
    context.restore();
  });
}

function getNearbyStation() {
  return activeRepairStations().find((station) => {
    const expandedStation = {
      x: station.x + station.width / 2,
      y: station.y + station.height / 2,
      width: station.width + 36,
      height: station.height + 36,
      centered: true,
    };
    return rectanglesOverlap(player, expandedStation);
  });
}

function updateRepairFeedback(delta) {
  repairFeedback.pulseTimer = Math.max(
    0,
    repairFeedback.pulseTimer - delta,
  );
  repairFeedback.particles = repairFeedback.particles
    .map((particle) => ({
      ...particle,
      x: particle.x + particle.vx * delta,
      y: particle.y + particle.vy * delta,
      vy: particle.vy + 30 * delta,
      life: particle.life - delta,
    }))
    .filter((particle) => particle.life > 0)
    .slice(-80);
}

function drawRepairFeedback() {
  repairFeedback.particles.forEach((particle) => {
    context.save();
    context.globalAlpha = particle.life / particle.maxLife;
    context.fillStyle = "#77efff";
    context.beginPath();
    context.arc(particle.x, particle.y, 2.5, 0, Math.PI * 2);
    context.fill();
    context.restore();
  });

  if (activeRepair && repairFeedback.pulseTimer > 0) {
    context.save();
    context.globalAlpha = repairFeedback.pulseTimer / 0.18;
    context.strokeStyle = "#77efff";
    context.lineWidth = 3;
    context.shadowColor = "#77efff";
    context.shadowBlur = 14;
    roundedRect(
      activeRepair.x - 10,
      activeRepair.y - 10,
      activeRepair.width + 20,
      activeRepair.height + 20,
      9,
    );
    context.stroke();
    context.restore();
  }
}

function updateOxygen(delta) {
  oxygenSystem.cooldownRemaining = Math.max(
    0,
    oxygenSystem.cooldownRemaining - delta,
  );
  oxygenSystem.messageTimer = Math.max(0, oxygenSystem.messageTimer - delta);
  oxygenSystem.level = Math.max(0, oxygenSystem.level - oxygenSystem.drainPerSecond * delta);

  if (oxygenSystem.level <= 0) {
    if (currentLevel === "level1") {
      levelOne.survivalFailed = true;
      levelOne.failureReason = "Oxygen supply depleted";
    } else {
      levelTwo.survivalFailed = true;
      levelTwo.failureReason = "Oxygen supply depleted";
    }
    activeRepair = null;
  }
}

function updateRepair(delta) {
  const nearbyStation = getNearbyStation();

  if (hazardFeedback.repairLockout > 0) {
    activeRepair = null;
    return;
  }

  if (!keys.has("KeyE") || !nearbyStation || !nearbyStation.damaged) {
    activeRepair = null;
    return;
  }

  if (
    currentLevel === "level1" &&
    nearbyStation.pressureRepair &&
    !levelOne.oxygenComplete
  ) {
    gameStatus.textContent = "Repair oxygen first";
    activeRepair = null;
    return;
  }

  activeRepair = nearbyStation;
  const previousProgress = nearbyStation.progress;
  nearbyStation.progress = Math.min(
    100,
    nearbyStation.progress + (delta / nearbyStation.duration) * 100,
  );

  const milestone = Math.floor(nearbyStation.progress / 25);
  if (milestone > repairFeedback.lastMilestone) {
    repairFeedback.lastMilestone = milestone;
    repairFeedback.pulseTimer = 0.18;
    playTone(260 + milestone * 55, 0.12, 0.045);
  }

  if (nearbyStation.progress > previousProgress) {
    repairFeedback.particles.push({
      x: nearbyStation.x + nearbyStation.width / 2,
      y: nearbyStation.y + 10,
      vx: (Math.random() - 0.5) * 24,
      vy: -18 - Math.random() * 18,
      life: 0.5,
      maxLife: 0.5,
    });
  }

  if (nearbyStation.progress >= 100) {
    nearbyStation.damaged = false;
    activeRepair = null;
    repairFeedback.pulseTimer = 0.35;
    repairFeedback.lastMilestone = 0;
    playTone(520, 0.22, 0.09);
    playTone(780, 0.25, 0.06);

    if (nearbyStation.oxygenRepair) {
      oxygenSystem.level = 100;
      oxygenSystem.messageTimer = 2;
      score += currentLevel === "level2" ? 500 : 250;
      if (currentLevel === "level1") {
        levelOne.oxygenComplete = true;
        levelOne.tutorialStep = 1;
      } else {
        levelTwo.oxygenComplete = true;
      }
      gameStatus.textContent = "Oxygen system repaired";
    } else if (nearbyStation.pressureRepair) {
      pressureSystem.level = pressureSystem.stabilizeAmount;
      pressureSystem.messageTimer = 2;
      score += currentLevel === "level2" ? 500 : 250;
      if (currentLevel === "level1") {
        levelOne.pressureComplete = true;
        levelOne.tutorialStep = 2;
      } else {
        levelTwo.pressureComplete = true;
      }
      gameStatus.textContent = "Pressure system repaired";
    } else if (nearbyStation.hullRepair) {
      oxygenSystem.level = Math.min(100, oxygenSystem.level + 15);
      pressureSystem.level = pressureSystem.stabilizeAmount;
      levelTwo.hullComplete = true;
      score += 500;
      gameStatus.textContent = "Hull integrity repaired";
    }

    if (currentLevel === "level1" && levelOne.oxygenComplete && levelOne.pressureComplete) {
      levelOne.complete = true;
      levelUnlocked = true;
      activeRepair = null;
      score += 1000;
      gameStatus.textContent = "Level 1 complete • Life support restored";
    }

    if (
      currentLevel === "level2" &&
      levelTwo.oxygenComplete &&
      levelTwo.pressureComplete &&
      levelTwo.hullComplete
    ) {
      levelTwo.complete = true;
      finalVictory = true;
      activeRepair = null;
      score += 2500;
      gameStatus.textContent = "Final victory • All mission objectives completed";
    }
  }
}

function updateEnvironmentalHazards(delta) {
  if (currentLevel !== "level2") {
    return;
  }

  hazardFeedback.collisionCooldown = Math.max(
    0,
    hazardFeedback.collisionCooldown - delta,
  );
  hazardFeedback.slowdownRemaining = Math.max(
    0,
    hazardFeedback.slowdownRemaining - delta,
  );
  hazardFeedback.warningTimer = Math.max(0, hazardFeedback.warningTimer - delta);
  hazardFeedback.repairLockout = Math.max(
    0,
    hazardFeedback.repairLockout - delta,
  );

  const hazard = environmentalHazards.find((item) => {
    return hazardCollidesWithPlayer(item);
  });

  if (hazard && hazardFeedback.collisionCooldown <= 0) {
    oxygenSystem.level = Math.max(0, oxygenSystem.level - 12);
    pressureSystem.level = Math.max(
      pressureSystem.minimum,
      pressureSystem.level - 0.9,
    );
    hazardFeedback.collisionCooldown = 1.2;
    hazardFeedback.slowdownRemaining = 2.25;
    hazardFeedback.warningTimer = 2;
    hazardFeedback.repairLockout = 0.75;
    const nearbyStation = getNearbyStation();
    if (nearbyStation) {
      nearbyStation.progress = Math.max(0, nearbyStation.progress - 15);
    }
    activeRepair = null;
    repairFeedback.lastMilestone = 0;
    playTone(95, 0.42, 0.12, "sawtooth");
    gameStatus.textContent = `${hazard.label} collision • Oxygen -12%, pressure dropped, movement slowed`;
  }
}

function getPressureStatus() {
  const difference = Math.abs(
    pressureSystem.level - pressureSystem.target,
  );

  if (difference > 1.5) return "CRITICAL";
  if (difference > 0.6) return "UNSTABLE";
  return "NOMINAL";
}

function updatePressure(delta) {
  pressureSystem.cooldownRemaining = Math.max(
    0,
    pressureSystem.cooldownRemaining - delta,
  );
  pressureSystem.messageTimer = Math.max(
    0,
    pressureSystem.messageTimer - delta,
  );

  const pressureSpeed = currentLevel === "level2" ? 1.8 : 1;
  const fluctuation =
    Math.sin(elapsed * 0.72 * pressureSpeed) * 0.055 +
    Math.sin(elapsed * 1.83 * pressureSpeed) * 0.025;
  pressureSystem.level = Math.max(
    pressureSystem.minimum,
    Math.min(
      pressureSystem.maximum,
      pressureSystem.level + fluctuation * delta,
    ),
  );

  if (currentLevel === "level2" && !levelTwo.pressureComplete) {
    pressureSystem.level = Math.max(
      pressureSystem.minimum,
      pressureSystem.level - 0.018 * delta,
    );
  }

  if (currentLevel === "level1" || currentLevel === "level2") {
    if (getPressureStatus() === "CRITICAL") {
      levelTwo.criticalTimer += delta;
      if (levelTwo.criticalTimer >= 3) {
        if (currentLevel === "level1") {
          levelOne.survivalFailed = true;
          levelOne.failureReason = "Pressure remained critical";
        } else {
          levelTwo.survivalFailed = true;
          levelTwo.failureReason = "Pressure remained critical";
        }
        activeRepair = null;
      }
    } else {
      levelTwo.criticalTimer = 0;
    }
  }
}

function updateStatus() {
  const nearbyStation = getNearbyStation();

  if (currentLevel === "level1" && levelOne.survivalFailed) {
    gameStatus.textContent = `Mission failed • ${levelOne.failureReason}`;
    return;
  }

  if (currentLevel === "level2") {
    if (levelTwo.complete && finalVictory) {
      gameStatus.textContent =
        "Final victory • Level 2 complete • Mission objectives secured";
      return;
    }
    if (levelTwo.survivalFailed) {
      gameStatus.textContent =
        "Mission failed • Oxygen or pressure was neglected";
      return;
    }
    if (levelTwo.complete) {
      gameStatus.textContent = "Level 2 complete • Submarine secured";
      return;
    }
    if (activeRepair) {
      gameStatus.textContent = `Repairing ${activeRepair.type} • ${Math.floor(activeRepair.progress)}%`;
      return;
    }
    if (hazardFeedback.repairLockout > 0) {
      gameStatus.textContent =
        "Hazard disrupted repair • Reposition and hold E again";
      return;
    }
    if (hazardFeedback.warningTimer > 0) {
      gameStatus.textContent =
        `Hazard collision • Oxygen/pressure penalty active • ${hazardFeedback.slowdownRemaining.toFixed(1)}s slowdown`;
      return;
    }
    if (oxygenSystem.level <= 35 || getPressureStatus() !== "NOMINAL") {
      const oxygenStatus =
        oxygenSystem.level <= 15
          ? "Oxygen CRITICAL"
          : oxygenSystem.level <= 35
            ? "Oxygen LOW"
            : "Oxygen nominal";
      const pressureStatus = `Pressure ${getPressureStatus().toLowerCase()}`;
      gameStatus.textContent = `${oxygenStatus} • ${pressureStatus} • Repair either system independently`;
      return;
    }
    if (nearbyStation) {
      gameStatus.textContent = `${nearbyStation.type} damaged • Hold E to repair`;
      return;
    }
    gameStatus.textContent =
      `Level 2 • Oxygen ${Math.ceil(oxygenSystem.level)}% • Pressure ${pressureSystem.level.toFixed(1)} ATM`;
    return;
  }

  if (levelOne.tutorialStep === 0 && !activeRepair) {
    gameStatus.textContent =
      "Tutorial: move to the highlighted oxygen station, then hold E";
  } else if (
    levelOne.tutorialStep === 1 &&
    !activeRepair &&
    !levelOne.pressureComplete
  ) {
    gameStatus.textContent =
      "Tutorial: move right to the highlighted pressure station, then hold E";
  }

  if (levelOne.complete) {
    gameStatus.textContent = "Level 1 complete • Life support restored";
    return;
  }

  if (activeRepair) {
    gameStatus.textContent = `Repairing ${activeRepair.type} • ${Math.floor(activeRepair.progress)}%`;
    return;
  }

  if (oxygenSystem.messageTimer > 0) {
    gameStatus.textContent = levelOne.oxygenComplete
      ? "Step 2 • Move right to the pressure station"
      : "Oxygen supply restored";
    return;
  }

  if (pressureSystem.messageTimer > 0) {
    gameStatus.textContent = "Pressure stabilised";
    return;
  }

  if (nearbyStation) {
    if (nearbyStation.pressureRepair && !levelOne.oxygenComplete) {
      gameStatus.textContent = "Pressure station locked • Repair oxygen first";
      return;
    }

    if (nearbyStation.damaged) {
      gameStatus.textContent = `${nearbyStation.type} damaged • Hold E to repair`;
    } else {
      gameStatus.textContent = `${nearbyStation.type} restored`;
    }
    return;
  }

  const pressureStatus = getPressureStatus();
  if (oxygenSystem.level <= 0) {
    gameStatus.textContent = "Oxygen depleted";
  } else if (pressureStatus === "CRITICAL") {
    gameStatus.textContent = "Pressure critical • Find repair station";
  } else if (pressureStatus === "UNSTABLE") {
    gameStatus.textContent = "Pressure unstable";
  } else {
    gameStatus.textContent = "Dive in progress • Systems nominal";
  }
}

function updatePlayer(delta) {
  let horizontal = 0;
  let vertical = 0;

  if (keys.has("ArrowLeft") || keys.has("KeyA")) horizontal -= 1;
  if (keys.has("ArrowRight") || keys.has("KeyD")) horizontal += 1;
  if (keys.has("ArrowUp") || keys.has("KeyW")) vertical -= 1;
  if (keys.has("ArrowDown") || keys.has("KeyS")) vertical += 1;

  if (horizontal !== 0 && vertical !== 0) {
    horizontal *= Math.SQRT1_2;
    vertical *= Math.SQRT1_2;
  }

  const halfWidth = player.width / 2;
  const halfHeight = player.height / 2;
  const previousX = player.x;
  const previousY = player.y;

  const hazardSpeedMultiplier =
    currentLevel === "level2" && hazardFeedback.slowdownRemaining > 0 ? 0.55 : 1;
  const movementDelta = delta * hazardSpeedMultiplier;

  player.x = Math.max(
    playerBounds.left + halfWidth,
    Math.min(playerBounds.right - halfWidth, player.x + horizontal * player.speed * movementDelta),
  );
  if (collidesWith(player, activeObstacles()) || collidesWith(player, activeRepairStations())) {
    player.x = previousX;
  }

  player.y = Math.max(
    playerBounds.top + halfHeight,
    Math.min(playerBounds.bottom - halfHeight, player.y + vertical * player.speed * movementDelta),
  );
  if (collidesWith(player, activeObstacles()) || collidesWith(player, activeRepairStations())) {
    player.y = previousY;
  }

  updateStatus();
}

function drawPlayer() {
  context.save();
  context.translate(player.x, player.y);

  context.strokeStyle = "#07151d";
  context.fillStyle = "#e9a35c";
  context.lineWidth = 4;
  context.beginPath();
  context.arc(0, -16, 11, 0, Math.PI * 2);
  context.fill();
  context.stroke();

  context.fillStyle = "#4a9bb1";
  roundedRect(-13, -5, 26, 31, 8);
  context.fill();
  context.stroke();

  context.strokeStyle = "#e9a35c";
  context.beginPath();
  context.moveTo(-9, 24);
  context.lineTo(-13, 39);
  context.moveTo(9, 24);
  context.lineTo(13, 39);
  context.moveTo(-13, 3);
  context.lineTo(-22, 17);
  context.moveTo(13, 3);
  context.lineTo(22, 17);
  context.stroke();

  context.fillStyle = "#76dff2";
  context.beginPath();
  context.arc(0, -16, 6, 0, Math.PI * 2);
  context.fill();
  context.restore();
}

function drawScene() {
  context.clearRect(0, 0, WIDTH, HEIGHT);
  drawSubmarineInterior();
  drawEnvironmentalHazards();
  drawRepairStations();
  drawPlayer();
  drawTutorialFeedback();
  drawRepairFeedback();
  drawTutorialCard();
  drawLevelComplete();
  drawLevelFailure();
}

function updateHud() {
  const setHudText = (element, value) => {
    if (hudCache.get(element) !== value) {
      element.textContent = value;
      hudCache.set(element, value);
    }
  };

  setHudText(oxygenValue, `${Math.ceil(oxygenSystem.level)}%`);
  oxygenMeter.style.width = `${oxygenSystem.level}%`;
  oxygenMeter.style.background =
    oxygenSystem.level > 35
      ? "#43d8a3"
      : oxygenSystem.level > 15
        ? "#f3be63"
        : "#ff6b67";
  setHudText(pressureValue, `${pressureSystem.level.toFixed(1)} ATM`);
  setHudText(scoreValue, score.toLocaleString());
  setHudText(levelValue, currentLevel === "level1" ? "1" : "2");

  const minutes = Math.floor(Math.max(0, remainingTime) / 60);
  const seconds = Math.floor(Math.max(0, remainingTime) % 60);
  setHudText(
    timeValue,
    `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`,
  );
  timeValue.style.color = remainingTime <= 30 ? "#ff6b67" : "#dffaff";
}

function resetGameplayState() {
  if (animationFrameId !== null) {
    cancelAnimationFrame(animationFrameId);
  }
  animationFrameId = null;
  gameLoopQueued = false;
  running = false;
  elapsed = 0;
  lastTime = performance.now();
  currentLevel = "level1";
  levelUnlocked = false;
  levelTwoTransitionAwarded = false;
  finalVictory = false;
  score = 0;
  remainingTime = 300;
  activeRepair = null;
  keys.clear();

  player.x = 480;
  player.y = 454;

  oxygenSystem.level = 78;
  oxygenSystem.drainPerSecond = 1.2;
  oxygenSystem.cooldownRemaining = 0;
  oxygenSystem.messageTimer = 0;

  pressureSystem.level = 24.8;
  pressureSystem.minimum = 22;
  pressureSystem.maximum = 28;
  pressureSystem.cooldownRemaining = 0;
  pressureSystem.messageTimer = 0;

  levelOne.oxygenComplete = false;
  levelOne.pressureComplete = false;
  levelOne.complete = false;
  levelOne.tutorialStep = 0;
  levelOne.survivalFailed = false;
  levelOne.failureReason = "";

  levelTwo.oxygenComplete = false;
  levelTwo.pressureComplete = false;
  levelTwo.hullComplete = false;
  levelTwo.complete = false;
  levelTwo.survivalFailed = false;
  levelTwo.criticalTimer = 0;
  levelTwo.failureReason = "";

  hazardFeedback.collisionCooldown = 0;
  hazardFeedback.slowdownRemaining = 0;
  hazardFeedback.warningTimer = 0;
  hazardFeedback.repairLockout = 0;
  repairFeedback.particles.length = 0;
  repairFeedback.pulseTimer = 0;
  repairFeedback.lastMilestone = 0;
  hudCache.clear();

  [...repairStations, ...levelTwoRepairStations].forEach((station) => {
    station.damaged = true;
    station.progress = 0;
  });
}

function gameLoop(time) {
  if (!running) {
    gameLoopQueued = false;
    animationFrameId = null;
    return;
  }

  const delta = Math.min((time - lastTime) / 1000, 0.05);
  const realDelta = Math.max(0, (time - lastTime) / 1000);
  lastTime = time;
  elapsed += delta;
  hudUpdateAccumulator += delta;
  const missionFailed =
    currentLevel === "level1"
      ? levelOne.survivalFailed
      : levelTwo.survivalFailed;
  const missionActive =
    !missionFailed &&
    !(currentLevel === "level1"
      ? levelOne.complete
      : levelTwo.complete);
  if (missionActive) {
    remainingTime = Math.max(0, remainingTime - realDelta);
  }

  if (remainingTime <= 0 && missionActive) {
    if (currentLevel === "level1") {
      levelOne.survivalFailed = true;
      levelOne.failureReason = "Time expired";
    } else {
      levelTwo.survivalFailed = true;
      levelTwo.failureReason = "Time expired";
    }
    activeRepair = null;
  }

  const levelTwoTerminal =
    currentLevel === "level2" &&
    (levelTwo.complete || levelTwo.survivalFailed);

  const levelOneTerminal =
    currentLevel === "level1" &&
    (levelOne.complete || levelOne.survivalFailed);
  const missionTerminal = levelOneTerminal || levelTwoTerminal;

  if (!missionTerminal) {
    updateOxygen(delta);
  }
  if (!missionTerminal) {
    updatePressure(delta);
  }
  if (!missionTerminal) {
    updateEnvironmentalHazards(delta);
  }
  if (!missionTerminal) {
    updatePlayer(delta);
    updateRepair(delta);
    updateRepairFeedback(delta);
  } else {
    updateRepairFeedback(delta);
    updateStatus();
  }
  if (hudUpdateAccumulator >= 0.1) {
    hudUpdateAccumulator = 0;
    updateHud();
  }
  drawScene();
  gameLoopQueued = true;
  animationFrameId = requestAnimationFrame(gameLoop);
}

function startLevelTwo() {
  if (!levelUnlocked) {
    return;
  }

  currentLevel = "level2";
  elapsed = 0;
  lastTime = performance.now();
  remainingTime = 300;
  if (!levelTwoTransitionAwarded) {
    levelTwoTransitionAwarded = true;
    score += 1000;
  }
  player.x = 480;
  player.y = 454;
  hazardFeedback.collisionCooldown = 0;
  hazardFeedback.slowdownRemaining = 0;
  hazardFeedback.warningTimer = 0;
  hazardFeedback.repairLockout = 0;
  repairFeedback.particles.length = 0;
  repairFeedback.pulseTimer = 0;
  repairFeedback.lastMilestone = 0;
  hudUpdateAccumulator = 0;
  oxygenSystem.cooldownRemaining = 0;
  oxygenSystem.messageTimer = 0;
  pressureSystem.cooldownRemaining = 0;
  pressureSystem.messageTimer = 0;
  oxygenSystem.level = 92;
  oxygenSystem.drainPerSecond = 1.5;
  pressureSystem.level = 24.8;
  pressureSystem.minimum = 22;
  pressureSystem.maximum = 28;
  levelTwo.oxygenComplete = false;
  levelTwo.pressureComplete = false;
  levelTwo.hullComplete = false;
  levelTwo.complete = false;
  levelTwo.survivalFailed = false;
  levelTwo.criticalTimer = 0;
  levelTwo.failureReason = "";
  finalVictory = false;
  levelTwoRepairStations.forEach((station) => {
    station.damaged = true;
    station.progress = 0;
  });
  gameStatus.textContent =
    "Level 2 • Maintain oxygen and pressure independently";
}

function startGame() {
  if (running) {
    return;
  }

  running = true;
  lastTime = performance.now();
  startButton.hidden = true;
  restartButton.hidden = false;
  remainingTime = 300;
  score = 0;
  playTone(440, 0.18, 0.06);
  levelUnlocked = false;
  levelTwoTransitionAwarded = false;
  finalVictory = false;
  levelOne.tutorialStep = 0;
  levelTwo.survivalFailed = false;
  levelTwo.failureReason = "";
  gameStatus.textContent =
    "Tutorial: move to the glowing oxygen station and hold E";
  if (!gameLoopQueued) {
    gameLoopQueued = true;
    animationFrameId = requestAnimationFrame(gameLoop);
  }
}

function restartGame() {
  resetGameplayState();
  startButton.hidden = false;
  restartButton.hidden = true;
  gameStatus.textContent =
    "Game restarted — press Start Dive to begin";
  levelValue.textContent = "1";
  updateHud();
  drawScene();
}

startButton.addEventListener("click", startGame);
restartButton.addEventListener("click", restartGame);
audioButton.addEventListener("click", toggleAudio);
window.addEventListener("resize", resizeCanvasForDisplay);
window.addEventListener("keydown", (event) => {
  if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.code)) {
    event.preventDefault();
  }
  if (event.code === "KeyE" && !event.repeat) {
    const station = getNearbyStation();
    if (station && station.damaged) {
      activeRepair = station;
    }
  }
  if (
    event.code === "Enter" &&
    currentLevel === "level1" &&
    levelOne.complete &&
    levelUnlocked
  ) {
    startLevelTwo();
  }
  if (
    event.code === "Enter" &&
    currentLevel === "level1" &&
    levelOne.survivalFailed
  ) {
    restartGame();
    startGame();
  }
  if (
    event.code === "Enter" &&
    currentLevel === "level2" &&
    levelTwo.survivalFailed
  ) {
    startLevelTwo();
  }
  keys.add(event.code);
});
window.addEventListener("keyup", (event) => {
  keys.delete(event.code);
});
window.addEventListener("blur", () => keys.clear());

resizeCanvasForDisplay();
updateHud();
drawScene();
