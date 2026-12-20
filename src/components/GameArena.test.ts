import { createSSRApp, ref } from "vue";
import { renderToString } from "vue/server-renderer";
import { describe, expect, it, vi } from "vite-plus/test";
import { GAME_CONFIG } from "../gameConfig";
import GameArena from "./GameArena.vue";

describe("game results", () => {
  it("shows elapsed time only when all NPCs have been caught", async () => {
    const formatTime = vi.fn((seconds: number) => `${seconds}秒`);
    const props = {
      worldRef: ref(null),
      joystickRef: ref(null),
      transformRef: ref(null),
      controlsObscured: { joystick: false, transform: false },
      phase: "finished",
      elapsed: GAME_CONFIG.gameDurationSeconds - 12,
      rage: 0,
      caught: ["dad", "sister", "brother"],
      joystickPosition: { x: 0, y: 0, active: false },
      formatTime,
    };

    const victory = await renderToString(createSSRApp(GameArena, props));
    expect(victory).toContain("全部抓到！");
    expect(victory).toContain("用时 12秒");
    expect(formatTime).toHaveBeenCalledWith(12);

    formatTime.mockClear();
    const timeout = await renderToString(
      createSSRApp(GameArena, { ...props, elapsed: 0, caught: ["dad"] }),
    );
    expect(timeout).toContain("时间到！");
    expect(timeout).not.toContain("用时");
    expect(formatTime).not.toHaveBeenCalled();
  });
});
