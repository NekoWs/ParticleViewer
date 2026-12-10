import * as THREE from 'three'

export type TransparencyPass = 'bounds' | 'transmittance' | 'accumulate'

// 26.3 stores this eight-bin absorption function in a Haar wavelet basis.
// Direct bin averages reconstruct the same samples without a wavelet transform.
export const transparencyShader = `
  uniform sampler2D boundsMap;
  uniform sampler2D absorption0;
  uniform sampler2D absorption1;
  uniform bool additiveSurface;

  float depthBin(float distance, vec4 bounds) {
    float nearDepth = max(0.0, 1.0 / max(bounds.x, 0.000001) - 1.0);
    float span = max(bounds.y - nearDepth, 0.0001);
    float relative = clamp(distance - nearDepth, 0.0, span);
    if (span * 0.75 <= 10.0) return 7.0 * relative / span;
    if (relative <= 10.0) return 7.0 * relative * 0.075;
    return 7.0 * (0.75 + (relative - 10.0) * 0.25 / (span - 10.0));
  }

  float particleAbsorption(float alpha) {
    return clamp(-log(max(1.0 - alpha, 0.0001)), 0.0, 4.0);
  }

  float binCoverage(float index, float depth) {
    return clamp(index + 1.0 - depth, 0.0, 1.0);
  }

  float readBin(int bin, ivec2 pixel) {
    if (bin < 0) return 0.0;
    return bin < 4 ? texelFetch(absorption0, pixel, 0)[bin] : texelFetch(absorption1, pixel, 0)[bin - 4];
  }

  float transmitted(float depth, float own, ivec2 pixel) {
    int bin = int(floor(depth));
    float below = readBin(bin - 1, pixel) - own * binCoverage(float(bin - 1), depth);
    float current = readBin(bin, pixel) - own * binCoverage(float(bin), depth);
    return clamp(exp(-mix(below, current, fract(depth))), 0.0001, 1.0);
  }
`

export class Transparency {
  readonly supported: boolean
  readonly bounds: THREE.WebGLRenderTarget
  readonly absorption: THREE.WebGLRenderTarget
  readonly accumulation: THREE.WebGLRenderTarget
  private screen = new THREE.Scene()
  private camera = new THREE.Camera()
  private foreground = new THREE.Color()
  private material: THREE.ShaderMaterial
  private renderer: THREE.WebGLRenderer

  constructor(renderer: THREE.WebGLRenderer, enabled: boolean) {
    this.renderer = renderer
    const gl = renderer.getContext() as WebGL2RenderingContext
    this.supported = enabled && renderer.extensions.has('EXT_color_buffer_float') && gl.getParameter(gl.MAX_DRAW_BUFFERS) >= 2
    const target = (count = 1) => new THREE.WebGLRenderTarget(1, 1, {
      count, type: THREE.HalfFloatType, depthBuffer: false, magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter,
    })
    this.bounds = target()
    this.absorption = target(2)
    this.accumulation = target()
    this.material = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      uniforms: { accumulation: { value: this.accumulation.texture }, absorption: { value: this.absorption.textures[1] } },
      vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `
        uniform sampler2D accumulation;
        uniform sampler2D absorption;
        out vec4 outputColor;
        void main() {
          ivec2 pixel = ivec2(gl_FragCoord.xy);
          vec4 sum = texelFetch(accumulation, pixel, 0);
          float transmit = clamp(exp(-texelFetch(absorption, pixel, 0).a), 0.0001, 1.0);
          float coverage = transmit < 0.02 ? 1.0 : 1.0 - transmit;
          if (coverage < 0.00001 && dot(sum.rgb, vec3(1.0)) < 0.00001) discard;
          outputColor = vec4(sum.rgb * (sum.a > 0.00001 ? coverage / sum.a : 1.0), coverage);
        }
      `,
    })
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material)
    screen.frustumCulled = false
    this.screen.add(screen)
  }

  resize(width: number, height: number) {
    if (!this.supported) return
    this.bounds.setSize(width, height)
    this.absorption.setSize(width, height)
    this.accumulation.setSize(width, height)
  }

  collect(scene: THREE.Scene, camera: THREE.Camera, configure: (pass: TransparencyPass) => void) {
    const renderer = this.renderer
    const alpha = renderer.getClearAlpha()
    renderer.getClearColor(this.foreground)
    renderer.setClearColor(0, 0)
    const passes = [
      ['bounds', this.bounds], ['transmittance', this.absorption], ['accumulate', this.accumulation],
    ] as const
    for (const [pass, target] of passes) {
      configure(pass)
      renderer.setRenderTarget(target)
      renderer.render(scene, camera)
    }
    renderer.setRenderTarget(null)
    renderer.setClearColor(this.foreground, alpha)
  }

  composite() {
    const previous = this.renderer.autoClear
    this.renderer.autoClear = false
    this.renderer.render(this.screen, this.camera)
    this.renderer.autoClear = previous
  }
}
