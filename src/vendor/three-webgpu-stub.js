/**
 * The graph libraries import `three/webgpu` for an optional WebGPU renderer that this
 * site never enables (useWebGPU is false). Aliasing it to this stub in vite.config.js
 * keeps the WebGPU renderer and its node system (several hundred KB) out of the bundle.
 */
export class WebGPURenderer {
  constructor() {
    throw new Error('WebGPU rendering is not included in this build.');
  }
}
