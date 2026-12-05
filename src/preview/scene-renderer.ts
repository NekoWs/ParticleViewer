import * as THREE from 'three'
import type { ParticleAssets } from '../assets/particle-assets.ts'
import { MAX_PARTICLES } from '../command/input.ts'
import { Bloom } from './bloom.ts'
import type { Frame } from './model.ts'
import { Sprites } from './sprites.ts'
import { Strands } from './strands.ts'
import { Transparency } from './transparency.ts'

const gridVertex = `
  varying vec3 world;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    world = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`
const gridFragment = `
  uniform vec2 focus;
  uniform float extent;
  uniform float opacity;
  varying vec3 world;
  float grid(vec2 p, float size) {
    vec2 v = p / size;
    vec2 width = min(fwidth(v), vec2(0.48));
    vec2 edge = abs(fract(v - 0.5) - 0.5) / max(width, vec2(0.00001));
    return 1.0 - min(min(edge.x, edge.y), 1.0);
  }
  void main() {
    vec2 p = world.xz;
    float near = 1.0 - smoothstep(extent * 0.24, extent, length(p - focus));
    float minor = grid(p, 1.0);
    float major = grid(p, 5.0);
    float axisX = 1.0 - smoothstep(0.0, max(fwidth(p.y) * 1.5, 0.005), abs(p.y));
    float axisZ = 1.0 - smoothstep(0.0, max(fwidth(p.x) * 1.5, 0.005), abs(p.x));
    vec3 rgb = mix(vec3(0.34, 0.42, 0.57), vec3(0.47, 0.48, 0.64), major);
    rgb = mix(rgb, vec3(0.66, 0.29, 0.34), axisX * 0.73);
    rgb = mix(rgb, vec3(0.28, 0.51, 0.76), axisZ * 0.78);
    gl_FragColor = vec4(rgb, max(max(minor * 0.31, major * 0.45), max(axisX, axisZ) * 0.62) * near * opacity);
  }
`

const backdropFragment = `
  varying vec2 screenUv;
  void main() {
    vec2 center = vec2(0.52, 0.54);
    float radius = length((screenUv - center) / (center * sqrt(2.0)));
    vec3 color = mix(vec3(35, 35, 55), vec3(25, 29, 43), min(radius / 0.44, 1.0));
    color = mix(color, vec3(17, 20, 30), clamp((radius - 0.44) / 0.33, 0.0, 1.0));
    color = mix(color, vec3(15, 18, 26), clamp((radius - 0.77) / 0.23, 0.0, 1.0));
    gl_FragColor = vec4(color / 255.0, 1.0);
  }
`

export class SceneRenderer {
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly sprites: Sprites
  private readonly strands: Strands
  private readonly bloom: Bloom
  private readonly transparency: Transparency
  private readonly backdrop = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    vertexShader: 'varying vec2 screenUv; void main() { screenUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: backdropFragment, depthTest: false, depthWrite: false, toneMapped: false,
  }))
  readonly grid = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    vertexShader: gridVertex, fragmentShader: gridFragment, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { focus: { value: new THREE.Vector2() }, extent: { value: 36 }, opacity: { value: 1 } },
  }))

  constructor(renderer: THREE.WebGLRenderer, assets: ParticleAssets, batchSize = MAX_PARTICLES) {
    this.renderer = renderer
    renderer.setClearColor(0x10131c, 0)
    renderer.outputColorSpace = THREE.SRGBColorSpace
    this.transparency = new Transparency(renderer)
    this.sprites = new Sprites(this.scene, assets, this.transparency, batchSize)
    this.strands = new Strands(this.scene, assets, this.transparency, batchSize)
    this.bloom = new Bloom(renderer)
    this.grid.rotation.x = -Math.PI / 2
    this.grid.scale.setScalar(36)
    this.backdrop.renderOrder = -1
    this.backdrop.frustumCulled = false
    this.scene.add(this.backdrop, this.grid)
  }

  resize(width: number, height: number, ratio = 1) {
    if (this.renderer.getPixelRatio() !== ratio) this.renderer.setPixelRatio(ratio)
    this.renderer.setSize(width, height, false)
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2())
    this.bloom.resize(size.x, size.y)
    this.transparency.resize(size.x, size.y)
  }

  draw(frame: Frame, camera: THREE.PerspectiveCamera, target: THREE.Vector3, halfResolutionBloom = false) {
    this.grid.material.uniforms.focus.value.set(target.x, target.z)
    camera.updateMatrixWorld()
    this.sprites.write(frame.points, camera)
    this.strands.write(frame.segments, frame.trails ?? [], camera.position)
    const grid = this.grid.visible
    const compositeTransparency = this.transparency.supported && (this.sprites.hasTranslucency || this.strands.hasTranslucency)
    const compositeEmission = this.sprites.hasEmission || this.strands.hasEmission
    if (compositeTransparency || compositeEmission) {
      this.backdrop.visible = false
      this.grid.visible = false
    }
    if (compositeTransparency) {
      this.transparency.collect(this.scene, camera, pass => {
        this.sprites.orderIndependentPass(pass)
        this.strands.draw(pass)
      })
    }
    if (compositeEmission) {
      this.sprites.emissionPass(true)
      this.strands.draw('emission')
      this.bloom.collect(this.scene, camera, halfResolutionBloom)
    }
    if (compositeTransparency) {
      this.sprites.visibility(false)
      this.strands.draw('hidden')
    } else if (compositeEmission) {
      this.sprites.emissionPass(false)
      this.strands.draw('normal')
    }
    // Additive light needs the backdrop in the same framebuffer as the particles.
    this.backdrop.visible = true
    this.grid.visible = grid
    this.renderer.render(this.scene, camera)
    if (compositeTransparency) {
      this.transparency.composite()
      if (this.sprites.hasThroughBlocks || this.strands.hasThroughBlocks) {
        this.backdrop.visible = false
        this.grid.visible = false
        this.sprites.orderIndependentPass()
        this.strands.draw('through')
        this.renderer.autoClear = false
        this.renderer.render(this.scene, camera)
        this.renderer.autoClear = true
        this.backdrop.visible = true
        this.grid.visible = grid
      }
      this.sprites.visibility(true)
      this.strands.draw('normal')
    }
    if (compositeEmission) this.bloom.composite()
  }
}
