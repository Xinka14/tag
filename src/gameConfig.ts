export type CharacterId = "mom" | "dad" | "sister" | "brother";

// 游戏中的世界尺寸、角色属性和 NPC 技能均集中在此配置。
// 坐标使用相对比例，运行时再根据世界尺寸换算为实际像素位置。
export const GAME_CONFIG = {
  // 固定游戏时长，单位为秒。
  gameDurationSeconds: 60,
  // 逻辑世界尺寸；实际画面会按比例缩放。
  world: {
    width: 1000,
    height: 560,
  },
  // 四个角色在逻辑世界中的出生位置，取值范围为 0 到 1。
  spawns: {
    mom: { x: 0.12, y: 0.16 },
    dad: { x: 0.88, y: 0.16 },
    sister: { x: 0.12, y: 0.84 },
    brother: { x: 0.88, y: 0.84 },
  },
  // 玩家角色妈妈的移动、怒气与变身参数。
  player: {
    // 基础移动速度，单位为像素/秒。
    speed: 200,
    radius: 25,
    // 每秒自然增长的怒气值。
    ragePerSecond: 2,
    // 根据怒气进入低怒和高怒状态的阈值。
    rageLowThreshold: 40,
    rageHighThreshold: 80,
    // 两个怒气档位对应的移动速度倍率。
    rageLowSpeedMultiplier: 1.05,
    rageHighSpeedMultiplier: 1.15,
    // 使用变身技能消耗的怒气、持续时间和强化倍率。
    transformCost: 100,
    transformDuration: 10,
    transformSpeedMultiplier: 1.2,
    transformRadiusMultiplier: 1.5,
  },
  // 三个 NPC 的追逐、技能冷却和触发参数。
  npcs: {
    // 爸爸会丢钱干扰玩家，触发范围单位为像素。
    dad: { speed: 210, radius: 25, cooldown: 10, triggerRange: 200, moneyRage: 10 },
    // 姐姐会召唤分身，并有概率和分身交换位置。
    sister: {
      speed: 230,
      radius: 25,
      cooldown: 8,
      triggerRange: 175,
      cloneCount: 2,
      cloneDuration: 3,
      cloneRage: 20,
      swapChance: 0.8,
    },
    // 弟弟会踢足球，击中玩家后进入眩晕状态。
    brother: {
      speed: 220,
      radius: 15,
      cooldown: 10,
      triggerRange: 150,
      stunDuration: 3,
      transformStunDuration: 1,
      hitRage: 15,
    },
  },
  // 道具相关参数；球的速度单位为像素/秒。
  items: {
    radius: 15,
    moneyThrowDistance: 150,
    moneyFlightDuration: 0.5,
    moneyArcHeight: 70,
    forcedMoneySpeedMultiplier: 0.3,
    ballRadius: 10,
    ballSpeed: 250,
  },
  // NPC 自动移动的复合转向权重；数值越大影响越强。
  steering: {
    player: 1.8,
    wall: 2.5,
    wallRange: 115,
    separation: 1.2,
    separationRange: 100,
    // 合力低于此值时静止。
    deadZone: 0.1,
    wander: 0.46,
    wanderJitter: 2.2,
    // 妈妈眩晕时，预测 NPC 逃跑路线的时间，单位为秒。
    stunnedEscapeLookahead: 3,
  },
} as const;
