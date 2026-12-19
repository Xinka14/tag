<script setup lang="ts">
import { CHARACTER_ASSETS } from "../characterAssets";
import type { CharacterId, Phase } from "../gameTypes";

defineProps<{
  elapsed: number;
  caught: CharacterId[];
  phase: Phase;
  pauseLabel: string;
  formatTime: (seconds: number) => string;
}>();

defineEmits<{ togglePause: [] }>();

const capturedCharacters: CharacterId[] = ["dad", "sister", "brother"];
const capturedAssets = {
  dad: CHARACTER_ASSETS.dad,
  sister: CHARACTER_ASSETS.sister,
  brother: CHARACTER_ASSETS.brother,
};
</script>

<template>
  <header class="topbar">
    <div class="brand">
      <span class="brand-mark">来抓我呀</span>
    </div>
    <div class="timer-card">
      <span class="timer-icon">◷</span>
      <span class="timer">{{ formatTime(elapsed) }}</span>
      <span class="timer-caption">倒计时</span>
    </div>
    <div class="captured-card">
      <span
        v-for="person in capturedCharacters"
        :key="person"
        class="captured-slot"
        :class="{ captured: caught.includes(person) }"
      >
        <img
          :src="
            caught.includes(person) ? capturedAssets[person].crying : capturedAssets[person].normal
          "
          :alt="person"
        />
        <i v-if="caught.includes(person)">✓</i>
      </span>
    </div>
    <button
      v-if="phase === 'running' || phase === 'paused'"
      class="pause-button"
      type="button"
      aria-label="暂停游戏"
      @click="$emit('togglePause')"
    >
      <span>{{ phase === "paused" ? "▶" : "Ⅱ" }}</span
      >{{ pauseLabel }}
    </button>
  </header>
</template>
