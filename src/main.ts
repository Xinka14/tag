import { createApp, onMounted, onUnmounted, reactive, ref } from "vue";
import "./style.css";
import { GAME_CONFIG, type CharacterId } from "./gameConfig";

// 游戏阶段：准备、进行中、暂停和胜利。
type Phase = "ready" | "running" | "paused" | "won";
// ActorKind 区分玩家、NPC 和姐姐召唤的临时分身。
type ActorKind = CharacterId | "clone";
// 场景中的角色：包含位置、移动属性、实体节点和技能状态。
type Actor = {
  kind: ActorKind;
  x: number;
  y: number;
  radius: number;
  speed: number;
  element: HTMLDivElement;
  cooldown: number;
  wander: number;
  expiresAt: number;
  alive: boolean;
};
type Item = {
  kind: "money" | "ball";
  x: number;
  y: number;
  element: HTMLDivElement;
  alive: boolean;
};

// 角色展示数据同时供创建角色元素和界面标识使用。
const characterData: Record<CharacterId, { name: string; emoji: string; className: string }> = {
  mom: { name: "妈妈", emoji: "👩🏻", className: "mom" },
  dad: { name: "爸爸", emoji: "👨🏻", className: "dad" },
  sister: { name: "姐姐", emoji: "👧🏻", className: "sister" },
  brother: { name: "弟弟", emoji: "👦🏻", className: "brother" },
};

function createActorElement(kind: ActorKind): HTMLDivElement {
  // 分身复用姐姐的头像和配色，并额外标记 clone 样式。
  const data = characterData[kind === "clone" ? "sister" : kind];
  const element = document.createElement("div");
  element.className = `actor ${data.className}${kind === "clone" ? " clone" : ""}`;
  element.setAttribute("aria-label", kind === "clone" ? "姐姐的分身" : data.name);
  element.innerHTML = `<span class="actor-face">${data.emoji}</span><span class="actor-name">${kind === "clone" ? "分身" : data.name}</span><span class="actor-ring"></span>`;
  return element;
}

function createItemElement(kind: Item["kind"]): HTMLDivElement {
  const element = document.createElement("div");
  element.className = `item ${kind}`;
  element.textContent = kind === "money" ? "💰" : "⚽";
  element.setAttribute("aria-label", kind === "money" ? "钱" : "足球");
  return element;
}

function Game() {
  // Vue 响应式状态负责控制界面计时、怒气、抓取和摇杆显示。
  const phase = ref<Phase>("ready");
  const elapsed = ref(0);
  const rage = ref(0);
  const caught = ref<CharacterId[]>([]);
  const joystickPosition = reactive({ x: 0, y: 0, active: false });
  const world = ref<HTMLDivElement | null>(null);
  const arena = ref<HTMLDivElement | null>(null);
  const pauseLabel = ref("暂停");
  let actors: Actor[] = [];
  let items: Item[] = [];
  let rafId = 0;
  let lastFrame = 0;
  let uiTick = 0;
  let worldWidth = GAME_CONFIG.world.width;
  let worldHeight = GAME_CONFIG.world.height;
  let worldScale = 1;
  let rageValue = 0;
  let gameSeconds = 0;
  let transformedUntil = 0;
  let stunnedUntil = 0;
  let forcedToMoney = false;
  let moneyItem: Item | null = null;
  let joystickPointer: number | null = null;

  // 从角色列表中始终取得玩家妈妈的实例。
  const mainActor = () => actors.find((actor) => actor.kind === "mom");
  // 锁定状态下禁止移动或使用变身技能。
  const isLocked = (now: number) => now < stunnedUntil || forcedToMoney;
  const isRunning = () => phase.value === "running";

  // 同时更新内部怒气值、界面进度条和玩家角色的动画变量。
  function setRage(value: number) {
    rageValue = Math.max(0, Math.min(100, value));
    const displayedRage = Math.floor(rageValue);
    if (rage.value !== displayedRage) rage.value = displayedRage;
    const mom = mainActor();
    mom?.element.style.setProperty("--rage", `${rageValue}%`);
  }

  function moveActor(actor: Actor, dx: number, dy: number, distance: number) {
    // 根据角色半径限制坐标，防止角色移动到场地外。
    const minX = actor.radius;
    const maxX = worldWidth - actor.radius;
    const minY = actor.radius;
    const maxY = worldHeight - actor.radius;
    actor.x = Math.max(minX, Math.min(maxX, actor.x + dx * distance));
    actor.y = Math.max(minY, Math.min(maxY, actor.y + dy * distance));
  }

  function syncActor(actor: Actor) {
    // 缩放因子可让逻辑坐标自动适配不同屏幕尺寸。
    actor.element.style.transform = `translate3d(${actor.x * worldScale}px, ${actor.y * worldScale}px, 0) translate(-50%, -50%)`;
    actor.element.style.setProperty("--diameter", `${actor.radius * 2 * worldScale}px`);
    if (actor.kind !== "mom" && actor.kind !== "clone") {
      const maxCooldown = GAME_CONFIG.npcs[actor.kind].cooldown;
      actor.element.style.setProperty(
        "--cooldown",
        `${Math.max(0, Math.min(1, actor.cooldown / maxCooldown)) * 100}%`,
      );
    }
  }

  function makeActor(kind: ActorKind, x: number, y: number, options?: Partial<Actor>): Actor {
    // NPC 使用各自配置，分身沿用姐姐的速度和碰撞半径。
    const profile =
      kind === "clone"
        ? GAME_CONFIG.npcs.sister
        : kind === "mom"
          ? GAME_CONFIG.player
          : GAME_CONFIG.npcs[kind];
    const element = createActorElement(kind);
    world.value?.append(element);
    const actor: Actor = {
      kind,
      x,
      y,
      radius: profile.radius,
      speed: profile.speed,
      element,
      cooldown: 0,
      wander: Math.random() * Math.PI * 2,
      expiresAt: 0,
      alive: true,
      ...options,
    };
    if (kind === "mom") actor.element.style.setProperty("--rage", `${rageValue}%`);
    return actor;
  }

  function clearWorld() {
    // 重置前移除旧的 DOM 节点，避免重复开始时残留角色或道具。
    actors.forEach((actor) => actor.element.remove());
    items.forEach((item) => item.element.remove());
    actors = [];
    items = [];
    moneyItem = null;
  }

  function resetGame(startImmediately: boolean) {
    clearWorld();
    gameSeconds = 0;
    elapsed.value = 0;
    transformedUntil = 0;
    stunnedUntil = 0;
    forcedToMoney = false;
    caught.value = [];
    setRage(0);
    actors = [
      makeActor(
        "mom",
        GAME_CONFIG.spawns.mom.x * worldWidth,
        GAME_CONFIG.spawns.mom.y * worldHeight,
      ),
      makeActor(
        "dad",
        GAME_CONFIG.spawns.dad.x * worldWidth,
        GAME_CONFIG.spawns.dad.y * worldHeight,
      ),
      makeActor(
        "sister",
        GAME_CONFIG.spawns.sister.x * worldWidth,
        GAME_CONFIG.spawns.sister.y * worldHeight,
      ),
      makeActor(
        "brother",
        GAME_CONFIG.spawns.brother.x * worldWidth,
        GAME_CONFIG.spawns.brother.y * worldHeight,
      ),
    ];
    actors.forEach(syncActor);
    pauseLabel.value = "暂停";
    phase.value = startImmediately ? "running" : "ready";
  }

  function addItem(kind: Item["kind"], x: number, y: number) {
    const element = createItemElement(kind);
    world.value?.append(element);
    const item = { kind, x, y, element, alive: true };
    items.push(item);
    return item;
  }

  function spawnMoney() {
    // 爸爸丢钱时沿摇杆方向投出；无方向输入则向玩家当前位置后方丢钱。
    const mom = mainActor();
    if (!mom || moneyItem) return;
    const magnitude = Math.hypot(joystickPosition.x, joystickPosition.y);
    const dx = magnitude > 0.1 ? joystickPosition.x / magnitude : 0;
    const dy = magnitude > 0.1 ? joystickPosition.y / magnitude : 0;
    const distance = GAME_CONFIG.items.moneyThrowDistance;
    const x = Math.max(30, Math.min(worldWidth - 30, mom.x - dx * distance));
    const y = Math.max(30, Math.min(worldHeight - 30, mom.y - dy * distance));
    moneyItem = addItem("money", x, y);
    forcedToMoney = true;
  }

  function spawnClones(now: number, sister: Actor) {
    // 在姐姐附近随机生成多个短生命周期分身。
    const count = GAME_CONFIG.npcs.sister.cloneCount;
    const clones: Actor[] = [];
    for (let index = 0; index < count; index += 1) {
      const angle = Math.random() * Math.PI * 2;
      const distance = sister.radius * 2.8;
      const clone = makeActor(
        "clone",
        Math.max(30, Math.min(worldWidth - 30, sister.x + Math.cos(angle) * distance)),
        Math.max(30, Math.min(worldHeight - 30, sister.y + Math.sin(angle) * distance)),
        { expiresAt: now + GAME_CONFIG.npcs.sister.cloneDuration },
      );
      clones.push(clone);
    }
    if (Math.random() < GAME_CONFIG.npcs.sister.swapChance && clones.length > 0) {
      // 分身有小概率与姐姐交换位置，制造额外干扰。
      const first = clones[0]!;
      const oldX = sister.x;
      const oldY = sister.y;
      sister.x = first.x;
      sister.y = first.y;
      first.x = oldX;
      first.y = oldY;
    }
    actors.push(...clones);
  }

  function kickBall(brother: Actor, mom: Actor) {
    // 弟弟朝妈妈的当前位置踢球，并沿单位方向偏移足球起始位置。
    const dx = mom.x - brother.x;
    const dy = mom.y - brother.y;
    const length = Math.hypot(dx, dy) || 1;
    addItem("ball", brother.x + (dx / length) * 36, brother.y + (dy / length) * 36);
  }

  function nearestDistanceSquared(a: Actor, b: Actor) {
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    return dx * dx + dy * dy;
  }

  function removeActor(actor: Actor) {
    actor.alive = false;
    actor.element.remove();
    actors = actors.filter((candidate) => candidate !== actor);
  }

  function removeItem(item: Item) {
    item.alive = false;
    item.element.remove();
    items = items.filter((candidate) => candidate !== item);
    if (item === moneyItem) {
      moneyItem = null;
      forcedToMoney = false;
    }
  }

  function catchActor(actor: Actor) {
    // 分身只增加怒气并消失；抓到真实角色后记录已抓取名单。
    if (actor.kind === "clone") {
      removeActor(actor);
      setRage(rageValue + GAME_CONFIG.npcs.sister.cloneRage);
      return;
    }
    if (actor.kind === "mom") return;
    removeActor(actor);
    caught.value = [...caught.value, actor.kind];
    if (caught.value.length === 3) {
      phase.value = "won";
      transformedUntil = 0;
    }
  }

  function steerNpc(actor: Actor, mom: Actor, dt: number) {
    // 综合玩家吸引、场地边缘、角色间隔和随机游走计算 NPC 转向。
    const dx = actor.x - mom.x;
    const dy = actor.y - mom.y;
    const distance = Math.hypot(dx, dy) || 1;
    let steerX = (dx / distance) * GAME_CONFIG.steering.player;
    let steerY = (dy / distance) * GAME_CONFIG.steering.player;

    const edge = GAME_CONFIG.steering.wallRange;
    if (actor.x < edge) steerX += ((edge - actor.x) / edge) * GAME_CONFIG.steering.wall;
    if (worldWidth - actor.x < edge)
      steerX -= ((edge - (worldWidth - actor.x)) / edge) * GAME_CONFIG.steering.wall;
    if (actor.y < edge) steerY += ((edge - actor.y) / edge) * GAME_CONFIG.steering.wall;
    if (worldHeight - actor.y < edge)
      steerY -= ((edge - (worldHeight - actor.y)) / edge) * GAME_CONFIG.steering.wall;

    for (const other of actors) {
      if (other === actor || other.kind === "mom") continue;
      const ox = actor.x - other.x;
      const oy = actor.y - other.y;
      const separation = Math.hypot(ox, oy);
      if (separation > 0 && separation < GAME_CONFIG.steering.separationRange) {
        const weight =
          (1 - separation / GAME_CONFIG.steering.separationRange) * GAME_CONFIG.steering.separation;
        steerX += (ox / separation) * weight;
        steerY += (oy / separation) * weight;
      }
    }
    actor.wander += (Math.random() - 0.5) * GAME_CONFIG.steering.wanderJitter * dt;
    steerX += Math.cos(actor.wander) * GAME_CONFIG.steering.wander;
    steerY += Math.sin(actor.wander) * GAME_CONFIG.steering.wander;
    const magnitude = Math.hypot(steerX, steerY) || 1;
    moveActor(actor, steerX / magnitude, steerY / magnitude, actor.speed * dt);
  }

  function updateItems(dt: number, now: number, mom: Actor) {
    // 每帧更新足球和金钱道具，并处理碰撞效果。
    for (const item of items.slice()) {
      if (item.kind === "ball") {
        const dx = mom.x - item.x;
        const dy = mom.y - item.y;
        const distance = Math.hypot(dx, dy) || 1;
        const step = Math.min(distance, GAME_CONFIG.items.ballSpeed * dt);
        item.x += (dx / distance) * step;
        item.y += (dy / distance) * step;
        if (distance < mom.radius + GAME_CONFIG.items.ballRadius) {
          stunnedUntil = now + GAME_CONFIG.npcs.brother.stunDuration;
          setRage(rageValue + GAME_CONFIG.npcs.brother.hitRage);
          removeItem(item);
          continue;
        }
      }

      item.element.style.transform = `translate3d(${item.x * worldScale}px, ${item.y * worldScale}px, 0) translate(-50%, -50%)`;
      item.element.style.setProperty(
        "--item-size",
        `${GAME_CONFIG.items.radius * 2 * worldScale}px`,
      );
      if (
        item.kind === "money" &&
        Math.hypot(item.x - mom.x, item.y - mom.y) < mom.radius + GAME_CONFIG.items.radius
      ) {
        setRage(rageValue - GAME_CONFIG.npcs.dad.moneyRage);
        removeItem(item);
      }
    }
  }

  function update(now: number, dt: number) {
    // 主更新函数按固定逻辑处理怒气、玩家状态、NPC 技能、碰撞和计时。
    const mom = mainActor();
    if (!mom) return;
    gameSeconds += dt;
    setRage(rageValue + GAME_CONFIG.player.ragePerSecond * dt);

    const transformed = now < transformedUntil;
    // 更新变身和眩晕的视觉状态以及对应能力数值。
    mom.element.classList.toggle("transformed", transformed);
    mom.element.classList.toggle("stunned", now < stunnedUntil);
    document.body.classList.toggle("is-transformed", transformed);
    if (transformed) {
      mom.radius = GAME_CONFIG.player.radius * GAME_CONFIG.player.transformRadiusMultiplier;
      mom.speed = GAME_CONFIG.player.speed * GAME_CONFIG.player.transformSpeedMultiplier;
    } else {
      mom.radius = GAME_CONFIG.player.radius;
      const rageSpeedMultiplier =
        rageValue > GAME_CONFIG.player.rageHighThreshold
          ? GAME_CONFIG.player.rageHighSpeedMultiplier
          : rageValue > GAME_CONFIG.player.rageLowThreshold
            ? GAME_CONFIG.player.rageLowSpeedMultiplier
            : 1;
      mom.speed = GAME_CONFIG.player.speed * rageSpeedMultiplier;
    }

    if (forcedToMoney && moneyItem) {
      // 被爸爸金钱能力影响时，玩家会被强制拉向目标道具。
      const dx = moneyItem.x - mom.x;
      const dy = moneyItem.y - mom.y;
      const distance = Math.hypot(dx, dy);
      if (distance > 1)
        moveActor(mom, dx / distance, dy / distance, Math.min(distance, mom.speed * dt));
    } else if (now >= stunnedUntil && joystickPosition.active) {
      // 摇杆输入归一化后只控制玩家方向，不受摇杆力度影响速度。
      const length = Math.hypot(joystickPosition.x, joystickPosition.y);
      if (length > 0) {
        const dx = joystickPosition.x / Math.max(1, length);
        const dy = joystickPosition.y / Math.max(1, length);
        moveActor(mom, dx, dy, mom.speed * dt);
      }
    }

    for (const actor of actors.slice()) {
      if (actor.kind === "mom") continue;
      actor.cooldown = Math.max(0, actor.cooldown - dt);
      if (actor.kind === "clone" && now >= actor.expiresAt) {
        removeActor(actor);
        continue;
      }
      if (actor.cooldown === 0 && actor.kind !== "clone") {
        const npcConfig = GAME_CONFIG.npcs[actor.kind];
        if (nearestDistanceSquared(actor, mom) <= npcConfig.triggerRange ** 2) {
          // 冷却结束且进入触发范围时，根据角色类型施放一次技能。
          actor.cooldown = npcConfig.cooldown;
          if (actor.kind === "dad") spawnMoney();
          if (actor.kind === "sister") spawnClones(now, actor);
          if (actor.kind === "brother") kickBall(actor, mom);
        }
      }
      steerNpc(actor, mom, dt);
    }

    updateItems(dt, now, mom);
    // 碰撞后抓取角色或分身；抓取真实角色会更新胜利状态。
    for (const actor of actors.slice()) {
      if (actor.kind === "mom") continue;
      if (nearestDistanceSquared(actor, mom) <= (actor.radius + mom.radius) ** 2) catchActor(actor);
    }
    actors.forEach(syncActor);

    uiTick += dt;
    if (uiTick >= 0.1) {
      elapsed.value = Math.floor(gameSeconds);
      uiTick = 0;
    }
  }

  function frame(timestamp: number) {
    // requestAnimationFrame 的回调负责计算帧间隔并调度下一帧。
    if (phase.value !== "running") return;
    if (lastFrame === 0) lastFrame = timestamp;
    const dt = Math.min((timestamp - lastFrame) / 1000, 0.05);
    lastFrame = timestamp;
    const rect = world.value?.getBoundingClientRect();
    if (rect && rect.width > 0 && rect.height > 0) {
      worldScale = rect.width / GAME_CONFIG.world.width;
      worldWidth = rect.width / worldScale;
      worldHeight = rect.height / worldScale;
    }
    update(gameSeconds + dt, dt);
    if (phase.value === "running") rafId = requestAnimationFrame(frame);
  }

  function beginLoop() {
    // 开始前先取消旧循环，防止重复启动产生多个动画帧循环。
    cancelAnimationFrame(rafId);
    lastFrame = 0;
    rafId = requestAnimationFrame(frame);
  }

  function startGame() {
    // 准备或胜利状态会重置并开始，暂停状态只恢复循环。
    if (phase.value === "ready" || phase.value === "won") resetGame(true);
    else if (phase.value === "paused") phase.value = "running";
    if (phase.value === "running") beginLoop();
  }

  function restartGame() {
    resetGame(true);
    beginLoop();
  }

  function togglePause() {
    if (phase.value === "running") {
      phase.value = "paused";
      pauseLabel.value = "继续";
      cancelAnimationFrame(rafId);
    } else if (phase.value === "paused") {
      phase.value = "running";
      pauseLabel.value = "暂停";
      beginLoop();
    }
  }

  function activateTransform() {
    // 满足运行状态、未眩晕且怒气充足时才消耗怒气并启动变身。
    if (!isRunning() || isLocked(gameSeconds) || rageValue < GAME_CONFIG.player.transformCost)
      return;
    setRage(rageValue - GAME_CONFIG.player.transformCost);
    transformedUntil = gameSeconds + GAME_CONFIG.player.transformDuration;
  }

  function transformPointerUp(event: PointerEvent) {
    if (event.pointerType === "touch") activateTransform();
  }

  function handleVisibility() {
    // 页面切到后台时自动暂停，避免隐藏状态下继续计算游戏时间。
    if (document.hidden && phase.value === "running") togglePause();
  }

  function handleResize() {
    // 窗口变化时重新计算缩放和逻辑世界尺寸。
    const rect = world.value?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;
    worldScale = rect.width / GAME_CONFIG.world.width;
    worldWidth = rect.width / worldScale;
    worldHeight = rect.height / worldScale;
    actors.forEach(syncActor);
  }

  function pointerDown(event: PointerEvent) {
    if (!isRunning()) return;
    joystickPointer = event.pointerId;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    joystickPosition.active = true;
    updateJoystick(event);
  }

  function updateJoystick(event: PointerEvent) {
    // 摇杆偏移被限制在圆环范围内，并归一化为方向向量。
    if (joystickPointer !== event.pointerId) return;
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const x = event.clientX - (rect.left + rect.width / 2);
    const y = event.clientY - (rect.top + rect.height / 2);
    const max = rect.width * 0.36;
    const length = Math.hypot(x, y);
    const ratio = length > max ? max / length : 1;
    joystickPosition.x = (x * ratio) / max;
    joystickPosition.y = (y * ratio) / max;
  }

  function pointerUp(event: PointerEvent) {
    if (joystickPointer !== event.pointerId) return;
    joystickPointer = null;
    joystickPosition.active = false;
    joystickPosition.x = 0;
    joystickPosition.y = 0;
  }

  function formatTime(seconds: number) {
    // 将秒数格式化为 MM:SS，供计时卡片和结算界面使用。
    const minutes = Math.floor(seconds / 60)
      .toString()
      .padStart(2, "0");
    const remainder = (seconds % 60).toString().padStart(2, "0");
    return `${minutes}:${remainder}`;
  }

  onMounted(() => {
    // 挂载后初始化场景、监听窗口和页面可见性，并注册生产环境 Service Worker。
    resetGame(false);
    handleResize();
    window.addEventListener("resize", handleResize);
    document.addEventListener("visibilitychange", handleVisibility);
    if (import.meta.env.PROD && "serviceWorker" in navigator) {
      navigator.serviceWorker
        .register(`${import.meta.env.BASE_URL}sw.js`)
        .catch((error: unknown) => {
          console.error("Service worker registration failed:", error);
        });
    }
  });
  onUnmounted(() => {
    cancelAnimationFrame(rafId);
    window.removeEventListener("resize", handleResize);
    document.removeEventListener("visibilitychange", handleVisibility);
    clearWorld();
  });

  return {
    phase,
    elapsed,
    rage,
    caught,
    joystickPosition,
    world,
    arena,
    pauseLabel,
    startGame,
    restartGame,
    togglePause,
    activateTransform,
    transformPointerUp,
    pointerDown,
    updateJoystick,
    pointerUp,
    formatTime,
  };
}

createApp({
  setup: Game,
  template: `
    <main class="game-shell">
      <div class="game-backdrop"></div>
      <header class="topbar">
        <div class="brand"><span class="brand-mark">TAG!</span><span class="brand-copy">追 追 追 <small>家庭追逐战</small></span></div>
        <div class="timer-card"><span class="timer-icon">◷</span><span class="timer">{{ formatTime(elapsed) }}</span><span class="timer-caption">游戏时间</span></div>
        <div class="captured-card">
          <span class="captured-label">抓到他们</span>
          <span v-for="person in ['dad', 'sister', 'brother']" :key="person" class="captured-slot" :class="{ captured: caught.includes(person) }">
            <span>{{ person === 'dad' ? '👨🏻' : person === 'sister' ? '👧🏻' : '👦🏻' }}</span>
            <i v-if="caught.includes(person)">✓</i>
          </span>
        </div>
        <button class="pause-button" type="button" aria-label="暂停游戏" @click="togglePause" v-if="phase === 'running' || phase === 'paused'"><span>{{ phase === 'paused' ? '▶' : 'Ⅱ' }}</span>{{ pauseLabel }}</button>
      </header>

      <section ref="arena" class="arena" aria-label="游戏地图">
        <div class="field">
          <div class="field-inner">
            <span class="corner corner-tl"></span><span class="corner corner-tr"></span>
            <span class="corner corner-bl"></span><span class="corner corner-br"></span>
            <span class="field-center"></span><span class="field-label field-label-one">HOME COURT</span><span class="field-label field-label-two">CATCH ME IF YOU CAN</span>
            <div ref="world" class="world"></div>
          </div>
        </div>
        <div class="field-tip"><span class="tip-dot"></span>抓住全家，妈妈最强！</div>

        <div class="rage-card">
          <span class="rage-face">😤</span>
          <div class="rage-copy"><div class="rage-heading"><b>妈妈的怒气</b><span>{{ rage }}<small> / 100</small></span></div><div class="rage-track"><i :style="{ width: rage + '%' }"></i></div></div>
          <span class="rage-flame">🔥</span>
        </div>

        <div class="joystick" :class="{ active: joystickPosition.active }" @pointerdown.prevent="pointerDown" @pointermove.prevent="updateJoystick" @pointerup.prevent="pointerUp" @pointercancel.prevent="pointerUp" @lostpointercapture="pointerUp">
          <div class="joystick-ring"><span class="joy-tick north">·</span><span class="joy-tick east">·</span><span class="joy-tick south">·</span><span class="joy-tick west">·</span><div class="joystick-head" :style="{ '--joy-x': joystickPosition.x, '--joy-y': joystickPosition.y }"><span>✦</span></div></div>
          <span class="control-caption">按住移动</span>
        </div>

        <button class="transform-button" :class="{ ready: rage >= 100, charging: rage > 0 && rage < 100 }" :style="{ '--rage': rage + '%' }" type="button" @pointerup="transformPointerUp" @click="activateTransform" aria-label="使用变身技能">
          <span class="transform-aura"></span><span class="transform-icon">⚡</span><span class="transform-label">暴走变身</span><span class="transform-state">{{ rage >= 100 ? '点击释放' : '怒气未满' }}</span>
        </button>

        <div v-if="phase === 'ready'" class="overlay">
          <div class="dialog start-dialog"><div class="dialog-eyebrow"><span>✦</span> FAMILY TAG <span>✦</span></div><div class="title-emoji">👩🏻‍🦰</div><h1>今天谁也别想跑！</h1><p>用摇杆追上爸爸、姐姐和弟弟<br>抓到全家，就是妈妈的胜利！</p><div class="dialog-chips"><span>👨🏻 爸爸</span><span>👧🏻 姐姐</span><span>👦🏻 弟弟</span></div><button class="primary-button" @click="startGame"><span>开始抓人</span><b>→</b></button><span class="dialog-foot">移动端推荐横屏游玩</span></div>
        </div>
        <div v-if="phase === 'paused'" class="overlay">
          <div class="dialog compact-dialog"><div class="title-emoji">⏸️</div><h2>休息一下</h2><p>全家都在等你继续追哦</p><button class="primary-button" @click="togglePause"><span>继续游戏</span><b>→</b></button><button class="text-button" @click="restartGame">重新开始</button></div>
        </div>
        <div v-if="phase === 'won'" class="overlay">
          <div class="dialog compact-dialog win-dialog"><div class="title-emoji">🏆</div><div class="dialog-eyebrow">MISSION COMPLETE</div><h2>全家都被抓到啦！</h2><p>妈妈今天是追逐冠军<br>用时 <b>{{ formatTime(elapsed) }}</b></p><div class="win-family">👩🏻‍🦰　👨🏻　👧🏻　👦🏻</div><button class="primary-button" @click="startGame"><span>再玩一次</span><b>↻</b></button></div>
        </div>
      </section>
      <footer class="bottom-hint"><span>✦</span> 小提示：怒气越高，妈妈跑得越快 <span>✦</span></footer>
    </main>
  `,
}).mount("#app");
