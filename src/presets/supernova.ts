import { project } from './project.ts'

// Adapted from the ParticleDrawing Supernova Impact data pack.
export const supernova = project('supernova',
  'execute as @p run pdraw camera look ~9 ~12 ~24 ~ ~8 ~ 41 0', [
  {
    id: 'core', poster: 16,
    camera: 'execute as @p run pdraw camera look ~3 ~10 ~8 ~ ~8 ~ 38 0',
    source: `# The rotating gold core contracts before ignition.
pdraw particle emitter nova_core at ~ ~8 ~ sample count 1365
  let {
    sec = t/1000;
    envelope = smoothstep(0.10,0.68,sec)*(1-smoothstep(5.64,6.34,sec));
    ring = floor(i/105);
    theta = 2*PI*mod(i,105)/104;
    squeeze = smoothstep(0.57,1.04,sec);
    charge = smoothstep(0.74,1.00,sec)*(1-smoothstep(1.05,1.25,sec));
    pre_spin = clamp(sec-0.47,0,0.61);
    radius = 1.77-1.45*squeeze+0.21*smoothstep(1.08,1.43,sec);
    tilt = 0.33+0.39*ring+0.12*squeeze*sin(0.9*ring);
    yaw = 0.77*ring+1.17*sec+3.8*pre_spin*pre_spin+1.7*max(0,sec-1.08);
    flat_x = radius*cos(theta);
    flat_z = radius*sin(theta);
    beat = 0.32+0.68*pow(0.5+0.5*cos(2*PI*(0.14*ring-0.84*sec-1.45*pre_spin*pre_spin)+theta),5);
    brightness = (0.23+0.48*(1-squeeze)+0.43*charge)*beat*(1-0.57*smoothstep(1.25,2.95,sec));
    light_out = clamp(brightness*envelope,0,1);
  }
  both {
    pos.x = flat_x*cos(yaw)+flat_z*cos(tilt)*sin(yaw);
    pos.y = -flat_z*sin(tilt);
    pos.z = flat_z*cos(tilt)*cos(yaw)-flat_x*sin(yaw);
    scale = 0.40+0.67*(1-squeeze)+0.33*charge;
    color.r = light_out*(1.000+(-0.170)*(0.28+0.46*beat+0.25*charge));
    color.g = light_out*(0.850+(0.100)*(0.28+0.46*beat+0.25*charge));
    color.b = light_out*(0.490+(0.510)*(0.28+0.46*beat+0.25*charge));
  }
  look texture particledrawing:builtin/keyframe_glow size 0.245 glow additive strand 105
  life 129 rate 1365 max 1365 burst instanced`,
  },
  {
    id: 'flash', poster: 22,
    camera: 'execute as @p run pdraw camera look ~3 ~10 ~8 ~ ~8 ~ 38 0',
    source: `# The two sprites peak just after the ignition clock.
pdraw particle emitter nova_flash at ~ ~8 ~ sample count 2
  let {
    sec = t/1000;
    envelope = smoothstep(0.10,0.68,sec)*(1-smoothstep(5.64,6.34,sec));
    since = max(0,sec-1.04);
    flash_on = smoothstep(0.975,1.065,sec);
    decay = 1-smoothstep(1.075+0.03*i,1.24+0.10*i,sec);
    brightness = flash_on*decay*(1-0.56*i);
    light_out = clamp(brightness*envelope,0,1);
  }
  both {
    pos.x = 0;
    pos.y = 0;
    pos.z = 0;
    scale = (0.38+1.62*smoothstep(0,0.25,since))*(1+1.4*i);
    color.r = light_out*(1-0.16*i);
    color.g = light_out*(0.93-0.36*i);
    color.b = light_out*(0.74-0.51*i);
  }
  look texture particledrawing:builtin/keyframe_glow size 1.45 glow additive
  life 129 rate 2 max 2 burst instanced`,
  },
  {
    id: 'shock', poster: 29,
    source: `# Three distinct tilted fronts depart in quick succession.
pdraw particle emitter nova_shock at ~ ~8 ~ sample count 387
  let {
    sec = t/1000;
    envelope = smoothstep(0.10,0.68,sec)*(1-smoothstep(5.64,6.34,sec));
    wave = floor(i/129);
    theta = 2*PI*mod(i,129)/128;
    lead = sec-1.04-0.075*wave;
    sweep = max(0,lead);
    radius = (0.46+8.7*(1-exp(-4.75*sweep)))*(1+0.031*sin(7*theta-11*sweep+2*wave));
    tilt = 0.24+0.56*wave+0.23*sweep;
    yaw = 0.63+1.59*wave-0.72*sweep;
    flat_x = radius*cos(theta);
    flat_z = radius*sin(theta);
    crest = 0.64+0.36*pow(0.5+0.5*cos(5*theta-13*sweep+wave),5);
    brightness = (0.91-0.16*wave)*smoothstep(0,0.085,lead)*(1-smoothstep(0.23,0.73,lead))*crest;
    light_out = clamp(brightness*envelope,0,1);
  }
  both {
    pos.x = flat_x*cos(yaw)+flat_z*cos(tilt)*sin(yaw);
    pos.y = -flat_z*sin(tilt);
    pos.z = flat_z*cos(tilt)*cos(yaw)-flat_x*sin(yaw);
    scale = 0.88+0.22*crest-0.40*smoothstep(0.1,0.72,sweep);
    color.r = light_out*(1.000+(-0.450)*(0.32*wave+0.18*smoothstep(0,0.4,sweep)));
    color.g = light_out*(0.760+(0.140)*(0.32*wave+0.18*smoothstep(0,0.4,sweep)));
    color.b = light_out*(0.340+(0.660)*(0.32*wave+0.18*smoothstep(0,0.4,sweep)));
  }
  look texture particledrawing:builtin/keyframe_glow size 0.27 glow additive strand 129
  life 129 rate 387 max 387 burst instanced`,
  },
  {
    id: 'jets', poster: 39,
    source: `# Generate 68 unit directions from a fixed seed, then sample 39 nodes along each.
pdraw particle pointset define nova_axes formula 68
  "vec3(1, 0, 0).rotateZ(asin(2 * rand(61598 + 2 * i) - 1)).rotateY(2 * PI * rand(61598 + 2 * i + 1))"

pdraw particle emitter nova_jets at ~ ~8 ~ sample pointset nova_axes repeat_each 39
  with variable closing 0
  with state leave_ticks 0
  let {
    /* Clock and strand coordinates */
    sec = t / 1000;
    envelope = smoothstep(0.10, 0.68, sec) * (1 - smoothstep(5.64, 6.34, sec));
    nodes_per_jet = 39;
    jet = floor(i / nodes_per_jet);
    tail = mod(i, nodes_per_jet) / (nodes_per_jet - 1);
    delay = 0.11 * (0.5 + 0.5 * sin(jet * 2.39996));
    flight = max(0, sec - 1.04 - delay);

    /* Seed direction, outward shear and rotation */
    axis_x = seed.pos.x;
    axis_y = seed.pos.y;
    axis_z = seed.pos.z;
    reach = 0.61 * (1 - exp(-3.12 * flight)) + 0.39 * (1 - exp(-0.80 * flight));
    flex = exp(-0.47 * flight) * smoothstep(0.03, 0.23, flight);
    bend = sin(11 * tail - 7.2 * flight + jet * 2.39996);
    dist = (0.52 + (5.4 + 0.82 * sin(jet * 4.7)) * reach) * tail + 0.16 * tail * flex * bend;
    curl = tail * tail * (0.69 * (1 - exp(-1.84 * flight)) + 0.48 * flight + 0.42 * flex * bend) * (1 + 0.32 * sin(jet));
    sway = 0.36 * tail * tail * flex * sin(8 * tail - 9 * flight + jet * 1.73);
    flat_x = axis_x * dist + (0.25 * axis_y - axis_z) * curl + axis_y * sway;
    flat_z = axis_z * dist + (axis_x - 0.19 * axis_y) * curl - 0.4 * axis_y * sway;
    yaw = 0.36 * sec + 0.77 * (1 - exp(-1.47 * flight));
    cos_yaw = cos(yaw);
    sin_yaw = sin(yaw);

    /* Light traveling along each strand */
    tip = max(0, sin(PI * tail));
    packet = pow(0.5 + 0.5 * cos(2 * PI * (1.38 * tail - 1.95 * flight) + jet * 2.39996), 6);
    front = exp(-30 * pow(tail - min(1.5, 3.6 * flight), 2));
    heat = clamp(1 - tail + 0.47 * packet + 0.22 * front, 0, 1);
    reveal = smoothstep(0.015, 0.12, flight) * smoothstep(-0.17, 0.02, 3.8 * flight - tail);
    brightness = reveal * (1 - smoothstep(2.65 + 2 * delay, 5.37, sec))
      * (0.22 + 0.39 * heat + 0.32 * packet + 0.40 * front) * pow(tip, 0.58);
    light_out = clamp(brightness * envelope * (1 - smoothstep(0, 9, leave_ticks)), 0, 1);
  }
  both {
    pos.x = flat_x * cos_yaw + flat_z * sin_yaw;
    pos.y = axis_y * dist + (0.19 * axis_z - 0.25 * axis_x) * curl + (0.4 * axis_z - axis_x) * sway;
    pos.z = flat_z * cos_yaw - flat_x * sin_yaw;
    scale = 0.61 + 0.48 * tail + 0.29 * packet + 0.24 * front;
    color.r = light_out * (0.200 + 0.800 * heat);
    color.g = light_out * (0.650 - 0.110 * heat);
    color.b = light_out * (1.000 - 0.810 * heat);
  }
  move { leave_ticks = leave_ticks + closing }
  kill "leave_ticks >= 10"
  look texture particledrawing:builtin/keyframe_glow size 0.225 glow additive
  strand 39 life 129 rate all max all burst instanced`,
  },
  {
    id: 'shell', poster: 51,
    source: `# A staggered shell rebounds while highlights travel along its rings.
pdraw particle emitter nova_shell at ~ ~8 ~ sample count 1179
  let {
    sec = t/1000;
    envelope = smoothstep(0.10,0.68,sec)*(1-smoothstep(5.64,6.34,sec));
    ring = floor(i/131);
    theta = 2*PI*mod(i,131)/130;
    lead = sec-1.04-0.065*ring;
    since = max(0,lead);
    reach = 0.51*(1-exp(-2.50*since))+0.49*(1-exp(-0.74*since));
    rebound = smoothstep(0.10,0.41,since)*exp(-1.25*since)*sin(8.7*since-0.34*ring);
    ripple = 0.028*sin(10*theta+ring+3.7*sec)+0.060*exp(-0.91*since)*sin(6*theta-8.4*since+ring);
    radius = (0.91+6.25*reach+0.59*rebound)*(1+ripple);
    tilt = 0.47*ring+0.15*sin(3.2*since+ring)*exp(-0.53*since);
    yaw = 0.85*ring+(0.52-0.12*mod(ring,3))*sec+0.64*(1-exp(-1.29*since));
    flat_x = radius*cos(theta);
    flat_z = radius*sin(theta);
    crest = pow(0.5+0.5*cos(3*theta-(8.8-0.38*ring)*since+ring),5);
    echo = pow(0.5+0.5*cos(5*theta+6.2*since-1.8*ring),7);
    brightness = smoothstep(0.02,0.27,lead)*(1-smoothstep(3.10+0.039*ring,5.40,sec))*(0.25+0.44*crest+0.15*echo);
    tint_mix = clamp(ring/8+0.12*echo-0.10*crest,0,1);
    light_out = clamp(brightness*envelope,0,1);
  }
  both {
    pos.x = flat_x*cos(yaw)+flat_z*cos(tilt)*sin(yaw);
    pos.y = -flat_z*sin(tilt);
    pos.z = flat_z*cos(tilt)*cos(yaw)-flat_x*sin(yaw);
    scale = 0.86+0.12*crest+0.09*echo;
    color.r = light_out*(1.000+(-0.780)*(tint_mix));
    color.g = light_out*(0.540+(0.440)*(tint_mix));
    color.b = light_out*(0.190+(0.680)*(tint_mix));
  }
  look texture particledrawing:builtin/keyframe_glow size 0.222 glow additive strand 131
  life 129 rate 1179 max 1179 burst instanced`,
  },
  {
    id: 'embers', poster: 43,
    source: `# Seeded sparks spread and cool independently.
pdraw particle emitter nova_embers at ~ ~8 ~ sample count 1200
  let {
    sec = t/1000;
    envelope = smoothstep(0.10,0.68,sec)*(1-smoothstep(5.64,6.34,sec));
    seed_id = 9341+13*i;
    axis_y = 2*rand(seed_id)-1;
    tail = 0.11+1.05*rand(seed_id+2);
    delay = 0.28*pow(rand(seed_id+5),2);
    flight = max(0,sec-1.04-delay-(0));
    rush = 0.61*(1-exp(-(2.4+1.5*rand(seed_id+7))*flight))+0.39*(1-exp(-0.78*flight));
    radius = 1.30*(1-smoothstep(0.54,1.05,sec))+0.42+6.95*rush*tail;
    yaw = 2*PI*rand(seed_id+1)+0.24*flight+(0.98+0.53*sin(seed_id))*(1-exp(-1.45*flight));
    tilted_y = clamp(axis_y+0.18*(1-axis_y*axis_y)*sin(yaw+flight*3.0)*(1-exp(-1.55*flight)),-1,1);
    flat = sqrt(max(0,1-tilted_y*tilted_y))*radius;
    flicker = 0.52+0.48*pow(0.5+0.5*cos(8.1*sec+seed_id),3);
    release = smoothstep(0,0.16,flight)*exp(-1.16*flight);
    cool = clamp(0.30*tail+0.58*smoothstep(0.04,1.48,flight),0,1);
    brightness = (0.18+0.54*rand(seed_id+3))*(0.53+0.47*flicker+0.77*release)*(1-smoothstep(2.8+tail,5.39+0.60*tail,sec));
    light_out = clamp(brightness*envelope,0,1);
  }
  both {
    pos.x = flat*cos(yaw);
    pos.y = tilted_y*radius;
    pos.z = -flat*sin(yaw);
    scale = (0.49+0.94*rand(seed_id+4))*(0.73+0.60*release+0.25*flicker);
    color.r = light_out*(1.000+(-0.710)*(cool));
    color.g = light_out*(0.690+(0.030)*(cool));
    color.b = light_out*(0.310+(0.690)*(cool));
  }
  look texture particledrawing:builtin/keyframe_glow size 0.242 glow additive
  life 129 rate 1200 max 1200 burst instanced`,
  },
  {
    id: 'streaks', poster: 41,
    source: `# Four samples per wake evaluate the same flight at earlier times.
pdraw particle emitter nova_streaks at ~ ~8 ~ sample count 864
  let {
    sec = t/1000;
    envelope = smoothstep(0.10,0.68,sec)*(1-smoothstep(5.64,6.34,sec));
    node = mod(i,4)/3;
    seed_id = 9341+13*floor(i/4);
    axis_y = 2*rand(seed_id)-1;
    tail = 0.11+1.05*rand(seed_id+2);
    delay = 0.28*pow(rand(seed_id+5),2);
    flight = max(0,sec-1.04-delay-(0.20*(1-node)));
    rush = 0.61*(1-exp(-(2.4+1.5*rand(seed_id+7))*flight))+0.39*(1-exp(-0.78*flight));
    radius = 1.30*(1-smoothstep(0.54,1.05,sec))+0.42+6.95*rush*tail;
    yaw = 2*PI*rand(seed_id+1)+0.24*flight+(0.98+0.53*sin(seed_id))*(1-exp(-1.45*flight));
    tilted_y = clamp(axis_y+0.18*(1-axis_y*axis_y)*sin(yaw+flight*3.0)*(1-exp(-1.55*flight)),-1,1);
    flat = sqrt(max(0,1-tilted_y*tilted_y))*radius;
    flicker = 0.52+0.48*pow(0.5+0.5*cos(8.1*sec+seed_id),3);
    release = smoothstep(0,0.16,flight)*exp(-1.16*flight);
    cool = clamp(0.30*tail+0.58*smoothstep(0.04,1.48,flight),0,1);
    brightness = smoothstep(0.015,0.11,flight)*smoothstep(0.03,0.66,tail)*(1-smoothstep(1.87+0.34*tail,3.94,flight))*node*node*(0.39+0.28*flicker+0.59*release);
    light_out = clamp(brightness*envelope,0,1);
  }
  both {
    pos.x = flat*cos(yaw);
    pos.y = tilted_y*radius;
    pos.z = -flat*sin(yaw);
    scale = 0.44+0.52*node+0.34*release;
    color.r = light_out*(1.000+(-0.630)*(cool));
    color.g = light_out*(0.660+(0.070)*(cool));
    color.b = light_out*(0.300+(0.700)*(cool));
  }
  look texture particledrawing:builtin/keyframe_glow size 0.154 glow additive strand 4
  life 129 rate 864 max 864 burst instanced`,
  },
  {
    id: 'dust', poster: 51,
    source: `# Low-intensity flecks hold the outer volume.
pdraw particle emitter nova_dust at ~ ~8 ~ sample count 280
  let {
    sec = t/1000;
    envelope = smoothstep(0.10,0.68,sec)*(1-smoothstep(5.64,6.34,sec));
    seed_id = 27191+17*i;
    axis_y = 2*rand(seed_id)-1;
    yaw = 2*PI*rand(seed_id+1)+0.08*sec;
    radius = 7.8*(0.65+0.35*rand(seed_id+2));
    flat = sqrt(max(0,1-axis_y*axis_y))*radius;
    brightness = (0.03+0.11*rand(seed_id+3))*(0.22+0.78*pow(sin(2*PI*rand(seed_id+4)+0.95*sec),4));
    light_out = clamp(brightness*envelope,0,1);
  }
  both {
    pos.x = flat*cos(yaw);
    pos.y = 0.84*axis_y*radius;
    pos.z = -flat*sin(yaw);
    scale = 0.65+0.70*rand(seed_id+5);
    color.r = light_out*(1);
    color.g = light_out*(0.85);
    color.b = light_out*(0.49);
  }
  look texture particledrawing:builtin/keyframe_glow size 0.150 glow additive
  life 129 rate 280 max 280 burst instanced`,
  },
])
