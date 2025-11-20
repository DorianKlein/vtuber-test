<template>
  <div class="app-container">
    <h1>Privacy-First VTuber Chat</h1>

    <div class="controls">
      <div class="peer-info">
        <p><strong>My ID:</strong> {{ myPeerId || 'Connecting...' }}</p>
        <div v-if="!isConnected">
            <input v-model="remotePeerIdInput" placeholder="Enter Remote Peer ID" />
            <button @click="connectToPeer" :disabled="!myPeerId">Connect</button>
        </div>
        <div v-else>
            <span class="status-connected">Connected!</span>
        </div>
      </div>
    </div>

    <div class="stage">
        <!-- Local User -->
        <div class="view-box">
            <h3>You (Local)</h3>
            <Live2DViewer
                v-if="trackingStarted"
                :modelUrl="modelUrl"
                :parameters="localParams"
                :width="500"
                :height="500"
            />
            <div v-else class="loading">
                Loading Tracking...
            </div>
        </div>

        <!-- Remote User -->
        <div class="view-box">
            <h3>Remote Peer</h3>
            <Live2DViewer
                v-if="isConnected"
                :modelUrl="modelUrl"
                :parameters="remoteParams"
                :width="500"
                :height="500"
            />
            <div v-else class="placeholder">
                Waiting for connection...
            </div>
        </div>
    </div>

    <!-- Hidden Video Element for Tracking -->
    <video ref="videoElement" autoplay playsinline muted class="hidden-video"></video>

    <!-- Hidden Audio Element for Remote Stream -->
    <audio ref="remoteAudio" autoplay></audio>

    <div class="debug-info">
        <p>Last Sent Params: {{ JSON.stringify(localParams).substring(0, 50) }}...</p>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue';
import Live2DViewer from './components/Live2DViewer.vue';
import { FaceTracker } from './utils/faceTracking';
import { NetworkService } from './utils/network';

// State
const myPeerId = ref('');
const remotePeerIdInput = ref('');
const isConnected = ref(false);
const trackingStarted = ref(false);

// Live2D Params
const localParams = ref({});
const remoteParams = ref({});

// Assets
// Using Haru model from a public CDN that works with pixi-live2d-display demos
const modelUrl = 'https://cdn.jsdelivr.net/gh/guansss/pixi-live2d-display/test/assets/haru/haru_greeter_t03.model3.json';

// Refs
const videoElement = ref(null);
const remoteAudio = ref(null);

// Services
const faceTracker = new FaceTracker();
const network = new NetworkService();

onMounted(async () => {
    try {
        // 1. Init Face Tracking
        await faceTracker.init();

        // 2. Get Camera (Video + Audio)
        const stream = await navigator.mediaDevices.getUserMedia({
            video: { width: 640, height: 480, frameRate: 30 },
            audio: true
        });

        // Attach video to hidden element for tracking
        videoElement.value.srcObject = stream;
        videoElement.value.play();

        // Start Tracking Loop
        faceTracker.start(videoElement.value, (params) => {
            localParams.value = params;
            // Send to network if connected
            network.sendData(params);
        });
        trackingStarted.value = true;

        // Network Setup - Only pass Audio track
        const audioTrack = stream.getAudioTracks()[0];
        const audioStream = new MediaStream([audioTrack]);
        network.setLocalStream(audioStream);

        // Init Network
        network.init((id) => {
            myPeerId.value = id;
        });

        network.on('open', () => {
            isConnected.value = true;
        });

        network.on('data', (data) => {
            // Interpolate? For MVP, direct set
            remoteParams.value = data;
        });

        network.on('stream', (remoteStream) => {
            remoteAudio.value.srcObject = remoteStream;
            remoteAudio.value.play().catch(e => console.error("Audio play error", e));
        });

        network.on('close', () => {
            isConnected.value = false;
            remoteParams.value = {};
        });

    } catch (err) {
        console.error("Error initializing:", err);
        // alert("Camera/Audio access denied or error: " + err.message);
        // For verification in headless env, we might want to simulate success or just log
        // If it's a camera error, we might still want to show the UI

        // If we are in a test environment where camera fails,
        // we can still initialize network to allow UI testing
        if (err.name === 'NotFoundError' || err.name === 'NotAllowedError' || !navigator.mediaDevices) {
            network.init((id) => {
               myPeerId.value = id;
            });
        }
    }
});

function connectToPeer() {
    if (!remotePeerIdInput.value) return;
    network.connect(remotePeerIdInput.value);
}

</script>

<style>
body {
    margin: 0;
    background-color: #222;
    color: #fff;
    font-family: sans-serif;
}
.app-container {
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 20px;
}
.controls {
    margin-bottom: 20px;
    padding: 15px;
    background: #333;
    border-radius: 8px;
}
.stage {
    display: flex;
    gap: 20px;
    flex-wrap: wrap;
    justify-content: center;
}
.view-box {
    width: 500px;
    height: 550px; /* + header */
    background: #1a1a1a;
    border: 1px solid #444;
    display: flex;
    flex-direction: column;
    align-items: center;
}
.hidden-video {
    position: absolute;
    top: 0;
    left: 0;
    width: 1px;
    height: 1px;
    opacity: 0;
    pointer-events: none;
}
.placeholder, .loading {
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    color: #888;
}
.status-connected {
    color: #4caf50;
    font-weight: bold;
}
</style>
