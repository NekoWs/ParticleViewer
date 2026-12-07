const pose = `  let sec = time.ms / 1000
  let grow = 0.69 + 0.31 * smoothstep(0.10, 1.20, sec)
  let fade = smoothstep(0.10, 0.68, sec) * (1 - smoothstep(5.64, 6.34, sec))
  repeat 6 as ring {
    let k = ring.index
    let radius = (2.30 + 0.62 * k) * grow
    let tilt = 0.31 + 0.41 * k + 0.20 * sin(0.76 * sec + k)
    let yaw = sec * (k % 2 == 0 ? -0.33 : 0.40) + 1.10 * k
    let base = mix(rgb(0.53, 0.32, 1), rgb(1, 0.85, 0.49), ring.u)
    transform rotate_x(tilt), then rotate_y(yaw)`

const rails = `    repeat 3 as rail {
      let side = rail.index - (rail.count - 1) / 2
      let center = side == 0
      draw circle plane xz radius (radius + 0.095 * side)
        offset local.y (0.083 * side)
        render ribbon samples 81 seam duplicate
      look {
        let hot = pow(0.5 + 0.5 * cos(2 * PI * (3 * sample.u - 0.64 * sec) + k), 10)
        color = mix(base, rgb(0.87, 0.98, 1), 0.57 * hot)
        alpha = fade * (center ? 0.34 + 0.58 * hot : 0.17 + 0.32 * hot)
        scale = center ? 1 : 0.64
        texture particledrawing:builtin/keyframe_glow
        size 0.270
        glow additive
      }
    }`

const marks = `    path circle plane xz radius (radius)
    along path count 32 as mark {
      let length = mark.index % 4 == 0 ? 0.23 : 0.09
      draw line radial from -0.16 to (length) render ribbon samples 5
      look {
        let hot = pow(0.5 + 0.5 * cos(2 * PI * (mark.u - 0.31 * sec) + k), 6)
        color = base
        alpha = fade * (0.25 + 0.55 * hot)
        texture particledrawing:builtin/keyframe_glow
        size 0.213
        glow additive
      }
    }`

function scene(name: string, draw: string) {
  return `pdraw particle compose ${name} at ~ ~7 ~ {
${pose}
${draw}
  }
  life 128
  burst instanced
}`
}

export const armillaryRails = scene('pd3d_armillary_rings', rails)
export const armillaryMarks = scene('pd3d_armillary_ticks', marks)
export const armillaryRailsAndMarks = scene('pd3d_armillary', rails + '\n' + marks)
