import { project } from './project.ts'

const cubePose = `    let half_width = cube == 2 ? 1.58 : (cube == 1 ? 2.6 : 3.62)
    let reveal_start = cube == 2 ? 0.05 : (cube == 1 ? 0.44 : 0.94)
    let reveal_end = cube == 2 ? 0.84 : (cube == 1 ? 1.27 : 1.92)
    let turn = cube == 2 ? 1.42 : (cube == 1 ? -0.83 : 0.60)
    let tint = cube == 2 ? rgb(1, 0.68, 0.31) : (cube == 1 ? rgb(0.22, 0.98, 0.87) : rgb(0.20, 0.65, 1))
    let span = half_width * (1 + 0.022 * sin(2 * time.s + cube))
    let bank = 0.25 + 0.29 * cube
    let pitch = 0.45 + 0.24 * sin(0.9 * time.s + cube)
    let yaw = time.s * turn + 0.42 * cube
    transform rotate_z(bank), then rotate_x(pitch), then rotate_y(yaw)`

function cubeLayers(name: string, count: number, drawing: string) {
  return `pdraw particle compose ${name} at ~ ~7 ~ {
  let reveal_time = max(0, time.s - 0.05)
  repeat ${count} as layer {
    let cube = ${count - 1} - layer.index
${cubePose}
${drawing}
  }
  look {
    texture particledrawing:builtin/keyframe_glow
    size 0.210
    glow additive
  }
  life 126
  burst instanced
}`
}

function wireframe(marks: boolean) {
  return `    repeat 12 as edge {
      let axis = floor(edge.index / 4)
      let side_a = 2 * floor(edge.index % 4 / 2) - 1
      let side_b = 2 * (edge.index % 2) - 1
      let along = ${marks ? '(sample.index + 1) / (sample.count + 1)' : 'sample.u'}
      let track = 2 * along - 1
      draw curve (span * vec3(axis == 0 ? track : side_a, axis == 1 ? track : (axis == 2 ? side_b : side_a), axis == 2 ? track : side_b))
        render ${marks ? 'points samples 11' : 'ribbon samples 47'}
      look {
        let delay = 0.26 * (1 - abs(track))
        let reveal = smoothstep(reveal_start, reveal_end, reveal_time - delay)
        let hot = pow(0.5 + 0.5 * cos(2 * PI * (along - 0.54 * time.s) + 0.48 * edge.index + cube), 8)
        let flux = ${marks ? '0.16 + 0.60 * hot' : '0.49 + 0.46 * hot'}
        color = reveal * flux * mix(tint, rgb(0.87, 0.98, 1), 0.56 * hot)
        scale = ${marks ? '0.72 + 0.43 * hot' : '0.76 + 0.24 * hot'}
      }
    }`
}

const corners = `    let corner = sample.index
    let x_sign = 2 * floor(corner / 4) - 1
    let y_sign = 2 * floor(corner % 4 / 2) - 1
    let z_sign = 2 * (corner % 2) - 1
    draw curve (span * vec3(x_sign, y_sign, z_sign)) render points samples 8
    look {
      let reveal = smoothstep(reveal_start, reveal_end, reveal_time)
      color = 0.62 * reveal * mix(tint, rgb(0.87, 0.98, 1), 0.92)
      scale = 2.20
    }`

const grids = `    repeat 20 as strip {
      let face = 2 * floor(strip.index / 10) - 1
      let crosswise = strip.index % 2 == 1
      let lane = (floor(strip.index % 10 / 2) - 2) / 3
      let track = 2 * sample.u - 1
      draw curve (span * vec3(crosswise ? lane : track, face, crosswise ? track : lane))
        render ribbon samples 17
      look {
        let reveal = smoothstep(reveal_start, reveal_end, reveal_time - 0.34)
        let flux = 0.13 + 0.060 * pow(cos(0.65 * strip.index + 2 * time.s), 2)
        color = reveal * flux * tint
        scale = 0.65
      }
    }`

const orbitSeed = `    let loop = fract(fract(sin(seed_id * 12.9898) * 43758.5453) + 0.145 * time.s)
    let glint = 0.35 + 0.65 * pow(sin(fract(sin(seed_id * 91.2) * 43758.5453) * 2 * PI + 1.18 * time.s), 4)`

const orbit = `pdraw particle compose gravity_orbit at ~ ~7 ~ {
  let reveal_time = max(0, time.s - 0.05)
  let reveal = smoothstep(0.42, 1.61, reveal_time)
  look {
    texture particledrawing:builtin/keyframe_glow
    size 0.206
    glow additive
  }
  repeat 565 as mote {
    let seed_id = mote.index + 1
${orbitSeed}
    let angle = fract(sin(seed_id * 78.233) * 43758.5453) * 2 * PI + 1.48 * time.s + 3 * loop
    let radius = 3.65 + 2.15 * loop
    let altitude = (fract(sin(seed_id * 37.7) * 43758.5453) + fract(sin(seed_id * 19.2) * 43758.5453) - 1) * 2.25
    transform rotate_z(-0.52), then rotate_y(0.54)
    draw curve (vec3(radius * cos(angle), altitude, radius * sin(angle))) render points samples 1
    look {
      let flux = reveal * glint * 0.48 * pow(sin(PI * loop), 1.35)
      color = flux * rgb(1 - 0.73 * loop, 0.71 + 0.11 * loop, 0.37 + 0.63 * loop)
      scale = 0.72 + 0.60 * loop
    }
  }
  repeat 235 as star {
    let seed_id = 566 + star.index
${orbitSeed}
    let axis_y = 2 * fract(sin(seed_id * 34.51) * 43758.5453) - 1
    let angle = fract(sin(seed_id * 24.2) * 43758.5453) * 2 * PI + 0.08 * time.s
    let radius = 5.1 + 2.45 * fract(sin(seed_id * 29.39) * 43758.5453)
    let planar = radius * sqrt(1 - axis_y * axis_y)
    draw curve (vec3(planar * cos(angle), 0.84 * axis_y * radius, planar * sin(angle))) render points samples 1
    look {
      color = reveal * glint * 0.18 * rgb(0.29, 0.71 + 0.11 * loop, 1)
      scale = 0.53 + 0.35 * fract(sin(seed_id * 11.4) * 43758.5453)
    }
  }
  life 126
  burst instanced
}`

// Adapted from the ParticleDrawing Gravity Cube GPU HD data pack.
export const gravity = project('gravity', [
  {
    id: 'edges', poster: 48,
    source: '# Three nested layers rotate independently.\n' + cubeLayers('gravity_edges', 3, wireframe(false)),
  },
  {
    id: 'ticks', poster: 50,
    source: '# Marks are evenly spaced between the ends of each edge.\n' + cubeLayers('gravity_ticks', 3, wireframe(true)),
  },
  {
    id: 'corners', poster: 50,
    source: '# Eight sign combinations place a highlight at each cube corner.\n' + cubeLayers('gravity_corners', 3, corners),
  },
  {
    id: 'grids', poster: 54,
    source: '# Crossed lines fill the top and bottom faces of the two outer cubes.\n' + cubeLayers('gravity_grids', 2, grids),
  },
  {
    id: 'orbit', poster: 59,
    source: '# A tilted stream orbits in front of a slower star field.\n' + orbit,
  },
])
