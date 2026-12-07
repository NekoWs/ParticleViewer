# Each tail is a strip of angular offsets behind its star.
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
  life 128 rate 228 max 228 burst instanced
