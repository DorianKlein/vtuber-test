import { FaceLandmarker, FilesetResolver } from "@mediapipe/tasks-vision";

export class FaceTracker {
  constructor() {
    this.faceLandmarker = null;
    this.lastVideoTime = -1;
    this.running = false;
  }

  async init() {
    const filesetResolver = await FilesetResolver.forVisionTasks(
      "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm"
    );
    this.faceLandmarker = await FaceLandmarker.createFromOptions(filesetResolver, {
      baseOptions: {
        modelAssetPath: `https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task`,
        delegate: "GPU",
      },
      outputFaceBlendshapes: true, // Useful if we want blendshapes directly, but we'll use landmarks for manual mapping as requested/more control
      runningMode: "VIDEO",
      numFaces: 1,
    });
  }

  start(videoElement, onResults) {
    if (!this.faceLandmarker) {
      console.error("FaceLandmarker not initialized");
      return;
    }
    this.running = true;

    const predict = async () => {
        if (!this.running) return;

        if (videoElement.currentTime !== this.lastVideoTime && videoElement.readyState >= 2) {
            this.lastVideoTime = videoElement.currentTime;
            const results = this.faceLandmarker.detectForVideo(videoElement, performance.now());

            if (results.faceLandmarks && results.faceLandmarks.length > 0) {
                const landmarks = results.faceLandmarks[0];
                // Also get blendshapes if available, they are very good for expression mapping
                const blendshapes = results.faceBlendshapes && results.faceBlendshapes.length > 0
                    ? results.faceBlendshapes[0]
                    : null;

                const live2dParams = this.mapToLive2D(landmarks, blendshapes);
                onResults(live2dParams);
            }
        }
        requestAnimationFrame(predict);
    };
    predict();
  }

  stop() {
    this.running = false;
  }

  /**
   * Converts MediaPipe landmarks/blendshapes to Live2D parameters.
   * Returns a dictionary of parameter IDs and values.
   */
  mapToLive2D(landmarks, blendshapes) {
    // If blendshapes are available, use them for high fidelity expression tracking.
    // Otherwise fall back to geometry based calculation (or use geometry for head pose).

    // We need head pose (Angle X, Y, Z).
    // MediaPipe doesn't give pose directly in tracking mode easily without Matrix math,
    // but we can approximate or use SolvePnP if we had CV.
    // Simplified approximation:

    // Angle X (Yaw): Turn head left/right
    // nose tip: 1
    // left cheek: 454
    // right cheek: 234
    // Compare distances or x-positions.
    // A simple way is using the nose position relative to the face center or eye center.

    // Let's use a simpler geometry approach for angles.
    const headX = this.calcHeadX(landmarks);
    const headY = this.calcHeadY(landmarks);
    const headZ = this.calcHeadZ(landmarks); // Roll

    let eyeLOpen = 1.0;
    let eyeROpen = 1.0;
    let mouthOpen = 0.0;
    let mouthForm = 0.0; // Smile/Frown

    if (blendshapes && blendshapes.categories) {
        // Use Blendshapes if available (much better quality)
        const getScore = (name) => {
            const cat = blendshapes.categories.find(c => c.categoryName === name);
            return cat ? cat.score : 0;
        };

        // Eye Blink (blendshape is "eyeBlinkLeft" -> 1 means closed)
        // Live2D: 1 means open, 0 means closed.
        eyeLOpen = 1.0 - getScore('eyeBlinkLeft');
        eyeROpen = 1.0 - getScore('eyeBlinkRight');

        // Mouth Open (jawOpen)
        mouthOpen = getScore('jawOpen') + getScore('mouthPucker');
        // Live2D MouthOpenY usually 0 to 1.

        // Mouth Form: mouthSmileLeft/Right vs mouthFrown
        const smile = (getScore('mouthSmileLeft') + getScore('mouthSmileRight')) / 2;
        const frown = (getScore('mouthFrownLeft') + getScore('mouthFrownRight')) / 2;
        mouthForm = smile - frown; // -1 to 1
    } else {
        // Fallback to heuristic
        eyeLOpen = this.calcEyeOpen(landmarks, 'left');
        eyeROpen = this.calcEyeOpen(landmarks, 'right');
        mouthOpen = this.calcMouthOpen(landmarks);
    }

    // Normalize and scale params for Live2D (standard range -30 to 30 for angles)
    return {
        ParamAngleX: headX * 30,
        ParamAngleY: headY * 30,
        ParamAngleZ: headZ * 30,
        ParamEyeLOpen: this.clamp(eyeLOpen, 0, 1),
        ParamEyeROpen: this.clamp(eyeROpen, 0, 1),
        ParamMouthOpenY: this.clamp(mouthOpen * 1.5, 0, 1), // Amplify mouth open a bit
        ParamBodyAngleX: headX * 10, // Body follows head slightly
        ParamMouthForm: mouthForm, // Some models use this for smiling
    };
  }

  clamp(val, min, max) {
    return Math.min(Math.max(val, min), max);
  }

  // Heuristic Calculations
  calcHeadX(landmarks) {
      // Yaw: compare nose tip x to mean x of ears/face edges
      // 1: nose tip
      // 234: right ear/cheek
      // 454: left ear/cheek
      const nose = landmarks[1];
      const left = landmarks[454];
      const right = landmarks[234];

      const faceWidth = Math.abs(left.x - right.x);
      const midpoint = (left.x + right.x) / 2;
      // if nose is left of midpoint (smaller x), user turned right (screen left).
      // Value should be -1 to 1.
      // Note: Camera is usually mirrored by CSS, but coordinates are raw.
      // If nose.x < midpoint, nose is to the right of the person (user's right), so looking right.
      // Let's stick to: (nose.x - midpoint) / (faceWidth / 2)
      return (nose.x - midpoint) / (faceWidth * 0.5) * -2.0; // Scaling factor
  }

  calcHeadY(landmarks) {
      // Pitch: nose y vs mean of eyes/ears
      // 1: nose tip
      // 10: top of head
      // 152: chin
      const nose = landmarks[1];
      const top = landmarks[10];
      const chin = landmarks[152];
      const height = Math.abs(top.y - chin.y);
      const midpoint = (top.y + chin.y) / 2;
      return (nose.y - midpoint) / (height * 0.5) * -2.0;
  }

  calcHeadZ(landmarks) {
      // Roll: slope of eyes
      // 33: left eye inner
      // 263: right eye inner
      const leftEye = landmarks[33];
      const rightEye = landmarks[263];
      const dx = rightEye.x - leftEye.x;
      const dy = rightEye.y - leftEye.y;
      // Angle in radians? dy/dx roughly tan(theta)
      // We want -1 to 1 approx.
      return -Math.atan2(dy, dx);
  }

  calcEyeOpen(landmarks, side) {
      // Simple aspect ratio of eye landmarks
      // Left Eye: 159 (top), 145 (bottom)
      // Right Eye: 386 (top), 374 (bottom)
      let top, bot;
      if (side === 'left') {
          top = landmarks[159];
          bot = landmarks[145];
      } else {
          top = landmarks[386];
          bot = landmarks[374];
      }
      const dist = Math.sqrt(Math.pow(top.x - bot.x, 2) + Math.pow(top.y - bot.y, 2));
      // Normalize? This is hard without calibration.
      // Assume a "standard" open eye is roughly 0.05 units?
      // Or comparing to eye width.
      return this.clamp(dist * 20, 0, 1); // Very rough
  }

  calcMouthOpen(landmarks) {
      // 13: upper lip
      // 14: lower lip
      const upper = landmarks[13];
      const lower = landmarks[14];
      const dist = Math.sqrt(Math.pow(upper.x - lower.x, 2) + Math.pow(upper.y - lower.y, 2));
      return dist * 5; // Rough scale
  }
}
