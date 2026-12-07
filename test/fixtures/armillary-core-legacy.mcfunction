# Seeded motes around the center.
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
  life 128 rate 460 max 460 burst instanced
