import { project } from './project.ts'

export const emitter = project('emitter', [
  {
    id: 'fountain', poster: 52,
    source: `pdraw particle emitter spark_fountain at ~ ~0.4 ~ {
  emit stream rate 14 max 480
  life 76 ticks
  init {
    let azimuth = 2 * PI * rand01(0)
    let spread = 0.045 + 0.125 * sqrt(rand01(1))
    let launch = 0.35 + 0.14 * rand01(2)
    let hue = rand01(3)
    scale = 0.76 + 0.58 * rand01(4)
  }
  state {
    px = 0
    py = 0.05
    pz = 0
    vx = spread * cos(azimuth)
    vy = launch
    vz = spread * sin(azimuth)
  }
  tick {
    let nextY = py + vy
    let bounced = nextY < 0 && vy < 0
    px = (px + vx) * 0.992
    py = bounced ? -nextY * 0.45 : nextY
    pz = (pz + vz) * 0.992
    vx = vx * (bounced ? 0.78 : 0.992)
    vy = bounced ? -vy * 0.62 : vy - 0.019
    vz = vz * (bounced ? 0.78 : 0.992)
  }
  frame {
    let p = particle.progress
    pos = vec3(px, py, pz)
    color = mix(rgb(1.00, 0.96, 0.75), mix(rgb(1.00, 0.54, 0.30), rgb(0.46, 0.86, 1.00), hue), smoothstep(0.08, 0.85, p))
    color.a = (1 - smoothstep(0.72, 1.0, p)) * smoothstep(0.0, 0.06, p)
  }
  look {
    texture particledrawing:builtin/keyframe_glow
    size 0.25
    glow additive
  }
}`,
  },
  {
    id: 'vortex', poster: 58,
    source: `pdraw particle field vortex studio:swirl 9 0.042 0,1,0 falloff 1.2
pdraw particle field attract studio:core 9 0.018 falloff 0.8
pdraw particle field wind studio:lift 9 0.009 0,1,0 falloff 1.5
pdraw particle field anchor studio:swirl fixed ~ ~2.4 ~
pdraw particle field anchor studio:core fixed ~ ~2.6 ~
pdraw particle field anchor studio:lift fixed ~ ~2.0 ~

pdraw particle emitter vortex_cyan at ~ ~1.2 ~ sample count 6
  spawn {
    pos = vec3(2.8 * cos(2 * PI * sample.u + time.s * 0.8), 0.35 * sin(time.s * 2 + 6 * sample.u), 2.8 * sin(2 * PI * sample.u + time.s * 0.8));
    velocity = vec3(-0.08 * sin(2 * PI * sample.u + time.s * 0.8), 0.03, 0.08 * cos(2 * PI * sample.u + time.s * 0.8))
  }
  move { acceleration = field.acceleration }
  look color #47f2df style soft_dot size 0.14 glow additive
    trail 12 trail_width 0.13 0.01 trail_color #47f2dfcc #637dff00 trail_linger 6
    alpha_curve 0:0,6:1:ease_out,42:0.9,56:0:ease_in
  life 56 rate 6 window 0 for 120 start

pdraw particle emitter vortex_amber at ~ ~1.2 ~ sample count 6
  spawn {
    pos = vec3(2.8 * cos(2 * PI * sample.u + PI + time.s * 0.8), -0.35 * sin(time.s * 2 + 6 * sample.u), 2.8 * sin(2 * PI * sample.u + PI + time.s * 0.8));
    velocity = vec3(-0.08 * sin(2 * PI * sample.u + PI + time.s * 0.8), 0.03, 0.08 * cos(2 * PI * sample.u + PI + time.s * 0.8))
  }
  move { acceleration = field.acceleration }
  look color #ffbe5c style soft_dot size 0.14 glow additive
    trail 12 trail_width 0.13 0.01 trail_color #ffbe5ccc #ff5e7e00 trail_linger 6
    alpha_curve 0:0,6:1:ease_out,42:0.9,56:0:ease_in
  life 56 rate 6 window 0 for 120 start`,
  },
  {
    id: 'fireworks', poster: 36,
    source: `pdraw particle emitter firework_shells at ~ ~0.4 ~ sample count 6
  let {
    ang = 2 * PI * sample.u + time.s * 0.9;
    palette = sample.index % 3 == 0 ? rgb(1.00, 0.82, 0.42) : (sample.index % 3 == 1 ? rgb(0.32, 0.92, 0.98) : rgb(0.98, 0.54, 0.86))
  }
  spawn {
    pos = vec3(0.55 * cos(ang), 0, 0.55 * sin(ang));
    velocity = vec3(0.065 * cos(ang), 0.34 + 0.035 * (sample.index % 2), 0.065 * sin(ang));
    color = palette
  }
  move { acceleration = vec3(0, -0.009, 0) }
  subemit count 44 life 24 speed 0.17 scale 0.68
  look style soft_dot size 0.22 glow additive emission 2
    trail 11 trail_width 0.15 0.02 trail_linger 7
    alpha_curve 0:0.5,3:1,20:1,24:0.85
  life 24 rate 2 interval 8 window 0 for 56 start`,
  },
  {
    id: 'attractor', poster: 72,
    source: `pdraw particle emitter lorenz_butterfly at ~ ~2.8 ~ {
  emit burst count 1100
  life 160 ticks
  init {
    let wing = sample.index % 2 == 0 ? 1 : -1
    let ringR = 1.4 + 7.2 * sample.u
    let ringA = 2 * PI * fract(sample.index * 0.618034)
    let shimmer = rand01(0)
    scale = 0.72 + 0.55 * rand01(1)
  }
  state {
    lx = wing * (8.485 + ringR * cos(ringA))
    ly = wing * (8.485 + ringR * cos(ringA) * 0.85)
    lz = 27.0 + ringR * sin(ringA) * 1.15
  }
  tick {
    let step = 0.0085
    let dx = 10.0 * (ly - lx)
    let dy = lx * (28.0 - lz) - ly
    let dz = lx * ly - 2.6667 * lz
    lx = lx + step * dx
    ly = ly + step * dy
    lz = lz + step * dz
  }
  frame {
    let fade = smoothstep(0.0, 0.35, time.s) * (1 - smoothstep(7.2, 8.0, time.s))
    let turn = -1.37 + (time.s - 3.6) * 0.18
    let rx = lx * cos(turn) - ly * sin(turn)
    let rz = lx * sin(turn) + ly * cos(turn)
    let heightTone = clamp((lz - 6.0) / 36.0, 0, 1)
    let pulse = 0.55 + 0.45 * sin(time.s * 3.8 + shimmer * 6.283)
    pos = vec3(rx * 0.125, (lz - 25.0) * 0.115, rz * 0.125)
    color = mix(rgb(0.22, 0.94, 0.96), mix(rgb(0.72, 0.46, 1.00), rgb(1.00, 0.80, 0.42), heightTone), heightTone)
    color.a = fade * (0.38 + 0.56 * pulse)
  }
  look {
    texture particledrawing:builtin/keyframe_glow
    size 0.24
    glow additive
  }
}`,
  },
])
