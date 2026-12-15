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
  dad: CHARACTER_ASSETS.dad.normal,
  sister: CHARACTER_ASSETS.sister.normal,
  brother: CHARACTER_ASSETS.brother.normal,
};
</script>

<template>
  <header class="topbar">
    <div class="brand">
      <span class="brand-mark">TAG!</span>
      <span class="brand-copy">追 追 追 <small>家庭追逐战</small></span>
    </div>
    <div class="timer-card">
      <span class="timer-icon">◷</span>
      <span class="timer">{{ formatTime(elapsed) }}</span>
      <span class="timer-caption">游戏时间</span>
    </div>
    <div class="captured-card">
      <span class="captured-label">抓到他们</span>
      <span
        v-for="person in capturedCharacters"
        :key="person"
        class="captured-slot"
        :class="{ captured: caught.includes(person) }"
      >
        <img :src="capturedAssets[person]" :alt="person" />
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
