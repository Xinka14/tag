import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { GAME_CONFIG } from "../gameConfig";
import { useGame } from "./useGame";

vi.mock("vue", async (importOriginal) => ({
  ...(await importOriginal<typeof import("vue")>()),
  onMounted: () => {},
  onUnmounted: () => {},
}));

describe("game end conditions", () => {
  const originalDuration = GAME_CONFIG.gameDurationSeconds;
  const originalSpawns = structuredClone(GAME_CONFIG.spawns);
  const originalPlayer = { ...GAME_CONFIG.player };
  const originalNpcs = structuredClone(GAME_CONFIG.npcs);
  const originalSteering = { ...GAME_CONFIG.steering };
  let frames: Map<number, FrameRequestCallback>;
  let nextFrame: number;
  let timestamp: number;
  let elements: {
    className: string;
    remove: ReturnType<typeof vi.fn>;
    style: { transform: string; setProperty: ReturnType<typeof vi.fn> };
  }[];
  let audioInstances: {
    volume: number;
    loop: boolean;
    currentTime: number;
    addEventListener: ReturnType<typeof vi.fn>;
    play: ReturnType<typeof vi.fn>;
    pause: ReturnType<typeof vi.fn>;
  }[];
  let audioContexts: {
    state: string;
    resume: ReturnType<typeof vi.fn>;
    decodeAudioData: ReturnType<typeof vi.fn>;
    createBufferSource: ReturnType<typeof vi.fn>;
    sources: { start: ReturnType<typeof vi.fn> }[];
  }[];
  let fetchMock: ReturnType<typeof vi.fn>;

  function runFrame() {
    const frame = frames.entries().next().value;
    if (!frame) throw new Error("No animation frame scheduled");
    frames.delete(frame[0]);
    timestamp += 50;
    frame[1](timestamp);
  }

  beforeEach(() => {
    frames = new Map();
    nextFrame = 0;
    timestamp = 1000;
    elements = [];
    audioInstances = [];
    audioContexts = [];
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      const id = ++nextFrame;
      frames.set(id, callback);
      return id;
    });
    vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
    vi.stubGlobal("document", {
      body: { classList: { toggle: vi.fn() } },
      createElement: () => {
        const element = {
          className: "",
          style: { setProperty: vi.fn(), transform: "" },
          classList: { toggle: vi.fn() },
          setAttribute: vi.fn(),
          append: vi.fn(),
          remove: vi.fn(),
          querySelector: () => ({}),
        };
        elements.push(element);
        return element;
      },
    });
    vi.stubGlobal(
      "Audio",
      class {
        volume = 0;
        loop = false;
        currentTime = 0;
        addEventListener = vi.fn();
        play = vi.fn(() => Promise.resolve());
        pause = vi.fn();
        constructor() {
          audioInstances.push(this);
        }
      },
    );
    vi.stubGlobal(
      "AudioContext",
      class {
        state = "suspended";
        destination = {};
        sources: { start: ReturnType<typeof vi.fn> }[] = [];
        resume = vi.fn(() => {
          this.state = "running";
          return Promise.resolve();
        });
        decodeAudioData = vi.fn(async () => ({}) as AudioBuffer);
        createBufferSource = vi.fn(() => {
          const source = {
            buffer: null as AudioBuffer | null,
            connect: vi.fn(),
            start: vi.fn(),
            stop: vi.fn(),
            disconnect: vi.fn(),
            addEventListener: vi.fn(),
          };
          this.sources.push(source);
          return source;
        });
        createGain = vi.fn(() => ({
          gain: { value: 0 },
          connect: vi.fn(),
          disconnect: vi.fn(),
        }));
        close = vi.fn(() => Promise.resolve());
        constructor() {
          audioContexts.push(this);
        }
      },
    );
    fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      arrayBuffer: async () => new ArrayBuffer(1),
    }));
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    Object.assign(GAME_CONFIG.player, { speed: 0 });
    for (const npc of Object.values(GAME_CONFIG.npcs)) {
      Object.assign(npc, { speed: 0, triggerRange: 0 });
    }
    Object.assign(GAME_CONFIG.spawns.mom, { x: 0.5, y: 0.5 });
    Object.assign(GAME_CONFIG.spawns.dad, { x: 0.1, y: 0.1 });
    Object.assign(GAME_CONFIG.spawns.sister, { x: 0.9, y: 0.1 });
    Object.assign(GAME_CONFIG.spawns.brother, { x: 0.9, y: 0.9 });
  });

  afterEach(() => {
    Object.assign(GAME_CONFIG, { gameDurationSeconds: originalDuration });
    Object.assign(GAME_CONFIG.player, originalPlayer);
    for (const kind of ["mom", "dad", "sister", "brother"] as const) {
      Object.assign(GAME_CONFIG.spawns[kind], originalSpawns[kind]);
    }
    for (const kind of ["dad", "sister", "brother"] as const) {
      Object.assign(GAME_CONFIG.npcs[kind], originalNpcs[kind]);
    }
    Object.assign(GAME_CONFIG.steering, originalSteering);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("finishes immediately without interrupting the final caught sound and can start a new game", async () => {
    Object.assign(GAME_CONFIG.player, { speed: originalPlayer.speed });
    for (const kind of ["dad", "sister", "brother"] as const) {
      Object.assign(GAME_CONFIG.spawns[kind], { x: 0.75, y: 0.5 });
    }
    const game = useGame();
    game.startGame();
    Object.assign(game.joystickPosition, { active: true, x: 1, y: 0 });
    for (let frame = 0; frame < 50 && game.phase.value === "running"; frame++) runFrame();

    expect(game.caught.value).toEqual(["dad", "sister", "brother"]);
    expect(game.phase.value).toBe("finished");
    expect(game.elapsed.value).toBe(GAME_CONFIG.gameDurationSeconds - 1);
    expect(frames.size).toBe(0);
    await vi.waitFor(() => expect(audioContexts[0].sources).toHaveLength(3));
    expect(audioContexts[0].sources.every((source) => source.start.mock.calls.length === 1)).toBe(
      true,
    );

    game.startGame();
    expect(game.phase.value).toBe("running");
    expect(game.caught.value).toEqual([]);
    expect(frames.size).toBe(1);
  });

  it("preloads sound effects into one audio context and reuses it", async () => {
    Object.assign(GAME_CONFIG.spawns.sister, { x: 0.5672, y: 0.5 });
    Object.assign(GAME_CONFIG.npcs.sister, { triggerRange: 175 });
    const game = useGame();
    game.startGame();

    expect(audioContexts).toHaveLength(1);
    expect(audioContexts[0].resume).toHaveBeenCalledOnce();
    runFrame();
    await vi.waitFor(() => expect(audioContexts[0].sources[0]?.start).toHaveBeenCalledWith(0));

    expect(audioContexts[0].decodeAudioData).toHaveBeenCalledTimes(6);
    game.restartGame();
    expect(audioContexts).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(6);
  });

  it("does not set cooldown display styles on NPCs or clones", () => {
    Object.assign(GAME_CONFIG.spawns.sister, { x: 0.5672, y: 0.5 });
    Object.assign(GAME_CONFIG.npcs.sister, { triggerRange: 175 });
    const game = useGame();
    game.startGame();
    runFrame();

    const npcs = elements.filter(
      (element) => element.className.startsWith("actor ") && element.className !== "actor mom",
    );
    expect(npcs).toHaveLength(5);
    expect(
      npcs.every(
        (element) =>
          !element.style.setProperty.mock.calls.some(([property]) => property === "--cooldown"),
      ),
    ).toBe(true);
  });

  it("does not finish when only a clone or some real NPCs are caught", () => {
    Object.assign(GAME_CONFIG.spawns.dad, GAME_CONFIG.spawns.mom);
    Object.assign(GAME_CONFIG.spawns.sister, { x: 0.5672, y: 0.5 });
    Object.assign(GAME_CONFIG.npcs.sister, { triggerRange: 175 });
    const game = useGame();
    game.startGame();
    runFrame();

    expect(game.caught.value).toEqual(["dad"]);
    expect(game.rage.value).toBe(GAME_CONFIG.npcs.sister.cloneRage * 2);
    expect(game.phase.value).toBe("running");
    expect(frames.size).toBe(1);
  });

  it("removes existing clones when the real sister is caught", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.75);
    Object.assign(GAME_CONFIG.spawns.sister, { x: 0.56, y: 0.5 });
    Object.assign(GAME_CONFIG.npcs.sister, { triggerRange: 175 });
    const game = useGame();
    game.startGame();
    runFrame();

    const clones = elements.filter((element) => element.className === "actor sister clone");
    expect(clones).toHaveLength(2);
    expect(clones.every((clone) => clone.remove.mock.calls.length === 0)).toBe(true);

    Object.assign(GAME_CONFIG.player, { speed: 400 });
    Object.assign(game.joystickPosition, { active: true, x: 1, y: 0 });
    runFrame();

    expect(game.caught.value).toEqual(["sister"]);
    expect(game.phase.value).toBe("running");
    expect(game.rage.value).toBe(0);
    for (const clone of clones) expect(clone.remove).toHaveBeenCalledOnce();
  });

  it("does not catch clones removed alongside the sister in the same frame", () => {
    Object.assign(GAME_CONFIG.player, { radius: 50 });
    Object.assign(GAME_CONFIG.spawns.sister, GAME_CONFIG.spawns.mom);
    const game = useGame();
    game.startGame();
    runFrame();

    const clones = elements.filter((element) => element.className === "actor sister clone");
    expect(clones).toHaveLength(2);
    expect(game.caught.value).toEqual(["sister"]);
    expect(game.rage.value).toBe(0);
    for (const clone of clones) expect(clone.remove).toHaveBeenCalledOnce();
  });

  it("still finishes when the countdown expires", () => {
    Object.assign(GAME_CONFIG, { gameDurationSeconds: 0.1 });
    const game = useGame();
    game.startGame();
    runFrame();
    runFrame();
    runFrame();

    expect(game.caught.value).toEqual([]);
    expect(game.elapsed.value).toBe(0);
    expect(game.phase.value).toBe("finished");
    expect(frames.size).toBe(0);
  });

  it("fades controls near NPCs and restores them when NPCs move away", () => {
    const game = useGame();
    const worldRect = { left: 100, top: 50, width: 1000, height: 560 };
    let joystickRect = { left: 170, right: 230, top: 75, bottom: 135 };
    let transformRect = { left: 570, right: 630, top: 300, bottom: 360 };
    game.world.value = Object.assign(document.createElement("div"), {
      getBoundingClientRect: () => worldRect,
      append: vi.fn(),
    });
    game.joystickElement.value = Object.assign(document.createElement("div"), {
      getBoundingClientRect: () => joystickRect,
    });
    game.transformElement.value = Object.assign(document.createElement("button"), {
      getBoundingClientRect: () => transformRect,
    });

    game.startGame();
    runFrame();
    expect(game.controlsObscured).toEqual({ joystick: true, transform: false });

    joystickRect = { left: 570, right: 630, top: 300, bottom: 360 };
    transformRect = { left: 970, right: 1030, top: 490, bottom: 550 };
    runFrame();
    expect(game.controlsObscured).toEqual({ joystick: false, transform: true });

    game.restartGame();
    expect(game.controlsObscured).toEqual({ joystick: false, transform: false });
  });

  it("escapes a corner while mom is stunned without running into her", () => {
    Object.assign(GAME_CONFIG.spawns.mom, { x: 0.12, y: 100 / 560 });
    Object.assign(GAME_CONFIG.spawns.dad, { x: 0.024, y: 24 / 560 });
    Object.assign(GAME_CONFIG.spawns.brother, { x: 0.18, y: 100 / 560 });
    Object.assign(GAME_CONFIG.npcs.dad, { speed: originalNpcs.dad.speed });
    Object.assign(GAME_CONFIG.npcs.brother, { triggerRange: 100 });
    const game = useGame();
    game.startGame();
    runFrame();
    expect(game.rage.value).toBe(GAME_CONFIG.npcs.brother.hitRage);

    for (let frame = 0; frame < 35; frame++) runFrame();

    const dad = elements.find((element) => element.className === "actor dad");
    const position = dad?.style.transform.match(/translate3d\(([\d.]+)px, ([\d.]+)px/);
    expect(position).toBeTruthy();
    const x = Number(position?.[1]);
    const y = Number(position?.[2]);
    expect(Math.hypot(x - 120, y - 100)).toBeGreaterThan(220);
    expect(x).toBeGreaterThan(300);
    expect(game.caught.value).not.toContain("dad");
  });

  it("uses normal steering again as soon as the stun expires", () => {
    Object.assign(GAME_CONFIG.spawns.mom, { x: 0.12, y: 100 / 560 });
    Object.assign(GAME_CONFIG.spawns.dad, { x: 0.024, y: 24 / 560 });
    Object.assign(GAME_CONFIG.spawns.brother, { x: 0.18, y: 100 / 560 });
    Object.assign(GAME_CONFIG.npcs.dad, { speed: originalNpcs.dad.speed });
    Object.assign(GAME_CONFIG.npcs.brother, { triggerRange: 100, stunDuration: 0.05 });
    const stunnedGame = useGame();
    stunnedGame.startGame();
    runFrame();
    runFrame();
    const stunnedDad = elements.find((element) => element.className === "actor dad");
    const positionAfterExpiry = stunnedDad?.style.transform;

    frames.clear();
    elements = [];
    Object.assign(GAME_CONFIG.npcs.brother, { triggerRange: 0 });
    const normalGame = useGame();
    normalGame.startGame();
    runFrame();
    runFrame();
    const normalDad = elements.find((element) => element.className === "actor dad");
    expect(normalDad?.style.transform).toBe(positionAfterExpiry);
  });

  it("uses normal steering if money can still move a stunned mom", () => {
    Object.assign(GAME_CONFIG.spawns.mom, { x: 0.12, y: 100 / 560 });
    Object.assign(GAME_CONFIG.spawns.dad, { x: 0.024, y: 24 / 560 });
    Object.assign(GAME_CONFIG.spawns.brother, { x: 0.18, y: 100 / 560 });
    Object.assign(GAME_CONFIG.npcs.dad, { speed: originalNpcs.dad.speed, triggerRange: 150 });
    Object.assign(GAME_CONFIG.npcs.brother, { triggerRange: 100 });
    const stunnedGame = useGame();
    stunnedGame.startGame();
    runFrame();
    runFrame();
    const stunnedDad = elements.find((element) => element.className === "actor dad");
    const positionWithStun = stunnedDad?.style.transform;
    expect(stunnedGame.rage.value).toBe(GAME_CONFIG.npcs.brother.hitRage);

    frames.clear();
    elements = [];
    Object.assign(GAME_CONFIG.npcs.brother, { triggerRange: 0 });
    const normalGame = useGame();
    normalGame.startGame();
    runFrame();
    runFrame();
    const normalDad = elements.find((element) => element.className === "actor dad");
    expect(normalDad?.style.transform).toBe(positionWithStun);
  });

  it("keeps an NPC still when steering forces nearly cancel", () => {
    Object.assign(GAME_CONFIG.steering, {
      player: 0,
      wall: 2.5,
      deadZone: 0.15,
      wander: 0.46,
      wanderJitter: 0,
    });
    Object.assign(GAME_CONFIG.spawns.dad, {
      x: (115 * (1 - 0.46 / 2.5)) / GAME_CONFIG.world.width,
      y: 0.5,
    });
    const game = useGame();
    game.startGame();
    const dad = elements.find((element) => element.className === "actor dad");
    const initialPosition = dad?.style.transform;

    runFrame();
    runFrame();

    expect(dad?.style.transform).toBe(initialPosition);
  });

  it("moves an NPC more slowly when steering forces are weak", () => {
    Object.assign(GAME_CONFIG.steering, {
      player: 0,
      wall: 2.5,
      deadZone: 0.15,
      wander: 0.46,
      wanderJitter: 0,
    });
    Object.assign(GAME_CONFIG.spawns.dad, {
      x: (115 * (1 - 0.76 / 2.5)) / GAME_CONFIG.world.width,
      y: 0.5,
    });
    Object.assign(GAME_CONFIG.npcs.dad, { speed: originalNpcs.dad.speed });
    const game = useGame();
    game.startGame();
    const dad = elements.find((element) => element.className === "actor dad");
    const initialPosition = Number(dad?.style.transform.match(/translate3d\(([\d.]+)px/)?.[1]);

    runFrame();
    runFrame();

    const finalPosition = Number(dad?.style.transform.match(/translate3d\(([\d.]+)px/)?.[1]);
    expect(finalPosition - initialPosition).toBeGreaterThan(0);
    expect(finalPosition - initialPosition).toBeLessThan(3);
  });
});
