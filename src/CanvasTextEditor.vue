<script setup>
import { computed, onMounted, ref } from "vue";

defineProps({
  left: { type: Number, required: true },
  top: { type: Number, required: true },
  size: { type: Number, required: true },
});
const value = defineModel({ type: String, required: true });
const emit = defineEmits(["commit", "cancel"]);
const input = ref(null);
const draft = ref(value.value);
const selection = ref({ start: value.value.length, end: value.value.length });
const scroll = ref({ x: 0, y: 0 });
const composing = ref(false);
const before = computed(() => draft.value.slice(0, selection.value.end));
const after = computed(() => draft.value.slice(selection.value.end) + "\u200b");

function syncCaret() {
  const textarea = input.value;
  if (!textarea) return;
  draft.value = textarea.value;
  selection.value = { start: textarea.selectionStart, end: textarea.selectionEnd };
  scroll.value = { x: textarea.scrollLeft, y: textarea.scrollTop };
}

function finishComposition() {
  composing.value = false;
  syncCaret();
}

onMounted(() => {
  const textarea = input.value;
  textarea.focus({ preventScroll: true });
  textarea.setSelectionRange(textarea.value.length, textarea.value.length);
  syncCaret();
});
</script>

<template>
  <div
    class="text-editor"
    :class="{ composing }"
    :style="{ '--editor-x': left + 'px', '--editor-y': top + 'px', fontSize: size + 'px' }"
  >
    <div class="text-measure" aria-hidden="true" :style="{ transform: `translate(${-scroll.x}px, ${-scroll.y}px)` }">
      <span v-text="before"></span><span
        :key="selection.end"
        class="caret-anchor"
        :class="{ blinking: !composing && selection.start === selection.end }"
      ></span><span v-text="after"></span>
    </div>
    <textarea
      ref="input"
      v-model="value"
      class="text-input"
      aria-label="Canvas text"
      title="Click outside or press Ctrl+Enter to finish"
      wrap="off"
      @input="syncCaret"
      @selectionchange="syncCaret"
      @select="syncCaret"
      @click="syncCaret"
      @keyup="syncCaret"
      @scroll="syncCaret"
      @compositionstart="composing = true"
      @compositionend="finishComposition"
      @blur="emit('commit')"
      @keydown.esc.stop.prevent="emit('cancel')"
      @keydown.ctrl.enter.stop.prevent="emit('commit')"
      @keydown.meta.enter.stop.prevent="emit('commit')"
    ></textarea>
  </div>
</template>
