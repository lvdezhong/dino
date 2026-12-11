import {build} from 'esbuild';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {PNG} from 'pngjs';

const root = new URL('../', import.meta.url);
const read = (path, encoding) => readFile(new URL(path, root), encoding);
const bridge = fileURLToPath(new URL('src/chromium-bridge.ts', root));

const [bundle, template, css, license] = await Promise.all([
  build({
    absWorkingDir: fileURLToPath(root),
    entryPoints: ['src/main.ts'],
    bundle: true,
    write: false,
    format: 'iife',
    target: 'chrome100',
    plugins: [{
      name: 'chromium-web-bridge',
      setup(build) {
        build.onResolve({filter: /^chrome:\/\/resources\/js\/(assert|load_time_data)\.js$/},
          () => ({path: bridge}));
      },
    }],
  }),
  read('src/index.html', 'utf8'),
  read('src/game.css', 'utf8'),
  read('vendor/chromium/LICENSE', 'utf8'),
]);

const buckAtlas = PNG.sync.read(await read('src/assets/buck-player.png'));
const buckLook = PNG.sync.read(await read('src/assets/buck-look-around.png'));
const buckPounce = PNG.sync.read(await read('src/assets/buck-pounce.png'));
const buckChatter = (await read('src/assets/buck-chatter.wav')).toString('base64');
const buckHiss = (await read('src/assets/buck-hiss.png')).toString('base64');
const sprites = {
  '100-offline-sprite.png': {scale: 1, x: 848},
  '200-offline-sprite.png': {scale: 2, x: 1678},
};

function replacePlayer(data, {scale, x}) {
  const original = PNG.sync.read(data);
  const frameHeight = buckAtlas.height * scale;
  const atlas = new PNG({width: original.width, height: original.height + frameHeight});
  original.data.copy(atlas.data);

  function copyFrames(frames, left, top, inverted = false) {
    for (let y = 0; y < frames.height * scale; y++) {
      for (let col = 0; col < frames.width * scale; col++) {
        const from = (Math.floor(y / scale) * frames.width + Math.floor(col / scale)) * 4;
        const to = ((top + y) * atlas.width + left + col) * 4;
        frames.data.copy(atlas.data, to, from, from + 4);
        if (inverted && frames.data[from + 3]) {
          for (let channel = 0; channel < 3; channel++) {
            atlas.data[to + channel] = 255 - frames.data[from + channel];
          }
        }
      }
    }
  }

  copyFrames(buckAtlas, x, 2);
  // 底部保留普通动作的反色版，以及整段开场的原色和反色帧。
  copyFrames(buckAtlas, x, original.height, true);
  const introWidth = (buckLook.width + buckPounce.width) * scale;
  copyFrames(buckLook, 0, original.height);
  copyFrames(buckPounce, buckLook.width * scale, original.height);
  copyFrames(buckLook, introWidth, original.height, true);
  copyFrames(buckPounce, introWidth + buckLook.width * scale, original.height, true);
  return PNG.sync.write(atlas);
}

const assets = new Map();
for (const match of template.matchAll(/%%([\w.-]+)%%/g)) {
  const [, name] = match;
  assets.set(name, await read('vendor/chromium/assets/' + name));
}

function render(isBuck) {
  const output = isBuck ? template.replace('<html ', '<html data-player="buck" ') : template;
  return output
    .replace(/%%([\w.-]+)%%/g, (_, name) => {
      const sprite = sprites[name];
      const mime = sprite ? 'image/png' : 'audio/mpeg';
      const data = assets.get(name);
      const bytes = isBuck && sprite ? replacePlayer(data, sprite) : data;
      return 'data:' + mime + ';base64,' + bytes.toString('base64');
    })
    .replace('<!-- 巴克颤音资源 -->', () => isBuck
      ? '<audio id="buck-chatter" src="data:audio/wav;base64,' + buckChatter + '"></audio>'
      : '')
    .replace('<!-- 巴克哈气资源 -->', () => isBuck
      ? '<template id="buck-hiss"><div class="buck-hiss" aria-hidden="true" ' +
        'style="background-image:url(data:image/png;base64,' + buckHiss + ')"></div></template>'
      : '')
    .replace('/* 游戏样式 */', () => css)
    .replace('/* 游戏脚本 */', () => bundle.outputFiles[0].text.replace(/<\/script/gi, '<\\/script'))
    .replace('<!-- Chromium 许可证 -->', () => '<!--\n' + license + '-->');
}

await mkdir(new URL('dist/', root), {recursive: true});
await Promise.all([
  writeFile(new URL('dist/index.html', root), render(false)),
  writeFile(new URL('dist/buck.html', root), render(true)),
]);
