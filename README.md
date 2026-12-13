# Ivy Moon Editor Demo

Double-click `Launch.cmd` in the IvyMoonEngine project folder, or open `index.html` directly in Chrome or Edge with WebGL 2. The editor runs offline without an install or server.

## First edit

1. The supply crate is selected. Drag a colored handle to move it, or drag the crate itself across the ground. Try Snap, then Ctrl Z.
2. Drag a barrel from Content into the viewport. Double-click its tile to spawn it at the center of the view instead. Use F to frame the current selection.
3. Right-click the ground and choose Play from here. F8 ejects into Simulate. Move the barrel and press F8 again to test it. F5 stops and restores the edit layout.
4. To retain a test layout, eject and choose Keep changes. This records the entire layout including current unlocked actor positions. Ctrl Z undoes it. The world snapshot excludes tuning changes and session-only character swaps.
5. Save a prop as a prefab for independent reuse. Placed copies do not update when a template changes.

## Saving the project

Use Project → Link project folder and choose the IvyMoonEngine folder or its `Content` directory. Grant read/write access only to the project folder. Link again after reopening the page. Linking lists existing maps and characters. Double-click a map in Content → Maps to load it. Saving over an existing map asks for confirmation. Project → Save as new scene creates another named map.

Without a link, Ctrl S saves a browser copy and requests a JSON download. Project → Open scene file reloads it. Draft recovery, named maps, tuning and saved prop templates live in local browser storage. Browser storage can be lost when changing folders, profiles or clearing data. Keep JSON backups. To save an existing browser-only prefab or tuning to disk, link and save it again. Photo and mesh editing are outside this version.

## Layout

- Content/Maps holds versioned scene JSON with IDs, names, position in meters, rotation in degrees, scale, visibility, locks and collision.
- Content/Prefabs holds built-in prop definitions and saved .prefab.json templates. The source metadata and procedural mesh builders are separate. Run node Tools/catalog.cjs from the project root after changing built-in JSON to regenerate the bundled startup scene. The starter map stored in Content/catalog.js is independent of live edits.
- Content/Characters holds Viking.glb and any GLBs you choose to copy there. Import GLB previews a player replacement. It does not place a static mesh. Imported models must be chosen again on reload. The built-in model is embedded in Engine/bundled.js to run offline.
- Content/Presets holds .tuning.json files saved in the linked project from F1 during Play.
- Engine contains rendering, physics, combat and animation. Editor contains the scene, panels and viewport. Tests contains gameplay and editor checks. Tools contains optional Node authoring utilities. No Node installation is needed to run the editor.

## Controls

| Action | Control |
|---|---|
| Select / Move / Rotate / Scale | Q / W / E / R |
| Move on ground | Drag prop in Move mode |
| Move on two axes | Drag a colored plane handle in Move mode. Green XZ holds height |
| Scale proportionally in the viewport | Press R and drag the center square |
| Scale proportionally in the Inspector | Enable Lock proportions and edit any Scale field |
| Select multiple objects | Ctrl-click in the Outliner or viewport (Cmd-click on Mac) |
| Rename active object | F2 in Edit or Simulate |
| Resize Outliner | Drag its right divider, or focus the divider and press Left or Right |
| Hide or lock objects | Use the controls on their Outliner rows |
| Fly | Hold right mouse, WASD, Q/E down/up, Shift for speed |
| Orbit around a point | F to frame an object, then Alt + left-drag in the viewport or Landscape |
| Scrub a transform value | Left-drag its Inspector field. Drag slowly for fine changes, or click to type |
| Pan / dolly | Middle drag / scroll |
| Focus / ground selection | F / End |
| Duplicate / remove | Ctrl D or Alt-drag a Move gizmo handle / Delete |
| Undo / redo | Ctrl Z / Ctrl Y |
| Save scene | Ctrl S |
| Play or stop / Simulate or stop | F5 / F6 or toolbar |
| Eject / possess | F8 |
| Play tuning / character preview | F1 / F2 in Play |
| Move / look / jump | WASD / right drag / Space |
| Light / heavy / lock | J / K / Q |
| Target reset / restart | R / T |

## Sculpting terrain

1. In Edit, select **Landscape** above the viewport. Choose **Raise**, **Lower**, **Smooth**, or **Flatten**, then set the brush radius and strength.
2. Drag over the ground to sculpt. Flatten uses the height where you start each stroke. Release the mouse to finish the stroke. Ctrl+Z undoes that stroke.
3. Press **F5** to test the terrain, then stop and save the scene. The terrain is included in the scene JSON. Use **Ground** in the Inspector, or **End**, to reseat a prop after a height change.

The sculptable floor is the current 30 × 30 m playable area, sampled on a 1 m grid. Existing maps start with the original Frostvale terrain.

## Current boundaries

Multi-selection supports moving, duplicating, and deleting props. Rotation, scaling, and prefab saving use one selected object. One player and one training target with position and yaw. Props support XYZ transforms. Axes are world-aligned for movement. Drag the rotation ring to change its angle. Props have approximate box collision with yaw support, and tilted props use enclosing boxes. Grid and snapping are independent. Keep spawns clear of solid objects within the ±15 m gameplay boundary. Distant trees, ground, grass, sky and small stones are procedural scenery. This version supports single-prop prefabs and local editing. Software rendering can be slow. Run with hardware acceleration.

For gameplay QA append ?qa to index.html. Tests/editor.js is an isolated local-server test harness. Only run it in a disposable browser profile and a separate test origin. It exercises file writes in browser-private test storage, never the selected Windows folder.


The browser demo includes Frostvale and an original skinned Viking with six embedded clips. A mouse and keyboard are required for full editor and play controls.
