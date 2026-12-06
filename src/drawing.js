const ink = "#ecedf5";
export const textSize = 24;
export const textTypeface = "Playpen Sans";
export const textFont = `500 ${textSize}px "${textTypeface}"`;
const canvasTextFont = textFont + ", cursive";
const eraserWidth = 38;
const padding = 2;
const paths = new WeakMap();
const scratch = document.createElement("canvas");

function pathFor(stroke) {
  const { tool, points } = stroke;
  if (paths.has(points)) return paths.get(points);
  const [start] = points;
  const end = points.at(-1);
  const dx = end.x - start.x, dy = end.y - start.y;
  const path = new Path2D();
  const dot = (tool === "brush" || tool === "eraser") && points.length === 1;
  if (dot) path.arc(start.x, start.y, tool === "eraser" ? eraserWidth / 2 : 1.5, 0, 2 * Math.PI);
  else if (tool === "rectangle") path.rect(start.x, start.y, dx, dy);
  else if (tool === "ellipse") path.ellipse(start.x + dx / 2, start.y + dy / 2, Math.abs(dx) / 2, Math.abs(dy) / 2, 0, 0, 2 * Math.PI);
  else {
    path.moveTo(start.x, start.y);
    if (tool === "brush" || tool === "eraser") {
      for (let i = 1; i < points.length; i++) path.lineTo(points[i].x, points[i].y);
    } else {
      path.lineTo(end.x, end.y);
      if (tool === "arrow") {
        const angle = Math.atan2(dy, dx), head = Math.min(15, Math.hypot(dx, dy) / 2);
        for (const side of [-1, 1]) {
          const wing = angle + side * Math.PI / 6;
          path.moveTo(end.x, end.y);
          path.lineTo(end.x - head * Math.cos(wing), end.y - head * Math.sin(wing));
        }
      }
    }
  }
  const geometry = { path, dot };
  paths.set(points, geometry);
  return geometry;
}

function strokePath(ctx, stroke) {
  const { path, dot } = pathFor(stroke);
  ctx.lineWidth = stroke.tool === "eraser" ? eraserWidth : 3;
  ctx.lineCap = ctx.lineJoin = "round";
  if (dot) ctx.fill(path);
  else ctx.stroke(path);
}

function drawSource(ctx, object) {
  if (object.tool === "text") {
    ctx.font = canvasTextFont;
    ctx.textBaseline = "top";
    object.text.split("\n").forEach((line, index) => ctx.fillText(line, 0, index * textSize * 1.25));
  } else strokePath(ctx, object);
}

function transformedSource(ctx, object) {
  const { bounds, frame } = object;
  ctx.translate(frame.x, frame.y);
  ctx.scale(frame.width / bounds.width, frame.height / bounds.height);
  ctx.translate(-bounds.x, -bounds.y);
  ctx.fillStyle = ctx.strokeStyle = ink;
  drawSource(ctx, object);
}

export function drawObject(ctx, object) {
  if (!object.masks?.length) {
    ctx.save();
    transformedSource(ctx, object);
    ctx.restore();
    return;
  }
  // Older pages have partial erasures. Composite each migrated object with its own masks.
  if (scratch.width !== ctx.canvas.width) scratch.width = ctx.canvas.width;
  if (scratch.height !== ctx.canvas.height) scratch.height = ctx.canvas.height;
  const layer = scratch.getContext("2d");
  layer.resetTransform();
  layer.clearRect(0, 0, scratch.width, scratch.height);
  layer.save();
  layer.setTransform(ctx.getTransform());
  transformedSource(layer, object);
  layer.globalCompositeOperation = "destination-out";
  for (const mask of object.masks) strokePath(layer, mask);
  layer.restore();
  ctx.save();
  ctx.resetTransform();
  ctx.drawImage(scratch, 0, 0);
  ctx.restore();
}

export function paintDraft(ctx, stroke) {
  ctx.strokeStyle = ctx.fillStyle = ink;
  drawSource(ctx, stroke);
  // Draft points are mutable while drawing. Use fresh geometry on the next frame.
  paths.delete(stroke.points);
}

function strokeBounds(stroke, margin = padding) {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const { x, y } of stroke.points) {
    left = Math.min(left, x); top = Math.min(top, y);
    right = Math.max(right, x); bottom = Math.max(bottom, y);
  }
  // Arrowheads can extend outside the shaft on either side.
  const extra = stroke.tool === "arrow" ? Math.min(15, Math.hypot(right - left, bottom - top) / 2) : 0;
  left -= margin + extra; top -= margin + extra;
  return { x: left, y: top, width: right - left + margin + extra, height: bottom - top + margin + extra };
}

function newObject(source, bounds) {
  return { ...source, id: crypto.randomUUID(), bounds, frame: { ...bounds } };
}

export const strokeObject = (stroke) => newObject(stroke, strokeBounds(stroke));

export function textObject(ctx, text, point, existing) {
  const lines = text.split("\n");
  ctx.font = canvasTextFont;
  const metrics = lines.map((line) => ctx.measureText(line));
  const overhang = Math.max(0, ...metrics.map((line) => line.actualBoundingBoxLeft));
  const width = Math.max(8, ...metrics.map((line) => Math.max(line.width, line.actualBoundingBoxRight))) + overhang;
  const bounds = { x: -overhang, y: 0, width, height: lines.length * textSize * 1.25 };
  const typeface = document.fonts.check(textFont) ? textTypeface : undefined;
  const object = newObject({ tool: "text", text, typeface }, bounds);
  if (existing) {
    object.id = existing.id;
    object.frame = {
      x: point.x, y: point.y,
      width: bounds.width * existing.frame.width / existing.bounds.width,
      height: bounds.height * existing.frame.height / existing.bounds.height,
    };
  } else {
    object.frame.x = point.x;
    object.frame.y = point.y;
  }
  return object;
}

export function contains(frame, point, tolerance = 0) {
  return point.x >= frame.x - tolerance && point.x <= frame.x + frame.width + tolerance &&
    point.y >= frame.y - tolerance && point.y <= frame.y + frame.height + tolerance;
}

export function hitObject(ctx, object, point, tolerance) {
  if (!contains(object.frame, point, tolerance)) return false;
  const { frame, bounds } = object;
  const sx = frame.width / bounds.width, sy = frame.height / bounds.height;
  const x = (point.x - frame.x) / sx + bounds.x, y = (point.y - frame.y) / sy + bounds.y;
  ctx.save();
  ctx.resetTransform();
  ctx.lineCap = ctx.lineJoin = "round";
  const covers = (stroke, width, includeInterior) => {
    const { path, dot } = pathFor(stroke);
    ctx.lineWidth = width;
    return ((dot || includeInterior) && ctx.isPointInPath(path, x, y)) || ctx.isPointInStroke(path, x, y);
  };
  const hit = (object.tool === "text" ||
    covers(object, 3 + 2 * tolerance / Math.min(sx, sy), ["rectangle", "ellipse"].includes(object.tool))) &&
    !object.masks?.some((mask) => covers(mask, eraserWidth, false));
  ctx.restore();
  return hit;
}

function overlaps(a, b) {
  return a.x <= b.x + b.width && a.x + a.width >= b.x && a.y <= b.y + b.height && a.y + a.height >= b.y;
}

export function migrateStrokes(strokes) {
  const objects = [];
  for (const stroke of strokes) {
    if (stroke.tool === "clear") objects.length = 0;
    else if (stroke.tool === "eraser") {
      const maskBounds = strokeBounds(stroke, eraserWidth / 2);
      for (const object of objects) if (overlaps(object.bounds, maskBounds)) {
        (object.masks ??= []).push(stroke);
      }
    } else if (stroke.points?.length) objects.push(strokeObject(stroke));
  }
  return objects;
}

export function corners(frame) {
  const { x, y, width, height } = frame;
  return [
    { x, y, right: false, bottom: false },
    { x: x + width, y, right: true, bottom: false },
    { x: x + width, y: y + height, right: true, bottom: true },
    { x, y: y + height, right: false, bottom: true },
  ];
}

export function resizeFrame(frame, corner, point, uniform, minSize) {
  const anchorX = frame.x + (corner.right ? 0 : frame.width);
  const anchorY = frame.y + (corner.bottom ? 0 : frame.height);
  const dirX = corner.right ? 1 : -1, dirY = corner.bottom ? 1 : -1;
  let width = (point.x - anchorX) * dirX, height = (point.y - anchorY) * dirY;
  if (uniform) {
    const scale = Math.max(minSize / Math.min(frame.width, frame.height),
      (width * frame.width + height * frame.height) / (frame.width ** 2 + frame.height ** 2));
    width = frame.width * scale;
    height = frame.height * scale;
  } else {
    width = Math.max(minSize, width);
    height = Math.max(minSize, height);
  }
  return { x: anchorX + (corner.right ? 0 : -width), y: anchorY + (corner.bottom ? 0 : -height), width, height };
}
