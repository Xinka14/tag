<script setup lang="ts">
import { computed, type Ref } from "vue";
import { CHARACTER_ASSETS } from "../characterAssets";
import { GAME_CONFIG } from "../gameConfig";
import type { CharacterId, Phase } from "../gameTypes";

const props = defineProps<{
  worldRef: Ref<HTMLDivElement | null>;
  joystickRef: Ref<HTMLDivElement | null>;
  transformRef: Ref<HTMLButtonElement | null>;
  controlsObscured: { joystick: boolean; transform: boolean };
  phase: Phase;
  elapsed: number;
  rage: number;
  caught: CharacterId[];
  joystickPosition: { x: number; y: number; active: boolean };
  formatTime: (seconds: number) => string;
}>();

const caughtNpcs = computed(() => props.caught.filter((person) => person !== "mom"));
const allNpcsCaught = computed(
  () => caughtNpcs.value.length === Object.keys(GAME_CONFIG.npcs).length,
);
const npcNames = { dad: "爸爸", sister: "姐姐", brother: "弟弟" };

defineEmits<{
  startGame: [];
  restartGame: [];
  togglePause: [];
  activateTransform: [];
  transformPointerUp: [event: PointerEvent];
  pointerDown: [event: PointerEvent];
  updateJoystick: [event: PointerEvent];
  pointerUp: [event: PointerEvent];
}>();

function setWorldRef(element: unknown) {
  props.worldRef.value = element instanceof HTMLDivElement ? element : null;
}

function setJoystickRef(element: unknown) {
  props.joystickRef.value = element instanceof HTMLDivElement ? element : null;
}

function setTransformRef(element: unknown) {
  props.transformRef.value = element instanceof HTMLButtonElement ? element : null;
}
</script>

<template>
  <section class="arena" aria-label="游戏地图">
    <div class="field">
      <div class="field-inner">
        <span class="field-center"></span>
        <div :ref="setWorldRef" class="world"></div>
      </div>
    </div>

    <div class="rage-card">
      <span class="rage-flame">🔥</span>
      <div class="rage-copy">
        <div class="rage-heading">
          <span>{{ rage }}<small> / 100</small></span>
        </div>
        <div class="rage-track"><i :style="{ width: rage + '%' }"></i></div>
      </div>
    </div>

    <div
      :ref="setJoystickRef"
      class="joystick"
      :class="{ active: joystickPosition.active, obscured: controlsObscured.joystick }"
      @pointerdown.prevent="$emit('pointerDown', $event)"
      @pointermove.prevent="$emit('updateJoystick', $event)"
      @pointerup.prevent="$emit('pointerUp', $event)"
      @pointercancel.prevent="$emit('pointerUp', $event)"
      @lostpointercapture="$emit('pointerUp', $event)"
    >
      <div class="joystick-ring">
        <span class="joy-tick north">·</span><span class="joy-tick east">·</span>
        <span class="joy-tick south">·</span><span class="joy-tick west">·</span>
        <div
          class="joystick-head"
          :style="{ '--joy-x': joystickPosition.x, '--joy-y': joystickPosition.y }"
        >
          <span>✦</span>
        </div>
      </div>
      <span class="control-caption">按住移动</span>
    </div>

    <button
      :ref="setTransformRef"
      class="transform-button"
      :class="{
        ready: rage >= 100,
        charging: rage > 0 && rage < 100,
        obscured: controlsObscured.transform,
      }"
      :style="{ '--rage': rage + '%' }"
      type="button"
      @pointerup="$emit('transformPointerUp', $event)"
      @click="$emit('activateTransform')"
      aria-label="使用变身技能"
    >
      <span class="transform-label">暴走</span>
      <span class="transform-state">{{ rage >= 100 ? "点击释放" : "怒气未满" }}</span>
    </button>

    <div v-if="phase === 'ready'" class="overlay">
      <div class="dialog start-dialog">
        <img class="start-character" :src="CHARACTER_ASSETS.mom.normal" alt="妈妈" />
        <div>1 vs 3</div>
        <div class="dialog-chips">
          <span><img :src="CHARACTER_ASSETS.dad.normal" alt="爸爸" /></span>
          <span><img :src="CHARACTER_ASSETS.sister.normal" alt="姐姐" /></span>
          <span><img :src="CHARACTER_ASSETS.brother.normal" alt="弟弟" /></span>
        </div>
        <button class="primary-button" @click="$emit('startGame')">
          <span>开始抓人</span><b>→</b>
        </button>
      </div>
    </div>
    <div v-if="phase === 'paused'" class="overlay">
      <div class="dialog compact-dialog">
        <div class="title-emoji">⏸️</div>
        <h2>休息一下</h2>
        <button class="primary-button" @click="$emit('togglePause')">
          <span>继续游戏</span><b>→</b>
        </button>
        <button class="text-button" @click="$emit('restartGame')">重新开始</button>
      </div>
    </div>
    <div v-if="phase === 'finished'" class="overlay">
      <div class="dialog compact-dialog win-dialog">
        <div class="title-emoji">📋</div>
        <h2>本局结算</h2>
        <p>
          {{ allNpcsCaught ? "全部抓到！" : "时间到！" }}抓到 <b>{{ caught.length }}</b> 个人
        </p>
        <p v-if="allNpcsCaught">用时 {{ formatTime(GAME_CONFIG.gameDurationSeconds - elapsed) }}</p>
        <div v-if="caughtNpcs.length" class="win-family">
          <img
            v-for="person in caughtNpcs"
            :key="person"
            :src="CHARACTER_ASSETS[person].crying"
            :alt="npcNames[person]"
          />
        </div>
        <button class="primary-button" @click="$emit('startGame')">
          <span>再玩一次</span><b>↻</b>
        </button>
      </div>
    </div>
  </section>
</template>
