<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref } from "vue";

const tools = [
  { id: "hand", label: "Pan", key: "H", icon: "M8 13V7a1.5 1.5 0 0 1 3 0v4-6a1.5 1.5 0 0 1 3 0v6-4a1.5 1.5 0 0 1 3 0v6-3a1.5 1.5 0 0 1 3 0v5a6 6 0 0 1-6 6h-2c-2 0-3-1-4-2l-3-4a1.5 1.5 0 0 1 2-2l3 2" },
  { id: "brush", label: "Pen", key: "P", icon: "m5 16-1 4 4-1L19 8a2 2 0 0 0-3-3ZM14 7l3 3" },
  { id: "rectangle", label: "Rectangle", key: "R", icon: "M6 5h12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z" },
  { id: "ellipse", label: "Ellipse", key: "O", icon: "M21 12c0 4-4 7-9 7s-9-3-9-7 4-7 9-7 9 3 9 7Z" },
  { id: "arrow", label: "Arrow", key: "A", icon: "M4 12h15m-6-6 6 6-6 6" },
  { id: "line", label: "Line", key: "L", icon: "M4 20 20 4" },
  { id: "eraser", label: "Eraser", key: "E", icon: "m4 13 9-9a2 2 0 0 1 3 0l4 4a2 2 0 0 1 0 3l-8 8H8l-4-4a2 2 0 0 1 0-2Zm4-4 8 8m-4 2h8" },
];
const icons = {
  pages: "M4 6h16M4 12h16M4 18h16",
  page: "M6 3h8l4 4v14H6Zm8 0v5h4",
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  undo: "m8 6-5 5 5 5m-5-5h11a5 5 0 0 1 5 5v2",
  redo: "m16 6 5 5-5 5m5-5H10a5 5 0 0 0-5 5v2",
  clear: "M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5",
  export: "M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5",
};

const storageKey = "sketche.pages.v1";
function restorePages() {
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey));
    if (Array.isArray(stored?.pages) && stored.pages.length && stored.pages.every((item) =>
      Number.isSafeInteger(item?.id) && Array.isArray(item.strokes))) return stored;
  } catch { /* A fresh canvas also works when storage is unavailable. */ }
  return { pages: [{ id: 1, strokes: [] }], current: 1 };
}
const restored = restorePages();
const pages = ref(restored.pages);
const current = ref(pages.value.some((page) => page.id === restored.current) ? restored.current : pages.value[0].id);
const page = computed(() => pages.value.find((item) => item.id === current.value));
const sidebar = ref(false);
const menuButton = ref(null);
const newPageButton = ref(null);
const canvas = ref(null);
const selected = ref("brush");
const spaceHeld = ref(false);
const panning = ref(false);
const zoom = ref(1);
const cursor = ref(null);
const redoHistory = new Map();
const redoCount = ref(0);
let origin = { x: 0, y: 0 };
let action = null;
let observer;
let pixelRatio = 1;

function persist() {
  try {
    localStorage.setItem(storageKey, JSON.stringify({ pages: pages.value, current: current.value }));
  } catch { /* Retain the session when the browser cannot save it. */ }
}

function resize() {
  const { width, height } = canvas.value.getBoundingClientRect();
  pixelRatio = window.devicePixelRatio || 1;
  canvas.value.width = Math.round(width * pixelRatio);
  canvas.value.height = Math.round(height * pixelRatio);
  render();
}

function paint(ctx, stroke) {
  const { tool, points } = stroke;
  if (tool === "clear") {
    ctx.save();
    ctx.resetTransform();
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.restore();
    return;
  }
  const [start] = points;
  const end = points.at(-1);
  const dx = end.x - start.x, dy = end.y - start.y;
  ctx.globalCompositeOperation = tool === "eraser" ? "destination-out" : "source-over";
  ctx.strokeStyle = ctx.fillStyle = "#ecedf5";
  ctx.lineWidth = tool === "eraser" ? 38 : 3;
  ctx.lineCap = ctx.lineJoin = "round";
  ctx.beginPath();
  if (tool === "brush" || tool === "eraser") {
    if (points.length === 1) {
      ctx.arc(start.x, start.y, ctx.lineWidth / 2, 0, 2 * Math.PI);
      ctx.fill();
      return;
    }
    ctx.moveTo(start.x, start.y);
    for (const point of points.slice(1)) ctx.lineTo(point.x, point.y);
  } else if (tool === "rectangle") {
    ctx.rect(start.x, start.y, dx, dy);
  } else if (tool === "ellipse") {
    ctx.ellipse(start.x + dx / 2, start.y + dy / 2, Math.abs(dx) / 2, Math.abs(dy) / 2, 0, 0, 2 * Math.PI);
  } else {
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(end.x, end.y);
    if (tool === "arrow") {
      const angle = Math.atan2(dy, dx);
      const head = Math.min(15, Math.hypot(dx, dy) / 2);
      for (const side of [-1, 1]) {
        const wing = angle + side * Math.PI / 6;
        ctx.moveTo(end.x, end.y);
        ctx.lineTo(end.x - head * Math.cos(wing), end.y - head * Math.sin(wing));
      }
    }
  }
  ctx.stroke();
}

function render() {
  const element = canvas.value;
  if (!element) return;
  const ctx = element.getContext("2d");
  ctx.resetTransform();
  ctx.clearRect(0, 0, element.width, element.height);
  ctx.setTransform(pixelRatio * zoom.value, 0, 0, pixelRatio * zoom.value, origin.x * pixelRatio, origin.y * pixelRatio);
  for (const stroke of page.value.strokes) paint(ctx, stroke);
  if (action?.stroke) paint(ctx, action.stroke);
}

function selectPage(id) {
  if (id === current.value) return;
  current.value = id;
  redoCount.value = redoHistory.get(id)?.length ?? 0;
  origin = { x: 0, y: 0 };
  zoom.value = 1;
  render();
  persist();
}

function newPage() {
  const id = pages.value[0].id + 1;
  pages.value.unshift({ id, strokes: [] });
  selectPage(id);
}

function record(stroke) {
  page.value.strokes.push(stroke);
  redoHistory.delete(current.value);
  redoCount.value = 0;
  render();
  persist();
}

function undo() {
  if (action || !page.value.strokes.length) return;
  const redo = redoHistory.get(current.value) ?? [];
  redo.push(page.value.strokes.pop());
  redoHistory.set(current.value, redo);
  redoCount.value = redo.length;
  render();
  persist();
}

function redo() {
  const redo = redoHistory.get(current.value);
  if (action || !redo?.length) return;
  page.value.strokes.push(redo.pop());
  redoCount.value = redo.length;
  render();
  persist();
}

function pointAt(x, y) {
  return { x: (x - origin.x) / zoom.value, y: (y - origin.y) / zoom.value };
}

function pointerPosition(event) {
  const { left, top } = canvas.value.getBoundingClientRect();
  return { x: event.clientX - left, y: event.clientY - top };
}

function pointerDown(event) {
  if (action || (event.button !== 0 && event.button !== 1)) return;
  event.preventDefault();
  canvas.value.setPointerCapture(event.pointerId);
  const { x, y } = pointerPosition(event);
  if (selected.value === "hand" || spaceHeld.value || event.button === 1) {
    panning.value = true;
    action = { id: event.pointerId, pan: { x: x - origin.x, y: y - origin.y } };
  } else {
    action = { id: event.pointerId, stroke: { tool: selected.value, points: [pointAt(x, y)] } };
    render();
  }
}

function pointerMove(event) {
  const { x, y } = pointerPosition(event);
  cursor.value = event.pointerType === "touch" ? null : { x, y };
  if (action?.id !== event.pointerId) return;
  if (action.pan) {
    origin = { x: x - action.pan.x, y: y - action.pan.y };
  } else {
    const stroke = action.stroke;
    const next = pointAt(x, y);
    if (stroke.tool === "brush" || stroke.tool === "eraser") stroke.points.push(next);
    else stroke.points[1] = next;
  }
  render();
}

function pointerUp(event) {
  if (action?.id !== event.pointerId) return;
  if (event.type === "pointerup") pointerMove(event);
  const { stroke } = action;
  action = null;
  panning.value = false;
  if (event.type === "pointerup" && stroke) record(stroke);
  else render();
}

function setZoom(value, x = canvas.value.clientWidth / 2, y = canvas.value.clientHeight / 2) {
  if (action) return;
  const anchor = pointAt(x, y);
  zoom.value = Math.max(.25, Math.min(4, value));
  origin = { x: x - anchor.x * zoom.value, y: y - anchor.y * zoom.value };
  render();
}
function wheel(event) {
  const { x, y } = pointerPosition(event);
  setZoom(zoom.value * Math.exp(-event.deltaY * .002), x, y);
}

function exportPage() {
  const image = document.createElement("canvas");
  image.width = canvas.value.width;
  image.height = canvas.value.height;
  const ctx = image.getContext("2d");
  ctx.fillStyle = "#141519";
  ctx.fillRect(0, 0, image.width, image.height);
  ctx.drawImage(canvas.value, 0, 0);
  const filename = `sketche-page-${current.value}.png`;
  image.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
}

function keyDown(event) {
  if (event.target instanceof HTMLElement && /INPUT|TEXTAREA/.test(event.target.tagName)) return;
  if (event.key === "Escape" && sidebar.value) {
    sidebar.value = false;
    menuButton.value?.focus();
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
    event.preventDefault();
    if (event.shiftKey) redo();
    else undo();
  } else if (!event.ctrlKey && !event.metaKey && !event.altKey) {
    if (event.code === "Space" && event.target?.tagName !== "BUTTON") {
      event.preventDefault();
      spaceHeld.value = true;
    }
    const tool = tools.find((item) => item.key === event.key.toUpperCase());
    if (tool) selected.value = tool.id;
  }
}
function keyUp(event) {
  if (event.code === "Space") spaceHeld.value = false;
}
function blur() {
  spaceHeld.value = false;
}
async function toggleSidebar() {
  sidebar.value = !sidebar.value;
  if (sidebar.value) {
    await nextTick();
    newPageButton.value?.focus();
  }
}

onMounted(() => {
  observer = new ResizeObserver(resize);
  observer.observe(canvas.value);
  window.addEventListener("keydown", keyDown);
  window.addEventListener("keyup", keyUp);
  window.addEventListener("blur", blur);
});
onUnmounted(() => {
  observer?.disconnect();
  window.removeEventListener("keydown", keyDown);
  window.removeEventListener("keyup", keyUp);
  window.removeEventListener("blur", blur);
});
</script>

<template>
  <main class="workspace" aria-label="Sketche drawing workspace">
    <canvas
      ref="canvas"
      class="canvas"
      :class="{ 'can-pan': selected === 'hand' || spaceHeld, panning }"
      :aria-label="`Drawing canvas for Page ${current}`"
      @pointerdown="pointerDown"
      @pointermove="pointerMove"
      @pointerup="pointerUp"
      @pointercancel="pointerUp"
      @lostpointercapture="pointerUp"
      @pointerleave="cursor = null"
      @wheel.prevent="wheel"
    ></canvas>
    <div
      v-if="cursor && selected === 'eraser' && !spaceHeld && !panning"
      class="eraser-cursor"
      :style="{ left: cursor.x + 'px', top: cursor.y + 'px', width: zoom * 38 + 'px', height: zoom * 38 + 'px' }"
    ></div>

    <header class="top-bar">
      <button
        ref="menuButton"
        class="icon-button surface pages-toggle"
        type="button"
        title="Pages"
        aria-label="Pages"
        aria-controls="page-sidebar"
        :aria-expanded="sidebar"
        @click="toggleSidebar"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="icons.pages" /></svg>
      </button>
      <div class="tool-group">
        <div class="toolbar surface" role="group" aria-label="Drawing tools">
          <button
            v-for="tool in tools"
            :key="tool.id"
            class="icon-button tool-button"
            type="button"
            :aria-label="tool.label"
            :aria-pressed="selected === tool.id"
            :title="`${tool.label} (${tool.key})`"
            @click="selected = tool.id"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="tool.icon" /></svg>
            <kbd aria-hidden="true">{{ tool.key }}</kbd>
          </button>
        </div>
        <p v-if="selected === 'hand'" class="tool-hint">Drag to pan. Scroll to zoom.</p>
      </div>
      <button class="export-button surface" type="button" @click="exportPage">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="icons.export" /></svg>
        Export PNG
      </button>
    </header>

    <aside v-show="sidebar" id="page-sidebar" class="page-sidebar surface" aria-label="Pages sidebar">
      <button ref="newPageButton" class="new-page-button" type="button" aria-label="+ New page" @click="newPage">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="icons.plus" /></svg>
        New page
      </button>
      <ol class="page-list">
        <li v-for="item in pages" :key="item.id">
          <button type="button" :aria-current="item.id === current ? 'page' : undefined" @click="selectPage(item.id)">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="icons.page" /></svg>
            <span>Page {{ item.id }}</span>
          </button>
        </li>
      </ol>
    </aside>

    <div class="bottom-bar">
      <div class="control-group surface" role="group" aria-label="Canvas zoom">
        <button class="icon-button" type="button" aria-label="Zoom out" title="Zoom out" @click="setZoom(zoom / 1.25)">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="icons.minus" /></svg>
        </button>
        <button class="zoom-value" type="button" title="Reset zoom" @click="setZoom(1)">{{ Math.round(zoom * 100) }}%</button>
        <button class="icon-button" type="button" aria-label="Zoom in" title="Zoom in" @click="setZoom(zoom * 1.25)">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="icons.plus" /></svg>
        </button>
      </div>
      <div class="control-group surface" role="group" aria-label="Drawing history">
        <button class="icon-button" type="button" aria-label="Undo" title="Undo" :disabled="!page.strokes.length" @click="undo">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="icons.undo" /></svg>
        </button>
        <button class="icon-button" type="button" aria-label="Redo" title="Redo" :disabled="!redoCount" @click="redo">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="icons.redo" /></svg>
        </button>
        <button class="icon-button" type="button" aria-label="Clear page" title="Clear page" :disabled="!page.strokes.length" @click="record({ tool: 'clear' })">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="icons.clear" /></svg>
        </button>
      </div>
    </div>
  </main>
</template>
