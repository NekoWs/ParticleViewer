import { project } from './project.ts'

// Adapted from the ParticleDrawing Armillary GPU HD data pack.
export const armillary = project('armillary',
  'execute as @p run pdraw camera look ~7 ~12 ~17 ~ ~7 ~ 40 0', [
  {
    id: 'rings', poster: 28,
    source: `# Six inclined rings, three rails per ring.
pdraw particle emitter pd3d_armillary_rings at ~ ~7 ~ sample count 1458
  let {
    sec = t/1000;
    section = floor(i/81);
    ring = floor(section/3);
    rail = mod(section,3)-1;
    ring_u = mod(i,81)/80;
    grow = 0.69+0.31*smoothstep(0.10,1.20,sec);
    radius = (2.30+0.62*ring)*grow;
    tilt = 0.31+0.41*ring+0.20*sin(sec*0.76+ring);
    twist = sec*(0.40*mod(ring,2)-0.33*(1-mod(ring,2)))+ring*1.10;
    ct = cos(tilt);
    st = sin(tilt);
    cw = cos(twist);
    sw = sin(twist);
    theta = 2*PI*ring_u;
    radial = radius+0.095*rail;
    pre_x = radial*cos(theta);
    pre_y = 0.083*rail;
    pre_z = radial*sin(theta);
    py = pre_y*ct-pre_z*st;
    pz = pre_y*st+pre_z*ct;
    px = pre_x*cw+pz*sw;
    pz_out = pz*cw-pre_x*sw;
    hot = pow(0.5+0.5*cos(2*PI*(3*ring_u-0.64*sec)+ring),10);
    hue = ring/5;
    hue_r = 0.53+0.47*hue;
    hue_g = 0.32+0.53*hue;
    hue_b = 1-0.51*hue;
    center = 1-abs(rail);
    flux = (1-center)*(0.17+0.32*hot)+center*(0.34+0.58*hot);
    visible = smoothstep(0.10,0.68,sec);
    envelope = 1-smoothstep(5.64,6.34,sec);
    leave_fade = 1;
    radiance = visible*envelope*leave_fade*flux;
    white_mix = 0.57*hot;
  }
  both {
    pos.x = px;
    pos.y = py;
    pos.z = pz_out;
    color.r = hue_r+(0.87-hue_r)*white_mix;
    color.g = hue_g+(0.98-hue_g)*white_mix;
    color.b = hue_b+(1-hue_b)*white_mix;
    color.a = radiance;
    scale = 0.64+0.36*center;
  }
  look texture particledrawing:builtin/keyframe_glow size 0.270 glow additive strand 81
  life 128 rate 1458 max 1458 burst instanced`,
  },
  {
    id: 'ticks', poster: 31,
    source: `# The ring transform also drives the long and short marks.
pdraw particle emitter pd3d_armillary_ticks at ~ ~7 ~ sample count 960
  let {
    sec = t/1000;
    section = floor(i/160);
    ring = section;
    tick = floor(mod(i,160)/5);
    part = mod(i,5)/4;
    major = 1-step(0.5,mod(tick,4));
    grow = 0.69+0.31*smoothstep(0.10,1.20,sec);
    radius = (2.30+0.62*ring)*grow;
    mark_radius = radius-0.16+part*(0.16+0.23*major+0.09*(1-major));
    theta = 2*PI*tick/32;
    tilt = 0.31+0.41*ring+0.20*sin(sec*0.76+ring);
    twist = sec*(0.40*mod(ring,2)-0.33*(1-mod(ring,2)))+ring*1.10;
    ct = cos(tilt);
    st = sin(tilt);
    cw = cos(twist);
    sw = sin(twist);
    pre_x = mark_radius*cos(theta);
    pre_y = 0;
    pre_z = mark_radius*sin(theta);
    py = pre_y*ct-pre_z*st;
    pz = pre_y*st+pre_z*ct;
    px = pre_x*cw+pz*sw;
    pz_out = pz*cw-pre_x*sw;
    hot = pow(0.5+0.5*cos(2*PI*(tick/32-0.31*sec)+ring),6);
    hue = ring/5;
    hue_r = 0.53+0.47*hue;
    hue_g = 0.32+0.53*hue;
    hue_b = 1-0.51*hue;
    visible = smoothstep(0.10,0.68,sec);
    envelope = 1-smoothstep(5.64,6.34,sec);
    leave_fade = 1;
    radiance = visible*envelope*leave_fade*(0.25+0.55*hot);
  }
  both {
    pos.x = px;
    pos.y = py;
    pos.z = pz_out;
    color.r = hue_r;
    color.g = hue_g;
    color.b = hue_b;
    color.a = radiance;
    scale = 1;
  }
  look texture particledrawing:builtin/keyframe_glow size 0.213 glow additive strand 5
  life 128 rate 960 max 960 burst instanced`,
  },
  {
    id: 'stars', poster: 31,
    source: `# Six moving stars use the original ring pose.
pdraw particle emitter pd3d_armillary_stars at ~ ~7 ~ sample count 6
  let {
    sec = t/1000;
    ring = i;
    orbit_rate = 1.07-2.32*mod(ring,2);
    theta = sec*orbit_rate+ring*1.73;
    grow = 0.69+0.31*smoothstep(0.10,1.20,sec);
    radius = (2.30+0.62*ring)*grow;
    tilt = 0.31+0.41*ring+0.20*sin(sec*0.76+ring);
    twist = sec*(0.40*mod(ring,2)-0.33*(1-mod(ring,2)))+ring*1.10;
    ct = cos(tilt);
    st = sin(tilt);
    cw = cos(twist);
    sw = sin(twist);
    pre_x = radius*cos(theta);
    pre_y = 0;
    pre_z = radius*sin(theta);
    py = pre_y*ct-pre_z*st;
    pz = pre_y*st+pre_z*ct;
    px = pre_x*cw+pz*sw;
    pz_out = pz*cw-pre_x*sw;
    visible = smoothstep(0.10,0.68,sec);
    envelope = 1-smoothstep(5.64,6.34,sec);
    leave_fade = 1;
    scale = 1;
    alpha = 0.93*visible*envelope*leave_fade;
  }
  both {
    pos.x = px;
    pos.y = py;
    pos.z = pz_out;
    color.r = 0.83;
    color.g = 0.95;
    color.b = 1;
    color.a = alpha;
    scale = scale;
  }
  look texture particledrawing:builtin/keyframe_glow size 0.941 glow additive
  life 128 rate 6 max 6 burst instanced`,
  },
  {
    id: 'tails', poster: 34,
    source: `# Each tail is a strip of angular offsets behind its star.
pdraw particle emitter pd3d_armillary_tails at ~ ~7 ~ sample count 228
  let {
    sec = t/1000;
    ring = floor(i/38);
    ring_u = mod(i,38)/37;
    direction = 1-2*mod(ring,2);
    orbit_rate = 1.07-2.32*mod(ring,2);
    theta = sec*orbit_rate+ring*1.73-direction*ring_u*0.44;
    grow = 0.69+0.31*smoothstep(0.10,1.20,sec);
    radius = (2.30+0.62*ring)*grow;
    tilt = 0.31+0.41*ring+0.20*sin(sec*0.76+ring);
    twist = sec*(0.40*mod(ring,2)-0.33*(1-mod(ring,2)))+ring*1.10;
    ct = cos(tilt);
    st = sin(tilt);
    cw = cos(twist);
    sw = sin(twist);
    pre_x = radius*cos(theta);
    pre_y = 0;
    pre_z = radius*sin(theta);
    py = pre_y*ct-pre_z*st;
    pz = pre_y*st+pre_z*ct;
    px = pre_x*cw+pz*sw;
    pz_out = pz*cw-pre_x*sw;
    visible = smoothstep(0.10,0.68,sec);
    envelope = 1-smoothstep(5.64,6.34,sec);
    leave_fade = 1;
    alpha = 0.94*visible*envelope*leave_fade*pow(1-ring_u,1.7);
  }
  both {
    pos.x = px;
    pos.y = py;
    pos.z = pz_out;
    color.r = 1;
    color.g = 0.85;
    color.b = 0.49;
    color.a = alpha;
    scale = 1;
  }
  look texture particledrawing:builtin/keyframe_glow size 0.454 glow additive strand 38
  life 128 rate 228 max 228 burst instanced`,
  },
  {
    id: 'core', poster: 28,
    camera: 'execute as @p run pdraw camera look ~3 ~9 ~6 ~ ~7 ~ 40 0',
    source: `# Seeded motes around the center.
pdraw particle emitter pd3d_armillary_core at ~ ~7 ~ sample count 460
  let {
    sec = t/1000;
    h1 = fract(sin((i+1)*12.9898)*43758.5453);
    h2 = fract(sin((i+1)*78.233)*43758.5453);
    h3 = fract(sin((i+1)*37.7)*43758.5453);
    h4 = fract(sin((i+1)*19.2)*43758.5453);
    h5 = fract(sin((i+1)*34.51)*43758.5453);
    h6 = fract(sin((i+1)*27.91)*43758.5453);
    dir_y = 2*h1-1;
    theta = 2*PI*h2+1.03*sec;
    distance = 0.65+0.90*h4;
    planar = distance*sqrt(1-dir_y*dir_y);
    px = planar*cos(theta);
    py = distance*dir_y;
    pz = planar*sin(theta);
    hue = min(1,0.15+0.90*h6);
    visible = smoothstep(0.10,0.68,sec);
    envelope = 1-smoothstep(5.64,6.34,sec);
    leave_fade = 1;
    alpha = (0.15+0.63*h5)*visible*envelope*leave_fade;
  }
  both {
    pos.x = px;
    pos.y = py;
    pos.z = pz;
    color.r = 1;
    color.g = 0.36+0.49*hue;
    color.b = 0.63-0.14*hue;
    color.a = alpha;
    scale = 0.26+0.48*h3;
  }
  look texture particledrawing:builtin/keyframe_glow size 0.784 glow additive
  life 128 rate 460 max 460 burst instanced`,
  },
  {
    id: 'field', poster: 41,
    camera: 'execute as @p run pdraw camera look ~10 ~14 ~23 ~ ~7 ~ 40 0',
    source: `# A slow, sparse ellipsoidal star field.
pdraw particle emitter pd3d_armillary_outer at ~ ~7 ~ sample count 280
  let {
    sec = t/1000;
    h1 = fract(sin((i+1)*12.9898)*43758.5453);
    h2 = fract(sin((i+1)*78.233)*43758.5453);
    h3 = fract(sin((i+1)*37.7)*43758.5453);
    h4 = fract(sin((i+1)*19.2)*43758.5453);
    h5 = fract(sin((i+1)*34.51)*43758.5453);
    h6 = fract(sin((i+1)*27.91)*43758.5453);
    dir_y = 2*h1-1;
    theta = 2*PI*h2+0.08*sec;
    span = (0.65+0.35*h4)*7.8;
    planar = span*sqrt(1-dir_y*dir_y);
    px = planar*cos(theta);
    py = 0.84*span*dir_y;
    pz = planar*sin(theta);
    phase = 2*PI*h5;
    shimmer = pow(sin(phase+0.95*sec),4);
    visible = smoothstep(0.10,0.68,sec);
    envelope = 1-smoothstep(5.64,6.34,sec);
    leave_fade = 1;
    alpha = (0.03+0.11*h6)*(0.22+0.78*shimmer)*visible*envelope*leave_fade;
  }
  both {
    pos.x = px;
    pos.y = py;
    pos.z = pz;
    color.r = 0.53;
    color.g = 0.32;
    color.b = 1;
    color.a = alpha;
    scale = 0.30+0.32*h3;
  }
  look texture particledrawing:builtin/keyframe_glow size 0.504 glow additive
  life 128 rate 280 max 280 burst instanced`,
  },
])
