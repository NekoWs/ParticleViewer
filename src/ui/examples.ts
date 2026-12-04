const arm = (phase: string, seed: number) =>
  '"vec3((0.42+3.65*u)*cos(2.5*PI*u' + phase + ')+0.36*(rand(i+' + seed + ')-0.5),0.38*sin(4*PI*u)+0.36*(rand(i+' +
  (seed + 454) + ')-0.5),(0.42+3.65*u)*sin(2.5*PI*u' + phase + ')+0.36*(rand(i+' + (seed + 805) + ')-0.5))"'

export const examples = [
  { id: 'nebula', icon: 'orbit', command: [
    '/pdraw particle draw expr at ~ ~2 ~ count 420',
    '  ' + arm('', 151),
    '  look gradient #e8fbff #5178fb style soft_dot size 0.115 glow additive emission 2.6 life 160',
    'also expr at ~ ~2 ~ count 420',
    '  ' + arm('+PI', 984),
    '  look gradient #fff0f9 #9b5cff style soft_dot size 0.115 glow additive emission 2.6 life 160',
    'also sphere at ~ ~2 ~ radius 0.32 count 64 look color #d9dafa style soft_dot size 0.09 glow additive emission 3 life 160',
    'then spin 0 1 0 1.15',
  ].join('\n') },
  { id: 'helix', icon: 'waves', command: [
    '/pdraw particle draw helix at ~ ~1 ~',
    '  radius 1.9 height 4.3 turns 3 count 100',
    '  look gradient #47dfd0 #c6f985 style soft_dot size 0.13 glow additive emission 2',
    '  life 240 stagger 1 enter fade_grow 12',
    'then spin 0 1 0 2',
  ].join('\n') },
  { id: 'sphere', icon: 'sphere', command: [
    '/pdraw draw sphere at ~ ~2.8 ~ radius 2.35 count 420',
    '  look gradient #ffd49a #ff6ea8 style soft_dot size 0.11 glow additive emission 2 life 120',
    'also circle at ~ ~2.8 ~ radius 3.05 count 130',
    '  look color #ffcbab style soft_dot size 0.08 glow additive emission 1.5 life 120',
    'then spin 0 1 0 1.5 then pulse 1.13 20 cycles 3',
  ].join('\n') },
  { id: 'fountain', icon: 'sparkles', command: [
    '/pdraw particle emitter fountain at ~ ~0.6 ~',
    '  sample count 240',
    '  spawn set velocity "vec3(0.075*cos(i*2.39996),0.19+rand(i)*0.13,0.075*sin(i*2.39996))"',
    '  spawn set acceleration vec3(0,-0.012,0)',
    '  look color #ffd38c style soft_dot size 0.12 glow additive emission 3',
    '  life 46 rate 8 window 0 until 140 start',
  ].join('\n') },
  { id: 'morph', icon: 'orbit', command: [
    '/pdraw draw sphere at ~ ~2.5 ~ radius 1.6 count 160',
    '  look gradient #48d2f8 #c7a9ff style soft_dot size 0.15 glow additive emission 2 life 140',
    'then delay 15 then morph slots all',
    '  "vec3(2.9*cos(TAU*u),0.65*sin(6*PI*u),2.9*sin(TAU*u))"',
    '  space local path cubic control1 "vec3(0,3,0)" ticks 40 stagger 12 easing in_out_cubic loop 1 allocation angle',
  ].join('\n') },
  { id: 'expression', icon: 'waves', command: [
    '/pdraw draw line from ~ ~2 ~ to ~1 ~2 ~ count 160',
    '  look style soft_dot size 0.13 glow additive emission 2 life 140',
    'then expression local 120',
    '  "u=i/max(1,n-1); pos=vec3(6*u-3,sin(10*u-t/240),cos(10*u-t/240)); color=color(0.25+0.6*u,0.8,1,0.9)"',
  ].join('\n') },
] as const

export type ExampleId = typeof examples[number]['id']
