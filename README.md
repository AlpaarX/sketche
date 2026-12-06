# Sketche

A browser sketchbook for diagrams, quick notes, and hand-drawn ideas. Draw on a dark canvas, arrange your work across pages, and export the view as a PNG.

**[Open Sketche](https://alpaarx.github.io/sketche/)**

![Sketche canvas with a three-step short-film workflow drawn using boxes, arrows, and handwritten labels](docs/screenshots/canvas.webp)

## What you can do

- Sketch with the pen or add rectangles, ellipses, lines, and arrows.
- Write in Playpen Sans directly on the canvas. Double-click existing text to edit it.
- Select, move, and resize strokes, shapes, or text. The eraser removes a whole object, and Undo brings it back.
- Open the top-left menu to switch pages. **+ New page** adds a blank page at the top of the list.
- Pan and zoom around a drawing, then use **Export PNG** to save the visible canvas.

Pages and drawings are saved in the current browser. Export a PNG if you want a copy outside it.

![The page sidebar shows New page above the newest-first list, with resize handles around a selected rectangle](docs/screenshots/pages-and-selection.webp)

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| `V`, `P`, `T`, `E` | Select, pen, text, erase |
| `R`, `O`, `L`, `A` | Rectangle, ellipse, line, arrow |
| `H` or hold `Space` | Pan by dragging |
| `Ctrl` / `⌘` + `Enter` | Finish entering text |
| `Ctrl` / `⌘` + `Z` | Undo. Add `Shift` to redo |
| `Delete` or `Backspace` | Remove the selected object |

Scroll to zoom. Drag an object to move it, or drag one of its corner handles to resize it.

## Run locally

Use Node.js 24 to match the deployment build.

```sh
npm ci
npm run dev
```

Open the URL printed by Vite. To preview a production build, run `npm run build` followed by `npm run preview`.

Sketche uses Vue 3 and Vite. Pushes to `main` publish the app to GitHub Pages. The canvas typeface is [Playpen Sans](https://fonts.google.com/specimen/Playpen+Sans) under the [SIL Open Font License](public/licenses/PlaypenSans-OFL.txt).
