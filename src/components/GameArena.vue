<script setup lang="ts">
import type { Ref } from "vue";
import type { CharacterId, Phase } from "../gameTypes";

const props = defineProps<{
  worldRef: Ref<HTMLDivElement | null>;
  phase: Phase;
  elapsed: number;
  rage: number;
  caught: CharacterId[];
  joystickPosition: { x: number; y: number; active: boolean };
  formatTime: (seconds: number) => string;
}>();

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
</script>

<template>
  <section class="arena" aria-label="游戏地图">
    <div class="field">
      <div class="field-inner">
        <span class="corner corner-tl"></span><span class="corner corner-tr"></span>
        <span class="corner corner-bl"></span><span class="corner corner-br"></span>
        <span class="field-center"></span>
        <span class="field-label field-label-one">HOME COURT</span>
        <span class="field-label field-label-two">CATCH ME IF YOU CAN</span>
        <div :ref="setWorldRef" class="world"></div>
      </div>
    </div>
    <div class="field-tip"><span class="tip-dot"></span>抓住全家，妈妈最强！</div>

    <div class="rage-card">
      <span class="rage-face">😤</span>
      <div class="rage-copy">
        <div class="rage-heading">
          <b>妈妈的怒气</b><span>{{ rage }}<small> / 100</small></span>
        </div>
        <div class="rage-track"><i :style="{ width: rage + '%' }"></i></div>
      </div>
      <span class="rage-flame">🔥</span>
    </div>

    <div
      class="joystick"
      :class="{ active: joystickPosition.active }"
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
      class="transform-button"
      :class="{ ready: rage >= 100, charging: rage > 0 && rage < 100 }"
      :style="{ '--rage': rage + '%' }"
      type="button"
      @pointerup="$emit('transformPointerUp', $event)"
      @click="$emit('activateTransform')"
      aria-label="使用变身技能"
    >
      <span class="transform-aura"></span><span class="transform-icon">⚡</span>
      <span class="transform-label">暴走变身</span>
      <span class="transform-state">{{ rage >= 100 ? "点击释放" : "怒气未满" }}</span>
    </button>

    <div v-if="phase === 'ready'" class="overlay">
      <div class="dialog start-dialog">
        <div class="dialog-eyebrow"><span>✦</span> FAMILY TAG <span>✦</span></div>
        <div class="title-emoji">👩🏻‍🦰</div>
        <h1>今天谁也别想跑！</h1>
        <p>用摇杆追上爸爸、姐姐和弟弟<br />抓到全家，就是妈妈的胜利！</p>
        <div class="dialog-chips"><span>👨🏻 爸爸</span><span>👧🏻 姐姐</span><span>👦🏻 弟弟</span></div>
        <button class="primary-button" @click="$emit('startGame')">
          <span>开始抓人</span><b>→</b>
        </button>
        <span class="dialog-foot">移动端推荐横屏游玩</span>
      </div>
    </div>
    <div v-if="phase === 'paused'" class="overlay">
      <div class="dialog compact-dialog">
        <div class="title-emoji">⏸️</div>
        <h2>休息一下</h2>
        <p>全家都在等你继续追哦</p>
        <button class="primary-button" @click="$emit('togglePause')">
          <span>继续游戏</span><b>→</b>
        </button>
        <button class="text-button" @click="$emit('restartGame')">重新开始</button>
      </div>
    </div>
    <div v-if="phase === 'won'" class="overlay">
      <div class="dialog compact-dialog win-dialog">
        <div class="title-emoji">🏆</div>
        <div class="dialog-eyebrow">MISSION COMPLETE</div>
        <h2>全家都被抓到啦！</h2>
        <p>
          妈妈今天是追逐冠军<br />用时 <b>{{ formatTime(elapsed) }}</b>
        </p>
        <div class="win-family">👩🏻‍🦰　👨🏻　👧🏻　👦🏻</div>
        <button class="primary-button" @click="$emit('startGame')">
          <span>再玩一次</span><b>↻</b>
        </button>
      </div>
    </div>
  </section>
</template>
