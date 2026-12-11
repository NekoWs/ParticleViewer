import { project } from './project.ts'

export const compose = project('compose', [
  {
    id: 'ribbons', poster: 36,
    source: `pdraw particle compose braided_torus_ribbons at ~ ~2.8 ~ {
  let sec = time.s
  let fade = smoothstep(0.0, 0.45, sec) * (1 - smoothstep(5.3, 6.0, sec))
  transform rotate_y(sec * 0.38), then rotate_x(0.42 + 0.18 * sin(sec * 0.7))

  repeat 4 as strand {
    let phase = 2 * PI * strand.u
    let azimuth = 2 * PI * sample.u
    let twist = 3 * azimuth - sec * 1.9 + phase
    let major = 2.05 + 0.62 * cos(twist)
    let x = major * cos(azimuth)
    let y = 0.68 * sin(twist)
    let z = major * sin(azimuth)

    draw curve (vec3(x, y, z)) render ribbon samples 145 {
      look {
        let palette = mix(rgb(0.20, 0.94, 0.88), rgb(0.76, 0.46, 1.00), strand.u)
        let pulse = pow(0.5 + 0.5 * cos(2 * PI * (2 * sample.u - 0.65 * sec) + phase), 6)
        color = mix(palette, rgb(1.00, 0.93, 0.70), 0.70 * pulse)
        alpha = fade * (0.36 + 0.60 * pulse)
        scale = 0.74 + 0.46 * pulse
        texture particledrawing:builtin/keyframe_glow
        size 0.26
        glow additive
      }
    }
  }
  life 120
  burst instanced
}`,
  },
  {
    id: 'orbits', poster: 42,
    source: `pdraw particle compose astrolabe_orbits at ~ ~3.2 ~ {
  let sec = time.s
  let fade = smoothstep(0.05, 0.55, sec) * (1 - smoothstep(5.3, 6.0, sec))
  let open = 0.72 + 0.28 * smoothstep(0.0, 1.0, sec)

  draw sphere radius 0.48 render points samples 72 {
    look {
      color = rgb(1.00, 0.84, 0.52)
      alpha = fade * (0.58 + 0.35 * sin(sec * 3.2 + sample.u * 12))
      texture particledrawing:builtin/keyframe_glow
      size 0.26
      glow additive
    }
  }

  repeat 4 as ring {
    let k = ring.index
    let radius = (1.65 + 0.68 * k) * open
    let tilt = 0.36 + 0.44 * k + 0.16 * sin(0.8 * sec + k)
    let spin = sec * (k % 2 == 0 ? 0.46 : -0.38) + 0.9 * k
    let tint = mix(rgb(0.32, 0.86, 1.00), rgb(1.00, 0.78, 0.42), ring.u)

    transform rotate_x(tilt), then rotate_y(spin)
    path circle plane xz radius (radius)

    draw circle plane xz radius (radius) render ribbon samples 85 seam duplicate {
      look {
        let wave = pow(0.5 + 0.5 * cos(2 * PI * (2 * sample.u - 0.5 * sec) + k), 8)
        color = mix(tint, rgb(0.94, 0.99, 1.00), 0.55 * wave)
        alpha = fade * (0.32 + 0.54 * wave)
        texture particledrawing:builtin/keyframe_glow
        size 0.24
        glow additive
      }
    }

    along path count 24 as mark {
      let len = mark.index % 4 == 0 ? 0.24 : 0.10
      draw line radial from -0.08 to (len) render ribbon samples 4 {
        look {
          color = tint
          alpha = fade * (mark.index % 4 == 0 ? 0.76 : 0.40)
          texture particledrawing:builtin/keyframe_glow
          size 0.17
          glow additive
        }
      }
    }

    let dir = k % 2 == 0 ? 1 : -1
    let headTurns = dir * 0.26 * sec + 0.27 * k
    let tailTurns = 0.20
    draw path from (headTurns) to (headTurns - dir * tailTurns) render ribbon samples 32 {
      look {
        color = mix(rgb(1.00, 0.97, 0.88), tint, sample.u)
        alpha = fade * pow(1 - sample.u, 1.65)
        scale = 1.05 - 0.55 * sample.u
        texture particledrawing:builtin/keyframe_glow
        size 0.40
        glow additive
      }
    }
    draw path at (headTurns) render points samples 1 {
      look {
        color = rgb(0.95, 0.99, 1.00)
        alpha = 0.96 * fade
        texture particledrawing:builtin/keyframe_glow
        size 0.82
        glow additive
      }
    }
  }
  life 120
  burst instanced
}`,
  },
  {
    id: 'lattice', poster: 38,
    source: `pdraw particle compose ripple_lattice at ~ ~1.8 ~ {
  let sec = time.s
  let fade = smoothstep(0.0, 0.45, sec) * (1 - smoothstep(5.3, 6.0, sec))
  let gx = (sample.index % 41 - 20) * 0.2
  let gz = (floor(sample.index / 41) - 20) * 0.2
  let dist = sqrt(gx * gx + gz * gz)
  let ripple = sin(2.5 * dist - 4.0 * sec)

  draw grid from -4.0 0 -4.0 to 4.0 0 4.0 step 0.2
    offset local.y (0.44 * ripple * exp(-0.18 * dist))
    where (
      length(sample.pos) >= 0.65 &&
      length(sample.pos) <= 3.35 + 0.55 * cos(6 * atan2(sample.pos.z, sample.pos.x))
    )
    render points {
      look {
        let wave = 0.5 + 0.5 * ripple
        let crest = pow(wave, 3)
        color = mix(rgb(0.18, 0.72, 1.00), mix(rgb(0.68, 0.48, 1.00), rgb(1.00, 0.92, 0.68), crest), wave)
        alpha = fade * (0.36 + 0.62 * crest)
        scale = 0.82 + 0.58 * crest
        texture particledrawing:builtin/soft_dot_hd
        size 0.16
        glow additive
      }
    }
  life 120
  burst instanced
}`,
  },
  {
    id: 'halo', poster: 45,
    source: `pdraw particle compose obsidian_gold_crown at ~ ~2.8 ~ {
  let sec = time.s
  let fade = smoothstep(0.05, 0.50, sec) * (1 - smoothstep(5.3, 6.0, sec))
  transform rotate_y(sec * 0.35)

  repeat 2 as band {
    let sign = band.index == 0 ? 1 : -1
    transform rotate_x(sign * 0.40), then rotate_z(0.22 * sin(sec + band.index * 2))

    draw circle plane xz radius (2.35 + 0.22 * band.index) render ribbon samples 97 seam duplicate {
      look {
        color = rgb(0.06, 0.07, 0.13)
        alpha = 0.90 * fade
        texture particledrawing:builtin/soft_dot_hd
        size 0.54
        glow normal
      }
    }

    repeat 2 as rim {
      let edge = rim.index == 0 ? -0.25 : 0.25
      draw circle plane xz radius (2.35 + 0.22 * band.index)
        offset local.y (edge)
        render ribbon samples 97 seam duplicate {
        look {
          let glint = pow(0.5 + 0.5 * cos(2 * PI * (2 * sample.u - sign * 0.55 * sec)), 8)
          color = mix(rgb(0.96, 0.68, 0.26), rgb(1.00, 0.97, 0.84), glint)
          alpha = fade * (0.46 + 0.52 * glint)
          texture particledrawing:builtin/keyframe_glow
          size 0.21
          glow additive
        }
      }
    }
  }

  repeat 8 as spire {
    let ang = 2 * PI * spire.u + sec * 0.25
    let bob = 0.22 * sin(sec * 2.4 + spire.index)
    let t = 2 * sample.u - 1
    draw curve (vec3(2.95 * cos(ang), bob + 0.88 * t, 2.95 * sin(ang))) render ribbon samples 17 {
      look {
        let tip = 1 - abs(t)
        color = mix(rgb(1.00, 0.72, 0.30), rgb(1.00, 0.96, 0.82), tip)
        alpha = fade * pow(tip, 1.3)
        scale = 0.38 + 0.95 * tip
        texture particledrawing:builtin/keyframe_glow
        size 0.26
        glow additive
      }
    }
  }
  life 120
  burst instanced
}`,
  },
])
