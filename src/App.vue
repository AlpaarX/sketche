<script setup>
import { ref, watch, onMounted, computed } from "vue";

const canvas = ref(null);
const ctx = ref(null);

const isDrawing = ref(false);
const tool = ref("brush"); // 'brush' | 'eraser'
const pages = ref([]); // Array of ImageData
const currentPageIndex = ref(0);

// Brush settings
const brushSize = ref(4);
const brushColor = ref("white");
const eraserSize = ref(100);

// Show selected tool cursor overlay
const cursorX = ref(0);
const cursorY = ref(0);
const showCursor = ref(false);

function handleMouseEnter() {
  showCursor.value = true;
}

function handleMouseLeave() {
  showCursor.value = false;
}

const cursorStyle = computed(() => ({
  left: `${cursorX.value}px`,
  top: `${cursorY.value}px`,
  width: `${tool.value === "eraser" ? eraserSize.value : 2 * 4}px`,
  height: `${tool.value === "eraser" ? eraserSize.value : 2 * 4}px`,
  transform: "translate(-50%, -50%)",
}));

function handleMouseMove(e) {
  cursorX.value = e.clientX;
  cursorY.value = e.clientY;
  draw(e);
}

onMounted(() => {
  // Set canvas size based on container
  const canvasEl = canvas.value;
  canvasEl.width = canvasEl.offsetWidth;
  canvasEl.height = canvasEl.offsetHeight;
  ctx.value = getCurrentContext();
});

function setTool(t) {
  tool.value = t;
}

function getCurrentContext() {
  return canvas.value.getContext("2d");
}

let lastX = 0;
let lastY = 0;

function startDrawing(e) {
  isDrawing.value = true;
  lastX = e.offsetX;
  lastY = e.offsetY;
}

function draw(e) {
  if (!isDrawing.value) return;
  const x = e.offsetX;
  const y = e.offsetY;
  const ctx = getCurrentContext();

  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.lineTo(e.offsetX, e.offsetY);
  ctx.strokeStyle = tool.value === "eraser" ? "#171717" : brushColor.value;
  ctx.lineWidth = tool.value === "eraser" ? eraserSize.value : brushSize.value;

  ctx.beginPath();
  ctx.moveTo(lastX, lastY);
  ctx.lineTo(x, y);
  ctx.stroke();

  lastX = x;
  lastY = y;
}

function stopDrawing() {
  if (!isDrawing.value) return;
  isDrawing.value = false;
  const ctx = getCurrentContext();
  ctx.closePath();
  saveCurrentPage();
}

function clearCanvas() {
  const ctx = getCurrentContext();
  ctx.clearRect(0, 0, canvas.value.width, canvas.value.height);
  saveCurrentPage();
}

function saveCurrentPage() {
  const ctx = getCurrentContext({ willReadFrequently: true });
  const data = ctx.getImageData(0, 0, canvas.value.width, canvas.value.height);
  pages.value[currentPageIndex.value] = data;
}

function loadPage(index) {
  const ctx = getCurrentContext();
  const data = pages.value[index];
  ctx.clearRect(0, 0, canvas.value.width, canvas.value.height);
  if (data) {
    ctx.putImageData(data, 0, 0);
  }
}

function addPage() {
  pages.value.push(null);
  currentPageIndex.value = pages.value.length - 1;
}

watch(currentPageIndex, (newIndex) => {
  loadPage(newIndex);
});

onMounted(() => {
  ctx.value = getCurrentContext();
  addPage();
});
</script>

<template>
  <div class="flex h-screen w-screen bg-neutral-900">
    <!-- Left Sidebar: Controls -->
    <div class="w-min bg-neutral-900 flex flex-col items-center">
      <button
        class="w-full p-4 hover:bg-neutral-800 text-4xl"
        :class="tool === 'brush' ? 'bg-neutral-800' : 'bg-neutral-900'"
        @click="setTool('brush')"
      >
        ✏️
      </button>
      <button
        class="w-full p-4 hover:bg-neutral-800 text-4xl"
        :class="tool === 'eraser' ? 'bg-neutral-800' : 'bg-neutral-900'"
        @click="setTool('eraser')"
      >
        🧼
      </button>
      <button class="w-full p-4 bg-neutral-900 hover:bg-neutral-800 text-4xl" @click="clearCanvas">🔄</button>
    </div>
    <!-- Cursor Brush Preview -->
    <div v-if="showCursor" :style="cursorStyle" class="pointer-events-none fixed z-50 border border-white rounded-full mix-blend-difference"></div>
    <!-- Canvas Area -->
    <canvas
      ref="canvas"
      class="w-[90%] h-full border-l border-r border-neutral-700"
      @mousedown="startDrawing"
      @mousemove="handleMouseMove"
      @mouseenter="handleMouseEnter"
      @mouseleave="handleMouseLeave"
      @mouseup="stopDrawing"
    ></canvas>

    <!-- Right Sidebar: Pages -->
    <div class="w-full bg-neutral-900 flex flex-col select-none">
      <div class="flex-1 overflow-y-auto">
        <p class="text-center p-4 bg-neutral-900 text-white text-l font-extrabold border-b border-neutral-700">Pages</p>
        <div
          v-for="(p, i) in pages"
          :key="i"
          class="text-center p-4 cursor-pointer hover:bg-neutral-800 text-sm border-b border-neutral-800"
          :class="i === currentPageIndex ? 'bg-neutral-800 font-bold' : 'bg-neutral-900'"
          @click="currentPageIndex = i"
        >
          Page {{ i + 1 }}
        </div>
      </div>
      <button class="w-full p-2 border-t border-neutral-700 text-3xl font-bold hover:bg-neutral-800" @click="addPage">+</button>
    </div>
  </div>
</template>
