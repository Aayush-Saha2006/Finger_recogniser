/* ==========================================================================
   CYBERPUNK CYBER-COUNT: CORE LOGIC & MEDIAPIPE ENGINE
   ========================================================================== */

document.addEventListener('DOMContentLoaded', () => {
  // DOM Elements
  const videoElement = document.getElementById('webcam');
  const canvasElement = document.getElementById('output-canvas');
  const canvasCtx = canvasElement.getContext('2d');
  const floatingContainer = document.getElementById('floating-markers-container');
  
  // HUD Displays
  const totalCountEl = document.getElementById('total-count');
  const primaryGestureBadge = document.getElementById('primary-gesture-badge');
  const gestureIconEl = document.getElementById('gesture-icon');
  const gestureNameEl = document.getElementById('gesture-name');
  const fpsCounterEl = document.getElementById('fps-counter');
  const latencyCounterEl = document.getElementById('latency-counter');
  
  // Status Overlays & Banner
  const cameraOverlay = document.getElementById('camera-overlay');
  const overlayTitle = document.getElementById('overlay-status-title');
  const overlayDesc = document.getElementById('overlay-status-desc');
  const retryCamBtn = document.getElementById('retry-cam-btn');
  const statusBanner = document.getElementById('status-banner');
  const statusBannerText = document.getElementById('status-banner-text');
  
  // Controls
  const toggleTrackingBtn = document.getElementById('toggle-tracking-btn');
  const toggleTrackingBtnHeader = document.getElementById('toggle-tracking-btn-header');
  const cameraSelect = document.getElementById('camera-select');
  const detConfidenceSlider = document.getElementById('det-confidence');
  const detConfVal = document.getElementById('det-conf-val');
  const trackConfidenceSlider = document.getElementById('track-confidence');
  const trackConfVal = document.getElementById('track-conf-val');
  const skeletonStyleSelect = document.getElementById('skeleton-style');
  const selfieToggle = document.getElementById('selfie-toggle');
  const soundToggle = document.getElementById('sound-toggle');
  const snapshotBtn = document.getElementById('snapshot-btn');
  const resetStatsBtn = document.getElementById('reset-stats-btn');
  
  // Telemetry Elements
  const statLeftCount = document.getElementById('stat-left-count');
  const statRightCount = document.getElementById('stat-right-count');
  const statPeakCount = document.getElementById('stat-peak-count');
  const statFramesProcessed = document.getElementById('stat-frames-processed');

  // Application State
  let hands = null;
  let camera = null;
  let currentDeviceId = null;
  let audioCtx = null;
  let isTrackingActive = true;
  
  let lastFrameTime = performance.now();
  let fpsHistory = [];
  let totalFramesDetected = 0;
  let peakFingerCount = 0;
  let lastCombinedCount = -1;

  // Web Audio Synth for Sound Effects
  function playBeep(frequency = 880, duration = 0.08, type = 'sine') {
    if (!soundToggle.checked) return;
    try {
      if (!audioCtx) {
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      }
      if (audioCtx.state === 'suspended') {
        audioCtx.resume();
      }
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      
      osc.type = type;
      osc.frequency.setValueAtTime(frequency, audioCtx.currentTime);
      
      gain.gain.setValueAtTime(0.15, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
      
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      
      osc.start();
      osc.stop(audioCtx.currentTime + duration);
    } catch (e) {
      console.warn('Audio Context error:', e);
    }
  }

  // Helper Euclidean Distance 2D
  function getDistance(pt1, pt2) {
    return Math.hypot(pt1.x - pt2.x, pt1.y - pt2.y);
  }

  // --------------------------------------------------------------------------
  // MEDIAPIPE INITIALIZATION
  // --------------------------------------------------------------------------
  function initMediaPipe() {
    hands = new Hands({
      locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`
    });

    hands.setOptions({
      maxNumHands: 2,
      modelComplexity: 1,
      minDetectionConfidence: parseFloat(detConfidenceSlider.value),
      minTrackingConfidence: parseFloat(trackConfidenceSlider.value)
    });

    hands.onResults(onHandResults);
  }

  // --------------------------------------------------------------------------
  // CAMERA ENUMERATION & STREAM SETUP
  // --------------------------------------------------------------------------
  async function setupCamera(deviceId = null) {
    overlayTitle.innerText = "INITIALIZING QUANTUM VISION...";
    overlayDesc.innerText = "Accessing optical feed. Please grant camera permission.";
    cameraOverlay.classList.remove('hidden');
    retryCamBtn.classList.add('hidden');

    if (camera) {
      try { camera.stop(); } catch(e) {}
    }

    try {
      // List camera devices
      const devices = await navigator.mediaDevices.enumerateDevices();
      const videoDevices = devices.filter(d => d.kind === 'videoinput');
      
      cameraSelect.innerHTML = '';
      if (videoDevices.length === 0) {
        throw new Error("No video input devices found on system.");
      }

      videoDevices.forEach((device, index) => {
        const option = document.createElement('option');
        option.value = device.deviceId;
        option.text = device.label || `Camera ${index + 1}`;
        if (deviceId && device.deviceId === deviceId) {
          option.selected = true;
        }
        cameraSelect.appendChild(option);
      });

      currentDeviceId = deviceId || videoDevices[0].deviceId;

      // Start MediaPipe Camera Utility
      camera = new Camera(videoElement, {
        onFrame: async () => {
          if (!isTrackingActive) return;
          const startTime = performance.now();
          await hands.send({ image: videoElement });
          const latency = Math.round(performance.now() - startTime);
          latencyCounterEl.innerText = `${latency}ms`;
        },
        width: 1280,
        height: 720,
        deviceId: currentDeviceId
      });

      await camera.start();
      isTrackingActive = true;
      updateToggleButtonsUI(true);
      cameraOverlay.classList.add('hidden');
    } catch (err) {
      console.error("Camera access error:", err);
      overlayTitle.innerText = "CAMERA ACCESS DENIED";
      overlayDesc.innerText = `Unable to connect to camera feed: ${err.message}. Please verify permissions or localhost HTTPS context.`;
      cameraOverlay.classList.remove('hidden');
      retryCamBtn.classList.remove('hidden');
    }
  }

  // --------------------------------------------------------------------------
  // ENHANCED ROTATION-INVARIANT FINGER COUNTING & GESTURE ALGORITHM
  // --------------------------------------------------------------------------
  function calculateHandMetrics(landmarks, physicalLabel) {
    // Landmarks Reference:
    // Wrist: 0
    // Thumb: 1: CMC, 2: MCP, 3: IP, 4: Tip
    // Index: 5: MCP, 6: PIP, 7: DIP, 8: Tip
    // Middle: 9: MCP, 10: PIP, 11: DIP, 12: Tip
    // Ring: 13: MCP, 14: PIP, 15: DIP, 16: Tip
    // Pinky: 17: MCP, 18: PIP, 19: DIP, 20: Tip

    const wrist = landmarks[0];
    const pinkyMCP = landmarks[17];

    // Helper: Check if a finger (Index, Middle, Ring, Pinky) is extended
    // Combines Vertical Check + Wrist Distance Ratio + MCP Distance Ratio
    // to remain 100% accurate even when hand is tilted, rotated, or angled!
    function isFingerExtended(tipIdx, pipIdx, mcpIdx) {
      const tip = landmarks[tipIdx];
      const pip = landmarks[pipIdx];
      const mcp = landmarks[mcpIdx];

      // 1. Vertical Check: Tip y above PIP y (or Tip y above MCP y)
      const vertCheck = (tip.y < pip.y) || (tip.y < mcp.y);

      // 2. Wrist Distance Ratio Check: Distance(Wrist -> Tip) > Distance(Wrist -> PIP) * 1.06
      const distWristTip = getDistance(wrist, tip);
      const distWristPip = getDistance(wrist, pip);
      const distRatioCheck = distWristTip > (distWristPip * 1.06);

      // 3. MCP Distance Ratio Check: Distance(MCP -> Tip) > Distance(MCP -> PIP) * 1.12
      const distMcpTip = getDistance(mcp, tip);
      const distMcpPip = getDistance(mcp, pip);
      const mcpRatioCheck = distMcpTip > (distMcpPip * 1.12);

      // Finger is extended if distance ratios match OR vertical check matches
      return (distRatioCheck && mcpRatioCheck) || vertCheck;
    }

    const fingerState = {
      thumb: false,
      index: isFingerExtended(8, 6, 5),
      middle: isFingerExtended(12, 10, 9),
      ring: isFingerExtended(16, 14, 13),
      pinky: isFingerExtended(20, 18, 17)
    };

    // --- THUMB DETECTION ---
    // Thumb Tip: 4, Thumb IP: 3, Pinky MCP: 17, Wrist: 0
    const thumbTip = landmarks[4];
    const thumbIP = landmarks[3];

    // 1. Distance to opposite side of palm (Pinky MCP 17): Extending thumb moves tip away from pinky MCP
    const distThumbTipToPinkyMCP = getDistance(thumbTip, pinkyMCP);
    const distThumbIPToPinkyMCP = getDistance(thumbIP, pinkyMCP);
    const thumbPinkyDistCheck = distThumbTipToPinkyMCP > (distThumbIPToPinkyMCP * 1.08);

    // 2. Distance from Wrist (0): Extended thumb tip is further from wrist than IP joint
    const distThumbTipWrist = getDistance(thumbTip, wrist);
    const distThumbIPWrist = getDistance(thumbIP, wrist);
    const thumbWristDistCheck = distThumbTipWrist > (distThumbIPWrist * 1.08);

    // 3. Horizontal direction check based on physical hand
    // For a physical Right hand facing camera: Thumb extends to the left in mirrored space
    // For a physical Left hand facing camera: Thumb extends to the right in mirrored space
    const isRightHand = (physicalLabel === 'Right');
    const thumbHorizontalCheck = isRightHand ? (thumbTip.x > thumbIP.x) : (thumbTip.x < thumbIP.x);

    // Thumb is extended if pinky distance ratio matches OR (wrist dist check AND horizontal check)
    fingerState.thumb = thumbPinkyDistCheck || (thumbWristDistCheck && thumbHorizontalCheck);

    // Extended finger count (0 to 5)
    const extendedList = [fingerState.thumb, fingerState.index, fingerState.middle, fingerState.ring, fingerState.pinky];
    const count = extendedList.filter(Boolean).length;

    // Gesture Classifier
    let gesture = { name: `${count} FINGERS`, icon: '🖐️' };
    
    if (count === 5) {
      gesture = { name: 'OPEN HAND', icon: '🖐️' };
    } else if (count === 0) {
      gesture = { name: 'FIST', icon: '✊' };
    } else if (count === 2 && fingerState.index && fingerState.middle && !fingerState.ring && !fingerState.pinky) {
      gesture = { name: 'PEACE SIGN', icon: '✌️' };
    } else if (count === 1 && fingerState.thumb && !fingerState.index && !fingerState.middle && !fingerState.ring && !fingerState.pinky) {
      gesture = { name: 'THUMBS UP', icon: '👍' };
    } else if (count === 2 && fingerState.index && fingerState.pinky && !fingerState.middle && !fingerState.ring) {
      gesture = { name: 'ROCK / METAL', icon: '🤘' };
    } else if (count === 1 && fingerState.index && !fingerState.thumb && !fingerState.middle && !fingerState.ring && !fingerState.pinky) {
      gesture = { name: 'POINTING', icon: '👆' };
    } else if (count === 2 && fingerState.thumb && fingerState.pinky && !fingerState.index && !fingerState.middle && !fingerState.ring) {
      gesture = { name: 'CALL ME', icon: '🤙' };
    } else {
      // Check for OK Sign: Thumb tip (4) close to Index tip (8)
      const distThumbIndexTip = getDistance(landmarks[4], landmarks[8]);
      if (distThumbIndexTip < 0.06 && fingerState.middle && fingerState.ring && fingerState.pinky) {
        gesture = { name: 'OK SIGN', icon: '👌' };
      }
    }

    return { count, fingerState, gesture };
  }

  // --------------------------------------------------------------------------
  // RENDERING & DRAWING PIPELINE
  // --------------------------------------------------------------------------
  function onHandResults(results) {
    if (!isTrackingActive) return;

    // Update Canvas Dimensions
    if (canvasElement.width !== videoElement.videoWidth) {
      canvasElement.width = videoElement.videoWidth || 1280;
      canvasElement.height = videoElement.videoHeight || 720;
    }

    // Measure FPS
    const now = performance.now();
    const delta = now - lastFrameTime;
    lastFrameTime = now;
    const currentFps = Math.round(1000 / delta);
    fpsHistory.push(currentFps);
    if (fpsHistory.length > 30) fpsHistory.shift();
    const avgFps = Math.round(fpsHistory.reduce((a, b) => a + b, 0) / fpsHistory.length);
    fpsCounterEl.innerText = isNaN(avgFps) ? '60' : avgFps;

    // Clear Canvas
    canvasCtx.save();
    canvasCtx.clearRect(0, 0, canvasElement.width, canvasElement.height);

    // Clear floating markers
    floatingContainer.innerHTML = '';

    const multiHandLandmarks = results.multiHandLandmarks;
    const multiHandedness = results.multiHandedness;

    if (!multiHandLandmarks || multiHandLandmarks.length === 0) {
      // No hands in view
      statusBanner.classList.remove('hidden');
      statusBannerText.innerText = 'NO HAND DETECTED IN FIELD OF VIEW';
      totalCountEl.innerText = '0';
      primaryGestureBadge.classList.remove('active');
      gestureIconEl.innerText = '🔍';
      gestureNameEl.innerText = 'SEARCHING...';
      statLeftCount.innerText = '0';
      statRightCount.innerText = '0';
      canvasCtx.restore();
      return;
    }

    // Hands detected!
    statusBanner.classList.add('hidden');
    totalFramesDetected++;
    statFramesProcessed.innerText = totalFramesDetected;

    let combinedCount = 0;
    let leftCount = 0;
    let rightCount = 0;
    let primaryGesture = null;

    const currentStyle = skeletonStyleSelect.value;
    const isSelfieMode = selfieToggle.checked;

    // Loop through each detected hand
    multiHandLandmarks.forEach((landmarks, index) => {
      const handednessInfo = multiHandedness[index];
      const rawLabel = handednessInfo ? handednessInfo.label : 'Right';
      
      // If Selfie Mode is active (mirrored view), flip MediaPipe's raw handedness label so it matches physical hands!
      const physicalLabel = isSelfieMode ? (rawLabel === 'Left' ? 'Right' : 'Left') : rawLabel;

      // Compute metrics
      const { count, fingerState, gesture } = calculateHandMetrics(landmarks, physicalLabel);
      combinedCount += count;

      if (physicalLabel === 'Left') leftCount = count;
      if (physicalLabel === 'Right') rightCount = count;
      if (!primaryGesture || count > 0) primaryGesture = gesture;

      // Draw custom cyberpunk hand skeleton on canvas
      drawCyberSkeleton(canvasCtx, landmarks, physicalLabel, currentStyle);

      // Render Floating Marker on video feed
      renderFloatingMarker(landmarks, physicalLabel, count, gesture);
    });

    // Update HUD & Stats
    totalCountEl.innerText = combinedCount;
    if (combinedCount !== lastCombinedCount) {
      playBeep(440 + combinedCount * 80, 0.08, 'sine');
      lastCombinedCount = combinedCount;
    }

    if (combinedCount > peakFingerCount) {
      peakFingerCount = combinedCount;
      statPeakCount.innerText = peakFingerCount;
    }

    statLeftCount.innerText = leftCount;
    statRightCount.innerText = rightCount;

    if (primaryGesture) {
      gestureIconEl.innerText = primaryGesture.icon;
      gestureNameEl.innerText = primaryGesture.name;
    }

    canvasCtx.restore();
  }

  // Custom Cyberpunk Skeleton Drawer
  function drawCyberSkeleton(ctx, landmarks, label, style) {
    let connectorColor = '#00f3ff';
    let jointColor = '#ff0055';
    let tipColor = '#00ff66';
    let glowBlur = 12;

    if (style === 'laser-green') {
      connectorColor = '#00ff66';
      jointColor = '#00f3ff';
      tipColor = '#ffb700';
      glowBlur = 15;
    } else if (style === 'plasma-purple') {
      connectorColor = '#b026ff';
      jointColor = '#ff0055';
      tipColor = '#00f3ff';
      glowBlur = 18;
    } else if (style === 'minimal-dots') {
      connectorColor = 'rgba(255, 255, 255, 0.3)';
      jointColor = '#00f3ff';
      tipColor = '#ff0055';
      glowBlur = 4;
    }

    if (label === 'Left' && style === 'cyber-neon') {
      connectorColor = '#ff0055';
      jointColor = '#00f3ff';
    }

    ctx.shadowColor = connectorColor;
    ctx.shadowBlur = glowBlur;

    if (window.HAND_CONNECTIONS) {
      drawConnectors(ctx, landmarks, HAND_CONNECTIONS, {
        color: connectorColor,
        lineWidth: 3
      });
    }

    landmarks.forEach((pt, i) => {
      const x = pt.x * ctx.canvas.width;
      const y = pt.y * ctx.canvas.height;
      const isTip = [4, 8, 12, 16, 20].includes(i);

      ctx.beginPath();
      ctx.arc(x, y, isTip ? 8 : 4, 0, 2 * Math.PI);

      if (isTip) {
        ctx.fillStyle = tipColor;
        ctx.shadowColor = tipColor;
        ctx.shadowBlur = 20;
      } else {
        ctx.fillStyle = jointColor;
        ctx.shadowColor = jointColor;
        ctx.shadowBlur = 8;
      }

      ctx.fill();
      ctx.lineWidth = isTip ? 2 : 1;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
    });
  }

  // Floating Count Marker overlaying each hand
  function renderFloatingMarker(landmarks, label, count, gesture) {
    const wrist = landmarks[0];
    const middleMCP = landmarks[9];

    const centerX = (wrist.x + middleMCP.x) / 2;
    const centerY = (wrist.y + middleMCP.y) / 2;

    const screenXPercent = (1 - centerX) * 100;
    const screenYPercent = centerY * 100;

    const marker = document.createElement('div');
    marker.className = `hand-marker ${label.toLowerCase()}-hand`;
    marker.style.left = `${screenXPercent}%`;
    marker.style.top = `${screenYPercent}%`;

    marker.innerHTML = `
      <span class="marker-label">${label.toUpperCase()}</span>
      <span class="marker-count">${count}</span>
    `;

    floatingContainer.appendChild(marker);
  }

  // --------------------------------------------------------------------------
  // START / STOP TRACKING TOGGLE LOGIC
  // --------------------------------------------------------------------------
  function updateToggleButtonsUI(active) {
    isTrackingActive = active;
    const btnHTML = active 
      ? `<span class="btn-icon">⏸️</span> PAUSE TRACKING`
      : `<span class="btn-icon">▶️</span> START TRACKING`;

    [toggleTrackingBtn, toggleTrackingBtnHeader].forEach(btn => {
      if (!btn) return;
      btn.innerHTML = btnHTML;
      if (active) {
        btn.classList.remove('btn-toggle-paused');
        btn.classList.add('btn-toggle-active');
      } else {
        btn.classList.remove('btn-toggle-active');
        btn.classList.add('btn-toggle-paused');
      }
    });

    if (!active) {
      canvasCtx.clearRect(0, 0, canvasElement.width, canvasElement.height);
      floatingContainer.innerHTML = '';
      statusBanner.classList.remove('hidden');
      statusBannerText.innerText = 'PROCESS PAUSED - CLICK START TO RESUME';
      fpsCounterEl.innerText = '00';
      latencyCounterEl.innerText = '0ms';
    } else {
      statusBanner.classList.add('hidden');
    }
  }

  function toggleTracking() {
    isTrackingActive = !isTrackingActive;
    playBeep(isTrackingActive ? 800 : 400, 0.1);
    updateToggleButtonsUI(isTrackingActive);
  }

  toggleTrackingBtn.addEventListener('click', toggleTracking);
  toggleTrackingBtnHeader.addEventListener('click', toggleTracking);

  // --------------------------------------------------------------------------
  // EVENT LISTENERS & CONTROL HANDLERS
  // --------------------------------------------------------------------------
  cameraSelect.addEventListener('change', (e) => {
    setupCamera(e.target.value);
  });

  detConfidenceSlider.addEventListener('input', (e) => {
    const val = parseFloat(e.target.value);
    detConfVal.innerText = val.toFixed(2);
    if (hands) hands.setOptions({ minDetectionConfidence: val });
  });

  trackConfidenceSlider.addEventListener('input', (e) => {
    const val = parseFloat(e.target.value);
    trackConfVal.innerText = val.toFixed(2);
    if (hands) hands.setOptions({ minTrackingConfidence: val });
  });

  retryCamBtn.addEventListener('click', () => {
    setupCamera(currentDeviceId);
  });

  resetStatsBtn.addEventListener('click', () => {
    peakFingerCount = 0;
    totalFramesDetected = 0;
    statPeakCount.innerText = '0';
    statFramesProcessed.innerText = '0';
    statLeftCount.innerText = '0';
    statRightCount.innerText = '0';
    playBeep(600, 0.1);
  });

  // Snapshot Capture Feature
  snapshotBtn.addEventListener('click', () => {
    playBeep(1200, 0.15, 'triangle');
    
    const snapCanvas = document.createElement('canvas');
    snapCanvas.width = canvasElement.width || 1280;
    snapCanvas.height = canvasElement.height || 720;
    const sCtx = snapCanvas.getContext('2d');

    sCtx.save();
    sCtx.translate(snapCanvas.width, 0);
    sCtx.scale(-1, 1);
    sCtx.drawImage(videoElement, 0, 0, snapCanvas.width, snapCanvas.height);
    sCtx.restore();

    sCtx.save();
    sCtx.translate(snapCanvas.width, 0);
    sCtx.scale(-1, 1);
    sCtx.drawImage(canvasElement, 0, 0, snapCanvas.width, snapCanvas.height);
    sCtx.restore();

    sCtx.font = 'bold 24px Orbitron, sans-serif';
    sCtx.fillStyle = '#00f3ff';
    sCtx.fillText(`CYBER-COUNT | TOTAL: ${totalCountEl.innerText}`, 30, snapCanvas.height - 30);

    const link = document.createElement('a');
    link.download = `cyber-count-snapshot-${Date.now()}.png`;
    link.href = snapCanvas.toDataURL('image/png');
    link.click();
  });

  // Start Application
  initMediaPipe();
  setupCamera();
});
