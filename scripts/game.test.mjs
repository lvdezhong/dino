import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {JSDOM} from 'jsdom';
import {PNG} from 'pngjs';

const html = await readFile(new URL('../dist/index.html', import.meta.url), 'utf8');
const buckHtml = await readFile(new URL('../dist/buck.html', import.meta.url), 'utf8');

test('交付文件仅引用内嵌资源，素材与 Chromium 原版一致', () => {
  const {window} = new JSDOM(html);
  try {
    const {document} = window;
    const assets = [
      ['offline-resources-1x', '04d05978fdb111358073ab0524e5c1fafc0826615c206987618416b8bd8a4747'],
      ['offline-resources-2x', 'e4222715b556e7d99622c83e620d2f8e090047e56adb07923047f95828d561f2'],
      ['offline-sound-press', 'c29ea1bb6353a9bd16753d3f46957f0c80fb08769cc945d83b20d3c48470236e'],
      ['offline-sound-hit', '4a618da307a0e5807de7782693113328bf0bd2bcdedc1029a7ed5c545354f4a1'],
      ['offline-sound-reached', 'cfd198edb6d6adb02456074d7617eec1c745cd00b5b912840cda2b8fbd1aa4fc'],
    ];
    const audio = document.querySelector('#audio-resources').content;
    assert.equal(document.querySelectorAll('[src], [href], [srcset]').length, 2);
    assert.equal(audio.querySelectorAll('[src], [href], [srcset]').length, 3);
    assert.equal(document.querySelector('#buck-hiss'), null);
    assert.doesNotMatch(document.querySelector('style').textContent, /url\(|@import/i);
    assert.match(html, /Redistributions in binary form/);

    for (const [id, expected] of assets) {
      const source = (document.getElementById(id) ?? audio.getElementById(id)).getAttribute('src');
      assert.match(source, /^data:(image\/png|audio\/mpeg);base64,/);
      const bytes = Buffer.from(source.split(',')[1], 'base64');
      assert.equal(createHash('sha256').update(bytes).digest('hex'), expected);
    }
  } finally {
    window.close();
  }
});

async function openGame(t, {touch = false, scale = 1, canSave = true, buck = false, dark = false} = {}) {
  const draws = [];
  const decodedAudio = [];
  const playedAudio = [];
  const frames = new Map();
  let time = 1;
  let frameId = 0;

  const {window} = new JSDOM(buck ? buckHtml : html, {
    url: canSave ? 'https://dino.test/' : 'file:///dino/index.html',
    runScripts: 'outside-only',
  });
  t.after(() => window.close());
  const {document} = window;

  // 模拟 DOM、帧时钟、绘图和音频入口，由成品脚本推进游戏状态。
  window.matchMedia = (query) => ({
    matches: dark && query === '(prefers-color-scheme: dark)',
    addListener() {},
  });
  if (!canSave) {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new window.DOMException('文件页禁用存储', 'SecurityError');
      },
    });
  }
  window.PointerEvent = window.MouseEvent;
  window.devicePixelRatio = scale;
  let seed = 42;
  window.Math.random = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
  Object.defineProperty(window.navigator, 'maxTouchPoints', {value: touch ? 1 : 0});
  Object.defineProperty(window.HTMLImageElement.prototype, 'complete', {get: () => true});
  Object.defineProperty(window.HTMLImageElement.prototype, 'naturalHeight', {
    get: () => (scale === 1 ? 100 : 194) + (buck ? 47 * scale : 0),
  });
  Object.defineProperty(window.HTMLElement.prototype, 'offsetWidth', {get: () => touch ? 390 : 600});
  window.HTMLImageElement.prototype.decode = async () => {};
  window.performance.now = () => time;
  window.requestAnimationFrame = (frame) => {
    frames.set(++frameId, frame);
    return frameId;
  };
  window.cancelAnimationFrame = (id) => frames.delete(id);
  window.HTMLCanvasElement.prototype.getContext = () => ({
    drawImage: (...args) => draws.push(args),
    clearRect() {},
    fill() {},
    rect() {},
    restore() {},
    save() {},
    scale() {},
    translate() {},
  });
  window.AudioContext = class {
    decodeAudioData(bytes, onDecode) {
      const kind = Buffer.from(bytes).subarray(0, 3).toString();
      decodedAudio.push(kind);
      onDecode({kind});
    }
    createBufferSource() {
      return {connect() {}, start() { playedAudio.push(this.buffer.kind); }};
    }
  };

  window.eval(document.querySelector('script').textContent);
  await new Promise((resolve) => setImmediate(resolve));

  const runner = document.querySelector('.runner-container');
  assert.ok(runner);
  const canvas = runner.querySelector('canvas');
  const key = (type, keyCode) => document.dispatchEvent(new window.KeyboardEvent(type, {keyCode}));
  const step = (count) => {
    for (let i = 0; i < count; i++) {
      time += 1000 / 60;
      for (const [id, frame] of [...frames]) {
        if (frames.delete(id)) frame(time);
      }
    }
  };
  const lastDino = () => draws.findLast((draw) =>
    draw[0].id === 'offline-resources-' + scale + 'x' &&
    draw[3] >= 44 * scale && draw[3] <= 59 * scale && draw[4] === 47 * scale);
  const finishIntro = () => runner.dispatchEvent(new window.Event('webkitAnimationEnd'));

  return {window, document, runner, canvas, key, step, lastDino, finishIntro, draws, decodedAudio, playedAudio};
}

for (const [scale, x] of [[1, 848], [2, 1678]]) {
  test(scale + '× 巴克图集、开场扑鸟、游戏结束与重开', async (t) => {
    const game = await openGame(t, {buck: true, dark: true, scale});
    const spriteId = 'offline-resources-' + scale + 'x';
    const spriteUrl = game.document.getElementById(spriteId).src;
    const atlas = PNG.sync.read(Buffer.from(spriteUrl.split(',')[1], 'base64'));
    const original = PNG.sync.read(await readFile(
      new URL('../vendor/chromium/assets/' + (scale * 100) + '-offline-sprite.png', import.meta.url),
    ));
    const pixel = (png, x, y) => png.data.subarray((y * png.width + x) * 4, (y * png.width + x) * 4 + 4);
    const expectedHeight = 47 * scale;
    assert.equal(atlas.width, original.width);
    assert.equal(atlas.height, original.height + expectedHeight);

    let changes = 0;
    for (let row = 0; row < original.height; row++) {
      for (let col = 0; col < original.width; col++) {
        const after = pixel(atlas, col, row);
        if (row >= 2 && row < 2 + expectedHeight && col >= x && col < x + 382 * scale) {
          if (!after.equals(pixel(original, col, row))) changes++;
          if (after[3]) {
            const night = pixel(atlas, col, original.height + row - 2);
            assert.deepEqual([...night], [255 - after[0], 255 - after[1], 255 - after[2], after[3]]);
          }
        } else {
          assert.ok(after.equals(pixel(original, col, row)));
        }
      }
    }
    assert.ok(changes > 0);

    assert.equal(game.lastDino()[2], original.height);
    assert.equal(game.lastDino()[5], -44);
    const groundY = game.lastDino()[6];

    const lastBird = () => game.draws.findLast((draw) => draw[7] === 46 && draw[8] === 40);
    game.key('keydown', 32);
    assert.ok(game.document.body.classList.contains('arcade-mode'));
    const [ , initialWingFrame, , , , birdX] = lastBird();
    assert.equal(birdX, 534);
    game.step(12);
    assert.notEqual(lastBird()[1], initialWingFrame);
    assert.ok(lastBird()[5] <= birdX);
    assert.equal(lastBird()[6], 16);
    game.step(18);
    const firstX = game.lastDino()[5];
    assert.ok(firstX > -44 && firstX < 0);
    game.key('keydown', 32);
    game.key('keydown', 40);
    game.step(100);
    assert.ok(game.lastDino()[5] > firstX && game.lastDino()[5] < 50);
    assert.equal(game.lastDino()[6], groundY);
    assert.equal(game.lastDino()[7], 44);
    game.key('keyup', 40);
    game.key('keyup', 32);
    game.step(3);
    assert.equal(game.lastDino()[5], 50);
    assert.equal(game.lastDino()[6], groundY);
    assert.equal(game.lastDino()[1], 264 * scale);
    game.key('keydown', 32);
    game.step(30);
    assert.equal(game.lastDino()[1], 308 * scale);
    assert.equal(game.lastDino()[5], 50);
    assert.equal(game.lastDino()[6], groundY);
    game.key('keyup', 32);
    game.step(36);
    assert.equal(game.lastDino()[1], 352 * scale);
    assert.equal(game.lastDino()[5], 50);
    assert.ok(lastBird()[5] < birdX);
    assert.deepEqual(game.playedAudio, []);
    game.step(28);
    const firstStalkFrame = game.lastDino()[1];
    assert.equal(firstStalkFrame, 396 * scale);
    assert.equal(game.lastDino()[6], groundY);
    game.step(6);
    assert.equal(game.lastDino()[1], 440 * scale);
    assert.deepEqual(game.playedAudio, ['RIF']);
    game.step(90);
    assert.equal(game.lastDino()[1], 484 * scale);
    assert.ok(game.lastDino()[6] < groundY);
    assert.ok(lastBird()[6] + 40 < game.lastDino()[6]);
    assert.equal(game.runner.querySelector('.buck-hiss'), null);
    game.step(57);
    assert.equal(lastBird()[5], -46);
    assert.equal(game.lastDino()[5], 84);
    assert.equal(game.lastDino()[6], groundY);
    assert.ok([x + 88 * scale, x + 132 * scale].includes(game.lastDino()[1]));

    game.key('keydown', 32);
    game.step(5);
    assert.equal(game.lastDino()[1], x + 176 * scale);
    assert.ok(game.lastDino()[6] < groundY);
    game.key('keyup', 32);
    game.step(35);
    game.step(20);
    assert.ok([x + 88 * scale, x + 132 * scale].includes(game.lastDino()[1]));
    game.key('keydown', 40);
    game.step(1);
    assert.equal(game.lastDino()[7], 59);
    game.key('keyup', 40);
    game.step(420);
    const pose = game.runner.querySelector('.buck-hiss');
    assert.ok(pose);
    assert.equal(pose.style.left, '80px');
    const encodedPose = pose.style.backgroundImage.match(/data:image\/png;base64,([^")]+)/);
    assert.ok(encodedPose);
    const hissSheet = PNG.sync.read(Buffer.from(encodedPose[1], 'base64'));
    assert.equal(hissSheet.width, 156);
    assert.equal(hissSheet.height, 47);
    assert.match(game.document.querySelector('style').textContent, /buck-hiss-frames 1\.1s step-end forwards/);
    game.key('keyup', 13);
    assert.equal(game.runner.querySelector('.buck-hiss'), null);
    game.step(10);
    assert.ok([x + 88 * scale, x + 132 * scale].includes(game.lastDino()[1]));
    assert.equal(game.lastDino()[5], 84);
    game.step(420);
    assert.equal(game.runner.querySelectorAll('.buck-hiss').length, 1);
  });
}

test('巴克版点按开场提示可以走入，扑鸟结束后点按可以跳跃', async (t) => {
  const game = await openGame(t, {buck: true, touch: true});
  const instructions = game.document.querySelector('#instructions');
  const touch = (element, type) => element.dispatchEvent(
    new game.window.Event(type, {bubbles: true, cancelable: true}),
  );
  const groundY = game.lastDino()[6];
  assert.equal(instructions.textContent, '点按游戏区开始游戏');
  touch(instructions, 'touchstart');
  const controller = game.document.querySelector('.controller');
  assert.ok(controller);
  touch(controller, 'touchend');
  game.step(133);
  assert.equal(game.lastDino()[5], 50);
  assert.equal(game.lastDino()[1], 0);
  touch(controller, 'touchstart');
  game.step(6);
  assert.equal(game.lastDino()[6], groundY);
  touch(controller, 'touchend');
  game.step(241);
  touch(controller, 'touchstart');
  game.step(6);
  assert.ok(game.lastDino()[6] < groundY);
});

for (const scale of [1, 2]) {
  test(scale + '× 画面下可开局、跳跃、下蹲、碰撞、计分和重开', async (t) => {
    const game = await openGame(t, {scale});
    assert.equal(game.document.querySelector('#instructions').textContent, '按空格键即可开始游戏');
    assert.equal(game.canvas.width, 600 * scale);
    assert.ok(game.lastDino());
    const groundY = game.lastDino()[6];

    game.key('keydown', 32);
    game.step(6);
    assert.equal(game.decodedAudio.length, 3);
    assert.ok(game.lastDino()[6] < groundY);
    game.key('keyup', 32);
    game.step(35);
    game.finishIntro();
    assert.ok(game.document.body.classList.contains('arcade-mode'));
    assert.equal(game.window.getComputedStyle(game.document.querySelector('#main-content')).visibility, 'hidden');

    game.key('keydown', 40);
    game.step(1);
    assert.equal(game.lastDino()[7], 59);
    game.key('keyup', 40);
    game.step(2);
    assert.equal(game.lastDino()[7], 44);

    game.step(420);
    assert.ok(game.draws.some((draw) => draw[7] === 191 && draw[8] === 11));
    const score = Number(game.window.localStorage.getItem('chrome-dino-high-score'));
    assert.ok(score > 0);

    game.draws.length = 0;
    game.key('keyup', 13);
    game.step(20);
    assert.ok(game.lastDino());
    assert.ok(!game.draws.some((draw) => draw[7] === 191 && draw[8] === 11));
    assert.equal(Number(game.window.localStorage.getItem('chrome-dino-high-score')), score);
  });
}

test('本地文件禁用存储时仍能用触屏开局和重开', async (t) => {
  const game = await openGame(t, {touch: true, canSave: false});
  assert.equal(game.document.querySelector('#instructions').textContent, '点按恐龙图标即可开始玩这款游戏');
  assert.equal(game.canvas.width, 390);
  assert.throws(() => game.window.localStorage, {name: 'SecurityError'});

  const groundY = game.lastDino()[6];
  game.canvas.dispatchEvent(new game.window.Event('touchstart', {bubbles: true, cancelable: true}));
  game.step(6);
  assert.ok(game.lastDino()[6] < groundY);
  game.document.querySelector('.controller').dispatchEvent(
    new game.window.Event('touchend', {bubbles: true}));
  game.step(35);
  game.finishIntro();
  game.step(420);
  assert.ok(game.draws.some((draw) => draw[7] === 191 && draw[8] === 11));

  game.draws.length = 0;
  game.canvas.dispatchEvent(new game.window.MouseEvent('pointerup', {bubbles: true}));
  game.step(10);
  assert.ok(game.lastDino());
  assert.ok(!game.draws.some((draw) => draw[7] === 191 && draw[8] === 11));
});
