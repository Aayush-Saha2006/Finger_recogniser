# 🖐️ Cyber-Count: Real-Time AI Finger Counter & Gesture Tracker

> **Cyberpunk Glassmorphism Edition** — A high-performance, browser-based web application that detects hand landmarks in real time using your webcam, overlays a futuristic glowing hand skeleton, accurately counts extended fingers per hand (0–5) and combined total (0–10), classifies gestures, and provides interactive controls with synthesized audio feedback.

---

## ⚡ Features

- **🚀 100% Client-Side & Zero-Build**: Built with plain **HTML5**, **CSS3**, and vanilla **ES6 JavaScript**. Uses MediaPipe Hands via CDN script tags — no `npm install`, bundlers, or backend required!
- **📐 Rotation & Tilt-Invariant Finger Counting**: Combines vertical joint positioning with Euclidean distance ratios relative to the wrist and MCP joints. Detects 5 extended fingers accurately even when hands are rotated, angled, or tilted.
- **🔄 Selfie Camera Mirror Correction**: Includes an active Selfie Mode toggle (`scaleX(-1)`) that correctly maps raw MediaPipe predictions to your physical **Left** and **Right** hands.
- **⏸️ Start / Stop Process Toggle**: Dedicated header and sidebar control buttons to pause and resume camera detection and ML frame processing on demand.
- **✌️ AI Gesture Classification**: Recognizes multi-finger gestures live:
  - 🖐️ **Open Hand** (5)
  - ✊ **Fist** (0)
  - ✌️ **Peace Sign** (2)
  - 👍 **Thumbs Up** (1)
  - 🤘 **Rock / Metal** (2)
  - 👆 **Pointing** (1)
  - 🤙 **Call Me** (2)
  - 👌 **OK Sign** (3)
- **🎨 Ultra-Glassmorphism HUD**: Translucent frosted panels (`backdrop-filter: blur(16px)`), specular border highlights, custom Google Fonts (`Orbitron`, `Outfit`), and reactive ambient background lighting.
- **🔮 Customizable Skeleton Overlays**: Switch between 4 visual themes:
  - ⚡ **Cyber Neon** (Cyan/Magenta glow)
  - ☣️ **Matrix Laser** (Neon green mesh)
  - 🔮 **Plasma Purple** (High-intensity purple pulse)
  - ⚪ **Minimalist Dots** (Clean joint markers)
- **🔊 Web Audio API Sound FX**: Native browser-synthesized audio tones on count changes — zero external audio assets needed.
- **📸 Snapshot Capture Tool**: Merges video stream and skeleton overlay canvas into a high-resolution PNG image download.
- **📊 Real-Time Telemetry**: Tracks live FPS, processing latency (ms), left/right hand counters, peak count achieved, and total frames processed.

---

## 🚀 Quick Start Guide

Because webcam access via `navigator.mediaDevices.getUserMedia()` requires a **secure context** (`localhost` or HTTPS), open the project using a local HTTP web server rather than opening `index.html` directly via `file://`.

### Prerequisites
- Any modern web browser (Chrome, Edge, Firefox, Brave, Safari)
- Python 3 OR Node.js installed

### Option A: Running with Python (Recommended)
```bash
# Navigate to project directory
cd "path/to/finger recogniser"

# Start Python HTTP server on port 8080
python -m http.server 8080
```
Open your browser and navigate to: **`http://localhost:8080`**

### Option B: Running with Node.js / serve
```bash
npx -y serve -l 8080
```
Open your browser and navigate to: **`http://localhost:8080`**

---

## 📁 File Structure

```
finger-recogniser/
├── index.html       # Single-page HTML structure, MediaPipe CDN script tags, HUD layout
├── style.css        # Glassmorphism design system, neon glow effects, responsive grid
├── script.js        # MediaPipe engine, tilt-invariant counting math, gesture classifier, Web Audio FX
└── README.md        # Comprehensive documentation & guide
```

---

## 🛠️ How It Works (Technical Architecture)

### 1. MediaPipe Pipeline
MediaPipe Hands detects up to 21 3D hand landmark coordinates per hand from the video frame:
- **0**: Wrist
- **1–4**: Thumb (CMC, MCP, IP, Tip)
- **5–8**: Index Finger (MCP, PIP, DIP, Tip)
- **9–12**: Middle Finger (MCP, PIP, DIP, Tip)
- **13–16**: Ring Finger (MCP, PIP, DIP, Tip)
- **17–20**: Pinky Finger (MCP, PIP, DIP, Tip)

### 2. Finger Counting Algorithm
To prevent false count drops when hands are tilted sideways:
- **Index, Middle, Ring, Pinky**: A finger is extended if:
  - Vertical: `Tip.y < PIP.y` OR `Tip.y < MCP.y`
  - Distance Ratio 1: `dist(Wrist, Tip) > dist(Wrist, PIP) * 1.06`
  - Distance Ratio 2: `dist(MCP, Tip) > dist(MCP, PIP) * 1.12`
- **Thumb**:
  - Distance to Pinky MCP: `dist(ThumbTip, PinkyMCP) > dist(ThumbIP, PinkyMCP) * 1.08`
  - Distance to Wrist: `dist(ThumbTip, Wrist) > dist(ThumbIP, Wrist) * 1.08`
  - Directional Check: Handedness-aware horizontal position check.

---

## 🎮 Controls & System Settings

| Control | Description |
| :--- | :--- |
| **`PAUSE / START TRACKING`** | Instantly halts or resumes camera detection and GPU processing |
| **Input Device** | Dropdown selector to switch between connected camera hardware |
| **Detection Threshold** | Live range slider for MediaPipe `minDetectionConfidence` (0.10–0.95) |
| **Tracking Threshold** | Live range slider for MediaPipe `minTrackingConfidence` (0.10–0.95) |
| **Skeleton Style** | Switch between Cyber Neon, Matrix Green, Plasma Purple, and Minimalist Dots |
| **Selfie Camera Toggle** | Flips Left/Right handedness predictions to match selfie mirror mode |
| **Audio Feedback** | Toggles synthesized Web Audio sound effects on finger count changes |
| **Snapshot Button** | Captures and downloads the current video + skeleton frame as PNG |
| **Reset Stats** | Resets peak count records and frames detected counter |

---

## 📜 License

Distributed under the MIT License. Feel free to customize and extend for your own vision applications!
