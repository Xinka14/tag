<script setup lang="ts">
import TopBar from "./components/TopBar.vue";
import GameArena from "./components/GameArena.vue";
import { useGame } from "./composables/useGame";

const game = useGame();
</script>

<template>
  <main class="game-shell">
    <div class="game-backdrop"></div>
    <TopBar
      :elapsed="game.elapsed.value"
      :caught="game.caught.value"
      :phase="game.phase.value"
      :pause-label="game.pauseLabel.value"
      :format-time="game.formatTime"
      @toggle-pause="game.togglePause"
    />
    <GameArena
      :world-ref="game.world"
      :phase="game.phase.value"
      :elapsed="game.elapsed.value"
      :rage="game.rage.value"
      :caught="game.caught.value"
      :joystick-position="game.joystickPosition"
      :format-time="game.formatTime"
      @start-game="game.startGame"
      @restart-game="game.restartGame"
      @toggle-pause="game.togglePause"
      @activate-transform="game.activateTransform"
      @transform-pointer-up="game.transformPointerUp"
      @pointer-down="game.pointerDown"
      @update-joystick="game.updateJoystick"
      @pointer-up="game.pointerUp"
    />
    <footer class="bottom-hint">
      <span>✦</span> 小提示：怒气越高，妈妈跑得越快 <span>✦</span>
    </footer>
  </main>
</template>
