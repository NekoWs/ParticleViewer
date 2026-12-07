# Six moving stars use the original ring pose.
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
  life 128 rate 6 max 6 burst instanced
