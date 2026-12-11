import {Runner} from '../vendor/chromium/dino_game/offline.js';
import {assert, instruction} from './chromium-bridge.js';

const scoreKey = 'chrome-dino-high-score';

async function start() {
  const heading = document.getElementById('instructions');
  assert(heading);
  heading.textContent = instruction;

  const sprite = document.querySelector<HTMLImageElement>(
    window.devicePixelRatio > 1 ? '#offline-resources-2x' : '#offline-resources-1x',
  );
  assert(sprite);
  await sprite.decode();

  // 原版通过 Chrome 的控制器读取和保存最高分，这里接到网页本地存储。
  window.errorPageController = {
    trackEasterEgg() {},
    updateEasterEggHighScore(score: number) {
      try {
        localStorage.setItem(scoreKey, String(score));
      } catch {
        // 文件页可能禁用存储。原版游戏仍会保留当前页的最高分。
      }
    },
    resetEasterEggHighScore() {
      try {
        localStorage.removeItem(scoreKey);
      } catch {
        // 文件页可能禁用存储。
      }
    },
  };

  let savedScore = 0;
  try {
    const score = Number(localStorage.getItem(scoreKey));
    if (Number.isSafeInteger(score) && score >= 0) savedScore = score;
  } catch {
    // 文件页可能禁用存储。
  }
  Runner.initializeInstance('.interstitial-wrapper');
  window.initializeEasterEggHighScore(savedScore);
}

void start();
