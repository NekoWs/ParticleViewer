# Full Armillary: layer pose shared by rails, marks, stars and tails.
# Adjust tailTurns to change only the length of the trail. The phased core keeps its legacy seeds.
# Requires ParticleDrawing with compose draw path and phased emitters.

execute as @p run pdraw camera look ~7 ~12 ~17 ~ ~7 ~ 40 0

pdraw particle compose pd3d_armillary at ~ ~7 ~ { \
  let sec = time.s; \
  let fade = smoothstep(0.10, 0.68, sec) * (1 - smoothstep(5.64, 6.34, sec)); \
  let grow = 0.69 + 0.31 * smoothstep(0.10, 1.20, sec); \
  repeat 6 as ring { \
    let k = ring.index; \
    let radius = (2.30 + 0.62 * k) * grow; \
    let tilt = 0.31 + 0.41 * k + 0.20 * sin(0.76 * sec + k); \
    let yaw = sec * (k % 2 == 0 ? -0.33 : 0.40) + 1.10 * k; \
    transform rotate_x(tilt), then rotate_y(yaw); \
    path circle plane xz radius (radius); \
    let base = mix(rgb(0.53, 0.32, 1), rgb(1, 0.85, 0.49), ring.u); \
    let orbitRate = k % 2 == 0 ? 1.07 : -1.25; \
    let starTurns = (sec * orbitRate + 1.73 * k) / (2 * PI); \
    repeat 3 as rail { \
      let side = rail.index - (rail.count - 1) / 2; \
      let center = side == 0; \
      draw circle plane xz radius (radius + 0.095 * side) \
        offset local.y (0.083 * side) \
        render ribbon samples 81 seam duplicate; \
      look { \
        let hot = pow(0.5 + 0.5 * cos(2 * PI * (3 * sample.u - 0.64 * sec) + k), 10); \
        color = mix(base, rgb(0.87, 0.98, 1), 0.57 * hot); \
        alpha = fade * (center ? 0.34 + 0.58 * hot : 0.17 + 0.32 * hot); \
        scale = center ? 1 : 0.64; \
        texture particledrawing:builtin/keyframe_glow; \
        size 0.270; \
        glow additive; \
      }; \
    }; \
    along path count 32 as mark { \
      let length = mark.index % 4 == 0 ? 0.23 : 0.09; \
      draw line radial from -0.16 to (length) render ribbon samples 5; \
      look { \
        let hot = pow(0.5 + 0.5 * cos(2 * PI * (mark.u - 0.31 * sec) + k), 6); \
        color = base; \
        alpha = fade * (0.25 + 0.55 * hot); \
        texture particledrawing:builtin/keyframe_glow; \
        size 0.213; \
        glow additive; \
      }; \
    }; \
    draw path at (starTurns) render points samples 1 { \
      look { \
        color = rgb(0.83, 0.95, 1); \
        alpha = 0.93 * fade; \
        texture particledrawing:builtin/keyframe_glow; \
        size 0.941; \
        glow additive; \
      }; \
    }; \
    let direction = orbitRate < 0 ? -1 : 1; \
    let tailTurns = 0.44 / (2 * PI); \
    draw path from (starTurns) to (starTurns - direction * tailTurns) render ribbon samples 38 { \
      look { \
        color = rgb(1, 0.85, 0.49); \
        alpha = 0.94 * fade * pow(1 - sample.u, 1.7); \
        texture particledrawing:builtin/keyframe_glow; \
        size 0.454; \
        glow additive; \
      }; \
    }; \
  }; \
  life 128; \
  burst instanced; \
}

pdraw particle emitter pd3d_armillary_core at ~ ~7 ~ { \
  emit burst count 460; \
  life 128 ticks; \
  init { \
    let id = sample.index + 1; \
    let vertical = 2 * fract(sin(id * 12.9898) * 43758.5453) - 1; \
    let longitude = 2 * PI * fract(sin(id * 78.233) * 43758.5453); \
    let sizeNoise = fract(sin(id * 37.7) * 43758.5453); \
    let radiusNoise = fract(sin(id * 19.2) * 43758.5453); \
    let brightnessNoise = fract(sin(id * 34.51) * 43758.5453); \
    let colorNoise = fract(sin(id * 27.91) * 43758.5453); \
    let radius = 0.65 + 0.90 * radiusNoise; \
    let planar = radius * sqrt(1 - vertical * vertical); \
    let hue = min(1, 0.15 + 0.90 * colorNoise); \
    color = rgb(1, 0.36 + 0.49 * hue, 0.63 - 0.14 * hue); \
    scale = 0.26 + 0.48 * sizeNoise; \
  }; \
  frame { \
    let sec = time.s; \
    let fade = smoothstep(0.10, 0.68, sec) * (1 - smoothstep(5.64, 6.34, sec)); \
    let angle = longitude + 1.03 * sec; \
    pos = vec3(planar * cos(angle), radius * vertical, planar * sin(angle)); \
    color.a = (0.15 + 0.63 * brightnessNoise) * fade; \
  }; \
  look { \
    texture particledrawing:builtin/keyframe_glow; \
    size 0.784; \
    glow additive; \
  }; \
}

pdraw particle compose pd3d_armillary_outer at ~ ~7 ~ { \
  let sec = time.s; \
  let fade = smoothstep(0.10, 0.68, sec) * (1 - smoothstep(5.64, 6.34, sec)); \
  let id = sample.index + 1; \
  let vertical = 2 * fract(sin(id * 12.9898) * 43758.5453) - 1; \
  let longitude = 2 * PI * fract(sin(id * 78.233) * 43758.5453); \
  let sizeNoise = fract(sin(id * 37.7) * 43758.5453); \
  let radiusNoise = fract(sin(id * 19.2) * 43758.5453); \
  let brightnessNoise = fract(sin(id * 34.51) * 43758.5453); \
  let colorNoise = fract(sin(id * 27.91) * 43758.5453); \
  let radius = (0.65 + 0.35 * radiusNoise) * 7.8; \
  let planar = radius * sqrt(1 - vertical * vertical); \
  transform rotate_y(-0.08 * sec); \
  draw curve (vec3(planar * cos(longitude), 0.84 * radius * vertical, planar * sin(longitude))) render points samples 280; \
  look { \
    let shimmer = pow(sin(2 * PI * brightnessNoise + 0.95 * sec), 4); \
    color = rgb(0.53, 0.32, 1); \
    alpha = (0.03 + 0.11 * colorNoise) * (0.22 + 0.78 * shimmer) * fade; \
    scale = 0.30 + 0.32 * sizeNoise; \
    texture particledrawing:builtin/keyframe_glow; \
    size 0.504; \
    glow additive; \
  }; \
  life 128; \
  burst instanced; \
}
