export function assert(value: unknown, message = '游戏初始化失败'): asserts value {
  if (!value) {
    throw new Error(message);
  }
}

const instructions = {
  keyboard: '按空格键即可开始游戏',
  hybrid: '点按恐龙或按空格键即可开玩',
  touch: '点按恐龙图标即可开始玩这款游戏',
};

const input = navigator.maxTouchPoints > 0
  ? (matchMedia('(hover: hover)').matches ? 'hybrid' : 'touch')
  : 'keyboard';

const isBuck = document.documentElement.dataset.player === 'buck';
export const instruction = isBuck
  ? ({keyboard: instructions.keyboard, hybrid: '点按游戏区或按空格键开始游戏',
      touch: '点按游戏区开始游戏'}[input])
  : instructions[input];

const strings: Record<string, string> = {
  dinoGameA11yAriaLabel: (isBuck ? '巴克跳跃。' : '恐龙游戏。') + instruction,
  dinoGameA11yDescription: '越过障碍物。用空格键或向上键跳跃，用向下键下蹲。',
  dinoGameA11yGameOver: '游戏结束，得分 $1。',
  dinoGameA11yHighScore: '最高分 $1。',
  dinoGameA11yJump: '跳跃',
  dinoGameA11yStartGame: '游戏开始',
  dinoGameA11ySpeedToggle: '慢速模式',
};

export const loadTimeData = {
  valueExists(key: string): boolean {
    return Object.hasOwn(strings, key);
  },
  getString(key: string): string {
    return strings[key] ?? '';
  },
  getValue(key: string): string {
    return strings[key] ?? '';
  },
};
