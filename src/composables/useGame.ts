import { onMounted, onUnmounted, reactive, ref } from "vue";
import { CHARACTER_ASSETS } from "../characterAssets";
import { GAME_CONFIG, type CharacterId } from "../gameConfig";
import type { Actor, ActorKind, Item, Phase } from "../gameTypes";

export function useGame() {
  const phase = ref<Phase>("ready");
  const elapsed = ref(0);
  const rage = ref(0);
  const caught = ref<CharacterId[]>([]);
  const joystickPosition = reactive({ x: 0, y: 0, active: false });
  const world = ref<HTMLDivElement | null>(null);
  const joystickElement = ref<HTMLDivElement | null>(null);
  const transformElement = ref<HTMLButtonElement | null>(null);
  const controlsObscured = reactive({ joystick: false, transform: false });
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
  let backgroundMusic: HTMLAudioElement | null = null;
  let audioContext: AudioContext | null = null;
  let audioContextReady: Promise<void> = Promise.resolve();
  let soundEffectsLoading: Promise<void> | null = null;
  let soundEffectGeneration = 0;
  const soundEffectBuffers = new Map<string, AudioBuffer>();
  const activeSoundEffects = new Set<AudioBufferSourceNode>();
  const escapeTargets = new WeakMap<Actor, { x: number; y: number }>();

  const skillSounds: Partial<Record<CharacterId, string>> = {
    dad: new URL("../assets/audio/dad-skill.mp3", import.meta.url).href,
    sister: new URL("../assets/audio/sister-skill.mp3", import.meta.url).href,
    brother: new URL("../assets/audio/brother-skill.mp3", import.meta.url).href,
  };
  const caughtSounds: Partial<Record<CharacterId, string>> = {
    dad: new URL("../assets/audio/dad-caught.mp3", import.meta.url).href,
    sister: new URL("../assets/audio/sister-caught.mp3", import.meta.url).href,
    brother: new URL("../assets/audio/brother-caught.mp3", import.meta.url).href,
  };

  function initializeSoundEffects() {
    audioContext ??= new AudioContext();
    const context = audioContext;
    if (context.state !== "running") {
      audioContextReady = context.resume().catch((error: unknown) => {
        console.warn("音效上下文恢复失败", error);
      });
    }

    if (soundEffectsLoading) return;
    const urls = [
      ...new Set(
        [...Object.values(skillSounds), ...Object.values(caughtSounds)].filter(
          (url): url is string => url !== undefined,
        ),
      ),
    ].filter((url) => !soundEffectBuffers.has(url));
    soundEffectsLoading = Promise.allSettled(
      urls.map(async (url) => {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`HTTP ${response.status}: ${url}`);
        soundEffectBuffers.set(url, await context.decodeAudioData(await response.arrayBuffer()));
      }),
    )
      .then((results) => {
        results.forEach((result, index) => {
          if (result.status === "rejected")
            console.error(`音效加载失败：${urls[index]}`, result.reason);
        });
      })
      .finally(() => {
        soundEffectsLoading = null;
      });
  }

  function playSoundEffect(url: string | undefined) {
    if (!url) return;
    if (!audioContext) {
      console.warn("音效上下文尚未初始化");
      return;
    }
    const context = audioContext;
    const contextReady = audioContextReady;
    const loading = soundEffectsLoading ?? Promise.resolve();
    const generation = soundEffectGeneration;
    void Promise.all([contextReady, loading])
      .then(() => {
        if (generation !== soundEffectGeneration) return;
        if (context.state !== "running") {
          console.warn("音效上下文未运行，无法播放音效");
          return;
        }
        const buffer = soundEffectBuffers.get(url);
        if (!buffer) {
          console.warn(`音效尚未加载：${url}`);
          return;
        }

        const source = context.createBufferSource();
        const gain = context.createGain();
        source.buffer = buffer;
        gain.gain.value = 0.8;
        source.connect(gain);
        gain.connect(context.destination);
        source.addEventListener(
          "ended",
          () => {
            activeSoundEffects.delete(source);
            source.disconnect();
            gain.disconnect();
          },
          { once: true },
        );
        activeSoundEffects.add(source);
        source.start(0);
      })
      .catch((error: unknown) => {
        console.warn("音效播放失败", error);
      });
  }

  function startBackgroundMusic() {
    if (!backgroundMusic) {
      backgroundMusic = new Audio(new URL("../assets/audio/bgm.mp3", import.meta.url).href);
      backgroundMusic.loop = true;
      backgroundMusic.volume = 0.35;
    }
    backgroundMusic.play().catch((error: unknown) => {
      console.warn("背景音乐播放失败", error);
    });
  }

  function stopBackgroundMusic() {
    if (!backgroundMusic) return;
    backgroundMusic.pause();
    backgroundMusic.currentTime = 0;
  }

  function stopSoundEffects() {
    soundEffectGeneration += 1;
    for (const source of activeSoundEffects) {
      source.stop();
      source.disconnect();
    }
    activeSoundEffects.clear();
  }

  const characterNames: Record<CharacterId, string> = {
    mom: "妈妈",
    dad: "爸爸",
    sister: "姐姐",
    brother: "弟弟",
  };

  function getMainActor() {
    return actors.find((actor) => actor.kind === "mom");
  }

  function setRage(value: number) {
    rageValue = Math.max(0, Math.min(100, value));
    rage.value = Math.floor(rageValue);
    getMainActor()?.element.style.setProperty("--rage", `${rageValue}%`);
  }

  function moveActor(actor: Actor, dx: number, dy: number, distance: number) {
    const minX = actor.radius;
    const maxX = worldWidth - actor.radius;
    const minY = actor.radius;
    const maxY = worldHeight - actor.radius;
    actor.x = Math.max(minX, Math.min(maxX, actor.x + dx * distance));
    actor.y = Math.max(minY, Math.min(maxY, actor.y + dy * distance));
  }

  function getActorImage(kind: ActorKind, scared = false) {
    if (kind === "clone")
      return scared ? CHARACTER_ASSETS.sister.scared : CHARACTER_ASSETS.sister.normal;
    return kind === "mom"
      ? CHARACTER_ASSETS.mom.normal
      : scared
        ? CHARACTER_ASSETS[kind].scared
        : CHARACTER_ASSETS[kind].normal;
  }

  function createActorElement(kind: ActorKind) {
    const element = document.createElement("div");
    const realKind: CharacterId = kind === "clone" ? "sister" : kind;
    element.className = `actor ${realKind}${kind === "clone" ? " clone" : ""}`;
    element.setAttribute("aria-label", kind === "clone" ? "姐姐的分身" : characterNames[realKind]);
    const image = document.createElement("img");
    image.className = "actor-face";
    image.src = getActorImage(kind);
    image.alt = kind === "clone" ? "姐姐的分身" : characterNames[realKind];
    image.draggable = false;
    const ring = document.createElement("span");
    ring.className = "actor-ring";
    element.append(image, ring);
    return element;
  }

  function syncActor(actor: Actor) {
    actor.element.style.transform = `translate3d(${actor.x * worldScale}px, ${actor.y * worldScale}px, 0) translate(-50%, -50%)`;
    actor.element.style.setProperty("--diameter", `${actor.radius * 2 * worldScale}px`);
  }

  function makeActor(kind: ActorKind, x: number, y: number, options?: Partial<Actor>): Actor {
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
    actors.forEach((actor) => actor.element.remove());
    items.forEach((item) => item.element.remove());
    actors = [];
    items = [];
    moneyItem = null;
    controlsObscured.joystick = false;
    controlsObscured.transform = false;
  }

  function resetGame(startImmediately: boolean) {
    clearWorld();
    gameSeconds = 0;
    elapsed.value = GAME_CONFIG.gameDurationSeconds;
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

  function createItemElement(kind: Item["kind"]) {
    const element = document.createElement("div");
    element.className = `item ${kind}`;
    element.textContent = kind === "money" ? "💰" : "⚽";
    element.setAttribute("aria-label", kind === "money" ? "钱" : "足球");
    return element;
  }

  function addItem(
    kind: Item["kind"],
    x: number,
    y: number,
    motion?: Pick<
      Item,
      | "targetX"
      | "targetY"
      | "flightStartX"
      | "flightStartY"
      | "flightElapsed"
      | "flightDuration"
      | "landed"
    >,
  ) {
    const element = createItemElement(kind);
    world.value?.append(element);
    const item: Item = { kind, x, y, element, alive: true, ...motion };
    items.push(item);
    return item;
  }

  function spawnMoney() {
    const mom = getMainActor();
    const dad = actors.find((actor) => actor.kind === "dad");
    if (!mom || !dad || moneyItem) return;
    const magnitude = Math.hypot(joystickPosition.x, joystickPosition.y);
    let dx = magnitude > 0.1 ? joystickPosition.x / magnitude : 0;
    let dy = magnitude > 0.1 ? joystickPosition.y / magnitude : 0;
    if (magnitude <= 0.1) {
      const awayFromDad = Math.hypot(mom.x - dad.x, mom.y - dad.y) || 1;
      dx = -(mom.x - dad.x) / awayFromDad;
      dy = -(mom.y - dad.y) / awayFromDad;
    }
    const distance = GAME_CONFIG.items.moneyThrowDistance;
    const targetX = Math.max(30, Math.min(worldWidth - 30, mom.x - dx * distance));
    const targetY = Math.max(30, Math.min(worldHeight - 30, mom.y - dy * distance));
    moneyItem = addItem("money", dad.x, dad.y, {
      targetX,
      targetY,
      flightStartX: dad.x,
      flightStartY: dad.y,
      flightElapsed: 0,
      flightDuration: GAME_CONFIG.items.moneyFlightDuration,
      landed: false,
    });
    forcedToMoney = true;
  }

  function spawnClones(now: number, sister: Actor) {
    const clones: Actor[] = [];
    for (let index = 0; index < GAME_CONFIG.npcs.sister.cloneCount; index += 1) {
      const angle = Math.random() * Math.PI * 2;
      const distance = sister.radius * 5;
      clones.push(
        makeActor(
          "clone",
          Math.max(30, Math.min(worldWidth - 30, sister.x + Math.cos(angle) * distance)),
          Math.max(30, Math.min(worldHeight - 30, sister.y + Math.sin(angle) * distance)),
          { expiresAt: now + GAME_CONFIG.npcs.sister.cloneDuration },
        ),
      );
    }
    if (Math.random() < GAME_CONFIG.npcs.sister.swapChance && clones[0]) {
      const first = clones[0];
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
    const dx = mom.x - brother.x;
    const dy = mom.y - brother.y;
    const length = Math.hypot(dx, dy) || 1;
    addItem("ball", brother.x + (dx / length) * 36, brother.y + (dy / length) * 36);
  }

  function distanceSquared(a: Actor, b: Actor) {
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
    if (actor.kind === "clone") {
      removeActor(actor);
      setRage(rageValue + GAME_CONFIG.npcs.sister.cloneRage);
      return;
    }
    if (actor.kind === "mom") return;
    removeActor(actor);
    if (actor.kind === "sister") {
      actors.filter((candidate) => candidate.kind === "clone").forEach(removeActor);
    }
    caught.value = [...caught.value, actor.kind];
    playSoundEffect(caughtSounds[actor.kind]);
  }

  function finishGame() {
    elapsed.value = Math.max(0, Math.ceil(GAME_CONFIG.gameDurationSeconds - gameSeconds));
    phase.value = "finished";
    transformedUntil = 0;
    stopBackgroundMusic();
    cancelAnimationFrame(rafId);
  }

  function steerNpc(actor: Actor, mom: Actor, dt: number) {
    if (gameSeconds < stunnedUntil && !(forcedToMoney && moneyItem)) {
      function isClearPath(x: number, y: number) {
        const dx = x - actor.x;
        const dy = y - actor.y;
        const lengthSquared = dx * dx + dy * dy;
        if (lengthSquared === 0) return true;
        const closest = Math.max(
          0,
          Math.min(1, ((mom.x - actor.x) * dx + (mom.y - actor.y) * dy) / lengthSquared),
        );
        const closestX = actor.x + dx * closest - mom.x;
        const closestY = actor.y + dy * closest - mom.y;
        return closestX * closestX + closestY * closestY > (actor.radius + mom.radius) ** 2;
      }

      const currentTarget = escapeTargets.get(actor);
      if (
        currentTarget &&
        currentTarget.x >= actor.radius &&
        currentTarget.x <= worldWidth - actor.radius &&
        currentTarget.y >= actor.radius &&
        currentTarget.y <= worldHeight - actor.radius &&
        isClearPath(currentTarget.x, currentTarget.y)
      ) {
        const dx = currentTarget.x - actor.x;
        const dy = currentTarget.y - actor.y;
        const length = Math.hypot(dx, dy);
        if (length > 0) {
          moveActor(actor, dx / length, dy / length, Math.min(length, actor.speed * dt));
          return;
        }
      }
      escapeTargets.delete(actor);

      const minX = actor.radius;
      const maxX = worldWidth - actor.radius;
      const minY = actor.radius;
      const maxY = worldHeight - actor.radius;
      const targets = [
        [minX, minY],
        [minX, maxY],
        [maxX, minY],
        [maxX, maxY],
        [minX, actor.y],
        [maxX, actor.y],
        [actor.x, minY],
        [actor.x, maxY],
      ];
      let bestDistance = -Infinity;
      let bestTarget: { x: number; y: number } | undefined;
      for (const [targetX, targetY] of targets) {
        const dx = targetX - actor.x;
        const dy = targetY - actor.y;
        const length = Math.hypot(dx, dy);
        if (length === 0 || !isClearPath(targetX, targetY)) continue;
        const travel = Math.min(length, actor.speed * GAME_CONFIG.steering.stunnedEscapeLookahead);
        const stepX = (dx / length) * travel;
        const stepY = (dy / length) * travel;
        if (travel === 0) continue;
        const endX = actor.x + stepX - mom.x;
        const endY = actor.y + stepY - mom.y;
        const distance = endX * endX + endY * endY;
        if (distance > bestDistance) {
          bestDistance = distance;
          bestTarget = { x: targetX, y: targetY };
        }
      }
      if (bestTarget) {
        escapeTargets.set(actor, bestTarget);
        const dx = bestTarget.x - actor.x;
        const dy = bestTarget.y - actor.y;
        const length = Math.hypot(dx, dy);
        moveActor(actor, dx / length, dy / length, Math.min(length, actor.speed * dt));
        return;
      }
    } else {
      escapeTargets.delete(actor);
    }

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

  function updateItems(dt: number, mom: Actor) {
    for (const item of items.slice()) {
      if (
        item.kind === "money" &&
        item.targetX !== undefined &&
        item.targetY !== undefined &&
        item.flightStartX !== undefined &&
        item.flightStartY !== undefined &&
        item.flightElapsed !== undefined &&
        item.flightDuration !== undefined &&
        !item.landed
      ) {
        item.flightElapsed = Math.min(item.flightDuration, item.flightElapsed + dt);
        const progress = item.flightElapsed / item.flightDuration;
        item.x = item.flightStartX + (item.targetX - item.flightStartX) * progress;
        item.y = item.flightStartY + (item.targetY - item.flightStartY) * progress;
        if (progress >= 1) {
          item.x = item.targetX;
          item.y = item.targetY;
          item.landed = true;
        }
      }
      if (item.kind === "ball") {
        const dx = mom.x - item.x;
        const dy = mom.y - item.y;
        const distance = Math.hypot(dx, dy) || 1;
        const step = Math.min(distance, GAME_CONFIG.items.ballSpeed * dt);
        item.x += (dx / distance) * step;
        item.y += (dy / distance) * step;
        if (distance < mom.radius + GAME_CONFIG.items.ballRadius) {
          const stunDuration =
            gameSeconds < transformedUntil
              ? GAME_CONFIG.npcs.brother.transformStunDuration
              : GAME_CONFIG.npcs.brother.stunDuration;
          stunnedUntil = gameSeconds + stunDuration;
          setRage(rageValue + GAME_CONFIG.npcs.brother.hitRage);
          removeItem(item);
          continue;
        }
      }
      let arcOffset = 0;
      if (
        item.kind === "money" &&
        item.flightElapsed !== undefined &&
        item.flightDuration !== undefined &&
        !item.landed
      ) {
        const progress = item.flightElapsed / item.flightDuration;
        arcOffset = Math.sin(progress * Math.PI) * GAME_CONFIG.items.moneyArcHeight * worldScale;
      }
      item.element.style.transform = `translate3d(${item.x * worldScale}px, ${item.y * worldScale}px, 0) translate(-50%, -50%) translateY(${-arcOffset}px)`;
      item.element.style.setProperty(
        "--item-size",
        `${GAME_CONFIG.items.radius * 2 * worldScale}px`,
      );
      if (
        item.kind === "money" &&
        item.landed &&
        Math.hypot(item.x - mom.x, item.y - mom.y) < mom.radius + GAME_CONFIG.items.radius
      ) {
        setRage(rageValue - GAME_CONFIG.npcs.dad.moneyRage);
        removeItem(item);
      }
    }
  }

  function update(dt: number) {
    const mom = getMainActor();
    if (!mom) return;
    gameSeconds += dt;
    setRage(rageValue + GAME_CONFIG.player.ragePerSecond * dt);

    const transformed = gameSeconds < transformedUntil;
    mom.element.classList.toggle("transformed", transformed);
    mom.element.classList.toggle("stunned", gameSeconds < stunnedUntil);
    document.body.classList.toggle("is-transformed", transformed);
    const momImage = mom.element.querySelector("img.actor-face") as HTMLImageElement | null;
    if (momImage) {
      momImage.src = forcedToMoney
        ? CHARACTER_ASSETS.mom.happy
        : transformed
          ? CHARACTER_ASSETS.mom.transformed
          : CHARACTER_ASSETS.mom.normal;
    }

    for (const actor of actors) {
      if (actor.kind === "mom") continue;
      const image = actor.element.querySelector("img.actor-face") as HTMLImageElement | null;
      if (image)
        image.src = transformed ? getActorImage(actor.kind, true) : getActorImage(actor.kind);
    }

    if (transformed) {
      mom.radius = GAME_CONFIG.player.radius * GAME_CONFIG.player.transformRadiusMultiplier;
      mom.speed = GAME_CONFIG.player.speed * GAME_CONFIG.player.transformSpeedMultiplier;
    } else {
      mom.radius = GAME_CONFIG.player.radius;
      const multiplier =
        rageValue > GAME_CONFIG.player.rageHighThreshold
          ? GAME_CONFIG.player.rageHighSpeedMultiplier
          : rageValue > GAME_CONFIG.player.rageLowThreshold
            ? GAME_CONFIG.player.rageLowSpeedMultiplier
            : 1;
      mom.speed = GAME_CONFIG.player.speed * multiplier;
    }

    if (forcedToMoney && moneyItem) {
      const dx = moneyItem.x - mom.x;
      const dy = moneyItem.y - mom.y;
      const distance = Math.hypot(dx, dy);
      if (distance > 1)
        moveActor(
          mom,
          dx / distance,
          dy / distance,
          Math.min(distance, mom.speed * GAME_CONFIG.items.forcedMoneySpeedMultiplier * dt),
        );
    } else if (gameSeconds >= stunnedUntil && joystickPosition.active) {
      const length = Math.hypot(joystickPosition.x, joystickPosition.y);
      if (length > 0)
        moveActor(mom, joystickPosition.x / length, joystickPosition.y / length, mom.speed * dt);
    }

    for (const actor of actors.slice()) {
      if (actor.kind === "mom") continue;
      actor.cooldown = Math.max(0, actor.cooldown - dt);
      if (actor.kind === "clone" && gameSeconds >= actor.expiresAt) {
        removeActor(actor);
        continue;
      }
      if (actor.cooldown === 0 && actor.kind !== "clone") {
        const npcConfig = GAME_CONFIG.npcs[actor.kind];
        if (distanceSquared(actor, mom) <= npcConfig.triggerRange ** 2) {
          actor.cooldown = npcConfig.cooldown;
          if (actor.kind === "dad") {
            playSoundEffect(skillSounds.dad);
            spawnMoney();
          }
          if (actor.kind === "sister") {
            playSoundEffect(skillSounds.sister);
            spawnClones(gameSeconds, actor);
          }
          if (actor.kind === "brother") {
            playSoundEffect(skillSounds.brother);
            kickBall(actor, mom);
          }
        }
      }
      steerNpc(actor, mom, dt);
    }

    updateItems(dt, mom);
    for (const actor of actors.slice()) {
      if (!actor.alive || actor.kind === "mom") continue;
      if (distanceSquared(actor, mom) <= (actor.radius + mom.radius) ** 2) {
        catchActor(actor);
        if (
          actor.kind !== "clone" &&
          actors.every((other) => other.kind === "mom" || other.kind === "clone")
        ) {
          actors.forEach(syncActor);
          finishGame();
          return;
        }
      }
    }
    actors.forEach(syncActor);

    uiTick += dt;
    if (uiTick >= 0.1) {
      elapsed.value = Math.max(0, Math.ceil(GAME_CONFIG.gameDurationSeconds - gameSeconds));
      uiTick = 0;
    }
    if (gameSeconds >= GAME_CONFIG.gameDurationSeconds) {
      gameSeconds = GAME_CONFIG.gameDurationSeconds;
      finishGame();
    }
  }

  function frame(timestamp: number) {
    if (phase.value !== "running") return;
    if (lastFrame === 0) lastFrame = timestamp;
    const dt = Math.min((timestamp - lastFrame) / 1000, 0.05);
    lastFrame = timestamp;
    const rect = world.value?.getBoundingClientRect();
    const joystickRect = joystickElement.value?.getBoundingClientRect();
    const transformRect = transformElement.value?.getBoundingClientRect();
    if (rect && rect.width > 0 && rect.height > 0) {
      worldScale = rect.width / GAME_CONFIG.world.width;
      worldWidth = rect.width / worldScale;
      worldHeight = rect.height / worldScale;
    }
    update(dt);
    if (rect && rect.width > 0 && rect.height > 0) {
      const { left, top } = rect;
      function npcNearControl(control: DOMRect | undefined) {
        if (!control) return false;
        return actors.some((actor) => {
          if (!actor.alive || actor.kind === "mom") return false;
          const x = left + actor.x * worldScale;
          const y = top + actor.y * worldScale;
          const margin = actor.radius * worldScale + 12;
          return (
            x >= control.left - margin &&
            x <= control.right + margin &&
            y >= control.top - margin &&
            y <= control.bottom + margin
          );
        });
      }
      controlsObscured.joystick = npcNearControl(joystickRect);
      controlsObscured.transform = npcNearControl(transformRect);
    } else {
      controlsObscured.joystick = false;
      controlsObscured.transform = false;
    }
    if (phase.value === "running") rafId = requestAnimationFrame(frame);
  }

  function beginLoop() {
    cancelAnimationFrame(rafId);
    lastFrame = 0;
    rafId = requestAnimationFrame(frame);
  }

  function startGame() {
    if (phase.value === "ready" || phase.value === "finished") resetGame(true);
    else if (phase.value === "paused") phase.value = "running";
    if (phase.value === "running") {
      initializeSoundEffects();
      startBackgroundMusic();
      beginLoop();
    }
  }

  function restartGame() {
    resetGame(true);
    initializeSoundEffects();
    startBackgroundMusic();
    beginLoop();
  }

  function togglePause() {
    if (phase.value === "running") {
      phase.value = "paused";
      pauseLabel.value = "继续";
      cancelAnimationFrame(rafId);
      stopBackgroundMusic();
      stopSoundEffects();
    } else if (phase.value === "paused") {
      phase.value = "running";
      pauseLabel.value = "暂停";
      initializeSoundEffects();
      startBackgroundMusic();
      beginLoop();
    }
  }

  function activateTransform() {
    if (
      phase.value !== "running" ||
      gameSeconds < stunnedUntil ||
      forcedToMoney ||
      rageValue < GAME_CONFIG.player.transformCost
    )
      return;
    setRage(rageValue - GAME_CONFIG.player.transformCost);
    transformedUntil = gameSeconds + GAME_CONFIG.player.transformDuration;
  }

  function transformPointerUp(event: PointerEvent) {
    if (event.pointerType === "touch") activateTransform();
  }

  function handleVisibility() {
    if (document.hidden && phase.value === "running") togglePause();
  }

  function handleResize() {
    const rect = world.value?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;
    worldScale = rect.width / GAME_CONFIG.world.width;
    worldWidth = rect.width / worldScale;
    worldHeight = rect.height / worldScale;
    actors.forEach(syncActor);
  }

  function pointerDown(event: PointerEvent) {
    if (phase.value !== "running") return;
    joystickPointer = event.pointerId;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    joystickPosition.active = true;
    updateJoystick(event);
  }

  function updateJoystick(event: PointerEvent) {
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
    const safeSeconds = Math.max(0, Math.floor(seconds));
    const minutes = Math.floor(safeSeconds / 60)
      .toString()
      .padStart(2, "0");
    const remainder = (safeSeconds % 60).toString().padStart(2, "0");
    return `${minutes}:${remainder}`;
  }

  onMounted(() => {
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
    stopBackgroundMusic();
    stopSoundEffects();
    if (audioContext) {
      audioContext.close().catch((error: unknown) => {
        console.warn("音效上下文关闭失败", error);
      });
    }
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
    joystickElement,
    transformElement,
    controlsObscured,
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
