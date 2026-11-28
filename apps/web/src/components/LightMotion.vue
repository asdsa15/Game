<script setup lang="ts">
import type { MotionVariant } from '../motion-model';

defineProps<{ variant: MotionVariant }>();
</script>

<template>
  <span class="light-motion" :class="`light-motion--${variant}`" aria-hidden="true">
    <span class="light-motion__ring light-motion__ring--outer" />
    <span class="light-motion__ring light-motion__ring--inner" />
    <span class="light-motion__core" />
    <span class="light-motion__slash" />
    <span class="light-motion__spark light-motion__spark--one" />
    <span class="light-motion__spark light-motion__spark--two" />
  </span>
</template>

<style scoped>
.light-motion {
  --motion-color: var(--gold);
  --motion-duration: 800ms;
  position: relative;
  display: inline-grid;
  flex: none;
  place-items: center;
  width: var(--motion-size, 76px);
  max-width: 100%;
  aspect-ratio: 1;
  color: var(--motion-color);
  pointer-events: none;
}

.light-motion span {
  position: absolute;
  display: block;
}

.light-motion__ring {
  inset: 12%;
  border: 1px solid currentColor;
  border-radius: 50%;
  opacity: 0;
}

.light-motion__ring--inner {
  inset: 25%;
  border-style: dashed;
}

.light-motion__core {
  width: 24%;
  aspect-ratio: 1;
  border: 1px solid currentColor;
  background: currentColor;
  opacity: 0;
  transform: rotate(45deg);
}

.light-motion__slash {
  top: 48%;
  left: -8%;
  width: 116%;
  height: 2px;
  background: linear-gradient(90deg, transparent, currentColor, transparent);
  opacity: 0;
  transform: rotate(-18deg) scaleX(0.4);
}

.light-motion__spark {
  top: 18%;
  left: 50%;
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: currentColor;
  opacity: 0;
}

.light-motion__spark--two {
  top: 72%;
  left: 28%;
}

.light-motion__ring--outer {
  animation: motion-ring var(--motion-duration) ease-out both;
}

.light-motion__ring--inner {
  animation: motion-ring-inner var(--motion-duration) ease-out both;
}

.light-motion__core {
  animation: motion-core var(--motion-duration) ease-out both;
}

.light-motion--natal-tier-1 {
  --motion-color: var(--jade);
  --motion-duration: 760ms;
}

.light-motion--natal-tier-2 {
  --motion-color: var(--jade-deep);
  --motion-duration: 840ms;
}

.light-motion--natal-tier-3 {
  --motion-color: var(--gold);
  --motion-duration: 920ms;
}

.light-motion--natal-tier-2 .light-motion__ring--inner,
.light-motion--natal-tier-3 .light-motion__ring--inner,
.light-motion--natal-tier-4 .light-motion__ring--inner {
  animation-delay: 90ms;
}

.light-motion--natal-tier-3 .light-motion__core,
.light-motion--natal-tier-4 .light-motion__core {
  border-radius: 50%;
  animation-delay: 100ms;
}

.light-motion--natal-tier-4 {
  --motion-color: var(--cinnabar);
  --motion-duration: 1080ms;
}

.light-motion--natal-tier-4 .light-motion__spark {
  animation: motion-spark var(--motion-duration) ease-out both;
}

.light-motion--natal-tier-4 .light-motion__spark--two {
  animation-delay: 100ms;
}

.light-motion--break-success {
  --motion-color: var(--jade-deep);
  --motion-duration: 1040ms;
}

.light-motion--break-success .light-motion__ring--inner,
.light-motion--victory .light-motion__ring--inner {
  animation-delay: 100ms;
}

.light-motion--break-fail {
  --motion-color: var(--cinnabar);
  --motion-duration: 760ms;
}

.light-motion--break-fail .light-motion__ring--outer {
  border-radius: 18%;
  animation-name: motion-fail-ring;
}

.light-motion--break-fail .light-motion__core {
  animation-name: motion-fail-core;
}

.light-motion--combo {
  --motion-color: var(--gold);
  --motion-duration: 480ms;
  width: var(--motion-size, 150px);
}

.light-motion--combo .light-motion__slash {
  animation: motion-slash var(--motion-duration) cubic-bezier(0.2, 0.8, 0.2, 1) both;
}

.light-motion--combo .light-motion__spark {
  animation: motion-spark var(--motion-duration) ease-out both;
}

.light-motion--victory {
  --motion-color: var(--gold);
  --motion-duration: 1100ms;
}

.light-motion--victory .light-motion__core {
  border-radius: 50%;
  box-shadow: 0 0 18px currentColor;
}

.light-motion--victory .light-motion__spark {
  animation: motion-spark var(--motion-duration) ease-out both;
}

.light-motion--victory .light-motion__spark--two {
  animation-delay: 120ms;
}

.light-motion--defeat {
  --motion-color: var(--cinnabar);
  --motion-duration: 920ms;
}

.light-motion--defeat .light-motion__ring--outer {
  border-radius: 16%;
  animation-name: motion-fail-ring;
}

.light-motion--defeat .light-motion__core {
  animation-name: motion-fail-core;
}

@keyframes motion-ring {
  0% {
    opacity: 0;
    transform: scale(0.55);
  }
  24% {
    opacity: 0.9;
  }
  100% {
    opacity: 0;
    transform: scale(1.5);
  }
}

@keyframes motion-ring-inner {
  0% {
    opacity: 0;
    transform: scale(1.2) rotate(0deg);
  }
  30% {
    opacity: 0.72;
  }
  100% {
    opacity: 0;
    transform: scale(0.45) rotate(90deg);
  }
}

@keyframes motion-core {
  0% {
    opacity: 0;
    transform: rotate(45deg) scale(0.3);
  }
  35% {
    opacity: 0.88;
  }
  100% {
    opacity: 0;
    transform: rotate(135deg) scale(1.35);
  }
}

@keyframes motion-spark {
  0% {
    opacity: 0;
    transform: translate(0, 8px) scale(0.5);
  }
  30% {
    opacity: 1;
  }
  100% {
    opacity: 0;
    transform: translate(9px, -20px) scale(1);
  }
}

@keyframes motion-slash {
  0% {
    opacity: 0;
    transform: rotate(-18deg) scaleX(0.3);
  }
  28% {
    opacity: 1;
  }
  100% {
    opacity: 0;
    transform: rotate(-18deg) scaleX(1.15);
  }
}

@keyframes motion-fail-ring {
  0% {
    opacity: 0;
    transform: scale(1.15) rotate(-4deg);
  }
  30% {
    opacity: 0.82;
  }
  52% {
    transform: scale(0.96) rotate(2deg);
  }
  100% {
    opacity: 0;
    transform: scale(0.7) rotate(-2deg);
  }
}

@keyframes motion-fail-core {
  0% {
    opacity: 0;
    transform: translateY(-4px) rotate(45deg) scale(0.5);
  }
  34% {
    opacity: 0.8;
  }
  100% {
    opacity: 0;
    transform: translateY(18px) rotate(45deg) scale(0.8);
  }
}

@media (prefers-reduced-motion: reduce) {
  .light-motion span {
    animation: none !important;
  }

  .light-motion__ring--outer,
  .light-motion__core {
    opacity: 0.55;
    transform: none;
  }

  .light-motion__ring--inner,
  .light-motion__slash,
  .light-motion__spark {
    display: none;
  }
}
</style>
