import { project } from './project.ts'

export const showcase = project('showcase', [
  {
    id: 'prism-wave', poster: 34,
    source: `pdraw particle compose prism_backdrop at ~ ~2.8 ~ {
  draw grid from -3.10 -1.70 -0.22 to 3.10 1.70 -0.22 step 0.20
    where (
      length(vec3(max(0, abs(sample.pos.x) - 2.55), max(0, abs(sample.pos.y) - 1.15), 0)) <= 0.58
    )
    render points {
      look {
        color = rgb(0.04, 0.05, 0.09)
        alpha = 0.90
        texture particledrawing:builtin/soft_dot_hd
        size 0.38
        glow normal
      }
    }
  life 120
  burst instanced
}

pdraw particle compose prism_dispersion at ~ ~2.8 ~ {
  let tau = 2 * PI
  let phase = tau * time.s / 4.8

  repeat 3 as ch {
    let isR = ch.index == 0 ? 1 : 0
    let isG = ch.index == 1 ? 1 : 0
    let isB = ch.index == 2 ? 1 : 0
    let disp = (ch.index - 1) * 0.54

    repeat 25 as row {
      let y0 = -1.44 + 0.12 * row.index
      let ny = y0 / 1.50
      let x0 = -2.64 + 5.28 * sample.u
      let nx = x0 / 2.70

      let p1 = 1.95 * nx - 1.55 * ny - 2 * phase + disp
      let p2 = -1.25 * nx - 2.05 * ny + phase + 0.65 * disp
      let ridge = 0.62 * sin(p1) + 0.38 * sin(p2)
      let crest = clamp(0.5 + 0.5 * ridge, 0, 1)

      let dx = 0.11 * cos(p1) - 0.05 * cos(p2)
      let dy = -0.09 * cos(p1) - 0.08 * cos(p2)
      let dz = 0.13 * ridge
      let vignette = (1 - 0.22 * nx * nx) * (1 - 0.22 * ny * ny)
      let hot = pow(crest, 4.2)

      draw curve (vec3(x0 + dx, y0 + dy, dz)) render points samples 45 {
        look {
          let energy = (0.06 + 0.68 * pow(crest, 2.2)) * vignette
          color = rgb(
            isR * energy + 0.20 * hot,
            isG * energy * 0.96 + 0.20 * hot,
            isB * energy + 0.24 * hot
          )
          alpha = clamp(0.18 + 0.80 * pow(crest, 1.8), 0, 1)
          scale = 0.86 + 0.58 * crest
          texture particledrawing:builtin/soft_dot_hd
          size 0.185
          glow additive
        }
      }
    }
  }
  life 120
  burst instanced
}`,
  },
  {
    id: 'blackhole', poster: 48,
    source: `pdraw particle compose blackhole_horizon at ~ ~3.2 ~ {
  let sec = time.s
  let fade = smoothstep(0.0, 0.45, sec) * (1 - smoothstep(5.3, 6.0, sec))

  draw sphere radius 0.94 render points samples 240 {
    look {
      color = rgb(0.015, 0.015, 0.03)
      alpha = 0.96 * fade
      texture particledrawing:builtin/soft_dot_hd
      size 0.40
      glow normal
    }
  }
  life 120
  burst instanced
}

pdraw particle compose blackhole_accretion at ~ ~3.2 ~ {
  let sec = time.s
  let fade = smoothstep(0.0, 0.50, sec) * (1 - smoothstep(5.3, 6.0, sec))
  transform rotate_z(-0.24), then rotate_x(0.16)

  repeat 12 as lane {
    let r = 1.18 + 0.22 * lane.index
    let speed = 2.4 / sqrt(r)
    let theta = 2 * PI * sample.u
    let doppler = 0.5 + 0.5 * cos(theta - 0.65)
    let swirl = pow(0.5 + 0.5 * cos(3 * theta + sec * speed * 1.8 - lane.index * 0.8), 3)
    let heat = clamp(0.34 + 0.46 * doppler + 0.34 * (1 - lane.u), 0, 1)

    draw circle plane xz radius (r)
      offset local.y (0.035 * sin(4 * theta + sec * 2.4 + lane.index))
      render ribbon samples 105 seam duplicate {
      look {
        color = mix(rgb(0.95, 0.30, 0.10), mix(rgb(1.00, 0.76, 0.32), rgb(0.90, 0.97, 1.00), heat), heat)
        alpha = fade * (0.30 + 0.64 * doppler) * (0.55 + 0.45 * swirl)
        scale = 0.80 + 0.55 * (1 - lane.u) + 0.25 * doppler
        texture particledrawing:builtin/keyframe_glow
        size 0.30
        glow additive
      }
    }
  }

  repeat 3 as arch {
    let r = 1.08 + 0.09 * arch.index
    draw circle plane xy radius (r)
      offset local.z (-0.08 + 0.08 * arch.index)
      render ribbon samples 89 seam duplicate {
      look {
        let crown = pow(abs(sin(2 * PI * sample.u)), 0.70)
        color = mix(rgb(1.00, 0.68, 0.26), rgb(1.00, 0.97, 0.88), crown)
        alpha = fade * (0.34 + 0.60 * crown)
        texture particledrawing:builtin/keyframe_glow
        size 0.25
        glow additive
      }
    }
  }

  repeat 6 as jet {
    let dir = jet.index < 3 ? 1 : -1
    let arm = jet.index % 3
    let u = sample.u
    let y = dir * (0.95 + 3.1 * u)
    let rad = 0.14 + 0.48 * pow(u, 1.35)
    let ang = 2 * PI * (arm / 3) + dir * (4.5 * u - 2.8 * sec)

    draw curve (vec3(rad * cos(ang), y, rad * sin(ang))) render ribbon samples 41 {
      look {
        color = mix(rgb(1.00, 0.90, 0.66), rgb(0.42, 0.80, 1.00), u)
        alpha = fade * (1 - u) * smoothstep(0.0, 0.10, u) * 0.84
        scale = 0.72 + 0.68 * u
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
    id: 'lotus', poster: 56,
    source: `pdraw particle compose astral_lotus at ~ ~1.8 ~ {
  let sec = time.s
  let fade = smoothstep(0.0, 0.45, sec) * (1 - smoothstep(5.3, 6.0, sec))
  let bloom = smoothstep(0.10, 1.75, sec) + 0.05 * sin(sec * 2.1)
  transform rotate_y(sec * 0.28)

  repeat 2 as ripple {
    let r = 1.6 + 1.35 * fract(0.32 * sec + 0.5 * ripple.index)
    let pulse = sin(PI * fract(0.32 * sec + 0.5 * ripple.index))
    draw circle plane xz radius (r) offset local.y (-0.12) render ribbon samples 81 seam duplicate {
      look {
        color = rgb(0.32, 0.88, 0.96)
        alpha = fade * 0.45 * pulse
        texture particledrawing:builtin/keyframe_glow
        size 0.18
        glow additive
      }
    }
  }

  repeat 2 as tier {
    let isOuter = tier.index == 1
    let openAngle = (isOuter ? 1.08 : 0.68) * bloom + 0.18
    let len = isOuter ? 2.45 : 1.85
    let lift = isOuter ? 0.0 : 0.22

    repeat 8 as petal {
      let yaw = 2 * PI * petal.u + (isOuter ? PI / 8 : 0)
      transform rotate_y(yaw)

      repeat 2 as side {
        let mirror = side.index == 0 ? -1 : 1
        let u = sample.u
        let width = mirror * (isOuter ? 0.54 : 0.42) * sin(PI * pow(u, 0.78))
        let reach = len * u * sin(openAngle + 0.32 * u)
        let rise = lift + len * u * cos(openAngle + 0.22 * u) + 0.18 * sin(PI * u)

        draw curve (vec3(width, rise, reach)) render ribbon samples 29 {
          look {
            let tip = pow(u, 1.4)
            let baseTint = isOuter ? rgb(0.36, 0.82, 1.00) : rgb(0.96, 0.54, 0.88)
            color = mix(baseTint, rgb(1.00, 0.95, 0.78), 0.75 * tip)
            alpha = fade * (0.38 + 0.54 * sin(PI * u))
            scale = 0.65 + 0.55 * sin(PI * u)
            texture particledrawing:builtin/keyframe_glow
            size 0.22
            glow additive
          }
        }
      }
    }
  }
  life 120
  burst instanced
}

pdraw particle emitter lotus_pollen at ~ ~2.1 ~ {
  emit burst count 160
  life 120 ticks
  init {
    let ang = 2 * PI * rand01(0)
    let rad = 0.15 + 0.55 * sqrt(rand01(1))
    let drift = 0.6 + 0.8 * rand01(2)
    let offsetPhase = rand01(3)
    scale = 0.55 + 0.65 * rand01(4)
  }
  frame {
    let fade = smoothstep(0.0, 0.45, time.s) * (1 - smoothstep(5.3, 6.0, time.s))
    let cycle = fract(offsetPhase + 0.34 * time.s)
    let spin = ang + cycle * 2.4 * drift
    let r = rad + 0.48 * cycle
    pos = vec3(r * cos(spin), 2.35 * cycle, r * sin(spin))
    color = mix(rgb(1.00, 0.92, 0.58), rgb(0.48, 0.95, 0.92), cycle)
    color.a = fade * sin(PI * cycle) * 0.88
  }
  look {
    texture particledrawing:builtin/keyframe_glow
    size 0.22
    glow additive
  }
}`,
  },
  {
    id: 'supernova', poster: 27,
    source: `pdraw particle compose supernova_spectacle at ~ ~3.6 ~ {
  let sec = time.s
  let envelope = smoothstep(0.04, 0.35, sec) * (1 - smoothstep(5.2, 6.0, sec))
  let squeeze = smoothstep(0.25, 1.02, sec)
  let ignited = smoothstep(1.00, 1.08, sec)
  let since = max(0, sec - 1.04)

  repeat 8 as ring {
    let k = ring.index
    let radius = (1.85 - 1.42 * squeeze) + 0.42 * ignited
    let tilt = 0.35 + 0.42 * k
    let yaw = 0.8 * k + 1.4 * sec + 3.6 * squeeze * squeeze
    let coreFade = (1 - 0.72 * smoothstep(1.15, 2.20, sec)) * envelope

    transform rotate_x(tilt), then rotate_y(yaw)
    draw circle plane xz radius (radius) render ribbon samples 73 seam duplicate {
      look {
        let pulse = pow(0.5 + 0.5 * cos(2 * PI * (2 * sample.u - 1.1 * sec) + k), 5)
        color = mix(rgb(1.00, 0.72, 0.32), rgb(0.92, 0.98, 1.00), 0.55 * squeeze + 0.35 * pulse)
        alpha = coreFade * (0.34 + 0.62 * pulse)
        texture particledrawing:builtin/keyframe_glow
        size 0.24
        glow additive
      }
    }
  }

  draw dot render points samples 1 {
    look {
      let flash = smoothstep(0.96, 1.06, sec) * (1 - smoothstep(1.08, 1.62, sec))
      color = rgb(1.00, 0.95, 0.82)
      alpha = flash * envelope
      scale = 0.8 + 2.6 * smoothstep(0, 0.35, since)
      texture particledrawing:builtin/keyframe_glow
      size 1.75
      glow additive
    }
  }

  repeat 3 as front {
    let lead = max(0, sec - 1.04 - 0.08 * front.index)
    let radius = 0.35 + 3.65 * (1 - exp(-3.1 * lead))
    let waveAlpha = smoothstep(0.0, 0.08, lead) * (1 - smoothstep(0.40, 1.75, lead)) * envelope

    transform rotate_x(0.28 + 0.58 * front.index), then rotate_y(0.9 * front.index - 0.45 * lead)
    draw circle plane xz radius (radius) render ribbon samples 97 seam duplicate {
      look {
        color = mix(rgb(1.00, 0.82, 0.44), rgb(0.36, 0.88, 1.00), 0.35 * front.index + 0.35 * clamp(lead, 0, 1))
        alpha = waveAlpha * 0.92
        texture particledrawing:builtin/keyframe_glow
        size 0.28
        glow additive
      }
    }
  }

  repeat 44 as jet {
    let id = jet.index + 1
    let zDir = 1 - 2 * ((jet.index + 0.5) / 44)
    let rPlanar = sqrt(max(0, 1 - zDir * zDir))
    let lon = PI * (3 - sqrt(5)) * id
    let reach = 3.65 * (1 - exp(-2.4 * since)) * (0.74 + 0.42 * fract(sin(id * 19.7) * 43758.5453))
    let u = sample.u
    let dist = reach * u
    let curl = 0.32 * u * u * sin(3.2 * u - 2.4 * since + id)
    let dir = vec3(rPlanar * cos(lon), zDir, rPlanar * sin(lon))
    let side = vec3(-sin(lon), 0.35 * cos(id), cos(lon))

    draw curve (dir * dist + side * curl) render ribbon samples 25 {
      look {
        let jetFade = smoothstep(0.0, 0.14, since) * (1 - smoothstep(2.6, 4.9, since)) * envelope
        let head = pow(u, 1.35) * (1 - 0.25 * u)
        color = mix(rgb(1.00, 0.68, 0.30), mix(rgb(0.34, 0.92, 0.98), rgb(0.72, 0.50, 1.00), u), smoothstep(0.12, 0.92, u + 0.22 * since))
        alpha = jetFade * (0.26 + 0.72 * head) * sin(PI * clamp(u * 0.92 + 0.05, 0, 1))
        scale = 0.62 + 0.68 * sin(PI * u)
        texture particledrawing:builtin/keyframe_glow
        size 0.25
        glow additive
      }
    }
  }
  life 120
  burst instanced
}`,
  },
])
