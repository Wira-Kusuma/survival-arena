# Survival Arena (3D Tactical TPS)

A browser-based 3D third-person shooter (TPS) built with **Three.js**, **Web Audio API**, and **localStorage**—no backend required.

## Features
- **3D Third-Person Combat:** Over-the-shoulder camera, low-poly operators, cover obstacles with collision, enemy AI (including bosses), and 3D particle explosions.
- **Pointer Lock Controls:** 360° mouse aiming, ADS zoom (FOV scaling), tactical dash, jumping, and reloading.
- **Weapons & Armory Store:** Pistol, SMG, Shotgun, and Sniper Rifle, plus upgrades for fire rate, max HP, movement speed, and ammo capacity.
- **3D Lobby Preview:** Interactive low-poly operator showcase synced with your equipped weapon.
- **Offline Progression:** Operator onboarding, ranks, achievements, difficulty modes (`Easy`, `Normal`, `Hard`), and a local leaderboard against rival bots.

## Controls
- **Click Arena:** Lock mouse pointer (360° aim)
- **WASD:** Move
- **Space:** Jump
- **Shift:** Tactical Dash
- **Left Click:** Fire
- **Right Click:** ADS Zoom
- **R:** Reload
- **1–4:** Switch weapons
- **B:** Toggle Armory Store

## Project Structure
- `index.html` — Screens, modals, HUD, and Three.js CDN setup
- `style.css` — Layout, lobby styling, and HUD
- `script.js` — 3D scenes, gameplay loop, audio, and `localStorage` persistence

## Running Locally
Because the app loads Three.js from a CDN and uses Pointer Lock, serve the folder over HTTP rather than opening `index.html` via `file://`:

```bash
# Using VS Code Live Server, or:
npx serve .
