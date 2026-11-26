const canvas = document.querySelector("#game");
const context = canvas.getContext("2d");
const overlay = document.querySelector("#game-overlay");
const overlayStamp = document.querySelector(".overlay-stamp");
const overlayTitle = document.querySelector(".overlay-content h2");
const overlayCopy = document.querySelector(".overlay-content p");
const startButton = document.querySelector("#start-button");
const bestScoreLabel = document.querySelector("#best-score");
const statusMessage = document.querySelector("#status-message");
const soundButton = document.querySelector("#sound-toggle");
const installButton = document.querySelector("#install-button");
const installDialog = document.querySelector("#install-dialog");
const installMessage = document.querySelector("#install-message");
const pauseButton = document.querySelector("#pause-button");

const WIDTH = 800;
const HEIGHT = 610;
const GAME_LENGTH = 360;
const player = { x: WIDTH / 2, y: 536, width: 106, height: 48, speed: 440 };
const heldDirections = new Set();
const particles = [];
const items = [];
const keys = new Set();

let state = "ready";
let score = 0;
let bestScore = 0;
let lives = 3;
let remaining = GAME_LENGTH;
let spawnIn = 0.5;
let elapsed = 0;
let lastFrame = 0;
let soundEnabled = false;
let audioContext;
let musicGain;
let musicTimer;
let nextMusicTime = 0;
let musicBeat = 0;
let musicTrackIndex = 0;
let beatsOnCurrentTrack = 0;
let musicPlaylist = [];
let musicPlaylistPosition = 0;
let deferredInstallPrompt;

const musicTracks = [
  {
    name: "Night Wash",
    beatLength: 60 / 62,
    waveform: "sine",
    chords: [
      [130.81, 164.81, 196, 246.94],
      [110, 130.81, 164.81, 196],
      [87.31, 130.81, 174.61, 220],
      [98, 146.83, 196, 220],
    ],
    melody: [2, 3, 1, 2],
    pulseEvery: 0,
  },
  {
    name: "Soft Spin",
    beatLength: 60 / 72,
    waveform: "triangle",
    chords: [
      [146.83, 174.61, 220, 293.66],
      [130.81, 164.81, 196, 261.63],
      [110, 146.83, 174.61, 220],
      [123.47, 146.83, 185, 246.94],
    ],
    melody: [0, 2, 3, 1],
    pulseEvery: 4,
  },
  {
    name: "Bubble Cycle",
    beatLength: 60 / 84,
    waveform: "triangle",
    chords: [
      [130.81, 155.56, 196, 233.08],
      [116.54, 138.59, 174.61, 207.65],
      [103.83, 130.81, 155.56, 196],
      [116.54, 146.83, 174.61, 220],
    ],
    melody: [3, 1, 2, 0],
    pulseEvery: 2,
  },
  {
    name: "Moonlight Rinse",
    beatLength: 60 / 56,
    waveform: "sine",
    chords: [
      [123.47, 146.83, 185, 220],
      [110, 130.81, 164.81, 196],
      [98, 123.47, 146.83, 185],
      [110, 138.59, 164.81, 207.65],
    ],
    melody: [2, -1, 3, 1],
    pulseEvery: 0,
  },
  {
    name: "Fresh Fold",
    beatLength: 60 / 92,
    waveform: "triangle",
    chords: [
      [146.83, 185, 220, 293.66],
      [130.81, 164.81, 196, 261.63],
      [164.81, 196, 246.94, 329.63],
      [110, 146.83, 185, 220],
    ],
    melody: [1, 3, 2, 0],
    pulseEvery: 2,
  },
];
const MUSIC_TRACK_DURATION = 45;

const isIOS =
  /iphone|ipad|ipod/i.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isStandalone =
  window.matchMedia("(display-mode: standalone)").matches ||
  navigator.standalone === true;

if (isIOS && !isStandalone) installButton.hidden = false;

try {
  bestScore = Number(localStorage.getItem("spin-cycle-best") || 0);
} catch {}
bestScoreLabel.textContent = String(bestScore).padStart(4, "0");
updateSoundButtonLabel();
soundButton.setAttribute("aria-pressed", "false");

function updateTouchAction() {
  const action =
    state === "playing"
      ? "Pause game"
      : state === "paused"
        ? "Resume game"
        : "Start game";
  pauseButton.textContent =
    state === "playing" ? "Ⅱ" : state === "over" ? "↻" : "▶";
  pauseButton.setAttribute("aria-label", action);
  pauseButton.title = action;
}

function updateSoundButtonLabel() {
  const label = soundEnabled
    ? `Turn music and sound effects off - playing ${musicTracks[musicTrackIndex].name}`
    : "Turn on soothing music and sound effects";
  soundButton.setAttribute("aria-label", label);
  soundButton.title = label;
}

function shuffleMusicPlaylist(previousTrackIndex) {
  musicPlaylist = musicTracks.map((_, index) => index);
  for (let index = musicPlaylist.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [musicPlaylist[index], musicPlaylist[swapIndex]] = [
      musicPlaylist[swapIndex],
      musicPlaylist[index],
    ];
  }
  if (musicPlaylist[0] === previousTrackIndex) {
    [musicPlaylist[0], musicPlaylist[1]] = [
      musicPlaylist[1],
      musicPlaylist[0],
    ];
  }
  musicPlaylistPosition = 0;
  musicTrackIndex = musicPlaylist[0];
  updateSoundButtonLabel();
}

updateTouchAction();

function fitCanvas() {
  const bounds = canvas.getBoundingClientRect();
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(bounds.width * pixelRatio);
  canvas.height = Math.round(bounds.height * pixelRatio);
  context.setTransform(
    canvas.width / WIDTH,
    0,
    0,
    canvas.height / HEIGHT,
    0,
    0,
  );
  draw();
}

function showOverlay(stamp, title, copy, buttonText) {
  overlayStamp.textContent = stamp;
  overlayTitle.innerHTML = title;
  overlayCopy.textContent = copy;
  startButton.firstChild.textContent = `${buttonText} `;
  overlay.classList.remove("is-hidden");
}

function hideOverlay() {
  overlay.classList.add("is-hidden");
}

function startShift() {
  if (state === "paused") {
    state = "playing";
  } else {
    score = 0;
    lives = 3;
    remaining = GAME_LENGTH;
    elapsed = 0;
    spawnIn = 0.4;
    items.length = 0;
    particles.length = 0;
    player.x = WIDTH / 2;
    shuffleMusicPlaylist(musicTrackIndex);
    musicBeat = 0;
    beatsOnCurrentTrack = 0;
    state = "playing";
  }
  if (soundEnabled) startInstrumental();
  updateTouchAction();
  statusMessage.textContent = "KEEP IT SPINNING";
  hideOverlay();
}

function pauseShift() {
  if (state !== "playing") return;
  state = "paused";
  stopInstrumental();
  updateTouchAction();
  showOverlay(
    "SHIFT PAUSED",
    "TAKE A<br>BREATHER.",
    "The socks can wait a second.",
    "RESUME SHIFT",
  );
  statusMessage.textContent = "SHIFT ON HOLD";
}

function endShift(message) {
  state = "over";
  stopInstrumental();
  updateTouchAction();
  statusMessage.textContent = message;
  showOverlay(
    "SHIFT COMPLETE",
    "NICE<br>WORK.",
    `You sorted ${score} points of laundry.`,
    "TRY AGAIN",
  );
}

function createItem() {
  const isLint = Math.random() < 0.25;
  items.push({
    x: 42 + Math.random() * (WIDTH - 84),
    y: -35,
    size: isLint ? 23 + Math.random() * 8 : 35 + Math.random() * 7,
    speed:
      (isLint ? 165 : 125) +
      Math.random() * 65 +
      (GAME_LENGTH - remaining) * 2.2,
    rotation: Math.random() * Math.PI,
    spin: (Math.random() - 0.5) * 2.4,
    kind: isLint ? "lint" : "sock",
    color: ["#e66c51", "#eab64d", "#638eaa", "#b87387"][
      Math.floor(Math.random() * 4)
    ],
  });
}

function burst(x, y, color, count = 10) {
  for (let index = 0; index < count; index += 1) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 55 + Math.random() * 155;
    particles.push({
      x,
      y,
      color,
      life: 0.35 + Math.random() * 0.4,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 35,
      size: 2 + Math.random() * 4,
    });
  }
}

function getAudioContext() {
  if (!audioContext) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return null;
    audioContext = new AudioContextClass();
    musicGain = audioContext.createGain();
    musicGain.gain.value = 0;
    musicGain.connect(audioContext.destination);
  }
  if (audioContext.state === "suspended") audioContext.resume();
  return audioContext;
}

function playTone(frequency, duration = 0.1, type = "sine") {
  if (!soundEnabled || !getAudioContext()) return;
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  oscillator.type = type;
  oscillator.frequency.value = frequency;
  gain.gain.setValueAtTime(0.055, audioContext.currentTime);
  gain.gain.exponentialRampToValueAtTime(
    0.001,
    audioContext.currentTime + duration,
  );
  oscillator.connect(gain);
  gain.connect(audioContext.destination);
  oscillator.start();
  oscillator.stop(audioContext.currentTime + duration);
}

function scheduleMusicTone(
  frequency,
  startTime,
  duration,
  volume,
  waveform = "sine",
) {
  const oscillator = audioContext.createOscillator();
  const envelope = audioContext.createGain();
  const attack = Math.min(0.5, duration * 0.3);
  oscillator.type = waveform;
  oscillator.frequency.value = frequency;
  envelope.gain.setValueAtTime(0.0001, startTime);
  envelope.gain.exponentialRampToValueAtTime(volume, startTime + attack);
  envelope.gain.setValueAtTime(volume, startTime + duration * 0.72);
  envelope.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
  oscillator.connect(envelope);
  envelope.connect(musicGain);
  oscillator.start(startTime);
  oscillator.stop(startTime + duration + 0.03);
}

function scheduleInstrumental() {
  if (!soundEnabled || !audioContext) return;
  const scheduleUntil = audioContext.currentTime + 0.2;
  while (nextMusicTime < scheduleUntil) {
    let track = musicTracks[musicTrackIndex];
    const beatsPerTrack = Math.ceil(MUSIC_TRACK_DURATION / track.beatLength);
    if (beatsOnCurrentTrack >= beatsPerTrack) {
      musicPlaylistPosition += 1;
      if (musicPlaylistPosition === musicPlaylist.length)
        shuffleMusicPlaylist(musicTrackIndex);
      else {
        musicTrackIndex = musicPlaylist[musicPlaylistPosition];
      }
      musicBeat = 0;
      beatsOnCurrentTrack = 0;
      track = musicTracks[musicTrackIndex];
      updateSoundButtonLabel();
    }

    const beatInProgression = musicBeat % 16;
    const chordIndex = Math.floor(beatInProgression / 4);
    const chord = track.chords[chordIndex];
    const beatsUntilTrackChange =
      Math.ceil(MUSIC_TRACK_DURATION / track.beatLength) - beatsOnCurrentTrack;
    const timeUntilTrackChange = beatsUntilTrackChange * track.beatLength;
    if (beatInProgression % 4 === 0) {
      chord.forEach((frequency, index) => {
        scheduleMusicTone(
          frequency,
          nextMusicTime,
          Math.min(track.beatLength * 4, timeUntilTrackChange),
          index === 0 ? 0.009 : 0.006,
          track.waveform,
        );
      });
    }
    const melodyNote = track.melody[beatInProgression % track.melody.length];
    if (melodyNote >= 0) {
      scheduleMusicTone(
        chord[melodyNote] * 2,
        nextMusicTime,
        Math.min(track.beatLength * 0.88, timeUntilTrackChange),
        0.008,
        track.waveform,
      );
    }
    if (track.pulseEvery && beatsOnCurrentTrack % track.pulseEvery === 0) {
      scheduleMusicTone(
        chord[0] / 2,
        nextMusicTime,
        Math.min(track.beatLength * 0.5, timeUntilTrackChange),
        0.008,
        "sine",
      );
    }
    musicBeat += 1;
    beatsOnCurrentTrack += 1;
    nextMusicTime += track.beatLength;
  }
}

function startInstrumental() {
  if (!soundEnabled || !getAudioContext()) return;
  const now = audioContext.currentTime;
  musicGain.gain.cancelScheduledValues(now);
  musicGain.gain.setValueAtTime(musicGain.gain.value, now);
  musicGain.gain.linearRampToValueAtTime(0.45, now + 1.5);
  nextMusicTime = now + 0.05;
  if (!musicTimer) musicTimer = window.setInterval(scheduleInstrumental, 120);
}

function stopInstrumental() {
  if (musicTimer) {
    window.clearInterval(musicTimer);
    musicTimer = undefined;
  }
  if (!audioContext || !musicGain) return;
  const now = audioContext.currentTime;
  musicGain.gain.cancelScheduledValues(now);
  musicGain.gain.setValueAtTime(musicGain.gain.value, now);
  musicGain.gain.linearRampToValueAtTime(0.0001, now + 0.7);
}

function update(delta) {
  elapsed += delta;
  if (state === "playing") {
    remaining = Math.max(0, remaining - delta);
    const direction =
      Number(keys.has("ArrowRight") || keys.has("d")) -
      Number(keys.has("ArrowLeft") || keys.has("a"));
    const touchDirection =
      Number(heldDirections.has("right")) - Number(heldDirections.has("left"));
    player.x += (direction + touchDirection) * player.speed * delta;
    player.x = Math.max(
      player.width / 2 + 5,
      Math.min(WIDTH - player.width / 2 - 5, player.x),
    );

    spawnIn -= delta;
    if (spawnIn <= 0) {
      createItem();
      spawnIn =
        Math.max(0.28, 0.82 - (GAME_LENGTH - remaining) * 0.008) *
        (0.72 + Math.random() * 0.5);
    }

    for (let index = items.length - 1; index >= 0; index -= 1) {
      const item = items[index];
      item.y += item.speed * delta;
      item.rotation += item.spin * delta;
      const caught =
        item.y + item.size * 0.35 >= player.y &&
        item.y - item.size * 0.35 <= player.y + player.height &&
        Math.abs(item.x - player.x) < player.width * 0.48;
      if (caught) {
        items.splice(index, 1);
        if (item.kind === "lint") {
          lives -= 1;
          burst(item.x, item.y, "#6e7465", 14);
          playTone(125, 0.22, "triangle");
          statusMessage.textContent = "LINT IN THE LOAD!";
          if (lives <= 0) endShift("OUT OF CLEAN LOADS");
        } else {
          score += 10;
          burst(item.x, item.y, item.color);
          playTone(480 + Math.min(score, 300), 0.09, "sine");
          statusMessage.textContent = "NICE CATCH! +10";
          if (score > bestScore) {
            bestScore = score;
            bestScoreLabel.textContent = String(bestScore).padStart(4, "0");
            try {
              localStorage.setItem("spin-cycle-best", String(bestScore));
            } catch {}
          }
        }
      } else if (item.y - item.size > HEIGHT + 5) {
        items.splice(index, 1);
      }
    }
    if (remaining <= 0 && state === "playing")
      endShift("SUNRISE SHIFT COMPLETE");
  }

  for (let index = particles.length - 1; index >= 0; index -= 1) {
    const particle = particles[index];
    particle.life -= delta;
    particle.x += particle.vx * delta;
    particle.y += particle.vy * delta;
    particle.vy += 230 * delta;
    if (particle.life <= 0) particles.splice(index, 1);
  }
}

function drawBackground() {
  context.fillStyle = "#dce4cb";
  context.fillRect(0, 0, WIDTH, HEIGHT);
  context.fillStyle = "#d3ddc0";
  context.fillRect(0, 0, WIDTH, 66);
  context.strokeStyle = "#c2cfb1";
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(0, 66);
  context.lineTo(WIDTH, 66);
  context.stroke();

  for (let index = 0; index < 8; index += 1) {
    const x = 56 + index * 100;
    context.fillStyle = index % 2 ? "#cbd7b8" : "#d0dbc0";
    context.fillRect(x, 0, 2, 67);
  }
  context.fillStyle = "#526e59";
  context.fillRect(28, 22, 126, 28);
  context.fillStyle = "#eff0d9";
  context.font = "500 12px 'DM Mono', monospace";
  context.fillText("WASH & FOLD", 40, 40);
  context.fillStyle = "#df684e";
  context.beginPath();
  context.arc(724, 35, 18, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = "#fbefd0";
  context.font = "500 9px 'DM Mono', monospace";
  context.fillText("OPEN", 710, 38);

  context.fillStyle = "#e7ebd8";
  context.fillRect(0, HEIGHT - 23, WIDTH, 23);
  context.fillStyle = "#c8d3b7";
  context.fillRect(0, HEIGHT - 24, WIDTH, 2);
  context.fillStyle = "#c5d0b4";
  context.fillRect(0, 330, WIDTH, 2);
  for (let x = 28; x < WIDTH; x += 49) {
    context.fillStyle = "#c5d0b4";
    context.fillRect(x, 334, 2, 13);
  }
}

function drawSock(item) {
  context.save();
  context.translate(item.x, item.y);
  context.rotate(item.rotation);
  context.fillStyle = item.color;
  context.beginPath();
  context.moveTo(-item.size * 0.32, -item.size * 0.48);
  context.lineTo(item.size * 0.27, -item.size * 0.48);
  context.lineTo(item.size * 0.27, item.size * 0.12);
  context.lineTo(item.size * 0.55, item.size * 0.3);
  context.lineTo(item.size * 0.5, item.size * 0.52);
  context.lineTo(item.size * 0.02, item.size * 0.52);
  context.lineTo(-item.size * 0.12, item.size * 0.35);
  context.lineTo(-item.size * 0.12, -item.size * 0.06);
  context.lineTo(-item.size * 0.32, -item.size * 0.06);
  context.closePath();
  context.fill();
  context.fillStyle = "#fff3d4";
  context.fillRect(
    -item.size * 0.31,
    -item.size * 0.48,
    item.size * 0.58,
    item.size * 0.12,
  );
  context.fillStyle = "#ffffff55";
  context.fillRect(
    -item.size * 0.04,
    -item.size * 0.25,
    item.size * 0.07,
    item.size * 0.26,
  );
  context.restore();
}

function drawLint(item) {
  context.save();
  context.translate(item.x, item.y);
  context.rotate(item.rotation);
  context.fillStyle = "#777d70";
  context.beginPath();
  for (let index = 0; index < 9; index += 1) {
    const angle = (index / 9) * Math.PI * 2;
    const radius = item.size * (index % 2 ? 0.38 : 0.55);
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (index === 0) context.moveTo(x, y);
    else context.lineTo(x, y);
  }
  context.closePath();
  context.fill();
  context.restore();
}

function drawBasket() {
  const left = player.x - player.width / 2;
  context.fillStyle = "#314d3d";
  context.fillRect(
    left + 7,
    player.y + 6,
    player.width - 14,
    player.height - 2,
  );
  context.fillStyle = "#a9c46f";
  context.fillRect(left, player.y, player.width, 12);
  context.fillStyle = "#8eaa5e";
  context.fillRect(
    left + 5,
    player.y + 13,
    player.width - 10,
    player.height - 9,
  );
  context.strokeStyle = "#c6d88c";
  context.lineWidth = 3;
  for (let x = left + 14; x < left + player.width - 8; x += 15) {
    context.beginPath();
    context.moveTo(x, player.y + 15);
    context.lineTo(x, player.y + player.height - 1);
    context.stroke();
  }
  context.fillStyle = "#f4edda";
  context.font = "500 9px 'DM Mono', monospace";
  context.fillText("CLEAN", player.x - 15, player.y + 31);
}

function drawHud() {
  context.fillStyle = "#304a39";
  context.fillRect(0, 66, WIDTH, 43);
  context.fillStyle = "#edf0dc";
  context.font = "500 11px 'DM Mono', monospace";
  context.fillText("LOAD SCORE", 24, 84);
  context.font = "500 21px 'DM Mono', monospace";
  context.fillStyle = "#d4e782";
  context.fillText(String(score).padStart(4, "0"), 24, 103);

  const remainingSeconds = Math.ceil(remaining);
  const timeMinutes = Math.floor(remainingSeconds / 60);
  const timeSeconds = (remainingSeconds % 60).toString().padStart(2, "0");
  context.textAlign = "center";
  context.fillStyle =
    remaining <= 10 && state === "playing" ? "#f0896d" : "#edf0dc";
  context.font = "500 22px 'DM Mono', monospace";
  context.fillText(`${timeMinutes}:${timeSeconds}`, WIDTH / 2, 96);
  context.textAlign = "left";

  context.fillStyle = "#edf0dc";
  context.font = "500 10px 'DM Mono', monospace";
  context.fillText("FRESH LOADS", WIDTH - 135, 84);
  for (let index = 0; index < 3; index += 1) {
    context.fillStyle = index < lives ? "#e16e54" : "#64715b";
    context.beginPath();
    context.arc(WIDTH - 120 + index * 27, 98, 7, 0, Math.PI * 2);
    context.fill();
  }
}

function draw() {
  context.clearRect(0, 0, WIDTH, HEIGHT);
  drawBackground();
  drawHud();
  for (const item of items)
    item.kind === "sock" ? drawSock(item) : drawLint(item);
  drawBasket();
  for (const particle of particles) {
    context.globalAlpha = Math.max(0, Math.min(1, particle.life * 2));
    context.fillStyle = particle.color;
    context.fillRect(particle.x, particle.y, particle.size, particle.size);
  }
  context.globalAlpha = 1;
}

function frame(timestamp) {
  const delta = Math.min((timestamp - (lastFrame || timestamp)) / 1000, 0.04);
  lastFrame = timestamp;
  update(delta);
  draw();
  requestAnimationFrame(frame);
}

startButton.addEventListener("click", startShift);
pauseButton.addEventListener("click", () => {
  if (state === "playing") pauseShift();
  else startShift();
});
soundButton.addEventListener("click", () => {
  soundEnabled = !soundEnabled;
  soundButton.setAttribute("aria-pressed", String(soundEnabled));
  updateSoundButtonLabel();
  if (soundEnabled && state === "playing") startInstrumental();
  else if (!soundEnabled) stopInstrumental();
});

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  deferredInstallPrompt = event;
  if (!isStandalone) installButton.hidden = false;
});

installButton.addEventListener("click", async () => {
  if (!deferredInstallPrompt) {
    installMessage.textContent = isIOS
      ? "Tap Share in Safari, then choose Add to Home Screen."
      : "Use your browser menu to choose Install app or Add to Home screen.";
    installDialog.showModal();
    return;
  }

  await deferredInstallPrompt.prompt();
  const { outcome } = await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = undefined;
  if (outcome === "accepted") installButton.hidden = true;
});

window.addEventListener("appinstalled", () => {
  deferredInstallPrompt = undefined;
  installButton.hidden = true;
});

window.addEventListener("keydown", (event) => {
  if (["ArrowLeft", "ArrowRight", " "].includes(event.key))
    event.preventDefault();
  if (
    event.key === "ArrowLeft" ||
    event.key === "ArrowRight" ||
    event.key.toLowerCase() === "a" ||
    event.key.toLowerCase() === "d"
  )
    keys.add(event.key.length === 1 ? event.key.toLowerCase() : event.key);
  if ((event.code === "Space" || event.key === " ") && !event.repeat) {
    if (state === "playing") pauseShift();
    else startShift();
  }
  if (event.key === "Escape") pauseShift();
});

window.addEventListener("keyup", (event) => {
  keys.delete(event.key.length === 1 ? event.key.toLowerCase() : event.key);
});
window.addEventListener("blur", () => {
  keys.clear();
  heldDirections.clear();
  pauseShift();
});

document.querySelectorAll(".move-button").forEach((button) => {
  const direction = button.dataset.move;
  button.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    heldDirections.add(direction);
    button.classList.add("is-active");
    button.setPointerCapture(event.pointerId);
  });
  const release = () => {
    heldDirections.delete(direction);
    button.classList.remove("is-active");
  };
  button.addEventListener("pointerup", release);
  button.addEventListener("pointercancel", release);
  button.addEventListener("lostpointercapture", release);
});

window.addEventListener("resize", fitCanvas);
fitCanvas();
requestAnimationFrame(frame);

if ("serviceWorker" in navigator && location.protocol !== "file:") {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./service-worker.js").catch(() => {});
  });
}
