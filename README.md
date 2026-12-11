# 恐龙跳跃

用 Chrome 打开 [dist/buck.html](dist/buck.html) 即可试玩巴克版。按空格或点按游戏区后，巴克会从左侧走入，打量四周，伏低身体扑向高飞的翼手龙。扑空落地后开始跑酷。[透明背景起跳帧](src/assets/buck-jump.png)可导入剪映。

用 Chrome 打开 [dist/index.html](dist/index.html) 即可离线试玩和录屏。空格或向上键跳跃，向下键下蹲。撞到障碍后，按回车、稍等后按空格，或点击重开图标。触屏设备点按恐龙开始。

使用 Node.js 22 运行 `npm ci` 后，执行 `npm run build` 重新打包，或执行 `npm test` 构建并校验。

游戏源码和原版素材位于 `vendor/chromium`，取自 [Chromium 2741cc259017f5719108fd7af53757c2e0f7d3e9](https://chromium.googlesource.com/chromium/src/+/2741cc259017f5719108fd7af53757c2e0f7d3e9/components/neterror/resources/)。网页样式摘自同一版本的 `neterror.css` 并做了独立页面适配。巴克版在打包时把角色帧写入图集，并使用独立的起跳帧。详见 [Chromium 许可证](vendor/chromium/LICENSE)。
