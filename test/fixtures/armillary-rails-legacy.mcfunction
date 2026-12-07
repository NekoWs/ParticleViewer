# Six inclined rings, three rails per ring.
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
  life 128 rate 1458 max 1458 burst instanced
