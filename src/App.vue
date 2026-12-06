<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref } from "vue";
import { contains, corners, drawObject, hitObject, migrateStrokes, paintDraft, resizeFrame, strokeObject, textFont, textObject, textSize } from "./drawing.js";

const tools = [
  { id: "select", label: "Select", key: "V", icon: "m5 3 14 10-7 1-3 7Z" },
  { id: "hand", label: "Pan", key: "H", icon: "M8 13V7a1.5 1.5 0 0 1 3 0v4-6a1.5 1.5 0 0 1 3 0v6-4a1.5 1.5 0 0 1 3 0v6-3a1.5 1.5 0 0 1 3 0v5a6 6 0 0 1-6 6h-2c-2 0-3-1-4-2l-3-4a1.5 1.5 0 0 1 2-2l3 2" },
  { id: "brush", label: "Pen", key: "P", icon: "m5 16-1 4 4-1L19 8a2 2 0 0 0-3-3ZM14 7l3 3" },
  { id: "rectangle", label: "Rectangle", key: "R", icon: "M6 5h12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z" },
  { id: "ellipse", label: "Ellipse", key: "O", icon: "M21 12c0 4-4 7-9 7s-9-3-9-7 4-7 9-7 9 3 9 7Z" },
  { id: "arrow", label: "Arrow", key: "A", icon: "M4 12h15m-6-6 6 6-6 6" },
  { id: "line", label: "Line", key: "L", icon: "M4 20 20 4" },
  { id: "text", label: "Text", key: "T", icon: "M4 7V4h16v3m-8-3v16m-4 0h8" },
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

const storageKey = "sketche.pages.v2";
function restorePages() {
  for (const key of [storageKey, "sketche.pages.v1"]) {
    try {
      const stored = JSON.parse(localStorage.getItem(key));
      if (Array.isArray(stored?.pages) && stored.pages.length && stored.pages.every((item) =>
        Number.isSafeInteger(item?.id) && (Array.isArray(item.objects) || Array.isArray(item.strokes)))) {
        return {
          current: stored.current,
          pages: stored.pages.map((item) => ({ id: item.id, objects: item.objects ?? migrateStrokes(item.strokes) })),
        };
      }
    } catch { /* A fresh canvas also works when storage is unavailable. */ }
  }
  return { pages: [{ id: 1, objects: [] }], current: 1 };
}
const restored = restorePages();
let updatedTextBounds = false;
if (document.fonts.check(textFont)) {
  const measure = document.createElement("canvas").getContext("2d");
  for (const item of restored.pages) {
    item.objects = item.objects.map((object) => {
      if (object.tool !== "text" || object.typeface === "Caveat") return object;
      updatedTextBounds = true;
      return textObject(measure, object.text, object.frame, object);
    });
  }
}
const pages = ref(restored.pages);
const current = ref(pages.value.some((page) => page.id === restored.current) ? restored.current : pages.value[0].id);
const page = computed(() => pages.value.find((item) => item.id === current.value));
const sidebar = ref(false);
const menuButton = ref(null);
const newPageButton = ref(null);
const canvas = ref(null);
const textInput = ref(null);
const textEdit = ref(null);
const selected = ref("brush");
const selectedObject = ref(null);
const spaceHeld = ref(false);
const panning = ref(false);
const zoom = ref(1);
const cursor = ref(null);
const selectionCursor = ref("default");
const history = new Map();
const undoCount = ref(0);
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

function drawSelection(ctx, frame) {
  const unit = 1 / zoom.value;
  ctx.lineWidth = unit;
  ctx.strokeStyle = "#c4bcfa";
  ctx.fillStyle = "#24222e";
  ctx.strokeRect(frame.x, frame.y, frame.width, frame.height);
  for (const corner of corners(frame)) {
    ctx.fillRect(corner.x - 4 * unit, corner.y - 4 * unit, 8 * unit, 8 * unit);
    ctx.strokeRect(corner.x - 4 * unit, corner.y - 4 * unit, 8 * unit, 8 * unit);
  }
}

function render(showSelection = true) {
  const element = canvas.value;
  if (!element) return;
  const ctx = element.getContext("2d");
  ctx.resetTransform();
  ctx.clearRect(0, 0, element.width, element.height);
  ctx.setTransform(pixelRatio * zoom.value, 0, 0, pixelRatio * zoom.value, origin.x * pixelRatio, origin.y * pixelRatio);
  for (const object of page.value.objects) {
    if (action?.removed?.has(object.id) || textEdit.value?.object?.id === object.id) continue;
    drawObject(ctx, action?.preview?.id === object.id ? action.preview : object);
  }
  if (action?.stroke) paintDraft(ctx, action.stroke);
  if (showSelection && selected.value === "select" && !textEdit.value) {
    const object = action?.preview ?? page.value.objects.find((item) => item.id === selectedObject.value);
    if (object) drawSelection(ctx, object.frame);
  }
}

function pageHistory() {
  if (!history.has(current.value)) history.set(current.value, { undo: [], redo: [] });
  return history.get(current.value);
}
function updateHistory() {
  const past = pageHistory();
  undoCount.value = past.undo.length;
  redoCount.value = past.redo.length;
}
function selectPage(id) {
  if (id === current.value || action) return;
  closeText(true);
  current.value = id;
  selectedObject.value = null;
  origin = { x: 0, y: 0 };
  zoom.value = 1;
  selectionCursor.value = "default";
  updateHistory();
  render();
  persist();
}

function newPage() {
  if (action) return;
  const id = pages.value[0].id + 1;
  pages.value.unshift({ id, objects: [] });
  selectPage(id);
}

function commitObjects(objects) {
  const past = pageHistory();
  past.undo.push(page.value.objects);
  if (past.undo.length > 80) past.undo.shift();
  past.redo.length = 0;
  page.value.objects = objects;
  updateHistory();
  render();
  persist();
}

function stepHistory(direction) {
  if (action || textEdit.value) return;
  const past = pageHistory();
  const objects = past[direction].pop();
  if (!objects) return;
  past[direction === "undo" ? "redo" : "undo"].push(page.value.objects);
  page.value.objects = objects;
  selectedObject.value = null;
  updateHistory();
  render();
  persist();
}

function deleteSelection() {
  if (selectedObject.value === null || action) return;
  const id = selectedObject.value;
  selectedObject.value = null;
  commitObjects(page.value.objects.filter((item) => item.id !== id));
}

function clearPage() {
  if (action || !page.value.objects.length) return;
  selectedObject.value = null;
  commitObjects([]);
}

function pointAt(x, y) {
  return { x: (x - origin.x) / zoom.value, y: (y - origin.y) / zoom.value };
}

function pointerPosition(event) {
  const { left, top } = canvas.value.getBoundingClientRect();
  return { x: event.clientX - left, y: event.clientY - top };
}

function findAt(point, tolerance = 5 / zoom.value) {
  const ctx = canvas.value.getContext("2d");
  return page.value.objects.findLast((object) => hitObject(ctx, object, point, tolerance));
}
function findHandle(object, point) {
  return object && corners(object.frame).find((corner) => Math.hypot(corner.x - point.x, corner.y - point.y) <= 8 / zoom.value);
}

function changeTool(tool) {
  if (action) return;
  closeText(true);
  selected.value = tool;
  if (tool !== "select") selectedObject.value = null;
  selectionCursor.value = "default";
  render();
}

async function beginText(point, object = null) {
  const source = object?.frame ?? point;
  textEdit.value = {
    object, x: source.x, y: source.y, value: object?.text ?? "",
    left: source.x * zoom.value + origin.x,
    top: source.y * zoom.value + origin.y,
    size: textSize * zoom.value * (object ? object.frame.height / object.bounds.height : 1),
  };
  render();
  await nextTick();
  textInput.value?.focus();
}
function closeText(save) {
  const edit = textEdit.value;
  if (!edit) return;
  textEdit.value = null;
  if (save && edit.value.trim() && edit.value !== edit.object?.text) {
    const object = textObject(canvas.value.getContext("2d"), edit.value, edit, edit.object);
    selected.value = "select";
    selectedObject.value = object.id;
    commitObjects(edit.object ? page.value.objects.map((item) => item.id === object.id ? object : item) : [...page.value.objects, object]);
  } else render();
}

function eraseTo(point) {
  const previous = action.last ?? point;
  const distance = Math.hypot(point.x - previous.x, point.y - previous.y);
  const steps = Math.max(1, Math.ceil(distance * zoom.value / 6));
  for (let i = 1; i <= steps; i++) {
    const hit = findAt({
      x: previous.x + (point.x - previous.x) * i / steps,
      y: previous.y + (point.y - previous.y) * i / steps,
    }, 8 / zoom.value);
    if (hit) action.removed.add(hit.id);
  }
  action.last = point;
}

function pointerDown(event) {
  if (action || (event.button !== 0 && event.button !== 1)) return;
  event.preventDefault();
  if (textEdit.value) {
    closeText(true);
    return;
  }
  canvas.value.focus({ preventScroll: true });
  const { x, y } = pointerPosition(event);
  const point = pointAt(x, y);
  const pan = selected.value === "hand" || spaceHeld.value || event.button === 1;
  if (!pan && selected.value === "text") {
    const hit = findAt(point);
    beginText(point, hit?.tool === "text" ? hit : null);
    return;
  }
  canvas.value.setPointerCapture(event.pointerId);
  action = { id: event.pointerId, start: point };
  if (pan) {
    panning.value = true;
    action.pan = { x: x - origin.x, y: y - origin.y };
  } else if (selected.value === "select") {
    const active = page.value.objects.find((item) => item.id === selectedObject.value);
    const handle = findHandle(active, point);
    const object = handle ? active : findAt(point) ?? (active && contains(active.frame, point) ? active : null);
    selectedObject.value = object?.id ?? null;
    action.object = object;
    action.handle = handle;
    selectionCursor.value = handle ? (handle.right === handle.bottom ? "nwse-resize" : "nesw-resize") : object ? "move" : "default";
  } else if (selected.value === "eraser") {
    action.removed = new Set();
    eraseTo(point);
  } else {
    action.stroke = { tool: selected.value, points: [point] };
  }
  render();
}

function pointerMove(event) {
  const { x, y } = pointerPosition(event);
  const point = pointAt(x, y);
  cursor.value = event.pointerType === "touch" ? null : { x, y };
  if (action?.id !== event.pointerId) {
    if (!action && selected.value === "select") {
      const active = page.value.objects.find((item) => item.id === selectedObject.value);
      const handle = findHandle(active, point);
      selectionCursor.value = handle ? (handle.right === handle.bottom ? "nwse-resize" : "nesw-resize") :
        (active && contains(active.frame, point)) || findAt(point) ? "move" : "default";
    }
    return;
  }
  if (action.pan) {
    origin = { x: x - action.pan.x, y: y - action.pan.y };
  } else if (action.removed) {
    eraseTo(point);
  } else if (action.object) {
    const { object, handle, start } = action;
    const dx = point.x - start.x, dy = point.y - start.y;
    if (dx === 0 && dy === 0) action.preview = null;
    else {
      const frame = handle
        ? resizeFrame(object.frame, handle, { x: handle.x + dx, y: handle.y + dy }, event.shiftKey || object.tool === "text",
            Math.min(8 / zoom.value, object.frame.width, object.frame.height))
        : { ...object.frame, x: object.frame.x + dx, y: object.frame.y + dy };
      action.preview = { ...object, frame };
    }
  } else if (action.stroke) {
    const stroke = action.stroke;
    if (stroke.tool !== "brush") stroke.points[1] = point;
    else {
      const last = stroke.points.at(-1);
      if (last.x !== point.x || last.y !== point.y) stroke.points.push(point);
    }
  }
  render();
}

function pointerUp(event) {
  if (action?.id !== event.pointerId) return;
  if (event.type === "pointerup") pointerMove(event);
  const { stroke, preview, removed } = action;
  action = null;
  panning.value = false;
  if (event.type === "pointerup") {
    if (removed?.size) {
      commitObjects(page.value.objects.filter((item) => !removed.has(item.id)));
      return;
    }
    if (preview) {
      commitObjects(page.value.objects.map((item) => item.id === preview.id ? preview : item));
      return;
    }
    if (stroke) {
      const [start, end] = stroke.points;
      if (stroke.tool === "brush" || (end && Math.hypot(end.x - start.x, end.y - start.y) > 2 / zoom.value)) {
        commitObjects([...page.value.objects, strokeObject(stroke)]);
        return;
      }
    }
  }
  render();
}

function editSelectedText(event) {
  if (selected.value !== "select" || action || textEdit.value) return;
  const { x, y } = pointerPosition(event);
  const point = pointAt(x, y);
  const hit = findAt(point);
  if (hit?.tool === "text") beginText(point, hit);
}

function setZoom(value, x = canvas.value.clientWidth / 2, y = canvas.value.clientHeight / 2) {
  if (action || textEdit.value) return;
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
  render(false);
  ctx.drawImage(canvas.value, 0, 0);
  render();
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
  if (event.key === "Escape" && !action) {
    if (selectedObject.value) {
      selectedObject.value = null;
      render();
    } else if (sidebar.value) {
      sidebar.value = false;
      menuButton.value?.focus();
    }
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
    event.preventDefault();
    stepHistory(event.shiftKey ? "redo" : "undo");
  } else if (!event.ctrlKey && !event.metaKey && !event.altKey) {
    if (event.code === "Space" && event.target?.tagName !== "BUTTON") {
      event.preventDefault();
      spaceHeld.value = true;
    }
    const tool = tools.find((item) => item.key === event.key.toUpperCase());
    if (tool) changeTool(tool.id);
    if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      deleteSelection();
    }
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
  if (updatedTextBounds) persist();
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
      tabindex="0"
      :class="{ 'can-pan': selected === 'hand' || spaceHeld, panning, 'text-cursor': selected === 'text' }"
      :style="{ cursor: selected === 'select' && !spaceHeld && !panning ? selectionCursor : undefined }"
      :aria-label="`Drawing canvas for Page ${current}`"
      @pointerdown="pointerDown"
      @pointermove="pointerMove"
      @pointerup="pointerUp"
      @pointercancel="pointerUp"
      @lostpointercapture="pointerUp"
      @pointerleave="cursor = null"
      @dblclick="editSelectedText"
      @wheel.prevent="wheel"
    ></canvas>
    <div
      v-if="cursor && selected === 'eraser' && !spaceHeld && !panning"
      class="eraser-cursor"
      :style="{ left: cursor.x + 'px', top: cursor.y + 'px', width: '16px', height: '16px' }"
    ></div>

    <textarea
      v-if="textEdit"
      ref="textInput"
      v-model="textEdit.value"
      class="text-input"
      :style="{ left: textEdit.left + 'px', top: textEdit.top + 'px', fontSize: textEdit.size + 'px' }"
      aria-label="Canvas text"
      placeholder="Type text"
      title="Click outside or press Ctrl+Enter to finish"
      wrap="off"
      @blur="closeText(true)"
      @keydown.esc.stop.prevent="closeText(false)"
      @keydown.ctrl.enter.stop.prevent="closeText(true)"
      @keydown.meta.enter.stop.prevent="closeText(true)"
    ></textarea>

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
            @click="changeTool(tool.id)"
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
        <button class="icon-button" type="button" aria-label="Undo" title="Undo" :disabled="!undoCount" @click="stepHistory('undo')">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="icons.undo" /></svg>
        </button>
        <button class="icon-button" type="button" aria-label="Redo" title="Redo" :disabled="!redoCount" @click="stepHistory('redo')">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="icons.redo" /></svg>
        </button>
        <button class="icon-button" type="button" aria-label="Clear page" title="Clear page" :disabled="!page.objects.length" @click="clearPage">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="icons.clear" /></svg>
        </button>
      </div>
    </div>
  </main>
</template>
