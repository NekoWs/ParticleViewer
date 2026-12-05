import * as THREE from 'three'

const fragment = `
  uniform sampler2D source;
  uniform vec2 stepSize;
  varying vec2 coord;
  void main() {
    if (stepSize == vec2(0.0)) {
      gl_FragColor = vec4(texture2D(source, coord).rgb, 0.0);
      return;
    }
    vec3 rgb = texture2D(source, coord).rgb * 0.227027;
    rgb += (texture2D(source, coord - stepSize * 1.384615).rgb + texture2D(source, coord + stepSize * 1.384615).rgb) * 0.276216;
    rgb += (texture2D(source, coord - stepSize * 3.230769).rgb + texture2D(source, coord + stepSize * 3.230769).rgb) * 0.085270;
    rgb += (texture2D(source, coord - stepSize * 6.0).rgb + texture2D(source, coord + stepSize * 6.0).rgb) * 0.025;
    gl_FragColor = vec4(rgb, 0.0);
  }
`

export class Bloom {
  private source: THREE.WebGLRenderTarget
  private horizontal: THREE.WebGLRenderTarget
  private vertical: THREE.WebGLRenderTarget
  private scene = new THREE.Scene()
  private camera = new THREE.Camera()
  private clearColor = new THREE.Color()
  private material = new THREE.ShaderMaterial({
    uniforms: { source: { value: null }, stepSize: { value: new THREE.Vector2() } },
    vertexShader: 'varying vec2 coord; void main() { coord = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: fragment, depthTest: false, depthWrite: false, toneMapped: false,
  })

  constructor(private renderer: THREE.WebGLRenderer) {
    const type = renderer.extensions.has('EXT_color_buffer_float') ? THREE.HalfFloatType : THREE.UnsignedByteType
    const target = () => new THREE.WebGLRenderTarget(1, 1, { type, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter })
    this.source = target()
    this.horizontal = target()
    this.vertical = target()
    this.scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material))
  }

  resize(width: number, height: number) {
    this.source.setSize(width, height)
    this.horizontal.setSize(Math.ceil(width / 2), Math.ceil(height / 2))
    this.vertical.setSize(this.horizontal.width, this.horizontal.height)
  }

  collect(scene: THREE.Scene, camera: THREE.Camera, halfResolution: boolean) {
    const alpha = this.renderer.getClearAlpha()
    this.renderer.getClearColor(this.clearColor)
    this.renderer.setClearColor(0, 0)
    // The vertical buffer is available as a half-resolution source before the blur.
    const source = halfResolution ? this.vertical : this.source
    this.renderer.setRenderTarget(source)
    this.renderer.render(scene, camera)
    this.draw(source, this.horizontal, 2 / this.source.width, 0)
    this.draw(this.horizontal, this.vertical, 0, 1 / this.horizontal.height)
    this.renderer.setRenderTarget(null)
    this.renderer.setClearColor(this.clearColor, alpha)
  }

  composite() {
    const previous = this.renderer.autoClear
    this.renderer.autoClear = false
    this.material.transparent = true
    this.material.blending = THREE.CustomBlending
    this.material.blendSrc = THREE.OneFactor
    this.material.blendDst = THREE.OneFactor
    this.material.blendSrcAlpha = THREE.ZeroFactor
    this.material.blendDstAlpha = THREE.OneFactor
    this.draw(this.vertical, null, 0, 0)
    this.material.transparent = false
    this.material.blending = THREE.NoBlending
    this.renderer.autoClear = previous
  }

  private draw(from: THREE.WebGLRenderTarget, to: THREE.WebGLRenderTarget | null, x: number, y: number) {
    this.material.uniforms.source.value = from.texture
    this.material.uniforms.stepSize.value.set(x, y)
    this.renderer.setRenderTarget(to)
    this.renderer.render(this.scene, this.camera)
  }
}
