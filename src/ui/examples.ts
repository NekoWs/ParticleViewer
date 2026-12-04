const arm = (phase: string, seed: number) =>
  '"vec3((0.42+3.65*u)*cos(2.5*PI*u' + phase + ')+0.36*(rand(i+' + seed + ')-0.5),0.38*sin(4*PI*u)+0.36*(rand(i+' +
  (seed + 454) + ')-0.5),(0.42+3.65*u)*sin(2.5*PI*u' + phase + ')+0.36*(rand(i+' + (seed + 805) + ')-0.5))"'

export const examples = [
  { id: 'nebula', icon: 'orbit', command: [
    '/pdraw particle draw expr at ~ ~2 ~ count 420',
    '  ' + arm('', 151),
    '  look gradient #e8fbff #5178fb size 0.115 glow additive emission 2.6 life 160',
    'also expr at ~ ~2 ~ count 420',
    '  ' + arm('+PI', 984),
    '  look gradient #fff0f9 #9b5cff size 0.115 glow additive emission 2.6 life 160',
    'also sphere at ~ ~2 ~ radius 0.32 count 64 look color #d9dafa size 0.09 glow additive emission 3 life 160',
    'then spin 0 1 0 1.15',
  ].join('\n') },
  { id: 'helix', icon: 'waves', command: [
    '/pdraw particle draw helix at ~ ~1 ~',
    '  radius 1.9 height 4.3 turns 3 count 100',
    '  look gradient #47dfd0 #c6f985 size 0.13 glow additive emission 2',
    '  life 240 stagger 1 enter fade_grow 12',
    'then spin 0 1 0 2',
  ].join('\n') },
  { id: 'sphere', icon: 'sphere', command: [
    '/pdraw draw sphere at ~ ~2.8 ~ radius 2.35 count 420',
    '  look gradient #ffd49a #ff6ea8 size 0.11 glow additive emission 2 life 120',
    'also circle at ~ ~2.8 ~ radius 3.05 count 130',
    '  look color #ffcbab size 0.08 glow additive emission 1.5 life 120',
    'then spin 0 1 0 1.5 then pulse 1.13 20 cycles 3',
  ].join('\n') },
  { id: 'fountain', icon: 'sparkles', command: [
    '/pdraw particle emitter fountain at ~ ~0.6 ~',
    '  sample count 240',
    '  spawn set velocity "vec3(0.075*cos(i*2.39996),0.19+rand(i)*0.13,0.075*sin(i*2.39996))"',
    '  spawn set acceleration vec3(0,-0.012,0)',
    '  look color #ffd38c size 0.12 glow additive emission 3',
    '  life 46 rate 8 window 0 until 140 start',
  ].join('\n') },
] as const

export type ExampleId = typeof examples[number]['id']
