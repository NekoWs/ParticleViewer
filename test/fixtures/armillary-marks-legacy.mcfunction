# The ring transform also drives the long and short marks.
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
  life 128 rate 960 max 960 burst instanced
