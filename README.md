# Ivy Moon Editor

Open index.html in a WebGL 2 browser or double-click Launch.cmd on Windows. The Frostvale starter runs locally. Use a mouse and keyboard for the full editor controls.

## Explore Frostvale

- Select an object in the Outliner and press F to frame it. Hold the right mouse button and use WASD to fly.
- Press Q to box-select. Shift adds objects and Ctrl or Cmd removes them. Press W to move, E to rotate and R to scale. The Inspector offers center, active object and individual pivots.
- Press I to edit one member and Escape to restore the group. Ctrl Z and Ctrl Y include selection changes.
- Click a deferred mesh in Content to load its preview. Double-click or drag to place it.
- Press F5 for Play or Stop, F6 to simulate and F8 to switch between playing and editing a live scene.

## Author a scene

Landscape tools sculpt ground, paint materials and edit snow depth. For snow brushes, enable Surface Interaction and Displace geometry with positive snow depth. Smooth snow protects ridges and trench floors.

Use the Inspector to edit components, linked prefabs, materials, animation, particles, lighting and performance settings. Use Content and the UI workspace to author screens and buttons. Some components need a project callback to provide gameplay behavior.

## Save your work

Use Project → Export scene JSON to keep a copy. Project → Open scene file loads a saved scene. On supported browsers, link a writable project folder for direct saves. Browser drafts can take precedence over the packaged scene. Save important edits before changing scenes.

This repository contains the public editor and the Frostvale starter. It runs without a server or a build step.
