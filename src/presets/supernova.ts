import { project } from './project.ts'

// Adapted from the ParticleDrawing Supernova Impact data pack.
export const supernova = project('supernova', [
  {
    id: 'core', poster: 16,
    source: `# The rotating gold core contracts before ignition.
pdraw particle compose nova_core at ~ ~8 ~ {
  let sec = time.s
  let envelope = smoothstep(0.10, 0.68, sec) * (1 - smoothstep(5.64, 6.34, sec))
  repeat 13 as band {
    let ring = band.index
    let theta = 2 * PI * sample.u
    let squeeze = smoothstep(0.57, 1.04, sec)
    let charge = smoothstep(0.74, 1.00, sec) * (1 - smoothstep(1.05, 1.25, sec))
    let pre_spin = clamp(sec - 0.47, 0, 0.61)
    let radius = 1.77 - 1.45 * squeeze + 0.21 * smoothstep(1.08, 1.43, sec)
    let tilt = 0.33 + 0.39 * ring + 0.12 * squeeze * sin(0.9 * ring)
    let yaw = 0.77 * ring + 1.17 * sec + 3.8 * pre_spin * pre_spin + 1.7 * max(0, sec - 1.08)
    let beat = 0.32 + 0.68 * pow(0.5 + 0.5 * cos(2 * PI * (0.14 * ring - 0.84 * sec - 1.45 * pre_spin * pre_spin) + theta), 5)
    let brightness = (0.23 + 0.48 * (1 - squeeze) + 0.43 * charge) * beat * (1 - 0.57 * smoothstep(1.25, 2.95, sec))
    let light_out = clamp(brightness * envelope, 0, 1)

    transform rotate_x(tilt), then rotate_y(yaw)
    draw circle plane xz radius (radius) render ribbon samples 105 seam duplicate
    look {
      let tint = 0.28 + 0.46 * beat + 0.25 * charge
      color = rgb(1.00 - 0.17 * tint, 0.85 + 0.10 * tint, 0.49 + 0.51 * tint) * light_out
      scale = 0.40 + 0.67 * (1 - squeeze) + 0.33 * charge
      texture particledrawing:builtin/keyframe_glow
      size 0.245
      glow additive
    }
  }
  life 129
  burst instanced
}`,
  },
  {
    id: 'flash', poster: 22,
    source: `# The two sprites peak just after the ignition clock.
pdraw particle compose nova_flash at ~ ~8 ~ {
  let sec = time.s
  let envelope = smoothstep(0.10, 0.68, sec) * (1 - smoothstep(5.64, 6.34, sec))
  let sprite = sample.index
  let since = max(0, sec - 1.04)
  let flash_on = smoothstep(0.975, 1.065, sec)
  let decay = 1 - smoothstep(1.075 + 0.03 * sprite, 1.24 + 0.10 * sprite, sec)
  let brightness = flash_on * decay * (1 - 0.56 * sprite)
  let light_out = clamp(brightness * envelope, 0, 1)

  draw curve (vec3(0, 0, 0)) render points samples 2
  look {
    color = rgb(1 - 0.16 * sprite, 0.93 - 0.36 * sprite, 0.74 - 0.51 * sprite) * light_out
    scale = (0.38 + 1.62 * smoothstep(0, 0.25, since)) * (1 + 1.4 * sprite)
    texture particledrawing:builtin/keyframe_glow
    size 1.45
    glow additive
  }
  life 129
  burst instanced
}`,
  },
  {
    id: 'shock', poster: 29,
    source: `# Three distinct tilted fronts depart in quick succession.
pdraw particle compose nova_shock at ~ ~8 ~ {
  let sec = time.s
  let envelope = smoothstep(0.10, 0.68, sec) * (1 - smoothstep(5.64, 6.34, sec))
  repeat 3 as front {
    let wave = front.index
    let theta = 2 * PI * sample.u
    let lead = sec - 1.04 - 0.075 * wave
    let sweep = max(0, lead)
    let radius = (0.46 + 8.7 * (1 - exp(-4.75 * sweep))) * (1 + 0.031 * sin(7 * theta - 11 * sweep + 2 * wave))
    let tilt = 0.24 + 0.56 * wave + 0.23 * sweep
    let yaw = 0.63 + 1.59 * wave - 0.72 * sweep
    let crest = 0.64 + 0.36 * pow(0.5 + 0.5 * cos(5 * theta - 13 * sweep + wave), 5)
    let brightness = (0.91 - 0.16 * wave) * smoothstep(0, 0.085, lead) * (1 - smoothstep(0.23, 0.73, lead)) * crest
    let light_out = clamp(brightness * envelope, 0, 1)

    transform rotate_x(tilt), then rotate_y(yaw)
    draw circle plane xz radius (radius) render ribbon samples 129 seam duplicate
    look {
      let tint = 0.32 * wave + 0.18 * smoothstep(0, 0.4, sweep)
      color = rgb(1.00 - 0.45 * tint, 0.76 + 0.14 * tint, 0.34 + 0.66 * tint) * light_out
      scale = 0.88 + 0.22 * crest - 0.40 * smoothstep(0.1, 0.72, sweep)
      texture particledrawing:builtin/keyframe_glow
      size 0.27
      glow additive
    }
  }
  life 129
  burst instanced
}`,
  },
  {
    id: 'jets', poster: 39,
    source: `# Each jet follows a direction generated from a fixed seed.
pdraw particle compose nova_jets at ~ ~8 ~ {
  /* Clock and strand coordinates */
  let sec = time.s
  let envelope = smoothstep(0.10, 0.68, sec) * (1 - smoothstep(5.64, 6.34, sec))
  repeat 68 as jet {
    let tail = sample.u
    let delay = 0.11 * (0.5 + 0.5 * sin(jet.index * 2.39996))
    let flight = max(0, sec - 1.04 - delay)

    /* Seed direction, outward shear and rotation */
    let seed_id = 61598 + 2 * jet.index
    let axis = vec3(1, 0, 0).rotateZ(asin(2 * rand(seed_id) - 1)).rotateY(2 * PI * rand(seed_id + 1))
    let reach = 0.61 * (1 - exp(-3.12 * flight)) + 0.39 * (1 - exp(-0.80 * flight))
    let flex = exp(-0.47 * flight) * smoothstep(0.03, 0.23, flight)
    let bend = sin(11 * tail - 7.2 * flight + jet.index * 2.39996)
    let dist = (0.52 + (5.4 + 0.82 * sin(jet.index * 4.7)) * reach) * tail + 0.16 * tail * flex * bend
    let curl = tail * tail * (0.69 * (1 - exp(-1.84 * flight)) + 0.48 * flight + 0.42 * flex * bend) * (1 + 0.32 * sin(jet.index))
    let sway = 0.36 * tail * tail * flex * sin(8 * tail - 9 * flight + jet.index * 1.73)
    let flat_x = axis.x * dist + (0.25 * axis.y - axis.z) * curl + axis.y * sway
    let flat_z = axis.z * dist + (axis.x - 0.19 * axis.y) * curl - 0.4 * axis.y * sway
    let yaw = 0.36 * sec + 0.77 * (1 - exp(-1.47 * flight))

    /* Light traveling along each strand */
    let tip = max(0, sin(PI * tail))
    let packet = pow(0.5 + 0.5 * cos(2 * PI * (1.38 * tail - 1.95 * flight) + jet.index * 2.39996), 6)
    let front = exp(-30 * pow(tail - min(1.5, 3.6 * flight), 2))
    let heat = clamp(1 - tail + 0.47 * packet + 0.22 * front, 0, 1)
    let reveal = smoothstep(0.015, 0.12, flight) * smoothstep(-0.17, 0.02, 3.8 * flight - tail)
    let brightness = reveal * (1 - smoothstep(2.65 + 2 * delay, 5.37, sec)) * (0.22 + 0.39 * heat + 0.32 * packet + 0.40 * front) * pow(tip, 0.58)
    let light_out = clamp(brightness * envelope, 0, 1)

    transform rotate_y(yaw)
    let height = axis.y * dist + (0.19 * axis.z - 0.25 * axis.x) * curl + (0.4 * axis.z - axis.x) * sway
    draw curve (vec3(flat_x, height, flat_z)) render ribbon samples 39
    look {
      color = rgb(0.20 + 0.80 * heat, 0.65 - 0.11 * heat, 1.00 - 0.81 * heat) * light_out
      scale = 0.61 + 0.48 * tail + 0.29 * packet + 0.24 * front
      texture particledrawing:builtin/keyframe_glow
      size 0.225
      glow additive
    }
  }
  life 129
  burst instanced
}`,
  },
  {
    id: 'shell', poster: 51,
    source: `# A staggered shell rebounds while highlights travel along its rings.
pdraw particle compose nova_shell at ~ ~8 ~ {
  let sec = time.s
  let envelope = smoothstep(0.10, 0.68, sec) * (1 - smoothstep(5.64, 6.34, sec))
  repeat 9 as band {
    let ring = band.index
    let theta = 2 * PI * sample.u
    let lead = sec - 1.04 - 0.065 * ring
    let since = max(0, lead)
    let reach = 0.51 * (1 - exp(-2.50 * since)) + 0.49 * (1 - exp(-0.74 * since))
    let rebound = smoothstep(0.10, 0.41, since) * exp(-1.25 * since) * sin(8.7 * since - 0.34 * ring)
    let ripple = 0.028 * sin(10 * theta + ring + 3.7 * sec) + 0.060 * exp(-0.91 * since) * sin(6 * theta - 8.4 * since + ring)
    let radius = (0.91 + 6.25 * reach + 0.59 * rebound) * (1 + ripple)
    let tilt = 0.47 * ring + 0.15 * sin(3.2 * since + ring) * exp(-0.53 * since)
    let yaw = 0.85 * ring + (0.52 - 0.12 * mod(ring, 3)) * sec + 0.64 * (1 - exp(-1.29 * since))
    let crest = pow(0.5 + 0.5 * cos(3 * theta - (8.8 - 0.38 * ring) * since + ring), 5)
    let echo = pow(0.5 + 0.5 * cos(5 * theta + 6.2 * since - 1.8 * ring), 7)
    let brightness = smoothstep(0.02, 0.27, lead) * (1 - smoothstep(3.10 + 0.039 * ring, 5.40, sec)) * (0.25 + 0.44 * crest + 0.15 * echo)
    let tint_mix = clamp(band.u + 0.12 * echo - 0.10 * crest, 0, 1)
    let light_out = clamp(brightness * envelope, 0, 1)

    transform rotate_x(tilt), then rotate_y(yaw)
    draw circle plane xz radius (radius) render ribbon samples 131 seam duplicate
    look {
      color = rgb(1.00 - 0.78 * tint_mix, 0.54 + 0.44 * tint_mix, 0.19 + 0.68 * tint_mix) * light_out
      scale = 0.86 + 0.12 * crest + 0.09 * echo
      texture particledrawing:builtin/keyframe_glow
      size 0.222
      glow additive
    }
  }
  life 129
  burst instanced
}`,
  },
  {
    id: 'embers', poster: 43,
    source: `# Seeded sparks spread and cool independently.
pdraw particle compose nova_embers at ~ ~8 ~ {
  let sec = time.s
  let envelope = smoothstep(0.10, 0.68, sec) * (1 - smoothstep(5.64, 6.34, sec))
  let seed_id = 9341 + 13 * sample.index
  let axis_y = 2 * rand(seed_id) - 1
  let tail = 0.11 + 1.05 * rand(seed_id + 2)
  let delay = 0.28 * pow(rand(seed_id + 5), 2)
  let flight = max(0, sec - 1.04 - delay)
  let rush = 0.61 * (1 - exp(-(2.4 + 1.5 * rand(seed_id + 7)) * flight)) + 0.39 * (1 - exp(-0.78 * flight))
  let radius = 1.30 * (1 - smoothstep(0.54, 1.05, sec)) + 0.42 + 6.95 * rush * tail
  let yaw = 2 * PI * rand(seed_id + 1) + 0.24 * flight + (0.98 + 0.53 * sin(seed_id)) * (1 - exp(-1.45 * flight))
  let tilted_y = clamp(axis_y + 0.18 * (1 - axis_y * axis_y) * sin(yaw + flight * 3.0) * (1 - exp(-1.55 * flight)), -1, 1)
  let flat = sqrt(max(0, 1 - tilted_y * tilted_y)) * radius
  let flicker = 0.52 + 0.48 * pow(0.5 + 0.5 * cos(8.1 * sec + seed_id), 3)
  let release = smoothstep(0, 0.16, flight) * exp(-1.16 * flight)
  let cool = clamp(0.30 * tail + 0.58 * smoothstep(0.04, 1.48, flight), 0, 1)
  let brightness = (0.18 + 0.54 * rand(seed_id + 3)) * (0.53 + 0.47 * flicker + 0.77 * release) * (1 - smoothstep(2.8 + tail, 5.39 + 0.60 * tail, sec))
  let light_out = clamp(brightness * envelope, 0, 1)

  draw curve (vec3(flat * cos(yaw), tilted_y * radius, -flat * sin(yaw))) render points samples 1200
  look {
    color = rgb(1.00 - 0.71 * cool, 0.69 + 0.03 * cool, 0.31 + 0.69 * cool) * light_out
    scale = (0.49 + 0.94 * rand(seed_id + 4)) * (0.73 + 0.60 * release + 0.25 * flicker)
    texture particledrawing:builtin/keyframe_glow
    size 0.242
    glow additive
  }
  life 129
  burst instanced
}`,
  },
  {
    id: 'streaks', poster: 41,
    source: `# Four samples per wake evaluate the same flight at earlier times.
pdraw particle compose nova_streaks at ~ ~8 ~ {
  let sec = time.s
  let envelope = smoothstep(0.10, 0.68, sec) * (1 - smoothstep(5.64, 6.34, sec))
  repeat 216 as wake {
    let node = sample.u
    let seed_id = 9341 + 13 * wake.index
    let axis_y = 2 * rand(seed_id) - 1
    let tail = 0.11 + 1.05 * rand(seed_id + 2)
    let delay = 0.28 * pow(rand(seed_id + 5), 2)
    let flight = max(0, sec - 1.04 - delay - 0.20 * (1 - node))
    let rush = 0.61 * (1 - exp(-(2.4 + 1.5 * rand(seed_id + 7)) * flight)) + 0.39 * (1 - exp(-0.78 * flight))
    let radius = 1.30 * (1 - smoothstep(0.54, 1.05, sec)) + 0.42 + 6.95 * rush * tail
    let yaw = 2 * PI * rand(seed_id + 1) + 0.24 * flight + (0.98 + 0.53 * sin(seed_id)) * (1 - exp(-1.45 * flight))
    let tilted_y = clamp(axis_y + 0.18 * (1 - axis_y * axis_y) * sin(yaw + flight * 3.0) * (1 - exp(-1.55 * flight)), -1, 1)
    let flat = sqrt(max(0, 1 - tilted_y * tilted_y)) * radius
    let flicker = 0.52 + 0.48 * pow(0.5 + 0.5 * cos(8.1 * sec + seed_id), 3)
    let release = smoothstep(0, 0.16, flight) * exp(-1.16 * flight)
    let cool = clamp(0.30 * tail + 0.58 * smoothstep(0.04, 1.48, flight), 0, 1)
    let brightness = smoothstep(0.015, 0.11, flight) * smoothstep(0.03, 0.66, tail) * (1 - smoothstep(1.87 + 0.34 * tail, 3.94, flight)) * node * node * (0.39 + 0.28 * flicker + 0.59 * release)
    let light_out = clamp(brightness * envelope, 0, 1)

    draw curve (vec3(flat * cos(yaw), tilted_y * radius, -flat * sin(yaw))) render ribbon samples 4
    look {
      color = rgb(1.00 - 0.63 * cool, 0.66 + 0.07 * cool, 0.30 + 0.70 * cool) * light_out
      scale = 0.44 + 0.52 * node + 0.34 * release
      texture particledrawing:builtin/keyframe_glow
      size 0.154
      glow additive
    }
  }
  life 129
  burst instanced
}`,
  },
  {
    id: 'dust', poster: 51,
    source: `# Low-intensity flecks hold the outer volume.
pdraw particle compose nova_dust at ~ ~8 ~ {
  let sec = time.s
  let envelope = smoothstep(0.10, 0.68, sec) * (1 - smoothstep(5.64, 6.34, sec))
  let seed_id = 27191 + 17 * sample.index
  let axis_y = 2 * rand(seed_id) - 1
  let yaw = 2 * PI * rand(seed_id + 1) + 0.08 * sec
  let radius = 7.8 * (0.65 + 0.35 * rand(seed_id + 2))
  let flat = sqrt(max(0, 1 - axis_y * axis_y)) * radius
  let brightness = (0.03 + 0.11 * rand(seed_id + 3)) * (0.22 + 0.78 * pow(sin(2 * PI * rand(seed_id + 4) + 0.95 * sec), 4))
  let light_out = clamp(brightness * envelope, 0, 1)

  draw curve (vec3(flat * cos(yaw), 0.84 * axis_y * radius, -flat * sin(yaw))) render points samples 280
  look {
    color = rgb(1, 0.85, 0.49) * light_out
    scale = 0.65 + 0.70 * rand(seed_id + 5)
    texture particledrawing:builtin/keyframe_glow
    size 0.150
    glow additive
  }
  life 129
  burst instanced
}`,
  },
])
