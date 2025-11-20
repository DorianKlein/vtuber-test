<template>
  <div ref="canvasContainer" class="live2d-container"></div>
</template>

<script setup>
import { ref, onMounted, onBeforeUnmount } from 'vue';
import * as PIXI from 'pixi.js';

// Expose PIXI for the plugin
window.PIXI = PIXI;

const props = defineProps({
  modelUrl: {
    type: String,
    required: true
  },
  parameters: {
    type: Object,
    default: () => ({})
  },
  width: {
    type: Number,
    default: 800
  },
  height: {
    type: Number,
    default: 600
  }
});

const canvasContainer = ref(null);
let app = null;
let model = null;
let Live2DModel = null;

onMounted(async () => {
  // Check Core and Load if missing
  if (!window.Live2DCubismCore) {
      try {
          await new Promise((resolve, reject) => {
              const script = document.createElement('script');
              script.src = '/live2dcubismcore.min.js';
              script.onload = resolve;
              script.onerror = () => reject(new Error("Failed to load live2dcubismcore.min.js"));
              document.head.appendChild(script);
          });
      } catch (err) {
          console.error("Failed to load Live2D Core:", err);
      }
  }

  // Dynamically import pixi-live2d-display
  const module = await import('pixi-live2d-display');
  Live2DModel = module.Live2DModel;

  // Initialize Pixi Application
  app = new PIXI.Application({
    width: props.width,
    height: props.height,
    backgroundAlpha: 0,
    autoStart: true
  });

  canvasContainer.value.appendChild(app.view);

  try {
    // Load Live2D Model
    model = await Live2DModel.from(props.modelUrl);

    // Center the model
    model.x = props.width / 2;
    model.y = props.height / 2;

    // Scale model to fit vertically (roughly)
    const scale = (props.height * 0.8) / model.height;
    model.scale.set(scale);
    model.anchor.set(0.5, 0.5);

    app.stage.addChild(model);

    // Add a ticker to update parameters
    app.ticker.add(() => {
        updateModelParameters();
    });

  } catch (e) {
    console.error("Failed to load Live2D model:", e);
  }
});

function updateModelParameters() {
    if (!model || !model.internalModel) return;

    // Iterate over props.parameters and apply to model
    Object.entries(props.parameters).forEach(([key, value]) => {
        if (model.internalModel.coreModel && model.internalModel.coreModel.setParameterValueById) {
             model.internalModel.coreModel.setParameterValueById(key, value);
        } else if (model.internalModel.setParamFloat) {
            // Cubism 2
             model.internalModel.setParamFloat(key, value);
        }
    });

    // Force update to apply changes if needed (usually automatic)
    model.update(app.ticker.deltaTime);
}

onBeforeUnmount(() => {
  if (app) {
    app.destroy(true, { children: true });
  }
});
</script>

<style scoped>
.live2d-container {
  width: 100%;
  height: 100%;
  display: flex;
  justify-content: center;
  align-items: center;
}
canvas {
    max-width: 100%;
}
</style>
