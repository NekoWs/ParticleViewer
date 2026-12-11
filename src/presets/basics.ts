import { project } from './project.ts'

export const basics = project('basics', [
  {
    id: 'helix', poster: 112,
    source: `pdraw draw helix at ~ ~2.6 ~ radius 1.85 height 4.2 turns 2.5 count 100
  look gradient #3cf2de #ffe07d style soft_dot size 0.16 glow additive emission 2
  life 141 stagger 1 enter fade_grow 14
  also circle at ~ ~0.5 ~ radius 2.15 count 88
    look color #3cf2de style soft_dot size 0.12 glow additive
    life 240 enter fade_grow 18
  also circle at ~ ~4.7 ~ radius 2.15 count 88
    look color #ffe07d style soft_dot size 0.12 glow additive
    life 240 enter fade_grow 22
  also sphere at ~ ~2.6 ~ radius 0.68 count 80
    look gradient #fff4b8 #ff8b6a style soft_dot size 0.13 glow additive
    life 240 enter fade_grow 20
  then spin 0 1 0 2.6`,
  },
  {
    id: 'polyhedra', poster: 44,
    source: `pdraw draw cuboid at ~ ~2.8 ~ size 2.7 density 9 edges
  look gradient #66d9ff #a97aff style soft_dot size 0.13 glow additive emission 2
    alpha_curve 0:0,14:1:ease_out_cubic,136:1,160:0:ease_in_quad
  life 160
  also hexagram at ~ ~2.8 ~ radius 2.35 segments 16 axis xz
    look color #ffd56b style soft_dot size 0.12 glow additive
      alpha_curve 0:0,18:0.92:ease_out_cubic,136:0.92,160:0
    life 160
  also circle at ~ ~2.8 ~ radius 2.55 count 96 axis xy
    look gradient #5ef2d6 #7aa6ff style soft_dot size 0.10 glow additive
      alpha_curve 0:0,22:0.85:ease_out_cubic,136:0.85,160:0
    life 160
  then pulse 1.08 40 cycles 2
  then spin 0.35 1 0.2 2.2`,
  },
  {
    id: 'morph', poster: 52,
    source: `pdraw particle pointset define torus_ring formula 240 "vec3((2.3 + 0.68 * cos(2 * PI * u * 8)) * cos(2 * PI * u), 0.68 * sin(2 * PI * u * 8), (2.3 + 0.68 * cos(2 * PI * u * 8)) * sin(2 * PI * u))"
pdraw particle pointset define star_spire formula 240 "vec3((1.95 - 1.55 * u) * cos(2 * PI * u * 5), -1.8 + 3.8 * u, (1.95 - 1.55 * u) * sin(2 * PI * u * 5))"

pdraw draw sphere as morph_cloud at ~ ~2.8 ~ radius 1.75 count 240
  look gradient #48f0d8 #ff94d6 style soft_dot size 0.15 glow additive emission 2
    alpha_curve 0:0,12:1:ease_out_cubic,142:1,160:0:ease_in_quad
  life 160
  then delay 18
  then morph target pointset torus_ring space local path quadratic wobble vortex ticks 34 stagger 10 easing in_out_cubic
  then delay 48
  then morph target pointset star_spire space local path quadratic wobble bell ticks 36 stagger 10 easing in_out_cubic
  then spin 0 1 0 1.8`,
  },
  {
    id: 'voxels', poster: 44,
    source: `pdraw draw circle at ~ ~2.6 ~ radius 2.35 count 24 axis xz
  look gradient #3ce8df #7a88ff model particledrawing:builtin/cube size 0.32 glow normal spin 2.2 3.1 1.4
    alpha_curve 0:0,14:0.95:ease_out_cubic,136:0.95,160:0
  life 160
  also circle at ~ ~2.6 ~ radius 1.75 count 18 axis xy
    look gradient #ff9ad5 #ffd86f model particledrawing:builtin/cube size 0.26 glow normal spin -2.5 1.8 2.6
      alpha_curve 0:0,18:0.92:ease_out_cubic,136:0.92,160:0
    life 160
  also sphere at ~ ~2.6 ~ radius 0.72 count 12
    look color #ffe694 model particledrawing:builtin/octahedron size 0.34 glow additive emission 2 spin 1.6 3.4 0.8
      alpha_curve 0:0,16:0.95:ease_out_cubic,136:0.95,160:0
    life 160
  then spin 0.28 1 0.18 2.2`,
  },
])
