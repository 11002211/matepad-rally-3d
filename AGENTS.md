# Project: MatePad Rally 3D

## Target Platform & Constraints
- Primary device: Huawei MatePad 12 X (2025) — Kirin T92B, Maleoon 920A GPU, 12 GB RAM, 2800x1840 (3:2) 144 Hz IPS display.
- Runtime: Fullscreen browser / PWA (no APK build). Touch-only multi-touch controls (`touch-action: none`); no gamepad or gyroscope requirements.
- Stack: TypeScript + Vite + Three.js (WebGL2 primary).

## Repo Structure & Assets
- `public/models/`: `car_pack.glb` (10 vehicles, ~69.3K tris total), `asti_stradale_89.glb` (~20.9K tris).
- `public/textures/`: 1K PBR JPG sets using OpenGL normal maps (`nor_gl` / `NormalGL`), albedo/color, and roughness.
- `public/hdri/`: 1K equirectangular HDRIs (`kloppenheim_01_puresky_1k.hdr`, `overcast_soil_puresky_1k.hdr`, `belfast_sunset_1k.hdr`, `kloppenheim_06_1k.hdr`).
- Environment props (trees, rocks, barriers, roadside structures) must be procedurally generated using `InstancedMesh`. Do not download or add external assets.

## Architecture & Coding Rules
- Keep modules strictly focused: aim for 150–300 lines per file under `src/`.
- Separate concerns: `engine/`, `physics/`, `terrain/`, `ai/`, `graphics/`, `ui/`, `audio/`.
- Avoid dynamic per-frame allocations inside `requestAnimationFrame` loops; reuse vectors, matrices, and scratch objects.
- Physics runs on a fixed timestep independent of render FPS.
- No AI rubber-banding: NPCs drive using physical braking distance, surface grip, and curvature lookahead.

## Rendering & Performance Targets
- Dynamic resolution scaling (DPR clamped to 0.75–1.0) with 60 FPS and 90–120 FPS profiles.
- Use PMREM IBL from `.hdr` files, ACES Filmic tone mapping, PCFSoftShadowMap with tight shadow frustum following the player car, height fog, and wet-surface roughness/specular modulation instead of expensive planar reflections or volumetric raymarching.
- Use `base: './'` in `vite.config.ts` for GitHub Pages compatibility.

## Verification Rule
- Never run browser automation, Playwright, or screenshot loops.
- After code changes, verify strictly with:
  `npx tsc --noEmit && npm run build`
