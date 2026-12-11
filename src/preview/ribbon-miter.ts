import { Vector3 } from 'three'
import type { Vec3 } from '../command/input.ts'

export class RibbonMiter {
  private readonly incoming = new Vector3()
  private readonly outgoing = new Vector3()
  private readonly tangent = new Vector3()
  private readonly view = new Vector3()
  private readonly offsetVector = new Vector3()

  offset(position: Vec3, before: Vec3 | undefined, after: Vec3 | undefined, camera: Vector3, halfWidth: number) {
    const [x, y, z] = position
    this.view.set(camera.x - x, camera.y - y, camera.z - z)
    const incoming = this.incoming.set(0, 0, 0)
    const outgoing = this.outgoing.set(0, 0, 0)
    if (before) this.normal(incoming, x - before[0], y - before[1], z - before[2])
    if (after) this.normal(outgoing, after[0] - x, after[1] - y, after[2] - z)

    const offset = this.offsetVector.addVectors(incoming, outgoing)
    if (offset.lengthSq() < 1e-8) return offset.copy(incoming).multiplyScalar(halfWidth)
    offset.normalize()
    // Each segment uses the same cross-section at the shared sample. Cap the spike at sharp bends.
    const projection = outgoing.lengthSq() && incoming.lengthSq() ? offset.dot(outgoing) : 1
    return offset.multiplyScalar(halfWidth / Math.max(.5, projection))
  }

  additiveOffset([x, y, z]: Vec3, before: Vec3, after: Vec3, camera: Vector3, halfWidth: number) {
    const { tangent, view, offsetVector: across } = this
    tangent.set(after[0] - before[0], after[1] - before[1], after[2] - before[2])
    if (tangent.lengthSq() < 1e-8) tangent.set(x - before[0], y - before[1], z - before[2])
    across.crossVectors(tangent, view.set(camera.x - x, camera.y - y, camera.z - z)).normalize()
    if (!(across.lengthSq() > 0)) {
      const axis = Math.abs(tangent.y) < Math.abs(tangent.x) ? view.set(0, 1, 0) : view.set(1, 0, 0)
      across.crossVectors(tangent, axis).normalize()
    }
    return across.multiplyScalar(halfWidth)
  }

  private normal(target: Vector3, x: number, y: number, z: number) {
    const tangent = this.tangent.set(x, y, z)
    if (tangent.lengthSq() < 1e-8) return
    target.crossVectors(tangent, this.view)
    if (!target.lengthSq()) {
      if (Math.abs(y) < Math.abs(x)) target.set(-z, 0, x)
      else target.set(0, z, -y)
    }
    target.normalize()
  }
}
