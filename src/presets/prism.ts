import { project } from './project.ts'

// Adapted from the ParticleDrawing Prism Fracture V6 data pack.
export const prism = project('prism',
  'execute as @p run pdraw camera look ~1.4 ~3.1 ~8.1 ~ ~2.4 ~ 36 0', [
  {
    id: 'slash', poster: 7,
    source: `# The opener occupies the same diagonal as the later fracture.
pdraw particle emitter prism_fracture:slash_edge at ~ ~2.4 ~ sample count 41 strand 41
  let tt "t/50"
  let q "clamp(u+sin(PI*u)*(rand(112+i*31)-0.5)*0.026,0,1)"
  let progressv "1-pow(1-clamp((tt+0.10)/3.18,0,1),2.42)"
  let vv "1.60-3.20*q*progressv"
  let rr "0.012*sin(q*27+1.2)+0.018*sin(PI*q)*noise(q*3,1,tt/8)*smoothstep(4,6,tt)"
  let zz "0.015*cos(q*16)-0.015"
  let width "max(0.025,pow(sin(PI*q),0.78))*(0.78+0.44*rand(331+i*53))"
  spawn "vec3(0.92718*rr+0.37461*vv,0.92718*vv-0.37461*rr,zz)"
  move set position "vec3(0.92718*rr+0.37461*vv,0.92718*vv-0.37461*rr,zz)"
  spawn set scale width
  look style soft_dot glow additive color #FFFDFD size 0.086 alpha_curve 0:0.69,1:1:ease_out,3:0.91,6:0.65,12:0.33,14:0:ease_in size_curve 0:0.86,1:1.18:ease_out,3:0.98,6:0.37:ease_out,12:0.20,14:0.04:ease_in
  life 14 rate 41
  window 0 until 1 burst
pdraw particle emitter prism_fracture:slash_ghost at ~ ~2.4 ~ sample count 37 strand 37
  let tt "t/50"
  let q "clamp(u+sin(PI*u)*(rand(112+i*31)-0.5)*0.026,0,1)"
  let progressv "1-pow(1-clamp((tt-0.25)/3.25,0,1),2.5)"
  let vv "1.60-3.20*q*progressv"
  let rr "-0.035-0.04*sin(PI*q)+0.01*sin(q*27+1.2)"
  let zz "0.015*cos(q*16)-0.015"
  let width "max(0.025,pow(sin(PI*q),0.78))*(0.78+0.44*rand(331+i*53))"
  spawn "vec3(0.92718*rr+0.37461*vv,0.92718*vv-0.37461*rr,zz)"
  move set position "vec3(0.92718*rr+0.37461*vv,0.92718*vv-0.37461*rr,zz)"
  spawn set scale width
  look style soft_dot glow additive color #89DFFF size 0.194 alpha_curve 0:0.38,1:0.43:ease_out,3:0:ease_in size_curve 0:0.82,1:1:ease_out,3:0.40:ease_in
  life 3 rate 37
  window 1 until 2 burst
pdraw particle emitter prism_fracture:original_scar at ~ ~2.4 ~ sample count 37 strand 37
  let q "u"
  let rr "0"
  let vv "1.995*(1-2*q)"
  let zz "0.012"
  let width "max(0.067,pow(sin(PI*q),0.54))*(0.83+0.25*rand(i*43+410))"
  spawn "vec3(0.92718*rr+0.37461*vv,0.92718*vv-0.37461*rr,zz)"
  move set position "vec3(0.92718*rr+0.37461*vv,0.92718*vv-0.37461*rr,zz)"
  spawn set scale width
  look style soft_dot glow additive color #E2F9FF size 0.046 alpha_curve 0:0,2:0.64:ease_out,6:0.87,11:0.93,12:0.62,15:0:ease_in size_curve 0:0.54,3:1:ease_out,11:0.98,15:0.13:ease_in
  life 15 rate 37
  window 5 until 6 burst`,
  },
  {
    id: 'branches', poster: 15,
    source: `# Branch paths advance out from the shared seam.
pdraw particle emitter prism_fracture:web_01 at ~ ~2.4 ~ sample count 7 strand 7
  let webt "t/50"
  let spread "1-smoothstep(17,19,webt)"
  let returnv "smoothstep(100.8,102,webt)"
  let shine "max(0,1-abs(webt-102.28)*0.66)"
  let reach "smoothstep(6,11.06599,webt)*(1-smoothstep(106.40101,114,webt))"
  let tips "max(0.028,pow(1-0.98*u,0.81))"
  let along "clamp(u+(rand(8108+i*19)-0.5)*0.20*sin(PI*u),0,1)*reach"
  let rraw "(0)+(0.5226)*along"
  let vraw "(1.16)+(-0.897)*along"
  let webvis "0.89*max(spread,returnv)*(0.66+0.30*shine+0.04*cos(PI*u))"
  let websize "tips*(0.83+0.39*rand(8906+i*43))*(1+0.38*shine)"
  spawn "vec3(0.92718*rraw+0.37461*vraw,0.92718*vraw-0.37461*rraw,0.012)"
  move set position "vec3(0.92718*rraw+0.37461*vraw,0.92718*vraw-0.37461*rraw,0.012)"
  spawn set scale websize
  move set scale websize
  move set a webvis
  look style soft_dot glow additive color #B7EFFF size 0.031 alpha_curve 0:0.42,1:1:ease_out,107:1,109:0:ease_in size_curve 0:0.75,2:1:ease_out,108:1,109:0.10:ease_in
  life 109 rate 7 max 7
  window 6 until 7 burst
pdraw particle emitter prism_fracture:web_02 at ~ ~2.4 ~ sample count 7 strand 7
  let webt "t/50"
  let spread "1-smoothstep(17,19,webt)"
  let returnv "smoothstep(100.8,102,webt)"
  let shine "max(0,1-abs(webt-102.28)*0.66)"
  let reach "smoothstep(6,8.9251,webt)*(1-smoothstep(109.61235,114,webt))"
  let tips "max(0.028,pow(1-0.98*u,0.81))"
  let along "clamp(u+(rand(8349+i*19)-0.5)*0.20*sin(PI*u),0,1)*reach"
  let rraw "(0)+(0.53)*along"
  let vraw "(1.16)+(-0.28)*along"
  let webvis "0.89*max(spread,returnv)*(0.66+0.30*shine+0.04*cos(PI*u))"
  let websize "tips*(0.83+0.39*rand(9147+i*43))*(1+0.38*shine)"
  spawn "vec3(0.92718*rraw+0.37461*vraw,0.92718*vraw-0.37461*rraw,0.012)"
  move set position "vec3(0.92718*rraw+0.37461*vraw,0.92718*vraw-0.37461*rraw,0.012)"
  spawn set scale websize
  move set scale websize
  move set a webvis
  look style soft_dot glow additive color #9DDCFA size 0.024 alpha_curve 0:0.42,1:1:ease_out,107:1,109:0:ease_in size_curve 0:0.75,2:1:ease_out,108:1,109:0.10:ease_in
  life 109 rate 7 max 7
  window 6 until 7 burst
pdraw particle emitter prism_fracture:web_03 at ~ ~2.4 ~ sample count 7 strand 7
  let webt "t/50"
  let spread "1-smoothstep(17,19,webt)"
  let returnv "smoothstep(100.8,102,webt)"
  let shine "max(0,1-abs(webt-102.28)*0.66)"
  let reach "smoothstep(6.35916,10.40978,webt)*(1-smoothstep(107.38533,113.46126,webt))"
  let tips "max(0.028,pow(1-0.98*u,0.81))"
  let along "clamp(u+(rand(8590+i*19)-0.5)*0.20*sin(PI*u),0,1)*reach"
  let rraw "(0)+(-0.71)*along"
  let vraw "(0.7)+(-0.43)*along"
  let webvis "0.89*max(spread,returnv)*(0.66+0.30*shine+0.04*cos(PI*u))"
  let websize "tips*(0.83+0.39*rand(9388+i*43))*(1+0.38*shine)"
  spawn "vec3(0.92718*rraw+0.37461*vraw,0.92718*vraw-0.37461*rraw,0.012)"
  move set position "vec3(0.92718*rraw+0.37461*vraw,0.92718*vraw-0.37461*rraw,0.012)"
  spawn set scale websize
  move set scale websize
  move set a webvis
  look style soft_dot glow additive color #E8F9FF size 0.037 alpha_curve 0:0.42,1:1:ease_out,107:1,109:0:ease_in size_curve 0:0.75,2:1:ease_out,108:1,109:0.10:ease_in
  life 109 rate 7 max 7
  window 6 until 7 burst
pdraw particle emitter prism_fracture:web_04 at ~ ~2.4 ~ sample count 7 strand 7
  let webt "t/50"
  let spread "1-smoothstep(17,19,webt)"
  let returnv "smoothstep(100.8,102,webt)"
  let shine "max(0,1-abs(webt-102.28)*0.66)"
  let reach "smoothstep(6.35916,9.2412,webt)*(1-smoothstep(109.1382,113.46126,webt))"
  let tips "max(0.028,pow(1-0.98*u,0.81))"
  let along "clamp(u+(rand(8831+i*19)-0.5)*0.20*sin(PI*u),0,1)*reach"
  let rraw "(0)+(-0.28)*along"
  let vraw "(0.7)+(0.52)*along"
  let webvis "0.89*max(spread,returnv)*(0.66+0.30*shine+0.04*cos(PI*u))"
  let websize "tips*(0.83+0.39*rand(9629+i*43))*(1+0.38*shine)"
  spawn "vec3(0.92718*rraw+0.37461*vraw,0.92718*vraw-0.37461*rraw,0.012)"
  move set position "vec3(0.92718*rraw+0.37461*vraw,0.92718*vraw-0.37461*rraw,0.012)"
  spawn set scale websize
  move set scale websize
  move set a webvis
  look style soft_dot glow additive color #B7EFFF size 0.031 alpha_curve 0:0.42,1:1:ease_out,107:1,109:0:ease_in size_curve 0:0.75,2:1:ease_out,108:1,109:0.10:ease_in
  life 109 rate 7 max 7
  window 6 until 7 burst
pdraw particle emitter prism_fracture:web_05 at ~ ~2.4 ~ sample count 7 strand 7
  let webt "t/50"
  let spread "1-smoothstep(17,19,webt)"
  let returnv "smoothstep(100.8,102,webt)"
  let shine "max(0,1-abs(webt-102.28)*0.66)"
  let reach "smoothstep(7.31172,11.12711,webt)*(1-smoothstep(106.30933,112.03242,webt))"
  let tips "max(0.028,pow(1-0.98*u,0.81))"
  let along "clamp(u+(rand(9072+i*19)-0.5)*0.20*sin(PI*u),0,1)*reach"
  let rraw "(0)+(0.28)*along"
  let vraw "(-0.52)+(-0.73)*along"
  let webvis "0.89*max(spread,returnv)*(0.66+0.30*shine+0.04*cos(PI*u))"
  let websize "tips*(0.83+0.39*rand(9870+i*43))*(1+0.38*shine)"
  spawn "vec3(0.92718*rraw+0.37461*vraw,0.92718*vraw-0.37461*rraw,0.012)"
  move set position "vec3(0.92718*rraw+0.37461*vraw,0.92718*vraw-0.37461*rraw,0.012)"
  spawn set scale websize
  move set scale websize
  move set a webvis
  look style soft_dot glow additive color #9DDCFA size 0.024 alpha_curve 0:0.42,1:1:ease_out,107:1,109:0:ease_in size_curve 0:0.75,2:1:ease_out,108:1,109:0.10:ease_in
  life 109 rate 7 max 7
  window 6 until 7 burst
pdraw particle emitter prism_fracture:web_06 at ~ ~2.4 ~ sample count 7 strand 7
  let webt "t/50"
  let spread "1-smoothstep(17,19,webt)"
  let returnv "smoothstep(100.8,102,webt)"
  let shine "max(0,1-abs(webt-102.28)*0.66)"
  let reach "smoothstep(7.31172,11.48055,webt)*(1-smoothstep(105.77918,112.03242,webt))"
  let tips "max(0.028,pow(1-0.98*u,0.81))"
  let along "clamp(u+(rand(9313+i*19)-0.5)*0.20*sin(PI*u),0,1)*reach"
  let rraw "(0)+(0.67)*along"
  let vraw "(-0.52)+(0.53)*along"
  let webvis "0.89*max(spread,returnv)*(0.66+0.30*shine+0.04*cos(PI*u))"
  let websize "tips*(0.83+0.39*rand(10111+i*43))*(1+0.38*shine)"
  spawn "vec3(0.92718*rraw+0.37461*vraw,0.92718*vraw-0.37461*rraw,0.012)"
  move set position "vec3(0.92718*rraw+0.37461*vraw,0.92718*vraw-0.37461*rraw,0.012)"
  spawn set scale websize
  move set scale websize
  move set a webvis
  look style soft_dot glow additive color #E8F9FF size 0.037 alpha_curve 0:0.42,1:1:ease_out,107:1,109:0:ease_in size_curve 0:0.75,2:1:ease_out,108:1,109:0.10:ease_in
  life 109 rate 7 max 7
  window 6 until 7 burst
pdraw particle emitter prism_fracture:web_07 at ~ ~2.4 ~ sample count 5 strand 5
  let webt "t/50"
  let spread "1-smoothstep(17,19,webt)"
  let returnv "smoothstep(100.8,102,webt)"
  let shine "max(0,1-abs(webt-102.28)*0.66)"
  let reach "smoothstep(7.77238,10.44745,webt)*(1-smoothstep(107.32883,111.34143,webt))"
  let tips "max(0.028,pow(1-0.98*u,0.81))"
  let along "clamp(u+(rand(9554+i*19)-0.5)*0.20*sin(PI*u),0,1)*reach"
  let rraw "(0)+(-0.53)*along"
  let vraw "(-1.11)+(0.14)*along"
  let webvis "0.89*max(spread,returnv)*(0.66+0.30*shine+0.04*cos(PI*u))"
  let websize "tips*(0.83+0.39*rand(10352+i*43))*(1+0.38*shine)"
  spawn "vec3(0.92718*rraw+0.37461*vraw,0.92718*vraw-0.37461*rraw,0.012)"
  move set position "vec3(0.92718*rraw+0.37461*vraw,0.92718*vraw-0.37461*rraw,0.012)"
  spawn set scale websize
  move set scale websize
  move set a webvis
  look style soft_dot glow additive color #B7EFFF size 0.031 alpha_curve 0:0.42,1:1:ease_out,107:1,109:0:ease_in size_curve 0:0.75,2:1:ease_out,108:1,109:0.10:ease_in
  life 109 rate 5 max 5
  window 6 until 7 burst
pdraw particle emitter prism_fracture:web_08 at ~ ~2.4 ~ sample count 7 strand 7
  let webt "t/50"
  let spread "1-smoothstep(17,19,webt)"
  let returnv "smoothstep(100.8,102,webt)"
  let shine "max(0,1-abs(webt-102.28)*0.66)"
  let reach "smoothstep(7.77238,13.67956,webt)*(1-smoothstep(102.48066,111.34143,webt))"
  let tips "max(0.028,pow(1-0.98*u,0.81))"
  let along "clamp(u+(rand(9795+i*19)-0.5)*0.20*sin(PI*u),0,1)*reach"
  let rraw "(0)+(-0.5538)*along"
  let vraw "(-1.11)+(1.0764)*along"
  let webvis "0.89*max(spread,returnv)*(0.66+0.30*shine+0.04*cos(PI*u))"
  let websize "tips*(0.83+0.39*rand(10593+i*43))*(1+0.38*shine)"
  spawn "vec3(0.92718*rraw+0.37461*vraw,0.92718*vraw-0.37461*rraw,0.012)"
  move set position "vec3(0.92718*rraw+0.37461*vraw,0.92718*vraw-0.37461*rraw,0.012)"
  spawn set scale websize
  move set scale websize
  move set a webvis
  look style soft_dot glow additive color #9DDCFA size 0.024 alpha_curve 0:0.42,1:1:ease_out,107:1,109:0:ease_in size_curve 0:0.75,2:1:ease_out,108:1,109:0.10:ease_in
  life 109 rate 7 max 7
  window 6 until 7 burst
pdraw particle emitter prism_fracture:side_fracture_01 at ~ ~2.4 ~ sample count 13 strand 13
  let webt "t/50"
  let reach "smoothstep(10.40978,13.44804,webt)*(1-smoothstep(102.82794,107.38533,webt))"
  let knot "clamp(u*3*reach,0,3)"
  let rraw "knot<1?((-0.71)+(-0.13)*(knot-0)):(knot<2?((-0.84)+(-0.1)*(knot-1)):((-0.94)+(-0.14)*(knot-2)))"
  let vraw "knot<1?((0.27)+(0.17)*(knot-0)):(knot<2?((0.44)+(0.07)*(knot-1)):((0.51)+(0.25)*(knot-2)))"
  let bptt "t/50"
  let bpp "(1-pow(1-clamp((bptt-17)/11,0,1),3.4))*(1-smoothstep(88,102,bptt))"
  let bph "smoothstep(22,30,bptt)*bpp"
  let bpf "bptt*0.0582+19.968"
  let bpya "(0.20944)*bpp+0.046*sin(bpf)*bph"
  let bppi "(-0.12217)*bpp+0.028*cos(0.76*bpf)*bph"
  let bpro "(0.10472)*bpp+0.028*sin(1.13*bpf)*bph"
  let bpir "(rraw)-(-0.23667)"
  let bpiv "(vraw)-(-0.04667)"
  let bpar "bpir*cos(bpya)"
  let bpaz "-bpir*sin(bpya)"
  let bpav "bpiv*cos(bppi)-bpaz*sin(bppi)"
  let bpr "(-0.23667)+bpar*cos(bpro)-bpav*sin(bpro)+(-0.126)*bpp+0.023*cos(bpf)*bph"
  let bpv "(-0.04667)+bpar*sin(bpro)+bpav*cos(bpro)+(0.065)*bpp+0.035*sin(0.92*bpf)*bph"
  let bpz "bpiv*sin(bppi)+bpaz*cos(bppi)+(-0.261)*bpp+0.036*cos(0.82*bpf)*bph"
  let wake "smoothstep(17,24,webt)*(1-smoothstep(88,102,webt))"
  let flash "max(0,1-abs(webt-102.3)*0.55)"
  let armvis "(0.76-0.40*wake+0.17*flash)*(0.73+0.26*pow(1-u,0.71))"
  let armwidth "max(0.012,pow(1-0.99*u,0.92))*(0.83+0.35*rand(103333+i*47))"
  spawn "vec3(0.92718*bpr+0.37461*bpv,0.92718*bpv-0.37461*bpr,bpz+(0.012))"
  move set position "vec3(0.92718*bpr+0.37461*bpv,0.92718*bpv-0.37461*bpr,bpz+(0.012))"
  spawn set scale armwidth
  move set scale armwidth
  move set a armvis
  look style soft_dot glow additive color #8FD9FB size .038 alpha_curve 0:0,2:0.95:ease_out,107:0.95,109:0:ease_in size_curve 0:0.68,2:1:ease_out,107:1,109:0.13:ease_in
  life 109 rate 13 max 13
  window 6 until 7 burst
pdraw particle emitter prism_fracture:side_fracture_02 at ~ ~2.4 ~ sample count 13 strand 13
  let webt "t/50"
  let reach "smoothstep(10.44745,12.76766,webt)*(1-smoothstep(103.84851,107.32883,webt))"
  let knot "clamp(u*3*reach,0,3)"
  let rraw "knot<1?((-0.53)+(-0.1)*(knot-0)):(knot<2?((-0.63)+(-0.05)*(knot-1)):((-0.68)+(-0.09)*(knot-2)))"
  let vraw "knot<1?((-0.97)+(-0.16)*(knot-0)):(knot<2?((-1.13)+(-0.03)*(knot-1)):((-1.16)+(-0.21)*(knot-2)))"
  let bptt "t/50"
  let bpp "(1-pow(1-clamp((bptt-17)/11,0,1),3.4))*(1-smoothstep(88,102,bptt))"
  let bph "smoothstep(22,30,bptt)*bpp"
  let bpf "bptt*0.0498+29.632"
  let bpya "(-0.22689)*bpp+0.046*sin(bpf)*bph"
  let bppi "(0.13963)*bpp+0.028*cos(0.76*bpf)*bph"
  let bpro "(-0.10472)*bpp+0.028*sin(1.13*bpf)*bph"
  let bpir "(rraw)-(-0.41333)"
  let bpiv "(vraw)-(-0.60333)"
  let bpar "bpir*cos(bpya)"
  let bpaz "-bpir*sin(bpya)"
  let bpav "bpiv*cos(bppi)-bpaz*sin(bppi)"
  let bpr "(-0.41333)+bpar*cos(bpro)-bpav*sin(bpro)+(-0.172)*bpp+0.023*cos(bpf)*bph"
  let bpv "(-0.60333)+bpar*sin(bpro)+bpav*cos(bpro)+(-0.072)*bpp+0.035*sin(0.92*bpf)*bph"
  let bpz "bpiv*sin(bppi)+bpaz*cos(bppi)+(-0.114)*bpp+0.036*cos(0.82*bpf)*bph"
  let wake "smoothstep(17,24,webt)*(1-smoothstep(88,102,webt))"
  let flash "max(0,1-abs(webt-102.3)*0.55)"
  let armvis "(0.76-0.40*wake+0.17*flash)*(0.73+0.26*pow(1-u,0.71))"
  let armwidth "max(0.012,pow(1-0.99*u,0.92))*(0.83+0.35*rand(153375+i*47))"
  spawn "vec3(0.92718*bpr+0.37461*bpv,0.92718*bpv-0.37461*bpr,bpz+(0.012))"
  move set position "vec3(0.92718*bpr+0.37461*bpv,0.92718*bpv-0.37461*bpr,bpz+(0.012))"
  spawn set scale armwidth
  move set scale armwidth
  move set a armvis
  look style soft_dot glow additive color #C2ECFF size .031 alpha_curve 0:0,2:0.95:ease_out,107:0.95,109:0:ease_in size_curve 0:0.68,2:1:ease_out,107:1,109:0.13:ease_in
  life 109 rate 13 max 13
  window 6 until 7 burst
pdraw particle emitter prism_fracture:side_fracture_03 at ~ ~2.4 ~ sample count 13 strand 13
  let webt "t/50"
  let reach "smoothstep(9.2412,11.57526,webt)*(1-smoothstep(105.6371,109.1382,webt))"
  let knot "clamp(u*3*reach,0,3)"
  let rraw "knot<1?((-0.28)+(-0.09)*(knot-0)):(knot<2?((-0.37)+(-0.02)*(knot-1)):((-0.39)+(-0.09)*(knot-2)))"
  let vraw "knot<1?((1.22)+(0.11)*(knot-0)):(knot<2?((1.33)+(0.16)*(knot-1)):((1.49)+(0.15)*(knot-2)))"
  let bptt "t/50"
  let bpp "(1-pow(1-clamp((bptt-17)/11,0,1),3.4))*(1-smoothstep(88,102,bptt))"
  let bph "smoothstep(22,30,bptt)*bpp"
  let bpf "bptt*0.047+40.128"
  let bpya "(0.15708)*bpp+0.046*sin(bpf)*bph"
  let bppi "(-0.13963)*bpp+0.028*cos(0.76*bpf)*bph"
  let bpro "(-0.12217)*bpp+0.028*sin(1.13*bpf)*bph"
  let bpir "(rraw)-(-0.33)"
  let bpiv "(vraw)-(0.73)"
  let bpar "bpir*cos(bpya)"
  let bpaz "-bpir*sin(bpya)"
  let bpav "bpiv*cos(bppi)-bpaz*sin(bppi)"
  let bpr "(-0.33)+bpar*cos(bpro)-bpav*sin(bpro)+(-0.168)*bpp+0.023*cos(bpf)*bph"
  let bpv "(0.73)+bpar*sin(bpro)+bpav*cos(bpro)+(0.112)*bpp+0.035*sin(0.92*bpf)*bph"
  let bpz "bpiv*sin(bppi)+bpaz*cos(bppi)+(0.131)*bpp+0.036*cos(0.82*bpf)*bph"
  let wake "smoothstep(17,24,webt)*(1-smoothstep(88,102,webt))"
  let flash "max(0,1-abs(webt-102.3)*0.55)"
  let armvis "(0.76-0.40*wake+0.17*flash)*(0.73+0.26*pow(1-u,0.71))"
  let armwidth "max(0.012,pow(1-0.99*u,0.92))*(0.83+0.35*rand(207720+i*47))"
  spawn "vec3(0.92718*bpr+0.37461*bpv,0.92718*bpv-0.37461*bpr,bpz+(0.012))"
  move set position "vec3(0.92718*bpr+0.37461*bpv,0.92718*bpv-0.37461*bpr,bpz+(0.012))"
  spawn set scale armwidth
  move set scale armwidth
  move set a armvis
  look style soft_dot glow additive color #DDF5FF size .026 alpha_curve 0:0,2:0.95:ease_out,107:0.95,109:0:ease_in size_curve 0:0.68,2:1:ease_out,107:1,109:0.13:ease_in
  life 109 rate 13 max 13
  window 6 until 7 burst
pdraw particle emitter prism_fracture:side_fracture_04 at ~ ~2.4 ~ sample count 13 strand 13
  let webt "t/50"
  let reach "smoothstep(11.12711,13.30685,webt)*(1-smoothstep(103.03972,106.30933,webt))"
  let knot "clamp(u*3*reach,0,3)"
  let rraw "knot<1?((0.28)+(0.11)*(knot-0)):(knot<2?((0.39)+(0.06)*(knot-1)):((0.45)+(0.11)*(knot-2)))"
  let vraw "knot<1?((-1.25)+(-0.07)*(knot-0)):(knot<2?((-1.32)+(-0.17)*(knot-1)):((-1.49)+(-0.08)*(knot-2)))"
  let bptt "t/50"
  let bpp "(1-pow(1-clamp((bptt-17)/11,0,1),3.4))*(1-smoothstep(88,102,bptt))"
  let bph "smoothstep(22,30,bptt)*bpp"
  let bpf "bptt*0.0582+41.088"
  let bpya "(0.15708)*bpp+0.046*sin(bpf)*bph"
  let bppi "(-0.13963)*bpp+0.028*cos(0.76*bpf)*bph"
  let bpro "(0.06981)*bpp+0.028*sin(1.13*bpf)*bph"
  let bpir "(rraw)-(0.31667)"
  let bpiv "(vraw)-(-0.58667)"
  let bpar "bpir*cos(bpya)"
  let bpaz "-bpir*sin(bpya)"
  let bpav "bpiv*cos(bppi)-bpaz*sin(bppi)"
  let bpr "(0.31667)+bpar*cos(bpro)-bpav*sin(bpro)+(0.141)*bpp+0.023*cos(bpf)*bph"
  let bpv "(-0.58667)+bpar*sin(bpro)+bpav*cos(bpro)+(-0.077)*bpp+0.035*sin(0.92*bpf)*bph"
  let bpz "bpiv*sin(bppi)+bpaz*cos(bppi)+(0.169)*bpp+0.036*cos(0.82*bpf)*bph"
  let wake "smoothstep(17,24,webt)*(1-smoothstep(88,102,webt))"
  let flash "max(0,1-abs(webt-102.3)*0.55)"
  let armvis "(0.76-0.40*wake+0.17*flash)*(0.73+0.26*pow(1-u,0.71))"
  let armwidth "max(0.012,pow(1-0.99*u,0.92))*(0.83+0.35*rand(212746+i*47))"
  spawn "vec3(0.92718*bpr+0.37461*bpv,0.92718*bpv-0.37461*bpr,bpz+(0.012))"
  move set position "vec3(0.92718*bpr+0.37461*bpv,0.92718*bpv-0.37461*bpr,bpz+(0.012))"
  spawn set scale armwidth
  move set scale armwidth
  move set a armvis
  look style soft_dot glow additive color #8FD9FB size .030 alpha_curve 0:0,2:0.95:ease_out,107:0.95,109:0:ease_in size_curve 0:0.68,2:1:ease_out,107:1,109:0.13:ease_in
  life 109 rate 13 max 13
  window 6 until 7 burst
pdraw particle emitter prism_fracture:side_fracture_05 at ~ ~2.4 ~ sample count 13 strand 13
  let webt "t/50"
  let reach "smoothstep(11.48055,14,webt)*(1-smoothstep(102,105.77918,webt))"
  let knot "clamp(u*3*reach,0,3)"
  let rraw "knot<1?((0.67)+(0.14)*(knot-0)):(knot<2?((0.81)+(0.05)*(knot-1)):((0.86)+(0.16)*(knot-2)))"
  let vraw "knot<1?((0.01)+(0.05)*(knot-0)):(knot<2?((0.06)+(0.16)*(knot-1)):((0.22)+(0.12)*(knot-2)))"
  let bptt "t/50"
  let bpp "(1-pow(1-clamp((bptt-17)/11,0,1),3.4))*(1-smoothstep(88,102,bptt))"
  let bph "smoothstep(22,30,bptt)*bpp"
  let bpf "bptt*0.0526+33.216"
  let bpya "(0.22689)*bpp+0.046*sin(bpf)*bph"
  let bppi "(0.12217)*bpp+0.028*cos(0.76*bpf)*bph"
  let bpro "(-0.08727)*bpp+0.028*sin(1.13*bpf)*bph"
  let bpir "(rraw)-(0.22333)"
  let bpiv "(vraw)-(0.21667)"
  let bpar "bpir*cos(bpya)"
  let bpaz "-bpir*sin(bpya)"
  let bpav "bpiv*cos(bppi)-bpaz*sin(bppi)"
  let bpr "(0.22333)+bpar*cos(bpro)-bpav*sin(bpro)+(0.168)*bpp+0.023*cos(bpf)*bph"
  let bpv "(0.21667)+bpar*sin(bpro)+bpav*cos(bpro)+(0.034)*bpp+0.035*sin(0.92*bpf)*bph"
  let bpz "bpiv*sin(bppi)+bpaz*cos(bppi)+(0.236)*bpp+0.036*cos(0.82*bpf)*bph"
  let wake "smoothstep(17,24,webt)*(1-smoothstep(88,102,webt))"
  let flash "max(0,1-abs(webt-102.3)*0.55)"
  let armvis "(0.76-0.40*wake+0.17*flash)*(0.73+0.26*pow(1-u,0.71))"
  let armwidth "max(0.012,pow(1-0.99*u,0.92))*(0.83+0.35*rand(172094+i*47))"
  spawn "vec3(0.92718*bpr+0.37461*bpv,0.92718*bpv-0.37461*bpr,bpz+(0.012))"
  move set position "vec3(0.92718*bpr+0.37461*bpv,0.92718*bpv-0.37461*bpr,bpz+(0.012))"
  spawn set scale armwidth
  move set scale armwidth
  move set a armvis
  look style soft_dot glow additive color #C2ECFF size .040 alpha_curve 0:0,2:0.95:ease_out,107:0.95,109:0:ease_in size_curve 0:0.68,2:1:ease_out,107:1,109:0.13:ease_in
  life 109 rate 13 max 13
  window 6 until 7 burst
pdraw particle emitter prism_fracture:side_fracture_06 at ~ ~2.4 ~ sample count 13 strand 13
  let webt "t/50"
  let reach "smoothstep(8.9251,11.16279,webt)*(1-smoothstep(106.25581,109.61235,webt))"
  let knot "clamp(u*3*reach,0,3)"
  let rraw "knot<1?((0.53)+(0.09)*(knot-0)):(knot<2?((0.62)+(0.07)*(knot-1)):((0.69)+(0.07)*(knot-2)))"
  let vraw "knot<1?((0.88)+(0.13)*(knot-0)):(knot<2?((1.01)+(0.025)*(knot-1)):((1.035)+(0.215)*(knot-2)))"
  let bptt "t/50"
  let bpp "(1-pow(1-clamp((bptt-17)/11,0,1),3.4))*(1-smoothstep(88,102,bptt))"
  let bph "smoothstep(22,30,bptt)*bpp"
  let bpf "bptt*0.0638+54.592"
  let bpya "(0.15708)*bpp+0.046*sin(bpf)*bph"
  let bppi "(0.12217)*bpp+0.028*cos(0.76*bpf)*bph"
  let bpro "(-0.12217)*bpp+0.028*sin(1.13*bpf)*bph"
  let bpir "(rraw)-(0.4)"
  let bpiv "(vraw)-(0.68333)"
  let bpar "bpir*cos(bpya)"
  let bpaz "-bpir*sin(bpya)"
  let bpav "bpiv*cos(bppi)-bpaz*sin(bppi)"
  let bpr "(0.4)+bpar*cos(bpro)-bpav*sin(bpro)+(0.149)*bpp+0.023*cos(bpf)*bph"
  let bpv "(0.68333)+bpar*sin(bpro)+bpav*cos(bpro)+(0.097)*bpp+0.035*sin(0.92*bpf)*bph"
  let bpz "bpiv*sin(bppi)+bpaz*cos(bppi)+(-0.146)*bpp+0.036*cos(0.82*bpf)*bph"
  let wake "smoothstep(17,24,webt)*(1-smoothstep(88,102,webt))"
  let flash "max(0,1-abs(webt-102.3)*0.55)"
  let armvis "(0.76-0.40*wake+0.17*flash)*(0.73+0.26*pow(1-u,0.71))"
  let armwidth "max(0.012,pow(1-0.99*u,0.92))*(0.83+0.35*rand(282709+i*47))"
  spawn "vec3(0.92718*bpr+0.37461*bpv,0.92718*bpv-0.37461*bpr,bpz+(0.012))"
  move set position "vec3(0.92718*bpr+0.37461*bpv,0.92718*bpv-0.37461*bpr,bpz+(0.012))"
  spawn set scale armwidth
  move set scale armwidth
  move set a armvis
  look style soft_dot glow additive color #DDF5FF size .026 alpha_curve 0:0,2:0.95:ease_out,107:0.95,109:0:ease_in size_curve 0:0.68,2:1:ease_out,107:1,109:0.13:ease_in
  life 109 rate 13 max 13
  window 6 until 7 burst`,
  },
  {
    id: 'break', poster: 19,
    source: `# The ignition happens at tick 17 on the already drawn seam.
pdraw particle emitter prism_fracture:break_seam at ~ ~2.4 ~ sample count 49 strand 49
  let q "clamp(u+sin(PI*u)*(rand(870+i*43)-0.5)*0.019,0,1)"
  let vv "2.00-4.00*q"
  let rr "0.010*sin(q*27+1.15)+0.008*noise(q*3,4,age/19)*sin(PI*q)"
  let zz "0.057+0.012*cos(q*16)"
  let width "max(0.025,pow(sin(PI*q),0.62))*(0.84+0.32*rand(791+i*53))"
  spawn "vec3(0.92718*rr+0.37461*vv,0.92718*vv-0.37461*rr,zz)"
  move set position "vec3(0.92718*rr+0.37461*vv,0.92718*vv-0.37461*rr,zz)"
  spawn set scale width
  look style soft_dot glow additive color #FFFFFF size 0.121 alpha_curve 0:0.94,1:1:ease_out,2:0.98,3:0.75,6:0:ease_in size_curve 0:0.93,1:1.28:ease_out,2:1.15,3:0.84,6:0.07:ease_in
  life 6 rate 49
  window 17 until 18 burst
pdraw particle emitter prism_fracture:break_sheath at ~ ~2.4 ~ sample count 49 strand 49
  let q "clamp(u+sin(PI*u)*(rand(870+i*43)-0.5)*0.019,0,1)"
  let vv "2.00-4.00*q"
  let rr "0.010*sin(q*27+1.15)+0.008*noise(q*3,4,age/19)*sin(PI*q)"
  let zz "0.044+0.012*cos(q*16)"
  let width "max(0.025,pow(sin(PI*q),0.62))*(0.84+0.32*rand(791+i*53))"
  spawn "vec3(0.92718*rr+0.37461*vv,0.92718*vv-0.37461*rr,zz)"
  move set position "vec3(0.92718*rr+0.37461*vv,0.92718*vv-0.37461*rr,zz)"
  spawn set scale width
  look style soft_dot glow additive color #AEF0FF size 0.258 alpha_curve 0:0.32,1:0.52:ease_out,2:0.46,3:0.29,6:0:ease_in size_curve 0:0.78,1:1.19:ease_out,3:0.93,6:0.10:ease_in
  life 6 rate 49
  window 17 until 18 burst`,
  },
  {
    id: 'shard-edges', poster: 43,
    source: `# The hand-authored shared edges travel with the shard poses.
pdraw particle emitter prism_fracture:heel_chip_edge_00 at ~ ~2.4 ~ sample count 7 strand 7
  let along "0.052+0.88*clamp(u+(rand(16482+i*29)-0.5)*0.16*sin(PI*u),0,1)"
  let rraw "(0)+(0)*along"
  let vraw "(-1.99)+(0.88)*along"
  let eptt "t/50"
  let epp "(1-pow(1-clamp((eptt-17)/11,0,1),3.4))*(1-smoothstep(88,102,eptt))"
  let eph "smoothstep(22,30,eptt)*epp"
  let epf "eptt*0.0582+15.744"
  let epya "(-0.20944)*epp+0.046*sin(epf)*eph"
  let eppi "(0.12217)*epp+0.028*cos(0.76*epf)*eph"
  let epro "(0.12217)*epp+0.028*sin(1.13*epf)*eph"
  let epir "(rraw)-(-0.17667)"
  let epiv "(vraw)-(-1.35667)"
  let epar "epir*cos(epya)"
  let epaz "-epir*sin(epya)"
  let epav "epiv*cos(eppi)-epaz*sin(eppi)"
  let epr "(-0.17667)+epar*cos(epro)-epav*sin(epro)+(-0.081)*epp+0.023*cos(epf)*eph"
  let epv "(-1.35667)+epar*sin(epro)+epav*cos(epro)+(-0.096)*epp+0.035*sin(0.92*epf)*eph"
  let epz "epiv*sin(eppi)+epaz*cos(eppi)+(0.27)*epp+0.036*cos(0.82*epf)*eph"
  let edgevis "smoothstep(16.4,20, eptt)*(1-smoothstep(100,102,eptt))"
  let edgewidth "max(0.13,pow(sin(PI*u),0.58))*(0.91+0.12*sin(u*9+epf*0.27))"
  spawn "vec3(0.92718*epr+0.37461*epv,0.92718*epv-0.37461*epr,epz+(0.012))"
  move set position "vec3(0.92718*epr+0.37461*epv,0.92718*epv-0.37461*epr,epz+(0.012))"
  spawn set scale edgewidth
  move set scale edgewidth
  move set a edgevis
  look style soft_dot glow additive color #A5E5FF size 0.016 alpha_curve 0:0,3:0.62:ease_out,85:0.62,87:0:ease_in size_curve 0:0.51,4:1:ease_out,85:1,87:0.22:ease_in
  life 87 rate 7 max 7
  window 16 until 17 burst
pdraw particle emitter prism_fracture:heel_chip_edge_01 at ~ ~2.4 ~ sample count 5 strand 5
  let along "0.052+0.88*clamp(u+(rand(16723+i*29)-0.5)*0.16*sin(PI*u),0,1)"
  let rraw "(-0.53)+(0.53)*along"
  let vraw "(-0.97)+(-0.14)*along"
  let eptt "t/50"
  let epp "(1-pow(1-clamp((eptt-17)/11,0,1),3.4))*(1-smoothstep(88,102,eptt))"
  let eph "smoothstep(22,30,eptt)*epp"
  let epf "eptt*0.0582+15.744"
  let epya "(-0.20944)*epp+0.046*sin(epf)*eph"
  let eppi "(0.12217)*epp+0.028*cos(0.76*epf)*eph"
  let epro "(0.12217)*epp+0.028*sin(1.13*epf)*eph"
  let epir "(rraw)-(-0.17667)"
  let epiv "(vraw)-(-1.35667)"
  let epar "epir*cos(epya)"
  let epaz "-epir*sin(epya)"
  let epav "epiv*cos(eppi)-epaz*sin(eppi)"
  let epr "(-0.17667)+epar*cos(epro)-epav*sin(epro)+(-0.081)*epp+0.023*cos(epf)*eph"
  let epv "(-1.35667)+epar*sin(epro)+epav*cos(epro)+(-0.096)*epp+0.035*sin(0.92*epf)*eph"
  let epz "epiv*sin(eppi)+epaz*cos(eppi)+(0.27)*epp+0.036*cos(0.82*epf)*eph"
  let edgevis "smoothstep(16.4,20, eptt)*(1-smoothstep(100,102,eptt))"
  let edgewidth "max(0.13,pow(sin(PI*u),0.58))*(0.91+0.12*sin(u*9+epf*0.27))"
  spawn "vec3(0.92718*epr+0.37461*epv,0.92718*epv-0.37461*epr,epz+(0.012))"
  move set position "vec3(0.92718*epr+0.37461*epv,0.92718*epv-0.37461*epr,epz+(0.012))"
  spawn set scale edgewidth
  move set scale edgewidth
  move set a edgevis
  look style soft_dot glow additive color #5E9CC4 size 0.0125 alpha_curve 0:0,3:0.49:ease_out,85:0.49,87:0:ease_in size_curve 0:0.51,4:1:ease_out,85:1,87:0.22:ease_in
  life 87 rate 5 max 5
  window 16 until 17 burst
pdraw particle emitter prism_fracture:keel_edge_00 at ~ ~2.4 ~ sample count 5 strand 5
  let along "0.052+0.88*clamp(u+(rand(31021+i*29)-0.5)*0.16*sin(PI*u),0,1)"
  let rraw "(0)+(-0.53)*along"
  let vraw "(-1.11)+(0.14)*along"
  let eptt "t/50"
  let epp "(1-pow(1-clamp((eptt-17)/11,0,1),3.4))*(1-smoothstep(88,102,eptt))"
  let eph "smoothstep(22,30,eptt)*epp"
  let epf "eptt*0.0498+29.632"
  let epya "(-0.22689)*epp+0.046*sin(epf)*eph"
  let eppi "(0.13963)*epp+0.028*cos(0.76*epf)*eph"
  let epro "(-0.10472)*epp+0.028*sin(1.13*epf)*eph"
  let epir "(rraw)-(-0.41333)"
  let epiv "(vraw)-(-0.60333)"
  let epar "epir*cos(epya)"
  let epaz "-epir*sin(epya)"
  let epav "epiv*cos(eppi)-epaz*sin(eppi)"
  let epr "(-0.41333)+epar*cos(epro)-epav*sin(epro)+(-0.172)*epp+0.023*cos(epf)*eph"
  let epv "(-0.60333)+epar*sin(epro)+epav*cos(epro)+(-0.072)*epp+0.035*sin(0.92*epf)*eph"
  let epz "epiv*sin(eppi)+epaz*cos(eppi)+(-0.114)*epp+0.036*cos(0.82*epf)*eph"
  let edgevis "smoothstep(16.4,20, eptt)*(1-smoothstep(100,102,eptt))"
  let edgewidth "max(0.13,pow(sin(PI*u),0.58))*(0.91+0.12*sin(u*9+epf*0.27))"
  spawn "vec3(0.92718*epr+0.37461*epv,0.92718*epv-0.37461*epr,epz+(0.012))"
  move set position "vec3(0.92718*epr+0.37461*epv,0.92718*epv-0.37461*epr,epz+(0.012))"
  spawn set scale edgewidth
  move set scale edgewidth
  move set a edgevis
  look style soft_dot glow additive color #5E9CC4 size 0.0125 alpha_curve 0:0,3:0.49:ease_out,85:0.49,87:0:ease_in size_curve 0:0.51,4:1:ease_out,85:1,87:0.22:ease_in
  life 87 rate 5 max 5
  window 16 until 17 burst
pdraw particle emitter prism_fracture:keel_edge_01 at ~ ~2.4 ~ sample count 7 strand 7
  let along "0.052+0.88*clamp(u+(rand(31262+i*29)-0.5)*0.16*sin(PI*u),0,1)"
  let rraw "(-0.71)+(0.71)*along"
  let vraw "(0.27)+(-1.38)*along"
  let eptt "t/50"
  let epp "(1-pow(1-clamp((eptt-17)/11,0,1),3.4))*(1-smoothstep(88,102,eptt))"
  let eph "smoothstep(22,30,eptt)*epp"
  let epf "eptt*0.0498+29.632"
  let epya "(-0.22689)*epp+0.046*sin(epf)*eph"
  let eppi "(0.13963)*epp+0.028*cos(0.76*epf)*eph"
  let epro "(-0.10472)*epp+0.028*sin(1.13*epf)*eph"
  let epir "(rraw)-(-0.41333)"
  let epiv "(vraw)-(-0.60333)"
  let epar "epir*cos(epya)"
  let epaz "-epir*sin(epya)"
  let epav "epiv*cos(eppi)-epaz*sin(eppi)"
  let epr "(-0.41333)+epar*cos(epro)-epav*sin(epro)+(-0.172)*epp+0.023*cos(epf)*eph"
  let epv "(-0.60333)+epar*sin(epro)+epav*cos(epro)+(-0.072)*epp+0.035*sin(0.92*epf)*eph"
  let epz "epiv*sin(eppi)+epaz*cos(eppi)+(-0.114)*epp+0.036*cos(0.82*epf)*eph"
  let edgevis "smoothstep(16.4,20, eptt)*(1-smoothstep(100,102,eptt))"
  let edgewidth "max(0.13,pow(sin(PI*u),0.58))*(0.91+0.12*sin(u*9+epf*0.27))"
  spawn "vec3(0.92718*epr+0.37461*epv,0.92718*epv-0.37461*epr,epz+(0.012))"
  move set position "vec3(0.92718*epr+0.37461*epv,0.92718*epv-0.37461*epr,epz+(0.012))"
  spawn set scale edgewidth
  move set scale edgewidth
  move set a edgevis
  look style soft_dot glow additive color #F7FCFF size 0.027 alpha_curve 0:0,3:0.95:ease_out,85:0.95,87:0:ease_in size_curve 0:0.51,4:1:ease_out,85:1,87:0.22:ease_in
  life 87 rate 7 max 7
  window 16 until 17 burst
pdraw particle emitter prism_fracture:keel_edge_01_glow at ~ ~2.4 ~ sample count 7 strand 7
  let along "0.052+0.88*clamp(u+(rand(31262+i*29)-0.5)*0.16*sin(PI*u),0,1)"
  let rraw "(-0.71)+(0.71)*along"
  let vraw "(0.27)+(-1.38)*along"
  let eptt "t/50"
  let epp "(1-pow(1-clamp((eptt-17)/11,0,1),3.4))*(1-smoothstep(88,102,eptt))"
  let eph "smoothstep(22,30,eptt)*epp"
  let epf "eptt*0.0498+29.632"
  let epya "(-0.22689)*epp+0.046*sin(epf)*eph"
  let eppi "(0.13963)*epp+0.028*cos(0.76*epf)*eph"
  let epro "(-0.10472)*epp+0.028*sin(1.13*epf)*eph"
  let epir "(rraw)-(-0.41333)"
  let epiv "(vraw)-(-0.60333)"
  let epar "epir*cos(epya)"
  let epaz "-epir*sin(epya)"
  let epav "epiv*cos(eppi)-epaz*sin(eppi)"
  let epr "(-0.41333)+epar*cos(epro)-epav*sin(epro)+(-0.172)*epp+0.023*cos(epf)*eph"
  let epv "(-0.60333)+epar*sin(epro)+epav*cos(epro)+(-0.072)*epp+0.035*sin(0.92*epf)*eph"
  let epz "epiv*sin(eppi)+epaz*cos(eppi)+(-0.114)*epp+0.036*cos(0.82*epf)*eph"
  let edgevis "smoothstep(16.4,20, eptt)*(1-smoothstep(100,102,eptt))"
  let edgewidth "max(0.13,pow(sin(PI*u),0.58))*(0.91+0.12*sin(u*9+epf*0.27))"
  spawn "vec3(0.92718*epr+0.37461*epv,0.92718*epv-0.37461*epr,epz+(0.006))"
  move set position "vec3(0.92718*epr+0.37461*epv,0.92718*epv-0.37461*epr,epz+(0.006))"
  spawn set scale edgewidth
  move set scale edgewidth
  move set a edgevis
  look style soft_dot glow additive color #4FD1FF size 0.069 alpha_curve 0:0,3:0.3:ease_out,85:0.3,87:0:ease_in size_curve 0:0.51,4:1:ease_out,85:1,87:0.22:ease_in
  life 87 rate 7 max 7
  window 16 until 17 burst
pdraw particle emitter prism_fracture:crown_edge_00 at ~ ~2.4 ~ sample count 7 strand 7
  let along "0.052+0.88*clamp(u+(rand(20904+i*29)-0.5)*0.16*sin(PI*u),0,1)"
  let rraw "(0)+(0)*along"
  let vraw "(-1.11)+(1.81)*along"
  let eptt "t/50"
  let epp "(1-pow(1-clamp((eptt-17)/11,0,1),3.4))*(1-smoothstep(88,102,eptt))"
  let eph "smoothstep(22,30,eptt)*epp"
  let epf "eptt*0.0582+19.968"
  let epya "(0.20944)*epp+0.046*sin(epf)*eph"
  let eppi "(-0.12217)*epp+0.028*cos(0.76*epf)*eph"
  let epro "(0.10472)*epp+0.028*sin(1.13*epf)*eph"
  let epir "(rraw)-(-0.23667)"
  let epiv "(vraw)-(-0.04667)"
  let epar "epir*cos(epya)"
  let epaz "-epir*sin(epya)"
  let epav "epiv*cos(eppi)-epaz*sin(eppi)"
  let epr "(-0.23667)+epar*cos(epro)-epav*sin(epro)+(-0.126)*epp+0.023*cos(epf)*eph"
  let epv "(-0.04667)+epar*sin(epro)+epav*cos(epro)+(0.065)*epp+0.035*sin(0.92*epf)*eph"
  let epz "epiv*sin(eppi)+epaz*cos(eppi)+(-0.261)*epp+0.036*cos(0.82*epf)*eph"
  let edgevis "smoothstep(16.4,20, eptt)*(1-smoothstep(100,102,eptt))"
  let edgewidth "max(0.13,pow(sin(PI*u),0.58))*(0.91+0.12*sin(u*9+epf*0.27))"
  spawn "vec3(0.92718*epr+0.37461*epv,0.92718*epv-0.37461*epr,epz+(0.012))"
  move set position "vec3(0.92718*epr+0.37461*epv,0.92718*epv-0.37461*epr,epz+(0.012))"
  spawn set scale edgewidth
  move set scale edgewidth
  move set a edgevis
  look style soft_dot glow additive color #F7FCFF size 0.027 alpha_curve 0:0,3:0.95:ease_out,85:0.95,87:0:ease_in size_curve 0:0.51,4:1:ease_out,85:1,87:0.22:ease_in
  life 87 rate 7 max 7
  window 16 until 17 burst
pdraw particle emitter prism_fracture:crown_edge_00_glow at ~ ~2.4 ~ sample count 7 strand 7
  let along "0.052+0.88*clamp(u+(rand(20904+i*29)-0.5)*0.16*sin(PI*u),0,1)"
  let rraw "(0)+(0)*along"
  let vraw "(-1.11)+(1.81)*along"
  let eptt "t/50"
  let epp "(1-pow(1-clamp((eptt-17)/11,0,1),3.4))*(1-smoothstep(88,102,eptt))"
  let eph "smoothstep(22,30,eptt)*epp"
  let epf "eptt*0.0582+19.968"
  let epya "(0.20944)*epp+0.046*sin(epf)*eph"
  let eppi "(-0.12217)*epp+0.028*cos(0.76*epf)*eph"
  let epro "(0.10472)*epp+0.028*sin(1.13*epf)*eph"
  let epir "(rraw)-(-0.23667)"
  let epiv "(vraw)-(-0.04667)"
  let epar "epir*cos(epya)"
  let epaz "-epir*sin(epya)"
  let epav "epiv*cos(eppi)-epaz*sin(eppi)"
  let epr "(-0.23667)+epar*cos(epro)-epav*sin(epro)+(-0.126)*epp+0.023*cos(epf)*eph"
  let epv "(-0.04667)+epar*sin(epro)+epav*cos(epro)+(0.065)*epp+0.035*sin(0.92*epf)*eph"
  let epz "epiv*sin(eppi)+epaz*cos(eppi)+(-0.261)*epp+0.036*cos(0.82*epf)*eph"
  let edgevis "smoothstep(16.4,20, eptt)*(1-smoothstep(100,102,eptt))"
  let edgewidth "max(0.13,pow(sin(PI*u),0.58))*(0.91+0.12*sin(u*9+epf*0.27))"
  spawn "vec3(0.92718*epr+0.37461*epv,0.92718*epv-0.37461*epr,epz+(0.006))"
  move set position "vec3(0.92718*epr+0.37461*epv,0.92718*epv-0.37461*epr,epz+(0.006))"
  spawn set scale edgewidth
  move set scale edgewidth
  move set a edgevis
  look style soft_dot glow additive color #4FD1FF size 0.069 alpha_curve 0:0,3:0.3:ease_out,85:0.3,87:0:ease_in size_curve 0:0.51,4:1:ease_out,85:1,87:0.22:ease_in
  life 87 rate 7 max 7
  window 16 until 17 burst
pdraw particle emitter prism_fracture:crown_edge_01 at ~ ~2.4 ~ sample count 7 strand 7
  let along "0.052+0.88*clamp(u+(rand(21145+i*29)-0.5)*0.16*sin(PI*u),0,1)"
  let rraw "(0)+(-0.71)*along"
  let vraw "(-1.11)+(1.38)*along"
  let eptt "t/50"
  let epp "(1-pow(1-clamp((eptt-17)/11,0,1),3.4))*(1-smoothstep(88,102,eptt))"
  let eph "smoothstep(22,30,eptt)*epp"
  let epf "eptt*0.0582+19.968"
  let epya "(0.20944)*epp+0.046*sin(epf)*eph"
  let eppi "(-0.12217)*epp+0.028*cos(0.76*epf)*eph"
  let epro "(0.10472)*epp+0.028*sin(1.13*epf)*eph"
  let epir "(rraw)-(-0.23667)"
  let epiv "(vraw)-(-0.04667)"
  let epar "epir*cos(epya)"
  let epaz "-epir*sin(epya)"
  let epav "epiv*cos(eppi)-epaz*sin(eppi)"
  let epr "(-0.23667)+epar*cos(epro)-epav*sin(epro)+(-0.126)*epp+0.023*cos(epf)*eph"
  let epv "(-0.04667)+epar*sin(epro)+epav*cos(epro)+(0.065)*epp+0.035*sin(0.92*epf)*eph"
  let epz "epiv*sin(eppi)+epaz*cos(eppi)+(-0.261)*epp+0.036*cos(0.82*epf)*eph"
  let edgevis "smoothstep(16.4,20, eptt)*(1-smoothstep(100,102,eptt))"
  let edgewidth "max(0.13,pow(sin(PI*u),0.58))*(0.91+0.12*sin(u*9+epf*0.27))"
  spawn "vec3(0.92718*epr+0.37461*epv,0.92718*epv-0.37461*epr,epz+(0.012))"
  move set position "vec3(0.92718*epr+0.37461*epv,0.92718*epv-0.37461*epr,epz+(0.012))"
  spawn set scale edgewidth
  move set scale edgewidth
  move set a edgevis
  look style soft_dot glow additive color #A5E5FF size 0.016 alpha_curve 0:0,3:0.62:ease_out,85:0.62,87:0:ease_in size_curve 0:0.51,4:1:ease_out,85:1,87:0.22:ease_in
  life 87 rate 7 max 7
  window 16 until 17 burst
pdraw particle emitter prism_fracture:crown_edge_02 at ~ ~2.4 ~ sample count 7 strand 7
  let along "0.052+0.88*clamp(u+(rand(21386+i*29)-0.5)*0.16*sin(PI*u),0,1)"
  let rraw "(-0.71)+(0.71)*along"
  let vraw "(0.27)+(0.43)*along"
  let eptt "t/50"
  let epp "(1-pow(1-clamp((eptt-17)/11,0,1),3.4))*(1-smoothstep(88,102,eptt))"
  let eph "smoothstep(22,30,eptt)*epp"
  let epf "eptt*0.0582+19.968"
  let epya "(0.20944)*epp+0.046*sin(epf)*eph"
  let eppi "(-0.12217)*epp+0.028*cos(0.76*epf)*eph"
  let epro "(0.10472)*epp+0.028*sin(1.13*epf)*eph"
  let epir "(rraw)-(-0.23667)"
  let epiv "(vraw)-(-0.04667)"
  let epar "epir*cos(epya)"
  let epaz "-epir*sin(epya)"
  let epav "epiv*cos(eppi)-epaz*sin(eppi)"
  let epr "(-0.23667)+epar*cos(epro)-epav*sin(epro)+(-0.126)*epp+0.023*cos(epf)*eph"
  let epv "(-0.04667)+epar*sin(epro)+epav*cos(epro)+(0.065)*epp+0.035*sin(0.92*epf)*eph"
  let epz "epiv*sin(eppi)+epaz*cos(eppi)+(-0.261)*epp+0.036*cos(0.82*epf)*eph"
  let edgevis "smoothstep(16.4,20, eptt)*(1-smoothstep(100,102,eptt))"
  let edgewidth "max(0.13,pow(sin(PI*u),0.58))*(0.91+0.12*sin(u*9+epf*0.27))"
  spawn "vec3(0.92718*epr+0.37461*epv,0.92718*epv-0.37461*epr,epz+(0.012))"
  move set position "vec3(0.92718*epr+0.37461*epv,0.92718*epv-0.37461*epr,epz+(0.012))"
  spawn set scale edgewidth
  move set scale edgewidth
  move set a edgevis
  look style soft_dot glow additive color #5E9CC4 size 0.0125 alpha_curve 0:0,3:0.49:ease_out,85:0.49,87:0:ease_in size_curve 0:0.51,4:1:ease_out,85:1,87:0.22:ease_in
  life 87 rate 7 max 7
  window 16 until 17 burst
pdraw particle emitter prism_fracture:upper_wing_edge_00 at ~ ~2.4 ~ sample count 7 strand 7
  let along "0.052+0.88*clamp(u+(rand(42009+i*29)-0.5)*0.16*sin(PI*u),0,1)"
  let rraw "(0)+(-0.71)*along"
  let vraw "(0.7)+(-0.43)*along"
  let eptt "t/50"
  let epp "(1-pow(1-clamp((eptt-17)/11,0,1),3.4))*(1-smoothstep(88,102,eptt))"
  let eph "smoothstep(22,30,eptt)*epp"
  let epf "eptt*0.047+40.128"
  let epya "(0.15708)*epp+0.046*sin(epf)*eph"
  let eppi "(-0.13963)*epp+0.028*cos(0.76*epf)*eph"
  let epro "(-0.12217)*epp+0.028*sin(1.13*epf)*eph"
  let epir "(rraw)-(-0.33)"
  let epiv "(vraw)-(0.73)"
  let epar "epir*cos(epya)"
  let epaz "-epir*sin(epya)"
  let epav "epiv*cos(eppi)-epaz*sin(eppi)"
  let epr "(-0.33)+epar*cos(epro)-epav*sin(epro)+(-0.168)*epp+0.023*cos(epf)*eph"
  let epv "(0.73)+epar*sin(epro)+epav*cos(epro)+(0.112)*epp+0.035*sin(0.92*epf)*eph"
  let epz "epiv*sin(eppi)+epaz*cos(eppi)+(0.131)*epp+0.036*cos(0.82*epf)*eph"
  let edgevis "smoothstep(16.4,20, eptt)*(1-smoothstep(100,102,eptt))"
  let edgewidth "max(0.13,pow(sin(PI*u),0.58))*(0.91+0.12*sin(u*9+epf*0.27))"
  spawn "vec3(0.92718*epr+0.37461*epv,0.92718*epv-0.37461*epr,epz+(0.012))"
  move set position "vec3(0.92718*epr+0.37461*epv,0.92718*epv-0.37461*epr,epz+(0.012))"
  spawn set scale edgewidth
  move set scale edgewidth
  move set a edgevis
  look style soft_dot glow additive color #A5E5FF size 0.016 alpha_curve 0:0,3:0.62:ease_out,85:0.62,87:0:ease_in size_curve 0:0.51,4:1:ease_out,85:1,87:0.22:ease_in
  life 87 rate 7 max 7
  window 16 until 17 burst
pdraw particle emitter prism_fracture:upper_wing_edge_01 at ~ ~2.4 ~ sample count 5 strand 5
  let along "0.052+0.88*clamp(u+(rand(42250+i*29)-0.5)*0.16*sin(PI*u),0,1)"
  let rraw "(-0.28)+(0.28)*along"
  let vraw "(1.22)+(-0.52)*along"
  let eptt "t/50"
  let epp "(1-pow(1-clamp((eptt-17)/11,0,1),3.4))*(1-smoothstep(88,102,eptt))"
  let eph "smoothstep(22,30,eptt)*epp"
  let epf "eptt*0.047+40.128"
  let epya "(0.15708)*epp+0.046*sin(epf)*eph"
  let eppi "(-0.13963)*epp+0.028*cos(0.76*epf)*eph"
  let epro "(-0.12217)*epp+0.028*sin(1.13*epf)*eph"
  let epir "(rraw)-(-0.33)"
  let epiv "(vraw)-(0.73)"
  let epar "epir*cos(epya)"
  let epaz "-epir*sin(epya)"
  let epav "epiv*cos(eppi)-epaz*sin(eppi)"
  let epr "(-0.33)+epar*cos(epro)-epav*sin(epro)+(-0.168)*epp+0.023*cos(epf)*eph"
  let epv "(0.73)+epar*sin(epro)+epav*cos(epro)+(0.112)*epp+0.035*sin(0.92*epf)*eph"
  let epz "epiv*sin(eppi)+epaz*cos(eppi)+(0.131)*epp+0.036*cos(0.82*epf)*eph"
  let edgevis "smoothstep(16.4,20, eptt)*(1-smoothstep(100,102,eptt))"
  let edgewidth "max(0.13,pow(sin(PI*u),0.58))*(0.91+0.12*sin(u*9+epf*0.27))"
  spawn "vec3(0.92718*epr+0.37461*epv,0.92718*epv-0.37461*epr,epz+(0.012))"
  move set position "vec3(0.92718*epr+0.37461*epv,0.92718*epv-0.37461*epr,epz+(0.012))"
  spawn set scale edgewidth
  move set scale edgewidth
  move set a edgevis
  look style soft_dot glow additive color #5E9CC4 size 0.0125 alpha_curve 0:0,3:0.49:ease_out,85:0.49,87:0:ease_in size_curve 0:0.51,4:1:ease_out,85:1,87:0.22:ease_in
  life 87 rate 5 max 5
  window 16 until 17 burst
pdraw particle emitter prism_fracture:spire_chip_edge_00 at ~ ~2.4 ~ sample count 7 strand 7
  let along "0.052+0.88*clamp(u+(rand(22043+i*29)-0.5)*0.16*sin(PI*u),0,1)"
  let rraw "(0)+(0)*along"
  let vraw "(0.7)+(1.28)*along"
  let eptt "t/50"
  let epp "(1-pow(1-clamp((eptt-17)/11,0,1),3.4))*(1-smoothstep(88,102,eptt))"
  let eph "smoothstep(22,30,eptt)*epp"
  let epf "eptt*0.075+21.056"
  let epya "(0.17453)*epp+0.046*sin(epf)*eph"
  let eppi "(-0.13963)*epp+0.028*cos(0.76*epf)*eph"
  let epro "(-0.10472)*epp+0.028*sin(1.13*epf)*eph"
  let epir "(rraw)-(-0.09333)"
  let epiv "(vraw)-(1.3)"
  let epar "epir*cos(epya)"
  let epaz "-epir*sin(epya)"
  let epav "epiv*cos(eppi)-epaz*sin(eppi)"
  let epr "(-0.09333)+epar*cos(epro)-epav*sin(epro)+(-0.099)*epp+0.023*cos(epf)*eph"
  let epv "(1.3)+epar*sin(epro)+epav*cos(epro)+(0.026)*epp+0.035*sin(0.92*epf)*eph"
  let epz "epiv*sin(eppi)+epaz*cos(eppi)+(-0.247)*epp+0.036*cos(0.82*epf)*eph"
  let edgevis "smoothstep(16.4,20, eptt)*(1-smoothstep(100,102,eptt))"
  let edgewidth "max(0.13,pow(sin(PI*u),0.58))*(0.91+0.12*sin(u*9+epf*0.27))"
  spawn "vec3(0.92718*epr+0.37461*epv,0.92718*epv-0.37461*epr,epz+(0.012))"
  move set position "vec3(0.92718*epr+0.37461*epv,0.92718*epv-0.37461*epr,epz+(0.012))"
  spawn set scale edgewidth
  move set scale edgewidth
  move set a edgevis
  look style soft_dot glow additive color #5E9CC4 size 0.0125 alpha_curve 0:0,3:0.49:ease_out,85:0.49,87:0:ease_in size_curve 0:0.51,4:1:ease_out,85:1,87:0.22:ease_in
  life 87 rate 7 max 7
  window 16 until 17 burst
pdraw particle emitter prism_fracture:spire_chip_edge_01 at ~ ~2.4 ~ sample count 5 strand 5
  let along "0.052+0.88*clamp(u+(rand(22284+i*29)-0.5)*0.16*sin(PI*u),0,1)"
  let rraw "(0)+(-0.28)*along"
  let vraw "(0.7)+(0.52)*along"
  let eptt "t/50"
  let epp "(1-pow(1-clamp((eptt-17)/11,0,1),3.4))*(1-smoothstep(88,102,eptt))"
  let eph "smoothstep(22,30,eptt)*epp"
  let epf "eptt*0.075+21.056"
  let epya "(0.17453)*epp+0.046*sin(epf)*eph"
  let eppi "(-0.13963)*epp+0.028*cos(0.76*epf)*eph"
  let epro "(-0.10472)*epp+0.028*sin(1.13*epf)*eph"
  let epir "(rraw)-(-0.09333)"
  let epiv "(vraw)-(1.3)"
  let epar "epir*cos(epya)"
  let epaz "-epir*sin(epya)"
  let epav "epiv*cos(eppi)-epaz*sin(eppi)"
  let epr "(-0.09333)+epar*cos(epro)-epav*sin(epro)+(-0.099)*epp+0.023*cos(epf)*eph"
  let epv "(1.3)+epar*sin(epro)+epav*cos(epro)+(0.026)*epp+0.035*sin(0.92*epf)*eph"
  let epz "epiv*sin(eppi)+epaz*cos(eppi)+(-0.247)*epp+0.036*cos(0.82*epf)*eph"
  let edgevis "smoothstep(16.4,20, eptt)*(1-smoothstep(100,102,eptt))"
  let edgewidth "max(0.13,pow(sin(PI*u),0.58))*(0.91+0.12*sin(u*9+epf*0.27))"
  spawn "vec3(0.92718*epr+0.37461*epv,0.92718*epv-0.37461*epr,epz+(0.012))"
  move set position "vec3(0.92718*epr+0.37461*epv,0.92718*epv-0.37461*epr,epz+(0.012))"
  spawn set scale edgewidth
  move set scale edgewidth
  move set a edgevis
  look style soft_dot glow additive color #5E9CC4 size 0.0125 alpha_curve 0:0,3:0.49:ease_out,85:0.49,87:0:ease_in size_curve 0:0.51,4:1:ease_out,85:1,87:0.22:ease_in
  life 87 rate 5 max 5
  window 16 until 17 burst
pdraw particle emitter prism_fracture:inlet_edge_00 at ~ ~2.4 ~ sample count 7 strand 7
  let along "0.052+0.88*clamp(u+(rand(48039+i*29)-0.5)*0.16*sin(PI*u),0,1)"
  let rraw "(0)+(0)*along"
  let vraw "(-1.99)+(1.47)*along"
  let eptt "t/50"
  let epp "(1-pow(1-clamp((eptt-17)/11,0,1),3.4))*(1-smoothstep(88,102,eptt))"
  let eph "smoothstep(22,30,eptt)*epp"
  let epf "eptt*0.0526+45.888"
  let epya "(0.20944)*epp+0.046*sin(epf)*eph"
  let eppi "(-0.08727)*epp+0.028*cos(0.76*epf)*eph"
  let epro "(0.08727)*epp+0.028*sin(1.13*epf)*eph"
  let epir "(rraw)-(0.09333)"
  let epiv "(vraw)-(-1.25333)"
  let epar "epir*cos(epya)"
  let epaz "-epir*sin(epya)"
  let epav "epiv*cos(eppi)-epaz*sin(eppi)"
  let epr "(0.09333)+epar*cos(epro)-epav*sin(epro)+(0.083)*epp+0.023*cos(epf)*eph"
  let epv "(-1.25333)+epar*sin(epro)+epav*cos(epro)+(-0.07)*epp+0.035*sin(0.92*epf)*eph"
  let epz "epiv*sin(eppi)+epaz*cos(eppi)+(-0.211)*epp+0.036*cos(0.82*epf)*eph"
  let edgevis "smoothstep(16.4,20, eptt)*(1-smoothstep(100,102,eptt))"
  let edgewidth "max(0.13,pow(sin(PI*u),0.58))*(0.91+0.12*sin(u*9+epf*0.27))"
  spawn "vec3(0.92718*epr+0.37461*epv,0.92718*epv-0.37461*epr,epz+(0.012))"
  move set position "vec3(0.92718*epr+0.37461*epv,0.92718*epv-0.37461*epr,epz+(0.012))"
  spawn set scale edgewidth
  move set scale edgewidth
  move set a edgevis
  look style soft_dot glow additive color #5E9CC4 size 0.0125 alpha_curve 0:0,3:0.49:ease_out,85:0.49,87:0:ease_in size_curve 0:0.51,4:1:ease_out,85:1,87:0.22:ease_in
  life 87 rate 7 max 7
  window 16 until 17 burst
pdraw particle emitter prism_fracture:inlet_edge_01 at ~ ~2.4 ~ sample count 7 strand 7
  let along "0.052+0.88*clamp(u+(rand(48280+i*29)-0.5)*0.16*sin(PI*u),0,1)"
  let rraw "(0.28)+(-0.28)*along"
  let vraw "(-1.25)+(0.73)*along"
  let eptt "t/50"
  let epp "(1-pow(1-clamp((eptt-17)/11,0,1),3.4))*(1-smoothstep(88,102,eptt))"
  let eph "smoothstep(22,30,eptt)*epp"
  let epf "eptt*0.0526+45.888"
  let epya "(0.20944)*epp+0.046*sin(epf)*eph"
  let eppi "(-0.08727)*epp+0.028*cos(0.76*epf)*eph"
  let epro "(0.08727)*epp+0.028*sin(1.13*epf)*eph"
  let epir "(rraw)-(0.09333)"
  let epiv "(vraw)-(-1.25333)"
  let epar "epir*cos(epya)"
  let epaz "-epir*sin(epya)"
  let epav "epiv*cos(eppi)-epaz*sin(eppi)"
  let epr "(0.09333)+epar*cos(epro)-epav*sin(epro)+(0.083)*epp+0.023*cos(epf)*eph"
  let epv "(-1.25333)+epar*sin(epro)+epav*cos(epro)+(-0.07)*epp+0.035*sin(0.92*epf)*eph"
  let epz "epiv*sin(eppi)+epaz*cos(eppi)+(-0.211)*epp+0.036*cos(0.82*epf)*eph"
  let edgevis "smoothstep(16.4,20, eptt)*(1-smoothstep(100,102,eptt))"
  let edgewidth "max(0.13,pow(sin(PI*u),0.58))*(0.91+0.12*sin(u*9+epf*0.27))"
  spawn "vec3(0.92718*epr+0.37461*epv,0.92718*epv-0.37461*epr,epz+(0.012))"
  move set position "vec3(0.92718*epr+0.37461*epv,0.92718*epv-0.37461*epr,epz+(0.012))"
  spawn set scale edgewidth
  move set scale edgewidth
  move set a edgevis
  look style soft_dot glow additive color #A5E5FF size 0.016 alpha_curve 0:0,3:0.62:ease_out,85:0.62,87:0:ease_in size_curve 0:0.51,4:1:ease_out,85:1,87:0.22:ease_in
  life 87 rate 7 max 7
  window 16 until 17 burst
pdraw particle emitter prism_fracture:flank_edge_00 at ~ ~2.4 ~ sample count 7 strand 7
  let along "0.052+0.88*clamp(u+(rand(43014+i*29)-0.5)*0.16*sin(PI*u),0,1)"
  let rraw "(0)+(0.28)*along"
  let vraw "(-0.52)+(-0.73)*along"
  let eptt "t/50"
  let epp "(1-pow(1-clamp((eptt-17)/11,0,1),3.4))*(1-smoothstep(88,102,eptt))"
  let eph "smoothstep(22,30,eptt)*epp"
  let epf "eptt*0.0582+41.088"
  let epya "(0.15708)*epp+0.046*sin(epf)*eph"
  let eppi "(-0.13963)*epp+0.028*cos(0.76*epf)*eph"
  let epro "(0.06981)*epp+0.028*sin(1.13*epf)*eph"
  let epir "(rraw)-(0.31667)"
  let epiv "(vraw)-(-0.58667)"
  let epar "epir*cos(epya)"
  let epaz "-epir*sin(epya)"
  let epav "epiv*cos(eppi)-epaz*sin(eppi)"
  let epr "(0.31667)+epar*cos(epro)-epav*sin(epro)+(0.141)*epp+0.023*cos(epf)*eph"
  let epv "(-0.58667)+epar*sin(epro)+epav*cos(epro)+(-0.077)*epp+0.035*sin(0.92*epf)*eph"
  let epz "epiv*sin(eppi)+epaz*cos(eppi)+(0.169)*epp+0.036*cos(0.82*epf)*eph"
  let edgevis "smoothstep(16.4,20, eptt)*(1-smoothstep(100,102,eptt))"
  let edgewidth "max(0.13,pow(sin(PI*u),0.58))*(0.91+0.12*sin(u*9+epf*0.27))"
  spawn "vec3(0.92718*epr+0.37461*epv,0.92718*epv-0.37461*epr,epz+(0.012))"
  move set position "vec3(0.92718*epr+0.37461*epv,0.92718*epv-0.37461*epr,epz+(0.012))"
  spawn set scale edgewidth
  move set scale edgewidth
  move set a edgevis
  look style soft_dot glow additive color #A5E5FF size 0.016 alpha_curve 0:0,3:0.62:ease_out,85:0.62,87:0:ease_in size_curve 0:0.51,4:1:ease_out,85:1,87:0.22:ease_in
  life 87 rate 7 max 7
  window 16 until 17 burst
pdraw particle emitter prism_fracture:flank_edge_01 at ~ ~2.4 ~ sample count 7 strand 7
  let along "0.052+0.88*clamp(u+(rand(43255+i*29)-0.5)*0.16*sin(PI*u),0,1)"
  let rraw "(0.67)+(-0.67)*along"
  let vraw "(0.01)+(-0.53)*along"
  let eptt "t/50"
  let epp "(1-pow(1-clamp((eptt-17)/11,0,1),3.4))*(1-smoothstep(88,102,eptt))"
  let eph "smoothstep(22,30,eptt)*epp"
  let epf "eptt*0.0582+41.088"
  let epya "(0.15708)*epp+0.046*sin(epf)*eph"
  let eppi "(-0.13963)*epp+0.028*cos(0.76*epf)*eph"
  let epro "(0.06981)*epp+0.028*sin(1.13*epf)*eph"
  let epir "(rraw)-(0.31667)"
  let epiv "(vraw)-(-0.58667)"
  let epar "epir*cos(epya)"
  let epaz "-epir*sin(epya)"
  let epav "epiv*cos(eppi)-epaz*sin(eppi)"
  let epr "(0.31667)+epar*cos(epro)-epav*sin(epro)+(0.141)*epp+0.023*cos(epf)*eph"
  let epv "(-0.58667)+epar*sin(epro)+epav*cos(epro)+(-0.077)*epp+0.035*sin(0.92*epf)*eph"
  let epz "epiv*sin(eppi)+epaz*cos(eppi)+(0.169)*epp+0.036*cos(0.82*epf)*eph"
  let edgevis "smoothstep(16.4,20, eptt)*(1-smoothstep(100,102,eptt))"
  let edgewidth "max(0.13,pow(sin(PI*u),0.58))*(0.91+0.12*sin(u*9+epf*0.27))"
  spawn "vec3(0.92718*epr+0.37461*epv,0.92718*epv-0.37461*epr,epz+(0.012))"
  move set position "vec3(0.92718*epr+0.37461*epv,0.92718*epv-0.37461*epr,epz+(0.012))"
  spawn set scale edgewidth
  move set scale edgewidth
  move set a edgevis
  look style soft_dot glow additive color #5E9CC4 size 0.0125 alpha_curve 0:0,3:0.49:ease_out,85:0.49,87:0:ease_in size_curve 0:0.51,4:1:ease_out,85:1,87:0.22:ease_in
  life 87 rate 7 max 7
  window 16 until 17 burst
pdraw particle emitter prism_fracture:window_edge_00 at ~ ~2.4 ~ sample count 7 strand 7
  let along "0.052+0.88*clamp(u+(rand(34773+i*29)-0.5)*0.16*sin(PI*u),0,1)"
  let rraw "(0)+(0)*along"
  let vraw "(-0.52)+(1.68)*along"
  let eptt "t/50"
  let epp "(1-pow(1-clamp((eptt-17)/11,0,1),3.4))*(1-smoothstep(88,102,eptt))"
  let eph "smoothstep(22,30,eptt)*epp"
  let epf "eptt*0.0526+33.216"
  let epya "(0.22689)*epp+0.046*sin(epf)*eph"
  let eppi "(0.12217)*epp+0.028*cos(0.76*epf)*eph"
  let epro "(-0.08727)*epp+0.028*sin(1.13*epf)*eph"
  let epir "(rraw)-(0.22333)"
  let epiv "(vraw)-(0.21667)"
  let epar "epir*cos(epya)"
  let epaz "-epir*sin(epya)"
  let epav "epiv*cos(eppi)-epaz*sin(eppi)"
  let epr "(0.22333)+epar*cos(epro)-epav*sin(epro)+(0.168)*epp+0.023*cos(epf)*eph"
  let epv "(0.21667)+epar*sin(epro)+epav*cos(epro)+(0.034)*epp+0.035*sin(0.92*epf)*eph"
  let epz "epiv*sin(eppi)+epaz*cos(eppi)+(0.236)*epp+0.036*cos(0.82*epf)*eph"
  let edgevis "smoothstep(16.4,20, eptt)*(1-smoothstep(100,102,eptt))"
  let edgewidth "max(0.13,pow(sin(PI*u),0.58))*(0.91+0.12*sin(u*9+epf*0.27))"
  spawn "vec3(0.92718*epr+0.37461*epv,0.92718*epv-0.37461*epr,epz+(0.012))"
  move set position "vec3(0.92718*epr+0.37461*epv,0.92718*epv-0.37461*epr,epz+(0.012))"
  spawn set scale edgewidth
  move set scale edgewidth
  move set a edgevis
  look style soft_dot glow additive color #F7FCFF size 0.027 alpha_curve 0:0,3:0.95:ease_out,85:0.95,87:0:ease_in size_curve 0:0.51,4:1:ease_out,85:1,87:0.22:ease_in
  life 87 rate 7 max 7
  window 16 until 17 burst
pdraw particle emitter prism_fracture:window_edge_00_glow at ~ ~2.4 ~ sample count 7 strand 7
  let along "0.052+0.88*clamp(u+(rand(34773+i*29)-0.5)*0.16*sin(PI*u),0,1)"
  let rraw "(0)+(0)*along"
  let vraw "(-0.52)+(1.68)*along"
  let eptt "t/50"
  let epp "(1-pow(1-clamp((eptt-17)/11,0,1),3.4))*(1-smoothstep(88,102,eptt))"
  let eph "smoothstep(22,30,eptt)*epp"
  let epf "eptt*0.0526+33.216"
  let epya "(0.22689)*epp+0.046*sin(epf)*eph"
  let eppi "(0.12217)*epp+0.028*cos(0.76*epf)*eph"
  let epro "(-0.08727)*epp+0.028*sin(1.13*epf)*eph"
  let epir "(rraw)-(0.22333)"
  let epiv "(vraw)-(0.21667)"
  let epar "epir*cos(epya)"
  let epaz "-epir*sin(epya)"
  let epav "epiv*cos(eppi)-epaz*sin(eppi)"
  let epr "(0.22333)+epar*cos(epro)-epav*sin(epro)+(0.168)*epp+0.023*cos(epf)*eph"
  let epv "(0.21667)+epar*sin(epro)+epav*cos(epro)+(0.034)*epp+0.035*sin(0.92*epf)*eph"
  let epz "epiv*sin(eppi)+epaz*cos(eppi)+(0.236)*epp+0.036*cos(0.82*epf)*eph"
  let edgevis "smoothstep(16.4,20, eptt)*(1-smoothstep(100,102,eptt))"
  let edgewidth "max(0.13,pow(sin(PI*u),0.58))*(0.91+0.12*sin(u*9+epf*0.27))"
  spawn "vec3(0.92718*epr+0.37461*epv,0.92718*epv-0.37461*epr,epz+(0.006))"
  move set position "vec3(0.92718*epr+0.37461*epv,0.92718*epv-0.37461*epr,epz+(0.006))"
  spawn set scale edgewidth
  move set scale edgewidth
  move set a edgevis
  look style soft_dot glow additive color #4FD1FF size 0.069 alpha_curve 0:0,3:0.3:ease_out,85:0.3,87:0:ease_in size_curve 0:0.51,4:1:ease_out,85:1,87:0.22:ease_in
  life 87 rate 7 max 7
  window 16 until 17 burst
pdraw particle emitter prism_fracture:window_edge_01 at ~ ~2.4 ~ sample count 7 strand 7
  let along "0.052+0.88*clamp(u+(rand(35014+i*29)-0.5)*0.16*sin(PI*u),0,1)"
  let rraw "(0)+(0.67)*along"
  let vraw "(-0.52)+(0.53)*along"
  let eptt "t/50"
  let epp "(1-pow(1-clamp((eptt-17)/11,0,1),3.4))*(1-smoothstep(88,102,eptt))"
  let eph "smoothstep(22,30,eptt)*epp"
  let epf "eptt*0.0526+33.216"
  let epya "(0.22689)*epp+0.046*sin(epf)*eph"
  let eppi "(0.12217)*epp+0.028*cos(0.76*epf)*eph"
  let epro "(-0.08727)*epp+0.028*sin(1.13*epf)*eph"
  let epir "(rraw)-(0.22333)"
  let epiv "(vraw)-(0.21667)"
  let epar "epir*cos(epya)"
  let epaz "-epir*sin(epya)"
  let epav "epiv*cos(eppi)-epaz*sin(eppi)"
  let epr "(0.22333)+epar*cos(epro)-epav*sin(epro)+(0.168)*epp+0.023*cos(epf)*eph"
  let epv "(0.21667)+epar*sin(epro)+epav*cos(epro)+(0.034)*epp+0.035*sin(0.92*epf)*eph"
  let epz "epiv*sin(eppi)+epaz*cos(eppi)+(0.236)*epp+0.036*cos(0.82*epf)*eph"
  let edgevis "smoothstep(16.4,20, eptt)*(1-smoothstep(100,102,eptt))"
  let edgewidth "max(0.13,pow(sin(PI*u),0.58))*(0.91+0.12*sin(u*9+epf*0.27))"
  spawn "vec3(0.92718*epr+0.37461*epv,0.92718*epv-0.37461*epr,epz+(0.012))"
  move set position "vec3(0.92718*epr+0.37461*epv,0.92718*epv-0.37461*epr,epz+(0.012))"
  spawn set scale edgewidth
  move set scale edgewidth
  move set a edgevis
  look style soft_dot glow additive color #5E9CC4 size 0.0125 alpha_curve 0:0,3:0.49:ease_out,85:0.49,87:0:ease_in size_curve 0:0.51,4:1:ease_out,85:1,87:0.22:ease_in
  life 87 rate 7 max 7
  window 16 until 17 burst
pdraw particle emitter prism_fracture:window_edge_02 at ~ ~2.4 ~ sample count 7 strand 7
  let along "0.052+0.88*clamp(u+(rand(35255+i*29)-0.5)*0.16*sin(PI*u),0,1)"
  let rraw "(0.67)+(-0.67)*along"
  let vraw "(0.01)+(1.15)*along"
  let eptt "t/50"
  let epp "(1-pow(1-clamp((eptt-17)/11,0,1),3.4))*(1-smoothstep(88,102,eptt))"
  let eph "smoothstep(22,30,eptt)*epp"
  let epf "eptt*0.0526+33.216"
  let epya "(0.22689)*epp+0.046*sin(epf)*eph"
  let eppi "(0.12217)*epp+0.028*cos(0.76*epf)*eph"
  let epro "(-0.08727)*epp+0.028*sin(1.13*epf)*eph"
  let epir "(rraw)-(0.22333)"
  let epiv "(vraw)-(0.21667)"
  let epar "epir*cos(epya)"
  let epaz "-epir*sin(epya)"
  let epav "epiv*cos(eppi)-epaz*sin(eppi)"
  let epr "(0.22333)+epar*cos(epro)-epav*sin(epro)+(0.168)*epp+0.023*cos(epf)*eph"
  let epv "(0.21667)+epar*sin(epro)+epav*cos(epro)+(0.034)*epp+0.035*sin(0.92*epf)*eph"
  let epz "epiv*sin(eppi)+epaz*cos(eppi)+(0.236)*epp+0.036*cos(0.82*epf)*eph"
  let edgevis "smoothstep(16.4,20, eptt)*(1-smoothstep(100,102,eptt))"
  let edgewidth "max(0.13,pow(sin(PI*u),0.58))*(0.91+0.12*sin(u*9+epf*0.27))"
  spawn "vec3(0.92718*epr+0.37461*epv,0.92718*epv-0.37461*epr,epz+(0.012))"
  move set position "vec3(0.92718*epr+0.37461*epv,0.92718*epv-0.37461*epr,epz+(0.012))"
  spawn set scale edgewidth
  move set scale edgewidth
  move set a edgevis
  look style soft_dot glow additive color #A5E5FF size 0.016 alpha_curve 0:0,3:0.62:ease_out,85:0.62,87:0:ease_in size_curve 0:0.51,4:1:ease_out,85:1,87:0.22:ease_in
  life 87 rate 7 max 7
  window 16 until 17 burst
pdraw particle emitter prism_fracture:east_edge_00 at ~ ~2.4 ~ sample count 7 strand 7
  let along "0.052+0.88*clamp(u+(rand(57151+i*29)-0.5)*0.16*sin(PI*u),0,1)"
  let rraw "(0)+(0.67)*along"
  let vraw "(1.16)+(-1.15)*along"
  let eptt "t/50"
  let epp "(1-pow(1-clamp((eptt-17)/11,0,1),3.4))*(1-smoothstep(88,102,eptt))"
  let eph "smoothstep(22,30,eptt)*epp"
  let epf "eptt*0.0638+54.592"
  let epya "(0.15708)*epp+0.046*sin(epf)*eph"
  let eppi "(0.12217)*epp+0.028*cos(0.76*epf)*eph"
  let epro "(-0.12217)*epp+0.028*sin(1.13*epf)*eph"
  let epir "(rraw)-(0.4)"
  let epiv "(vraw)-(0.68333)"
  let epar "epir*cos(epya)"
  let epaz "-epir*sin(epya)"
  let epav "epiv*cos(eppi)-epaz*sin(eppi)"
  let epr "(0.4)+epar*cos(epro)-epav*sin(epro)+(0.149)*epp+0.023*cos(epf)*eph"
  let epv "(0.68333)+epar*sin(epro)+epav*cos(epro)+(0.097)*epp+0.035*sin(0.92*epf)*eph"
  let epz "epiv*sin(eppi)+epaz*cos(eppi)+(-0.146)*epp+0.036*cos(0.82*epf)*eph"
  let edgevis "smoothstep(16.4,20, eptt)*(1-smoothstep(100,102,eptt))"
  let edgewidth "max(0.13,pow(sin(PI*u),0.58))*(0.91+0.12*sin(u*9+epf*0.27))"
  spawn "vec3(0.92718*epr+0.37461*epv,0.92718*epv-0.37461*epr,epz+(0.012))"
  move set position "vec3(0.92718*epr+0.37461*epv,0.92718*epv-0.37461*epr,epz+(0.012))"
  spawn set scale edgewidth
  move set scale edgewidth
  move set a edgevis
  look style soft_dot glow additive color #5E9CC4 size 0.0125 alpha_curve 0:0,3:0.49:ease_out,85:0.49,87:0:ease_in size_curve 0:0.51,4:1:ease_out,85:1,87:0.22:ease_in
  life 87 rate 7 max 7
  window 16 until 17 burst
pdraw particle emitter prism_fracture:east_edge_01 at ~ ~2.4 ~ sample count 5 strand 5
  let along "0.052+0.88*clamp(u+(rand(57392+i*29)-0.5)*0.16*sin(PI*u),0,1)"
  let rraw "(0.53)+(-0.53)*along"
  let vraw "(0.88)+(0.28)*along"
  let eptt "t/50"
  let epp "(1-pow(1-clamp((eptt-17)/11,0,1),3.4))*(1-smoothstep(88,102,eptt))"
  let eph "smoothstep(22,30,eptt)*epp"
  let epf "eptt*0.0638+54.592"
  let epya "(0.15708)*epp+0.046*sin(epf)*eph"
  let eppi "(0.12217)*epp+0.028*cos(0.76*epf)*eph"
  let epro "(-0.12217)*epp+0.028*sin(1.13*epf)*eph"
  let epir "(rraw)-(0.4)"
  let epiv "(vraw)-(0.68333)"
  let epar "epir*cos(epya)"
  let epaz "-epir*sin(epya)"
  let epav "epiv*cos(eppi)-epaz*sin(eppi)"
  let epr "(0.4)+epar*cos(epro)-epav*sin(epro)+(0.149)*epp+0.023*cos(epf)*eph"
  let epv "(0.68333)+epar*sin(epro)+epav*cos(epro)+(0.097)*epp+0.035*sin(0.92*epf)*eph"
  let epz "epiv*sin(eppi)+epaz*cos(eppi)+(-0.146)*epp+0.036*cos(0.82*epf)*eph"
  let edgevis "smoothstep(16.4,20, eptt)*(1-smoothstep(100,102,eptt))"
  let edgewidth "max(0.13,pow(sin(PI*u),0.58))*(0.91+0.12*sin(u*9+epf*0.27))"
  spawn "vec3(0.92718*epr+0.37461*epv,0.92718*epv-0.37461*epr,epz+(0.012))"
  move set position "vec3(0.92718*epr+0.37461*epv,0.92718*epv-0.37461*epr,epz+(0.012))"
  spawn set scale edgewidth
  move set scale edgewidth
  move set a edgevis
  look style soft_dot glow additive color #A5E5FF size 0.016 alpha_curve 0:0,3:0.62:ease_out,85:0.62,87:0:ease_in size_curve 0:0.51,4:1:ease_out,85:1,87:0.22:ease_in
  life 87 rate 5 max 5
  window 16 until 17 burst
pdraw particle emitter prism_fracture:eave_edge_00 at ~ ~2.4 ~ sample count 7 strand 7
  let along "0.052+0.88*clamp(u+(rand(26331+i*29)-0.5)*0.16*sin(PI*u),0,1)"
  let rraw "(0)+(0)*along"
  let vraw "(1.16)+(0.82)*along"
  let eptt "t/50"
  let epp "(1-pow(1-clamp((eptt-17)/11,0,1),3.4))*(1-smoothstep(88,102,eptt))"
  let eph "smoothstep(22,30,eptt)*epp"
  let epf "eptt*0.0694+25.152"
  let epya "(-0.19199)*epp+0.046*sin(epf)*eph"
  let eppi "(-0.12217)*epp+0.028*cos(0.76*epf)*eph"
  let epro "(0.10472)*epp+0.028*sin(1.13*epf)*eph"
  let epir "(rraw)-(0.17667)"
  let epiv "(vraw)-(1.34)"
  let epar "epir*cos(epya)"
  let epaz "-epir*sin(epya)"
  let epav "epiv*cos(eppi)-epaz*sin(eppi)"
  let epr "(0.17667)+epar*cos(epro)-epav*sin(epro)+(0.083)*epp+0.023*cos(epf)*eph"
  let epv "(1.34)+epar*sin(epro)+epav*cos(epro)+(0.035)*epp+0.035*sin(0.92*epf)*eph"
  let epz "epiv*sin(eppi)+epaz*cos(eppi)+(-0.236)*epp+0.036*cos(0.82*epf)*eph"
  let edgevis "smoothstep(16.4,20, eptt)*(1-smoothstep(100,102,eptt))"
  let edgewidth "max(0.13,pow(sin(PI*u),0.58))*(0.91+0.12*sin(u*9+epf*0.27))"
  spawn "vec3(0.92718*epr+0.37461*epv,0.92718*epv-0.37461*epr,epz+(0.012))"
  move set position "vec3(0.92718*epr+0.37461*epv,0.92718*epv-0.37461*epr,epz+(0.012))"
  spawn set scale edgewidth
  move set scale edgewidth
  move set a edgevis
  look style soft_dot glow additive color #A5E5FF size 0.016 alpha_curve 0:0,3:0.62:ease_out,85:0.62,87:0:ease_in size_curve 0:0.51,4:1:ease_out,85:1,87:0.22:ease_in
  life 87 rate 7 max 7
  window 16 until 17 burst
pdraw particle emitter prism_fracture:eave_edge_01 at ~ ~2.4 ~ sample count 5 strand 5
  let along "0.052+0.88*clamp(u+(rand(26572+i*29)-0.5)*0.16*sin(PI*u),0,1)"
  let rraw "(0)+(0.53)*along"
  let vraw "(1.16)+(-0.28)*along"
  let eptt "t/50"
  let epp "(1-pow(1-clamp((eptt-17)/11,0,1),3.4))*(1-smoothstep(88,102,eptt))"
  let eph "smoothstep(22,30,eptt)*epp"
  let epf "eptt*0.0694+25.152"
  let epya "(-0.19199)*epp+0.046*sin(epf)*eph"
  let eppi "(-0.12217)*epp+0.028*cos(0.76*epf)*eph"
  let epro "(0.10472)*epp+0.028*sin(1.13*epf)*eph"
  let epir "(rraw)-(0.17667)"
  let epiv "(vraw)-(1.34)"
  let epar "epir*cos(epya)"
  let epaz "-epir*sin(epya)"
  let epav "epiv*cos(eppi)-epaz*sin(eppi)"
  let epr "(0.17667)+epar*cos(epro)-epav*sin(epro)+(0.083)*epp+0.023*cos(epf)*eph"
  let epv "(1.34)+epar*sin(epro)+epav*cos(epro)+(0.035)*epp+0.035*sin(0.92*epf)*eph"
  let epz "epiv*sin(eppi)+epaz*cos(eppi)+(-0.236)*epp+0.036*cos(0.82*epf)*eph"
  let edgevis "smoothstep(16.4,20, eptt)*(1-smoothstep(100,102,eptt))"
  let edgewidth "max(0.13,pow(sin(PI*u),0.58))*(0.91+0.12*sin(u*9+epf*0.27))"
  spawn "vec3(0.92718*epr+0.37461*epv,0.92718*epv-0.37461*epr,epz+(0.012))"
  move set position "vec3(0.92718*epr+0.37461*epv,0.92718*epv-0.37461*epr,epz+(0.012))"
  spawn set scale edgewidth
  move set scale edgewidth
  move set a edgevis
  look style soft_dot glow additive color #5E9CC4 size 0.0125 alpha_curve 0:0,3:0.49:ease_out,85:0.49,87:0:ease_in size_curve 0:0.51,4:1:ease_out,85:1,87:0.22:ease_in
  life 87 rate 5 max 5
  window 16 until 17 burst`,
  },
  {
    id: 'shard-faces', poster: 49,
    source: `# Faces and sweeping specular strips follow the shard pose.
pdraw particle emitter prism_fracture:heel_chip_face at ~ ~2.4 ~ sample count 56 strand 4
  let rowid "floor(i/4)"
  let slotu "0.029+0.942*mod(i,4)/3"
  let rraw "(rowid==0?(-0.02484):(rowid==1?(-0.05861):(rowid==2?(-0.09238):(rowid==3?(-0.13827):(rowid==4?(-0.17204):(rowid==5?(-0.20581):(rowid==6?(-0.25169):(rowid==7?(-0.28546):(rowid==8?(-0.31923):(rowid==9?(-0.36512):(rowid==10?(-0.39889):(rowid==11?(-0.43266):(rowid==12?(-0.47854):(-0.51231))))))))))))))+(rowid==0?(0.02484):(rowid==1?(0.05861):(rowid==2?(0.09238):(rowid==3?(0.13827):(rowid==4?(0.17204):(rowid==5?(0.20581):(rowid==6?(0.25169):(rowid==7?(0.28546):(rowid==8?(0.31923):(rowid==9?(0.36512):(rowid==10?(0.39889):(rowid==11?(0.43266):(rowid==12?(0.32345):(0.11118))))))))))))))*slotu"
  let vraw "rowid==0?(-1.9422):(rowid==1?(-1.8772):(rowid==2?(-1.81221):(rowid==3?(-1.7239):(rowid==4?(-1.65891):(rowid==5?(-1.59392):(rowid==6?(-1.50561):(rowid==7?(-1.44062):(rowid==8?(-1.37563):(rowid==9?(-1.28732):(rowid==10?(-1.22233):(rowid==11?(-1.15734):(rowid==12?(-1.06903):(-1.00404)))))))))))))"
  let fptt "t/50"
  let fpp "(1-pow(1-clamp((fptt-17)/11,0,1),3.4))*(1-smoothstep(88,102,fptt))"
  let fph "smoothstep(22,30,fptt)*fpp"
  let fpf "fptt*0.0582+15.744"
  let fpya "(-0.20944)*fpp+0.046*sin(fpf)*fph"
  let fppi "(0.12217)*fpp+0.028*cos(0.76*fpf)*fph"
  let fpro "(0.12217)*fpp+0.028*sin(1.13*fpf)*fph"
  let fpir "(rraw)-(-0.17667)"
  let fpiv "(vraw)-(-1.35667)"
  let fpar "fpir*cos(fpya)"
  let fpaz "-fpir*sin(fpya)"
  let fpav "fpiv*cos(fppi)-fpaz*sin(fppi)"
  let fpr "(-0.17667)+fpar*cos(fpro)-fpav*sin(fpro)+(-0.081)*fpp+0.023*cos(fpf)*fph"
  let fpv "(-1.35667)+fpar*sin(fpro)+fpav*cos(fpro)+(-0.096)*fpp+0.035*sin(0.92*fpf)*fph"
  let fpz "fpiv*sin(fppi)+fpaz*cos(fppi)+(0.27)*fpp+0.036*cos(0.82*fpf)*fph"
  let facevis "(0.28*smoothstep(9,15,fptt)+0.72*smoothstep(16.2,22,fptt))*(1-smoothstep(102,106,fptt))*(0.69+0.30*sin(PI*slotu))*(1-0.49*pow(clamp(abs(rraw)/0.72,0,1),1.18))"
  let facewidth "(0.70+0.49*sin(PI*slotu))*(0.94+0.13*rand(246+rowid*59))"
  spawn "vec3(0.92718*fpr+0.37461*fpv,0.92718*fpv-0.37461*fpr,fpz+(-0.005))"
  move set position "vec3(0.92718*fpr+0.37461*fpv,0.92718*fpv-0.37461*fpr,fpz+(-0.005))"
  spawn set scale facewidth
  move set scale facewidth
  move set a facevis
  look style soft_dot glow color #19365D size 0.13333 alpha_curve 0:0,4:0.16:ease_out,93:0.16,97:0:ease_in size_curve 0:0.61,5:1:ease_out,93:1,97:0.58:ease_in
  life 98 rate 56 max 56
  window 9 until 10 burst
pdraw particle emitter prism_fracture:keel_face at ~ ~2.4 ~ sample count 60 strand 4
  let rowid "floor(i/4)"
  let slotu "0.029+0.942*mod(i,4)/3"
  let rraw "(rowid==0?(-0.1399):(rowid==1?(-0.5301):(rowid==2?(-0.54515):(rowid==3?(-0.55593):(rowid==4?(-0.57098):(rowid==5?(-0.58176):(rowid==6?(-0.59682):(rowid==7?(-0.61187):(rowid==8?(-0.62265):(rowid==9?(-0.63771):(rowid==10?(-0.64849):(rowid==11?(-0.66354):(rowid==12?(-0.6786):(rowid==13?(-0.68938):(-0.70443)))))))))))))))+(rowid==0?(0.12089):(rowid==1?(0.45773):(rowid==2?(0.41943):(rowid==3?(0.392):(rowid==4?(0.3537):(rowid==5?(0.32627):(rowid==6?(0.28797):(rowid==7?(0.24966):(rowid==8?(0.22224):(rowid==9?(0.18393):(rowid==10?(0.15651):(rowid==11?(0.1182):(rowid==12?(0.0799):(rowid==13?(0.05247):(0.01417)))))))))))))))*slotu"
  let vraw "rowid==0?(-1.07304):(rowid==1?(-0.96934):(rowid==2?(-0.86563):(rowid==3?(-0.79137):(rowid==4?(-0.68766):(rowid==5?(-0.6134):(rowid==6?(-0.50969):(rowid==7?(-0.40599):(rowid==8?(-0.33172):(rowid==9?(-0.22802):(rowid==10?(-0.15375):(rowid==11?(-0.05005):(rowid==12?(0.05366):(rowid==13?(0.12792):(0.23163))))))))))))))"
  let fptt "t/50"
  let fpp "(1-pow(1-clamp((fptt-17)/11,0,1),3.4))*(1-smoothstep(88,102,fptt))"
  let fph "smoothstep(22,30,fptt)*fpp"
  let fpf "fptt*0.0498+29.632"
  let fpya "(-0.22689)*fpp+0.046*sin(fpf)*fph"
  let fppi "(0.13963)*fpp+0.028*cos(0.76*fpf)*fph"
  let fpro "(-0.10472)*fpp+0.028*sin(1.13*fpf)*fph"
  let fpir "(rraw)-(-0.41333)"
  let fpiv "(vraw)-(-0.60333)"
  let fpar "fpir*cos(fpya)"
  let fpaz "-fpir*sin(fpya)"
  let fpav "fpiv*cos(fppi)-fpaz*sin(fppi)"
  let fpr "(-0.41333)+fpar*cos(fpro)-fpav*sin(fpro)+(-0.172)*fpp+0.023*cos(fpf)*fph"
  let fpv "(-0.60333)+fpar*sin(fpro)+fpav*cos(fpro)+(-0.072)*fpp+0.035*sin(0.92*fpf)*fph"
  let fpz "fpiv*sin(fppi)+fpaz*cos(fppi)+(-0.114)*fpp+0.036*cos(0.82*fpf)*fph"
  let facevis "(0.28*smoothstep(9,15,fptt)+0.72*smoothstep(16.2,22,fptt))*(1-smoothstep(102,106,fptt))*(0.69+0.30*sin(PI*slotu))*(1-0.49*pow(clamp(abs(rraw)/0.72,0,1),1.18))"
  let facewidth "(0.70+0.49*sin(PI*slotu))*(0.94+0.13*rand(463+rowid*59))"
  spawn "vec3(0.92718*fpr+0.37461*fpv,0.92718*fpv-0.37461*fpr,fpz+(-0.005))"
  move set position "vec3(0.92718*fpr+0.37461*fpv,0.92718*fpv-0.37461*fpr,fpz+(-0.005))"
  spawn set scale facewidth
  move set scale facewidth
  move set a facevis
  look style soft_dot glow color #436EA5 size 0.16836 alpha_curve 0:0,4:0.31:ease_out,93:0.31,97:0:ease_in size_curve 0:0.61,5:1:ease_out,93:1,97:0.58:ease_in
  life 98 rate 60 max 60
  window 9 until 10 burst
pdraw particle emitter prism_fracture:keel_face_sweep at ~ ~2.4 ~ sample count 7 strand 7
  let sweept "t/50"
  let passv "mod(sweept-26+7.92,17)/17"
  let slide "0.14+0.73*passv"
  let along "0.13+0.77*u"
  let rraw "(-0.41333)*0.085+0.915*(((0)+(-0.53)*slide)*(1-along)+((0)+(-0.71)*slide)*along)"
  let vraw "(-0.60333)*0.085+0.915*(((-1.11)+(0.14)*slide)*(1-along)+((-1.11)+(1.38)*slide)*along)"
  let sptt "t/50"
  let spp "(1-pow(1-clamp((sptt-17)/11,0,1),3.4))*(1-smoothstep(88,102,sptt))"
  let sph "smoothstep(22,30,sptt)*spp"
  let spf "sptt*0.0498+29.632"
  let spya "(-0.22689)*spp+0.046*sin(spf)*sph"
  let sppi "(0.13963)*spp+0.028*cos(0.76*spf)*sph"
  let spro "(-0.10472)*spp+0.028*sin(1.13*spf)*sph"
  let spir "(rraw)-(-0.41333)"
  let spiv "(vraw)-(-0.60333)"
  let spar "spir*cos(spya)"
  let spaz "-spir*sin(spya)"
  let spav "spiv*cos(sppi)-spaz*sin(sppi)"
  let spr "(-0.41333)+spar*cos(spro)-spav*sin(spro)+(-0.172)*spp+0.023*cos(spf)*sph"
  let spv "(-0.60333)+spar*sin(spro)+spav*cos(spro)+(-0.072)*spp+0.035*sin(0.92*spf)*sph"
  let spz "spiv*sin(sppi)+spaz*cos(sppi)+(-0.114)*spp+0.036*cos(0.82*spf)*sph"
  let sweepvis "pow(max(0,sin(PI*clamp((passv-0.13)/0.54,0,1))),1.48)*(0.21+0.76*sin(PI*u))"
  let sweepwidth "0.18+0.81*pow(sin(PI*u),0.68)"
  spawn "vec3(0.92718*spr+0.37461*spv,0.92718*spv-0.37461*spr,spz+(0.025))"
  move set position "vec3(0.92718*spr+0.37461*spv,0.92718*spv-0.37461*spr,spz+(0.025))"
  spawn set scale sweepwidth
  move set scale sweepwidth
  move set a sweepvis
  look style soft_dot glow additive color #B8F2FF size 0.0125 alpha_curve 0:0,4:0.58:ease_out,56:0.58,62:0:ease_in size_curve 0:0.48,4:1:ease_out,56:1,62:0.12:ease_in
  life 62 rate 7 max 7
  window 26 until 27 burst
pdraw particle emitter prism_fracture:crown_face at ~ ~2.4 ~ sample count 60 strand 4
  let rowid "floor(i/4)"
  let slotu "0.029+0.942*mod(i,4)/3"
  let rraw "(rowid==0?(-0.02613):(rowid==1?(-0.08989):(rowid==2?(-0.15365):(rowid==3?(-0.21741):(rowid==4?(-0.28116):(rowid==5?(-0.34492):(rowid==6?(-0.40868):(rowid==7?(-0.47244):(rowid==8?(-0.5362):(rowid==9?(-0.58009):(rowid==10?(-0.64384):(rowid==11?(-0.7076):(rowid==12?(-0.51308):(rowid==13?(-0.30846):(-0.10385)))))))))))))))+(rowid==0?(0.02613):(rowid==1?(0.08989):(rowid==2?(0.15365):(rowid==3?(0.21741):(rowid==4?(0.28116):(rowid==5?(0.34492):(rowid==6?(0.40868):(rowid==7?(0.47244):(rowid==8?(0.5362):(rowid==9?(0.58009):(rowid==10?(0.64384):(rowid==11?(0.7076):(rowid==12?(0.51308):(rowid==13?(0.30846):(0.10385)))))))))))))))*slotu"
  let vraw "rowid==0?(-1.0592):(rowid==1?(-0.93528):(rowid==2?(-0.81136):(rowid==3?(-0.68743):(rowid==4?(-0.56351):(rowid==5?(-0.43959):(rowid==6?(-0.31566):(rowid==7?(-0.19174):(rowid==8?(-0.06782):(rowid==9?(0.01749):(rowid==10?(0.14142):(rowid==11?(0.26534):(rowid==12?(0.38926):(rowid==13?(0.51318):(0.63711))))))))))))))"
  let fptt "t/50"
  let fpp "(1-pow(1-clamp((fptt-17)/11,0,1),3.4))*(1-smoothstep(88,102,fptt))"
  let fph "smoothstep(22,30,fptt)*fpp"
  let fpf "fptt*0.0582+19.968"
  let fpya "(0.20944)*fpp+0.046*sin(fpf)*fph"
  let fppi "(-0.12217)*fpp+0.028*cos(0.76*fpf)*fph"
  let fpro "(0.10472)*fpp+0.028*sin(1.13*fpf)*fph"
  let fpir "(rraw)-(-0.23667)"
  let fpiv "(vraw)-(-0.04667)"
  let fpar "fpir*cos(fpya)"
  let fpaz "-fpir*sin(fpya)"
  let fpav "fpiv*cos(fppi)-fpaz*sin(fppi)"
  let fpr "(-0.23667)+fpar*cos(fpro)-fpav*sin(fpro)+(-0.126)*fpp+0.023*cos(fpf)*fph"
  let fpv "(-0.04667)+fpar*sin(fpro)+fpav*cos(fpro)+(0.065)*fpp+0.035*sin(0.92*fpf)*fph"
  let fpz "fpiv*sin(fppi)+fpaz*cos(fppi)+(-0.261)*fpp+0.036*cos(0.82*fpf)*fph"
  let facevis "(0.28*smoothstep(9,15,fptt)+0.72*smoothstep(16.2,22,fptt))*(1-smoothstep(102,106,fptt))*(0.69+0.30*sin(PI*slotu))*(1-0.49*pow(clamp(abs(rraw)/0.72,0,1),1.18))"
  let facewidth "(0.70+0.49*sin(PI*slotu))*(0.94+0.13*rand(312+rowid*59))"
  spawn "vec3(0.92718*fpr+0.37461*fpv,0.92718*fpv-0.37461*fpr,fpz+(-0.005))"
  move set position "vec3(0.92718*fpr+0.37461*fpv,0.92718*fpv-0.37461*fpr,fpz+(-0.005))"
  spawn set scale facewidth
  move set scale facewidth
  move set a facevis
  look style soft_dot glow color #335D91 size 0.22082 alpha_curve 0:0,4:0.31:ease_out,93:0.31,97:0:ease_in size_curve 0:0.61,5:1:ease_out,93:1,97:0.58:ease_in
  life 98 rate 60 max 60
  window 9 until 10 burst
pdraw particle emitter prism_fracture:crown_face_sweep at ~ ~2.4 ~ sample count 7 strand 7
  let sweept "t/50"
  let passv "mod(sweept-26+1.9,16)/16"
  let slide "0.14+0.73*passv"
  let along "0.13+0.77*u"
  let rraw "(-0.23667)*0.085+0.915*(((0)+(-0.71)*slide)*(1-along)+((0)+(0)*slide)*along)"
  let vraw "(-0.04667)*0.085+0.915*(((-1.11)+(1.38)*slide)*(1-along)+((-1.11)+(1.81)*slide)*along)"
  let sptt "t/50"
  let spp "(1-pow(1-clamp((sptt-17)/11,0,1),3.4))*(1-smoothstep(88,102,sptt))"
  let sph "smoothstep(22,30,sptt)*spp"
  let spf "sptt*0.0582+19.968"
  let spya "(0.20944)*spp+0.046*sin(spf)*sph"
  let sppi "(-0.12217)*spp+0.028*cos(0.76*spf)*sph"
  let spro "(0.10472)*spp+0.028*sin(1.13*spf)*sph"
  let spir "(rraw)-(-0.23667)"
  let spiv "(vraw)-(-0.04667)"
  let spar "spir*cos(spya)"
  let spaz "-spir*sin(spya)"
  let spav "spiv*cos(sppi)-spaz*sin(sppi)"
  let spr "(-0.23667)+spar*cos(spro)-spav*sin(spro)+(-0.126)*spp+0.023*cos(spf)*sph"
  let spv "(-0.04667)+spar*sin(spro)+spav*cos(spro)+(0.065)*spp+0.035*sin(0.92*spf)*sph"
  let spz "spiv*sin(sppi)+spaz*cos(sppi)+(-0.261)*spp+0.036*cos(0.82*spf)*sph"
  let sweepvis "pow(max(0,sin(PI*clamp((passv-0.13)/0.54,0,1))),1.48)*(0.21+0.76*sin(PI*u))"
  let sweepwidth "0.18+0.81*pow(sin(PI*u),0.68)"
  spawn "vec3(0.92718*spr+0.37461*spv,0.92718*spv-0.37461*spr,spz+(0.025))"
  move set position "vec3(0.92718*spr+0.37461*spv,0.92718*spv-0.37461*spr,spz+(0.025))"
  spawn set scale sweepwidth
  move set scale sweepwidth
  move set a sweepvis
  look style soft_dot glow additive color #B8F2FF size 0.0125 alpha_curve 0:0,4:0.58:ease_out,56:0.58,62:0:ease_in size_curve 0:0.48,4:1:ease_out,56:1,62:0.12:ease_in
  life 62 rate 7 max 7
  window 26 until 27 burst
pdraw particle emitter prism_fracture:upper_wing_face at ~ ~2.4 ~ sample count 52 strand 4
  let rowid "floor(i/4)"
  let slotu "0.029+0.942*mod(i,4)/3"
  let rraw "(rowid==0?(-0.69327):(rowid==1?(-0.66542):(rowid==2?(-0.62699):(rowid==3?(-0.59914):(rowid==4?(-0.56071):(rowid==5?(-0.53286):(rowid==6?(-0.49443):(rowid==7?(-0.46658):(rowid==8?(-0.42814):(rowid==9?(-0.4003):(rowid==10?(-0.36186):(rowid==11?(-0.33402):(-0.29558)))))))))))))+(rowid==0?(0.0443):(rowid==1?(0.11804):(rowid==2?(0.21981):(rowid==3?(0.29355):(rowid==4?(0.39531):(rowid==5?(0.46905):(rowid==6?(0.46951):(rowid==7?(0.40854):(rowid==8?(0.32438):(rowid==9?(0.2634):(rowid==10?(0.17925):(rowid==11?(0.11827):(0.03412)))))))))))))*slotu"
  let vraw "rowid==0?(0.30696):(rowid==1?(0.36849):(rowid==2?(0.4534):(rowid==3?(0.51492):(rowid==4?(0.59983):(rowid==5?(0.66136):(rowid==6?(0.74627):(rowid==7?(0.80779):(rowid==8?(0.8927):(rowid==9?(0.95423):(rowid==10?(1.03914):(rowid==11?(1.10066):(1.18557))))))))))))"
  let fptt "t/50"
  let fpp "(1-pow(1-clamp((fptt-17)/11,0,1),3.4))*(1-smoothstep(88,102,fptt))"
  let fph "smoothstep(22,30,fptt)*fpp"
  let fpf "fptt*0.047+40.128"
  let fpya "(0.15708)*fpp+0.046*sin(fpf)*fph"
  let fppi "(-0.13963)*fpp+0.028*cos(0.76*fpf)*fph"
  let fpro "(-0.12217)*fpp+0.028*sin(1.13*fpf)*fph"
  let fpir "(rraw)-(-0.33)"
  let fpiv "(vraw)-(0.73)"
  let fpar "fpir*cos(fpya)"
  let fpaz "-fpir*sin(fpya)"
  let fpav "fpiv*cos(fppi)-fpaz*sin(fppi)"
  let fpr "(-0.33)+fpar*cos(fpro)-fpav*sin(fpro)+(-0.168)*fpp+0.023*cos(fpf)*fph"
  let fpv "(0.73)+fpar*sin(fpro)+fpav*cos(fpro)+(0.112)*fpp+0.035*sin(0.92*fpf)*fph"
  let fpz "fpiv*sin(fppi)+fpaz*cos(fppi)+(0.131)*fpp+0.036*cos(0.82*fpf)*fph"
  let facevis "(0.28*smoothstep(9,15,fptt)+0.72*smoothstep(16.2,22,fptt))*(1-smoothstep(102,106,fptt))*(0.69+0.30*sin(PI*slotu))*(1-0.49*pow(clamp(abs(rraw)/0.72,0,1),1.18))"
  let facewidth "(0.70+0.49*sin(PI*slotu))*(0.94+0.13*rand(627+rowid*59))"
  spawn "vec3(0.92718*fpr+0.37461*fpv,0.92718*fpv-0.37461*fpr,fpz+(-0.005))"
  move set position "vec3(0.92718*fpr+0.37461*fpv,0.92718*fpv-0.37461*fpr,fpz+(-0.005))"
  spawn set scale facewidth
  move set scale facewidth
  move set a facevis
  look style soft_dot glow color #19365D size 0.13373 alpha_curve 0:0,4:0.23:ease_out,93:0.23,97:0:ease_in size_curve 0:0.61,5:1:ease_out,93:1,97:0.58:ease_in
  life 98 rate 52 max 52
  window 9 until 10 burst
pdraw particle emitter prism_fracture:spire_chip_face at ~ ~2.4 ~ sample count 60 strand 4
  let rowid "floor(i/4)"
  let slotu "0.029+0.942*mod(i,4)/3"
  let rraw "(rowid==0?(-0.03015):(rowid==1?(-0.07114):(rowid==2?(-0.11213):(rowid==3?(-0.16782):(rowid==4?(-0.20881):(rowid==5?(-0.24979):(rowid==6?(-0.26256):(rowid==7?(-0.23452):(rowid==8?(-0.20647):(rowid==9?(-0.16837):(rowid==10?(-0.14032):(rowid==11?(-0.11228):(rowid==12?(-0.07417):(rowid==13?(-0.04613):(-0.01808)))))))))))))))+(rowid==0?(0.03015):(rowid==1?(0.07114):(rowid==2?(0.11213):(rowid==3?(0.16782):(rowid==4?(0.20881):(rowid==5?(0.24979):(rowid==6?(0.26256):(rowid==7?(0.23452):(rowid==8?(0.20647):(rowid==9?(0.16837):(rowid==10?(0.14032):(rowid==11?(0.11228):(rowid==12?(0.07417):(rowid==13?(0.04613):(0.01808)))))))))))))))*slotu"
  let vraw "rowid==0?(0.75599):(rowid==1?(0.83211):(rowid==2?(0.90823):(rowid==3?(1.01166):(rowid==4?(1.08778):(rowid==5?(1.1639):(rowid==6?(1.26733):(rowid==7?(1.34345):(rowid==8?(1.41958):(rowid==9?(1.523):(rowid==10?(1.59913):(rowid==11?(1.67525):(rowid==12?(1.77868):(rowid==13?(1.8548):(1.93092))))))))))))))"
  let fptt "t/50"
  let fpp "(1-pow(1-clamp((fptt-17)/11,0,1),3.4))*(1-smoothstep(88,102,fptt))"
  let fph "smoothstep(22,30,fptt)*fpp"
  let fpf "fptt*0.075+21.056"
  let fpya "(0.17453)*fpp+0.046*sin(fpf)*fph"
  let fppi "(-0.13963)*fpp+0.028*cos(0.76*fpf)*fph"
  let fpro "(-0.10472)*fpp+0.028*sin(1.13*fpf)*fph"
  let fpir "(rraw)-(-0.09333)"
  let fpiv "(vraw)-(1.3)"
  let fpar "fpir*cos(fpya)"
  let fpaz "-fpir*sin(fpya)"
  let fpav "fpiv*cos(fppi)-fpaz*sin(fppi)"
  let fpr "(-0.09333)+fpar*cos(fpro)-fpav*sin(fpro)+(-0.099)*fpp+0.023*cos(fpf)*fph"
  let fpv "(1.3)+fpar*sin(fpro)+fpav*cos(fpro)+(0.026)*fpp+0.035*sin(0.92*fpf)*fph"
  let fpz "fpiv*sin(fppi)+fpaz*cos(fppi)+(-0.247)*fpp+0.036*cos(0.82*fpf)*fph"
  let facevis "(0.28*smoothstep(9,15,fptt)+0.72*smoothstep(16.2,22,fptt))*(1-smoothstep(102,106,fptt))*(0.69+0.30*sin(PI*slotu))*(1-0.49*pow(clamp(abs(rraw)/0.72,0,1),1.18))"
  let facewidth "(0.70+0.49*sin(PI*slotu))*(0.94+0.13*rand(329+rowid*59))"
  spawn "vec3(0.92718*fpr+0.37461*fpv,0.92718*fpv-0.37461*fpr,fpz+(-0.005))"
  move set position "vec3(0.92718*fpr+0.37461*fpv,0.92718*fpv-0.37461*fpr,fpz+(-0.005))"
  spawn set scale facewidth
  move set scale facewidth
  move set a facevis
  look style soft_dot glow color #1C3656 size 0.15616 alpha_curve 0:0,4:0.16:ease_out,93:0.16,97:0:ease_in size_curve 0:0.61,5:1:ease_out,93:1,97:0.58:ease_in
  life 98 rate 60 max 60
  window 9 until 10 burst
pdraw particle emitter prism_fracture:inlet_face at ~ ~2.4 ~ sample count 60 strand 4
  let rowid "floor(i/4)"
  let slotu "0.029+0.942*mod(i,4)/3"
  let rraw "(rowid==0?(0):(rowid==1?(0):(rowid==2?(0):(rowid==3?(0):(rowid==4?(0):(rowid==5?(0):(rowid==6?(0):(rowid==7?(0):(rowid==8?(0):(rowid==9?(0):(rowid==10?(0):(rowid==11?(0):(rowid==12?(0):(rowid==13?(0):(0)))))))))))))))+(rowid==0?(0.02304):(rowid==1?(0.05569):(rowid==2?(0.08834):(rowid==3?(0.13286):(rowid==4?(0.16551):(rowid==5?(0.19816):(rowid==6?(0.24267):(rowid==7?(0.27532):(rowid==8?(0.23962):(rowid==9?(0.20652):(rowid==10?(0.17343):(rowid==11?(0.1283):(rowid==12?(0.0952):(rowid==13?(0.06211):(0.01698)))))))))))))))*slotu"
  let vraw "rowid==0?(-1.9291):(rowid==1?(-1.84281):(rowid==2?(-1.75652):(rowid==3?(-1.63888):(rowid==4?(-1.55259):(rowid==5?(-1.4663):(rowid==6?(-1.34865):(rowid==7?(-1.26237):(rowid==8?(-1.14472):(rowid==9?(-1.05843):(rowid==10?(-0.97215):(rowid==11?(-0.8545):(rowid==12?(-0.76821):(rowid==13?(-0.68192):(-0.56428))))))))))))))"
  let fptt "t/50"
  let fpp "(1-pow(1-clamp((fptt-17)/11,0,1),3.4))*(1-smoothstep(88,102,fptt))"
  let fph "smoothstep(22,30,fptt)*fpp"
  let fpf "fptt*0.0526+45.888"
  let fpya "(0.20944)*fpp+0.046*sin(fpf)*fph"
  let fppi "(-0.08727)*fpp+0.028*cos(0.76*fpf)*fph"
  let fpro "(0.08727)*fpp+0.028*sin(1.13*fpf)*fph"
  let fpir "(rraw)-(0.09333)"
  let fpiv "(vraw)-(-1.25333)"
  let fpar "fpir*cos(fpya)"
  let fpaz "-fpir*sin(fpya)"
  let fpav "fpiv*cos(fppi)-fpaz*sin(fppi)"
  let fpr "(0.09333)+fpar*cos(fpro)-fpav*sin(fpro)+(0.083)*fpp+0.023*cos(fpf)*fph"
  let fpv "(-1.25333)+fpar*sin(fpro)+fpav*cos(fpro)+(-0.07)*fpp+0.035*sin(0.92*fpf)*fph"
  let fpz "fpiv*sin(fppi)+fpaz*cos(fppi)+(-0.211)*fpp+0.036*cos(0.82*fpf)*fph"
  let facevis "(0.28*smoothstep(9,15,fptt)+0.72*smoothstep(16.2,22,fptt))*(1-smoothstep(102,106,fptt))*(0.69+0.30*sin(PI*slotu))*(1-0.49*pow(clamp(abs(rraw)/0.72,0,1),1.18))"
  let facewidth "(0.70+0.49*sin(PI*slotu))*(0.94+0.13*rand(717+rowid*59))"
  spawn "vec3(0.92718*fpr+0.37461*fpv,0.92718*fpv-0.37461*fpr,fpz+(-0.005))"
  move set position "vec3(0.92718*fpr+0.37461*fpv,0.92718*fpv-0.37461*fpr,fpz+(-0.005))"
  spawn set scale facewidth
  move set scale facewidth
  move set a facevis
  look style soft_dot glow color #19365D size 0.17934 alpha_curve 0:0,4:0.23:ease_out,93:0.23,97:0:ease_in size_curve 0:0.61,5:1:ease_out,93:1,97:0.58:ease_in
  life 98 rate 60 max 60
  window 9 until 10 burst
pdraw particle emitter prism_fracture:flank_face at ~ ~2.4 ~ sample count 60 strand 4
  let rowid "floor(i/4)"
  let slotu "0.029+0.942*mod(i,4)/3"
  let rraw "(rowid==0?(0.26308):(rowid==1?(0.22888):(rowid==2?(0.19467):(rowid==3?(0.17077):(rowid==4?(0.13657):(rowid==5?(0.10236):(rowid==6?(0.06815):(rowid==7?(0.03395):(rowid==8?(0.01005):(rowid==9?(0.07962):(rowid==10?(0.19236):(rowid==11?(0.30509):(rowid==12?(0.41783):(rowid==13?(0.49659):(0.60933)))))))))))))))+(rowid==0?(0.03057):(rowid==1?(0.09238):(rowid==2?(0.15419):(rowid==3?(0.19737):(rowid==4?(0.25918):(rowid==5?(0.32099):(rowid==6?(0.3828):(rowid==7?(0.44461):(rowid==8?(0.48779):(rowid==9?(0.44583):(rowid==10?(0.36069):(rowid==11?(0.27556):(rowid==12?(0.19042):(rowid==13?(0.13095):(0.04581)))))))))))))))*slotu"
  let vraw "rowid==0?(-1.20589):(rowid==1?(-1.11671):(rowid==2?(-1.02753):(rowid==3?(-0.96523):(rowid==4?(-0.87605):(rowid==5?(-0.78687):(rowid==6?(-0.69768):(rowid==7?(-0.6085):(rowid==8?(-0.5462):(rowid==9?(-0.45702):(rowid==10?(-0.36784):(rowid==11?(-0.27866):(rowid==12?(-0.18947):(rowid==13?(-0.12717):(-0.03799))))))))))))))"
  let fptt "t/50"
  let fpp "(1-pow(1-clamp((fptt-17)/11,0,1),3.4))*(1-smoothstep(88,102,fptt))"
  let fph "smoothstep(22,30,fptt)*fpp"
  let fpf "fptt*0.0582+41.088"
  let fpya "(0.15708)*fpp+0.046*sin(fpf)*fph"
  let fppi "(-0.13963)*fpp+0.028*cos(0.76*fpf)*fph"
  let fpro "(0.06981)*fpp+0.028*sin(1.13*fpf)*fph"
  let fpir "(rraw)-(0.31667)"
  let fpiv "(vraw)-(-0.58667)"
  let fpar "fpir*cos(fpya)"
  let fpaz "-fpir*sin(fpya)"
  let fpav "fpiv*cos(fppi)-fpaz*sin(fppi)"
  let fpr "(0.31667)+fpar*cos(fpro)-fpav*sin(fpro)+(0.141)*fpp+0.023*cos(fpf)*fph"
  let fpv "(-0.58667)+fpar*sin(fpro)+fpav*cos(fpro)+(-0.077)*fpp+0.035*sin(0.92*fpf)*fph"
  let fpz "fpiv*sin(fppi)+fpaz*cos(fppi)+(0.169)*fpp+0.036*cos(0.82*fpf)*fph"
  let facevis "(0.28*smoothstep(9,15,fptt)+0.72*smoothstep(16.2,22,fptt))*(1-smoothstep(102,106,fptt))*(0.69+0.30*sin(PI*slotu))*(1-0.49*pow(clamp(abs(rraw)/0.72,0,1),1.18))"
  let facewidth "(0.70+0.49*sin(PI*slotu))*(0.94+0.13*rand(642+rowid*59))"
  spawn "vec3(0.92718*fpr+0.37461*fpv,0.92718*fpv-0.37461*fpr,fpz+(-0.005))"
  move set position "vec3(0.92718*fpr+0.37461*fpv,0.92718*fpv-0.37461*fpr,fpz+(-0.005))"
  spawn set scale facewidth
  move set scale facewidth
  move set a facevis
  look style soft_dot glow color #19365D size 0.15372 alpha_curve 0:0,4:0.23:ease_out,93:0.23,97:0:ease_in size_curve 0:0.61,5:1:ease_out,93:1,97:0.58:ease_in
  life 98 rate 60 max 60
  window 9 until 10 burst
pdraw particle emitter prism_fracture:window_face at ~ ~2.4 ~ sample count 60 strand 4
  let rowid "floor(i/4)"
  let slotu "0.029+0.942*mod(i,4)/3"
  let rraw "(rowid==0?(0):(rowid==1?(0):(rowid==2?(0):(rowid==3?(0):(rowid==4?(0):(rowid==5?(0):(rowid==6?(0):(rowid==7?(0):(rowid==8?(0):(rowid==9?(0):(rowid==10?(0):(rowid==11?(0):(rowid==12?(0):(rowid==13?(0):(0)))))))))))))))+(rowid==0?(0.05196):(rowid==1?(0.20992):(rowid==2?(0.36788):(rowid==3?(0.48054):(rowid==4?(0.6385):(rowid==5?(0.61172):(rowid==6?(0.5598):(rowid==7?(0.487):(rowid==8?(0.4142):(rowid==9?(0.36228):(rowid==10?(0.28948):(rowid==11?(0.23757):(rowid==12?(0.16477):(rowid==13?(0.09197):(0.04005)))))))))))))))*slotu"
  let vraw "rowid==0?(-0.4789):(rowid==1?(-0.35394):(rowid==2?(-0.22899):(rowid==3?(-0.13987):(rowid==4?(-0.01492):(rowid==5?(0.11003):(rowid==6?(0.19915):(rowid==7?(0.3241):(rowid==8?(0.44906):(rowid==9?(0.53817):(rowid==10?(0.66312):(rowid==11?(0.75224):(rowid==12?(0.87719):(rowid==13?(1.00215):(1.09126))))))))))))))"
  let fptt "t/50"
  let fpp "(1-pow(1-clamp((fptt-17)/11,0,1),3.4))*(1-smoothstep(88,102,fptt))"
  let fph "smoothstep(22,30,fptt)*fpp"
  let fpf "fptt*0.0526+33.216"
  let fpya "(0.22689)*fpp+0.046*sin(fpf)*fph"
  let fppi "(0.12217)*fpp+0.028*cos(0.76*fpf)*fph"
  let fpro "(-0.08727)*fpp+0.028*sin(1.13*fpf)*fph"
  let fpir "(rraw)-(0.22333)"
  let fpiv "(vraw)-(0.21667)"
  let fpar "fpir*cos(fpya)"
  let fpaz "-fpir*sin(fpya)"
  let fpav "fpiv*cos(fppi)-fpaz*sin(fppi)"
  let fpr "(0.22333)+fpar*cos(fpro)-fpav*sin(fpro)+(0.168)*fpp+0.023*cos(fpf)*fph"
  let fpv "(0.21667)+fpar*sin(fpro)+fpav*cos(fpro)+(0.034)*fpp+0.035*sin(0.92*fpf)*fph"
  let fpz "fpiv*sin(fppi)+fpaz*cos(fppi)+(0.236)*fpp+0.036*cos(0.82*fpf)*fph"
  let facevis "(0.28*smoothstep(9,15,fptt)+0.72*smoothstep(16.2,22,fptt))*(1-smoothstep(102,106,fptt))*(0.69+0.30*sin(PI*slotu))*(1-0.49*pow(clamp(abs(rraw)/0.72,0,1),1.18))"
  let facewidth "(0.70+0.49*sin(PI*slotu))*(0.94+0.13*rand(519+rowid*59))"
  spawn "vec3(0.92718*fpr+0.37461*fpv,0.92718*fpv-0.37461*fpr,fpz+(-0.005))"
  move set position "vec3(0.92718*fpr+0.37461*fpv,0.92718*fpv-0.37461*fpr,fpz+(-0.005))"
  spawn set scale facewidth
  move set scale facewidth
  move set a facevis
  look style soft_dot glow color #335D91 size 0.20496 alpha_curve 0:0,4:0.31:ease_out,93:0.31,97:0:ease_in size_curve 0:0.61,5:1:ease_out,93:1,97:0.58:ease_in
  life 98 rate 60 max 60
  window 9 until 10 burst
pdraw particle emitter prism_fracture:window_face_sweep at ~ ~2.4 ~ sample count 7 strand 7
  let sweept "t/50"
  let passv "mod(sweept-26+7.92,18)/18"
  let slide "0.14+0.73*passv"
  let along "0.13+0.77*u"
  let rraw "(0.22333)*0.085+0.915*(((0)+(0.67)*slide)*(1-along)+((0)+(0)*slide)*along)"
  let vraw "(0.21667)*0.085+0.915*(((-0.52)+(0.53)*slide)*(1-along)+((-0.52)+(1.68)*slide)*along)"
  let sptt "t/50"
  let spp "(1-pow(1-clamp((sptt-17)/11,0,1),3.4))*(1-smoothstep(88,102,sptt))"
  let sph "smoothstep(22,30,sptt)*spp"
  let spf "sptt*0.0526+33.216"
  let spya "(0.22689)*spp+0.046*sin(spf)*sph"
  let sppi "(0.12217)*spp+0.028*cos(0.76*spf)*sph"
  let spro "(-0.08727)*spp+0.028*sin(1.13*spf)*sph"
  let spir "(rraw)-(0.22333)"
  let spiv "(vraw)-(0.21667)"
  let spar "spir*cos(spya)"
  let spaz "-spir*sin(spya)"
  let spav "spiv*cos(sppi)-spaz*sin(sppi)"
  let spr "(0.22333)+spar*cos(spro)-spav*sin(spro)+(0.168)*spp+0.023*cos(spf)*sph"
  let spv "(0.21667)+spar*sin(spro)+spav*cos(spro)+(0.034)*spp+0.035*sin(0.92*spf)*sph"
  let spz "spiv*sin(sppi)+spaz*cos(sppi)+(0.236)*spp+0.036*cos(0.82*spf)*sph"
  let sweepvis "pow(max(0,sin(PI*clamp((passv-0.13)/0.54,0,1))),1.48)*(0.21+0.76*sin(PI*u))"
  let sweepwidth "0.18+0.81*pow(sin(PI*u),0.68)"
  spawn "vec3(0.92718*spr+0.37461*spv,0.92718*spv-0.37461*spr,spz+(0.025))"
  move set position "vec3(0.92718*spr+0.37461*spv,0.92718*spv-0.37461*spr,spz+(0.025))"
  spawn set scale sweepwidth
  move set scale sweepwidth
  move set a sweepvis
  look style soft_dot glow additive color #B8F2FF size 0.0125 alpha_curve 0:0,4:0.58:ease_out,56:0.58,62:0:ease_in size_curve 0:0.48,4:1:ease_out,56:1,62:0.12:ease_in
  life 62 rate 7 max 7
  window 26 until 27 burst
pdraw particle emitter prism_fracture:east_face at ~ ~2.4 ~ sample count 60 strand 4
  let rowid "floor(i/4)"
  let slotu "0.029+0.942*mod(i,4)/3"
  let rraw "(rowid==0?(0.64396):(rowid==1?(0.60997):(rowid==2?(0.56169):(rowid==3?(0.51341):(rowid==4?(0.46513):(rowid==5?(0.43114):(rowid==6?(0.38285):(rowid==7?(0.33457):(rowid==8?(0.28629):(rowid==9?(0.2523):(rowid==10?(0.20401):(rowid==11?(0.15573):(rowid==12?(0.10745):(rowid==13?(0.07346):(0.02517)))))))))))))))+(rowid==0?(0.01884):(rowid==1?(0.04345):(rowid==2?(0.07839):(rowid==3?(0.11334):(rowid==4?(0.14829):(rowid==5?(0.17289):(rowid==6?(0.20784):(rowid==7?(0.24278):(rowid==8?(0.27773):(rowid==9?(0.30233):(rowid==10?(0.33728):(rowid==11?(0.35023):(rowid==12?(0.24164):(rowid==13?(0.1652):(0.05662)))))))))))))))*slotu"
  let vraw "rowid==0?(0.05469):(rowid==1?(0.11303):(rowid==2?(0.1959):(rowid==3?(0.27878):(rowid==4?(0.36165):(rowid==5?(0.41999):(rowid==6?(0.50287):(rowid==7?(0.58574):(rowid==8?(0.66861):(rowid==9?(0.72695):(rowid==10?(0.80983):(rowid==11?(0.8927):(rowid==12?(0.97558):(rowid==13?(1.03392):(1.11679))))))))))))))"
  let fptt "t/50"
  let fpp "(1-pow(1-clamp((fptt-17)/11,0,1),3.4))*(1-smoothstep(88,102,fptt))"
  let fph "smoothstep(22,30,fptt)*fpp"
  let fpf "fptt*0.0638+54.592"
  let fpya "(0.15708)*fpp+0.046*sin(fpf)*fph"
  let fppi "(0.12217)*fpp+0.028*cos(0.76*fpf)*fph"
  let fpro "(-0.12217)*fpp+0.028*sin(1.13*fpf)*fph"
  let fpir "(rraw)-(0.4)"
  let fpiv "(vraw)-(0.68333)"
  let fpar "fpir*cos(fpya)"
  let fpaz "-fpir*sin(fpya)"
  let fpav "fpiv*cos(fppi)-fpaz*sin(fppi)"
  let fpr "(0.4)+fpar*cos(fpro)-fpav*sin(fpro)+(0.149)*fpp+0.023*cos(fpf)*fph"
  let fpv "(0.68333)+fpar*sin(fpro)+fpav*cos(fpro)+(0.097)*fpp+0.035*sin(0.92*fpf)*fph"
  let fpz "fpiv*sin(fppi)+fpaz*cos(fppi)+(-0.146)*fpp+0.036*cos(0.82*fpf)*fph"
  let facevis "(0.28*smoothstep(9,15,fptt)+0.72*smoothstep(16.2,22,fptt))*(1-smoothstep(102,106,fptt))*(0.69+0.30*sin(PI*slotu))*(1-0.49*pow(clamp(abs(rraw)/0.72,0,1),1.18))"
  let facewidth "(0.70+0.49*sin(PI*slotu))*(0.94+0.13*rand(853+rowid*59))"
  spawn "vec3(0.92718*fpr+0.37461*fpv,0.92718*fpv-0.37461*fpr,fpz+(-0.005))"
  move set position "vec3(0.92718*fpr+0.37461*fpv,0.92718*fpv-0.37461*fpr,fpz+(-0.005))"
  spawn set scale facewidth
  move set scale facewidth
  move set a facevis
  look style soft_dot glow color #254B74 size 0.1403 alpha_curve 0:0,4:0.23:ease_out,93:0.23,97:0:ease_in size_curve 0:0.61,5:1:ease_out,93:1,97:0.58:ease_in
  life 98 rate 60 max 60
  window 9 until 10 burst
pdraw particle emitter prism_fracture:eave_face at ~ ~2.4 ~ sample count 60 strand 4
  let rowid "floor(i/4)"
  let slotu "0.029+0.942*mod(i,4)/3"
  let rraw "(rowid==0?(0.45712):(rowid==1?(0.30974):(rowid==2?(0.16237):(rowid==3?(0.05942):(rowid==4?(0):(rowid==5?(0):(rowid==6?(0):(rowid==7?(0):(rowid==8?(0):(rowid==9?(0):(rowid==10?(0):(rowid==11?(0):(rowid==12?(0):(rowid==13?(0):(0)))))))))))))))+(rowid==0?(0.05433):(rowid==1?(0.16419):(rowid==2?(0.27405):(rowid==3?(0.3508):(rowid==4?(0.3727):(rowid==5?(0.33519):(rowid==6?(0.29768):(rowid==7?(0.26016):(rowid==8?(0.23396):(rowid==9?(0.19644):(rowid==10?(0.15893):(rowid==11?(0.12142):(rowid==12?(0.08391):(rowid==13?(0.0577):(0.02019)))))))))))))))*slotu"
  let vraw "rowid==0?(0.9185):(rowid==1?(0.99636):(rowid==2?(1.07422):(rowid==3?(1.12861):(rowid==4?(1.20647):(rowid==5?(1.28432):(rowid==6?(1.36218):(rowid==7?(1.44004):(rowid==8?(1.49443):(rowid==9?(1.57228):(rowid==10?(1.65014):(rowid==11?(1.728):(rowid==12?(1.80586):(rowid==13?(1.86025):(1.9381))))))))))))))"
  let fptt "t/50"
  let fpp "(1-pow(1-clamp((fptt-17)/11,0,1),3.4))*(1-smoothstep(88,102,fptt))"
  let fph "smoothstep(22,30,fptt)*fpp"
  let fpf "fptt*0.0694+25.152"
  let fpya "(-0.19199)*fpp+0.046*sin(fpf)*fph"
  let fppi "(-0.12217)*fpp+0.028*cos(0.76*fpf)*fph"
  let fpro "(0.10472)*fpp+0.028*sin(1.13*fpf)*fph"
  let fpir "(rraw)-(0.17667)"
  let fpiv "(vraw)-(1.34)"
  let fpar "fpir*cos(fpya)"
  let fpaz "-fpir*sin(fpya)"
  let fpav "fpiv*cos(fppi)-fpaz*sin(fppi)"
  let fpr "(0.17667)+fpar*cos(fpro)-fpav*sin(fpro)+(0.083)*fpp+0.023*cos(fpf)*fph"
  let fpv "(1.34)+fpar*sin(fpro)+fpav*cos(fpro)+(0.035)*fpp+0.035*sin(0.92*fpf)*fph"
  let fpz "fpiv*sin(fppi)+fpaz*cos(fppi)+(-0.236)*fpp+0.036*cos(0.82*fpf)*fph"
  let facevis "(0.28*smoothstep(9,15,fptt)+0.72*smoothstep(16.2,22,fptt))*(1-smoothstep(102,106,fptt))*(0.69+0.30*sin(PI*slotu))*(1-0.49*pow(clamp(abs(rraw)/0.72,0,1),1.18))"
  let facewidth "(0.70+0.49*sin(PI*slotu))*(0.94+0.13*rand(393+rowid*59))"
  spawn "vec3(0.92718*fpr+0.37461*fpv,0.92718*fpv-0.37461*fpr,fpz+(-0.005))"
  move set position "vec3(0.92718*fpr+0.37461*fpv,0.92718*fpv-0.37461*fpr,fpz+(-0.005))"
  spawn set scale facewidth
  move set scale facewidth
  move set a facevis
  look style soft_dot glow color #19365D size 0.1342 alpha_curve 0:0,4:0.23:ease_out,93:0.23,97:0:ease_in size_curve 0:0.61,5:1:ease_out,93:1,97:0.58:ease_in
  life 98 rate 60 max 60
  window 9 until 10 burst`,
  },
  {
    id: 'rift', poster: 39,
    source: `# Dark volume, cold reflections and bright spine.
pdraw particle emitter prism_fracture:abyss_body at ~ ~2.4 ~ sample count 45 strand 45
  let q "clamp(u+sin(PI*u)*(rand(2609+i*43)-0.5)*0.020,0,1)"
  let skin "max(0,sin(PI*q))"
  let rr "skin*(0.025*sin(q*15.8+0.7)+0.022*sin(q*34.6-0.6))"
  let vv "1.91-3.82*q"
  let zz "-0.375+0.018*sin(q*20)"
  let width "max(0.008,pow(skin,0.83))*(0.95+0.055*sin(q*18.8)+0.034*sin(age*0.09+q*4.5))"
  spawn "vec3(0.92718*rr+0.37461*vv,0.92718*vv-0.37461*rr,zz)"
  move set position "vec3(0.92718*rr+0.37461*vv,0.92718*vv-0.37461*rr,zz)"
  spawn set scale width
  move set scale width
  look style soft_dot glow color #04091A size_world 0.690 0.690 alpha_curve 0:0,3:0.02,8:0.72:ease_out,66:0.72,72:0.46:ease_in,75:0.10:ease_in,77:0 size_curve 0:0.08,3:0.18,8:1:ease_out,68:1,77:0.18:ease_in rate 45 max 45
  life 77
  window 17 until 18 burst
pdraw particle emitter prism_fracture:abyss_rim at ~ ~2.4 ~ sample count 42 strand 21
  let q "clamp((i-21*floor(i/21))/20,0,1)"
  let side "1-2*floor(i/21)"
  let skin "max(0,sin(PI*q))"
  let rr "side*pow(skin,0.83)*(0.252+0.018*sin(q*24+side))+skin*0.023*sin(q*15.8+0.7)"
  let vv "1.84-3.68*q"
  let zz "-0.395+0.012*sin(q*17)"
  let width "max(0.01,pow(skin,0.74))*(0.90+0.08*sin(age*0.095+q*9+side))"
  let edgevis "skin*(0.13+0.78*pow(0.5+0.5*sin(q*27+side+age*0.12),2))"
  spawn "vec3(0.92718*rr+0.37461*vv,0.92718*vv-0.37461*rr,zz)"
  move set position "vec3(0.92718*rr+0.37461*vv,0.92718*vv-0.37461*rr,zz)"
  spawn set scale width
  move set scale width
  move set a edgevis
  look style soft_dot glow additive color #4CA4CF size_world 0.031 0.031 alpha_curve 0:0,4:0,10:0.24:ease_out,66:0.22,74:0.07:ease_in,77:0 size_curve 0:0.28,10:1:ease_out,70:1,77:0.13:ease_in rate 42 max 42
  life 77
  window 17 until 18 burst
pdraw particle emitter prism_fracture:abyss_flow at ~ ~2.4 ~ sample count 41 strand 41
  let q "clamp(u+sin(PI*u)*(rand(3923+i*73)-0.5)*0.026,0,1)"
  let skin "max(0,sin(PI*q))"
  let rr "skin*(0.016*sin(q*19-age*0.093)+0.013*sin(q*37+age*0.072))"
  let vv "1.72-3.44*q"
  let zz "-0.285+0.010*sin(q*16)"
  let pulse "pow(0.5+0.5*cos(q*12.5-age*0.118),3)"
  let width "max(0.018,pow(skin,0.72))*(0.75+0.20*pulse)"
  let visibility "skin*(0.32+0.62*pulse)*(0.80+0.16*sin(age*0.135+q*3.8))"
  spawn "vec3(0.92718*rr+0.37461*vv,0.92718*vv-0.37461*rr,zz)"
  move set position "vec3(0.92718*rr+0.37461*vv,0.92718*vv-0.37461*rr,zz)"
  spawn set scale width
  move set scale width
  move set a visibility
  move set r "0.360784+0.517647*pulse"
  move set g "0.882353+0.117647*pulse"
  move set b "0.901961+0.098039*pulse"
  look style soft_dot glow additive color #5CE1E6 size_world 0.027 0.027 alpha_curve 0:0,3:0.02,8:0.79:ease_out,64:0.76,72:0.55,75:0.19,77:0:ease_in size_curve 0:0.26,8:1:ease_out,72:1,77:0.18:ease_in rate 41 max 41
  life 77
  window 17 until 18 burst
pdraw particle emitter prism_fracture:abyss_stardust at ~ ~2.4 ~ sample count 18
  let seedv "4987+i*199"
  let phasev "2*PI*rand(seedv+17)"
  let drift "0.012+0.016*rand(seedv+47)"
  let vv "-1.49+2.98*(i+0.12+0.76*rand(seedv+7))/18+0.055*sin(age*drift+phasev)"
  let inside "pow(max(0,1-pow(vv/1.78,2)),0.61)"
  let rr "inside*((2*rand(seedv+39)-1)*0.182+0.021*sin(age*drift+phasev*1.5))"
  let zz "-0.255+0.042*rand(seedv+57)+0.009*cos(age*drift+phasev)"
  let visibility "0.22+0.72*pow(0.5+0.5*sin(age*(0.12+0.17*rand(seedv+81))+phasev),3)"
  let radiusv "0.57+0.70*rand(seedv+19)"
  spawn "vec3(0.92718*rr+0.37461*vv,0.92718*vv-0.37461*rr,zz)"
  move set position "vec3(0.92718*rr+0.37461*vv,0.92718*vv-0.37461*rr,zz)"
  spawn set scale radiusv
  move set a visibility
  look style soft_dot glow additive color #B9F9FF size_world 0.033 0.033 alpha_curve 0:0,5:0,12:0.58:ease_out,65:0.52,72:0.12:ease_in,75:0 size_curve 0:0.40,10:1:ease_out,68:1,76:0.23:ease_in rate 18 max 18
  life 77
  window 17 until 18 burst
pdraw particle emitter prism_fracture:spine_halo at ~ ~2.4 ~ sample count 49 strand 49
  let q "clamp(u+0.018*(rand(i*119+779)-0.5)*sin(PI*u),0,1)"
  let belly "max(0,sin(PI*q))"
  let vv "1.995*(1-2*q)"
  let rr "sin(PI*q)*(0.011*sin(q*31.4+0.8)+0.008*noise(q*4,3,age/13))"
  let zz "0.045+0.008*sin(q*19-age*0.041)"
  let width "max(0.012,pow(belly,0.71))*(0.82+0.25*rand(i*91+233))*(0.92+0.08*sin(age*0.105+q*8))"
  let flicker "(0.80+0.14*sin(q*9-age*0.105)+0.05*sin(q*23+age*0.13))*pow(belly,0.21)"
  spawn "vec3(0.92718*rr+0.37461*vv,0.92718*vv-0.37461*rr,zz)"
  move set position "vec3(0.92718*rr+0.37461*vv,0.92718*vv-0.37461*rr,zz)"
  spawn set scale width
  move set scale width
  move set a flicker
  look style soft_dot glow additive color #82E2FF size 0.105 alpha_curve 0:0,4:0.12:ease_out,9:0.265:ease_out,69:0.245,77:0.18,85:0:ease_in size_curve 0:0.50,8:1:ease_out,77:0.94,85:0.19:ease_in
  life 85 rate 49
  window 17 until 18 burst
pdraw particle emitter prism_fracture:spine_white at ~ ~2.4 ~ sample count 49 strand 49
  let q "clamp(u+0.018*(rand(i*119+779)-0.5)*sin(PI*u),0,1)"
  let belly "max(0,sin(PI*q))"
  let vv "1.995*(1-2*q)"
  let rr "sin(PI*q)*(0.011*sin(q*31.4+0.8)+0.008*noise(q*4,3,age/13))"
  let zz "0.045+0.008*sin(q*19-age*0.041)"
  let width "max(0.012,pow(belly,0.71))*(0.82+0.25*rand(i*91+233))*(0.92+0.08*sin(age*0.105+q*8))"
  let flicker "(0.80+0.14*sin(q*9-age*0.105)+0.05*sin(q*23+age*0.13))*pow(belly,0.21)"
  spawn "vec3(0.92718*rr+0.37461*vv,0.92718*vv-0.37461*rr,zz)"
  move set position "vec3(0.92718*rr+0.37461*vv,0.92718*vv-0.37461*rr,zz)"
  spawn set scale width
  move set scale width
  move set a flicker
  look style soft_dot glow additive color #FFFFFF size 0.055 alpha_curve 0:0,4:0.22:ease_out,9:0.97:ease_out,69:0.93,79:0.81,85:0:ease_in size_curve 0:0.62,8:1:ease_out,78:0.97,85:0.64:ease_in
  life 85 rate 49
  window 17 until 18 burst`,
  },
  {
    id: 'sparks', poster: 3,
    source: `# The slash sheds tiny sparks along its path.
pdraw particle emitter prism_fracture:slash_sparks_1 at ~ ~2.4 ~ sample count 3
  let grain "1171+i*107"
  let h "1.29+(rand(grain+7)-0.5)*0.45"
  let push "0.74+0.53*rand(grain+11)"
  spawn vec3(0.37461*h+0.29*(rand(grain+13)-0.5),0.92718*h,0.044+0.19*rand(grain+29))
  spawn set velocity vec3(-0.37461*push*0.32+0.27*(rand(grain+33)-0.5),-0.92718*push*0.40,0.05+0.11*rand(grain+41))
  spawn set scale 0.70+0.60*rand(grain+57)
  move set acceleration vec3(-0.24*velocity.x,-0.25*velocity.y,-0.18*velocity.z)
  look style soft_dot glow additive color #D8F6FF size 0.038 stretch 3.10 alpha_curve 0:0.65,1:0.89:ease_out,3:0.44,6:0:ease_in size_curve 0:0.72,1:1:ease_out,6:0.13:ease_in
  life 6 rate 3 max 3
  window 0 until 1 burst
pdraw particle emitter prism_fracture:slash_sparks_2 at ~ ~2.4 ~ sample count 4
  let grain "1488+i*107"
  let h "0.44+(rand(grain+7)-0.5)*0.45"
  let push "0.74+0.53*rand(grain+11)"
  spawn vec3(0.37461*h+0.29*(rand(grain+13)-0.5),0.92718*h,0.044+0.19*rand(grain+29))
  spawn set velocity vec3(-0.37461*push*0.32+0.27*(rand(grain+33)-0.5),-0.92718*push*0.40,0.05+0.11*rand(grain+41))
  spawn set scale 0.70+0.60*rand(grain+57)
  move set acceleration vec3(-0.24*velocity.x,-0.25*velocity.y,-0.18*velocity.z)
  look style soft_dot glow additive color #D8F6FF size 0.038 stretch 3.10 alpha_curve 0:0.65,1:0.89:ease_out,3:0.44,5:0:ease_in size_curve 0:0.72,1:1:ease_out,5:0.13:ease_in
  life 5 rate 4 max 4
  window 1 until 2 burst
pdraw particle emitter prism_fracture:slash_sparks_3 at ~ ~2.4 ~ sample count 3
  let grain "1805+i*107"
  let h "-0.63+(rand(grain+7)-0.5)*0.45"
  let push "0.74+0.53*rand(grain+11)"
  spawn vec3(0.37461*h+0.29*(rand(grain+13)-0.5),0.92718*h,0.044+0.19*rand(grain+29))
  spawn set velocity vec3(-0.37461*push*0.32+0.27*(rand(grain+33)-0.5),-0.92718*push*0.40,0.05+0.11*rand(grain+41))
  spawn set scale 0.70+0.60*rand(grain+57)
  move set acceleration vec3(-0.24*velocity.x,-0.25*velocity.y,-0.18*velocity.z)
  look style soft_dot glow additive color #D8F6FF size 0.038 stretch 3.10 alpha_curve 0:0.65,1:0.89:ease_out,3:0.44,5:0:ease_in size_curve 0:0.72,1:1:ease_out,5:0.13:ease_in
  life 5 rate 3 max 3
  window 2 until 3 burst`,
  },
  {
    id: 'haze', poster: 42,
    source: `# Haze hugs the floor while the ice dust lifts.
pdraw particle emitter prism_fracture:floor_rime at ~ ~0.1 ~ sample count 26
  let fogseed "23021+i*131"
  let theta "i*2.399963+0.73*rand(fogseed+13)"
  let reach "1.18+0.39*rand(fogseed+29)"
  let rad "0.13+0.24*rand(fogseed+37)+reach*(1-pow(1-clamp(age/(30+14*rand(fogseed+67)),0,1),2.1))"
  let fogsize "0.71+0.47*rand(fogseed+79)"
  let fogalpha "0.55+0.42*rand(fogseed+83)"
  spawn "vec3(rad*cos(theta),0.014+0.045*(rand(fogseed+97)-0.5)+0.008*sin(0.17*age+theta),rad*sin(theta))"
  move set position "vec3(rad*cos(theta),0.014+0.045*(rand(fogseed+97)-0.5)+0.008*sin(0.17*age+theta),rad*sin(theta))"
  spawn set scale fogsize
  move set a fogalpha
  look style soft_dot glow color #6FA8CA size_world 0.88 0.17 soft 0.22 alpha_curve 0:0,3:0.069:ease_out,10:0.087:ease_out,27:0.057,48:0.024:ease_in,68:0 size_curve 0:0.56,9:0.96:ease_out,49:1.43:ease_out,68:1.52
  life 68 rate 26 max 26
  window 17 until 18 burst
pdraw particle emitter prism_fracture:floor_lift_dust at ~ ~0.1 ~ sample count 30
  let dustseed "1913+i*173"
  let theta "i*2.399963+0.61*rand(dustseed+11)"
  let liftstart "5.5*rand(dustseed+19)"
  let liftduration "50+9*rand(dustseed+89)"
  let liftv "smoothstep(liftstart,liftstart+liftduration,age)"
  let liftmax "0.82+0.66*rand(dustseed+31)"
  let rad "0.20+0.71*sqrt(rand(dustseed+43))+liftv*(0.12+0.33*rand(dustseed+53))"
  let phasev "2*PI*rand(dustseed+7)"
  let sway "0.075+0.091*rand(dustseed+61)"
  let dustsize "0.58+0.84*rand(dustseed+73)"
  let endv "53+10*rand(dustseed+97)"
  let dustalpha "smoothstep(liftstart,liftstart+6,age)*(1-smoothstep(endv,70,age))*(0.51+0.46*pow(0.5+0.5*sin(age*(0.15+0.06*rand(dustseed+107))+phasev),3))"
  spawn "vec3(rad*cos(theta)+sway*liftv*sin(phasev+0.084*age),0.024*rand(dustseed+113)+liftmax*liftv,rad*sin(theta)+sway*liftv*cos(phasev+0.063*age))"
  move set position "vec3(rad*cos(theta)+sway*liftv*sin(phasev+0.084*age),0.024*rand(dustseed+113)+liftmax*liftv,rad*sin(theta)+sway*liftv*cos(phasev+0.063*age))"
  spawn set scale dustsize
  move set a dustalpha
  look style soft_dot glow additive color #BCEBFF size 0.024 soft 0.16 alpha_curve 0:0,8:0.38:ease_out,24:0.54,46:0.48,65:0.19:ease_in,71:0 size_curve 0:0.56,11:1:ease_out,50:0.81,71:0.36:ease_in
  life 71 rate 30 max 30
  window 17 until 18 burst`,
  },
  {
    id: 'stress', poster: 43,
    source: `# Brief tension flashes follow actual shared edges.
pdraw particle emitter prism_fracture:stress_filament_01 at ~ ~2.4 ~ sample count 9 strand 9
  let aatt "t/50"
  let aap "(1-pow(1-clamp((aatt-17)/11,0,1),3.4))*(1-smoothstep(88,102,aatt))"
  let aah "smoothstep(22,30,aatt)*aap"
  let aaf "aatt*0.0526+45.888"
  let aaya "(0.20944)*aap+0.046*sin(aaf)*aah"
  let aapi "(-0.08727)*aap+0.028*cos(0.76*aaf)*aah"
  let aaro "(0.08727)*aap+0.028*sin(1.13*aaf)*aah"
  let aair "(0.12626)-(0.09333)"
  let aaiv "(-0.84917)-(-1.25333)"
  let aaar "aair*cos(aaya)"
  let aaaz "-aair*sin(aaya)"
  let aaav "aaiv*cos(aapi)-aaaz*sin(aapi)"
  let aar "(0.09333)+aaar*cos(aaro)-aaav*sin(aaro)+(0.083)*aap+0.023*cos(aaf)*aah"
  let aav "(-1.25333)+aaar*sin(aaro)+aaav*cos(aaro)+(-0.07)*aap+0.035*sin(0.92*aaf)*aah"
  let aaz "aaiv*sin(aapi)+aaaz*cos(aapi)+(-0.211)*aap+0.036*cos(0.82*aaf)*aah"
  let bbtt "t/50"
  let bbp "(1-pow(1-clamp((bbtt-17)/11,0,1),3.4))*(1-smoothstep(88,102,bbtt))"
  let bbh "smoothstep(22,30,bbtt)*bbp"
  let bbf "bbtt*0.0582+41.088"
  let bbya "(0.15708)*bbp+0.046*sin(bbf)*bbh"
  let bbpi "(-0.13963)*bbp+0.028*cos(0.76*bbf)*bbh"
  let bbro "(0.06981)*bbp+0.028*sin(1.13*bbf)*bbh"
  let bbir "(0.14726)-(0.31667)"
  let bbiv "(-0.90392)-(-0.58667)"
  let bbar "bbir*cos(bbya)"
  let bbaz "-bbir*sin(bbya)"
  let bbav "bbiv*cos(bbpi)-bbaz*sin(bbpi)"
  let bbr "(0.31667)+bbar*cos(bbro)-bbav*sin(bbro)+(0.141)*bbp+0.023*cos(bbf)*bbh"
  let bbv "(-0.58667)+bbar*sin(bbro)+bbav*cos(bbro)+(-0.077)*bbp+0.035*sin(0.92*bbf)*bbh"
  let bbz "bbiv*sin(bbpi)+bbaz*cos(bbpi)+(0.169)*bbp+0.036*cos(0.82*bbf)*bbh"
  let q "u"
  let dr "bbr-aar"
  let dv "bbv-aav"
  let gapmag "max(0.045,sqrt(dr*dr+dv*dv))"
  let zig "(1-2*mod(i,2))*sin(PI*q)*(0.019+0.016*rand(i*83+311))"
  let rr "aar+dr*q-dv*zig/gapmag"
  let vv "aav+dv*q+dr*zig/gapmag"
  let zz "aaz+(bbz-aaz)*q+0.032+0.016*sin(PI*q)"
  let width "max(0.075,pow(sin(PI*q),0.59))*(0.70+0.52*rand(i*47+915))"
  let flicker "(0.49+0.50*pow(0.5+0.5*sin(age*1.6+q*8),2))*(0.54+0.46*sin(PI*q))"
  spawn "vec3(0.92718*rr+0.37461*vv,0.92718*vv-0.37461*rr,zz)"
  move set position "vec3(0.92718*rr+0.37461*vv,0.92718*vv-0.37461*rr,zz)"
  spawn set scale width
  move set a "flicker"
  look style soft_dot glow additive color #C5EBFF size 0.022 alpha_curve 0:0.15,1:0.80:ease_out,4:0.45,5:0:ease_in size_curve 0:0.50,1:1:ease_out,5:0.09:ease_in
  life 5 rate 9 max 9
  window 29 until 30 burst
pdraw particle emitter prism_fracture:stress_filament_02 at ~ ~2.4 ~ sample count 9 strand 9
  let aatt "t/50"
  let aap "(1-pow(1-clamp((aatt-17)/11,0,1),3.4))*(1-smoothstep(88,102,aatt))"
  let aah "smoothstep(22,30,aatt)*aap"
  let aaf "aatt*0.047+40.128"
  let aaya "(0.15708)*aap+0.046*sin(aaf)*aah"
  let aapi "(-0.13963)*aap+0.028*cos(0.76*aaf)*aah"
  let aaro "(-0.12217)*aap+0.028*sin(1.13*aaf)*aah"
  let aair "(-0.18375)-(-0.33)"
  let aaiv "(1.04125)-(0.73)"
  let aaar "aair*cos(aaya)"
  let aaaz "-aair*sin(aaya)"
  let aaav "aaiv*cos(aapi)-aaaz*sin(aapi)"
  let aar "(-0.33)+aaar*cos(aaro)-aaav*sin(aaro)+(-0.168)*aap+0.023*cos(aaf)*aah"
  let aav "(0.73)+aaar*sin(aaro)+aaav*cos(aaro)+(0.112)*aap+0.035*sin(0.92*aaf)*aah"
  let aaz "aaiv*sin(aapi)+aaaz*cos(aapi)+(0.131)*aap+0.036*cos(0.82*aaf)*aah"
  let bbtt "t/50"
  let bbp "(1-pow(1-clamp((bbtt-17)/11,0,1),3.4))*(1-smoothstep(88,102,bbtt))"
  let bbh "smoothstep(22,30,bbtt)*bbp"
  let bbf "bbtt*0.075+21.056"
  let bbya "(0.17453)*bbp+0.046*sin(bbf)*bbh"
  let bbpi "(-0.13963)*bbp+0.028*cos(0.76*bbf)*bbh"
  let bbro "(-0.10472)*bbp+0.028*sin(1.13*bbf)*bbh"
  let bbir "(-0.16275)-(-0.09333)"
  let bbiv "(1.00225)-(1.3)"
  let bbar "bbir*cos(bbya)"
  let bbaz "-bbir*sin(bbya)"
  let bbav "bbiv*cos(bbpi)-bbaz*sin(bbpi)"
  let bbr "(-0.09333)+bbar*cos(bbro)-bbav*sin(bbro)+(-0.099)*bbp+0.023*cos(bbf)*bbh"
  let bbv "(1.3)+bbar*sin(bbro)+bbav*cos(bbro)+(0.026)*bbp+0.035*sin(0.92*bbf)*bbh"
  let bbz "bbiv*sin(bbpi)+bbaz*cos(bbpi)+(-0.247)*bbp+0.036*cos(0.82*bbf)*bbh"
  let q "u"
  let dr "bbr-aar"
  let dv "bbv-aav"
  let gapmag "max(0.045,sqrt(dr*dr+dv*dv))"
  let zig "(1-2*mod(i,2))*sin(PI*q)*(0.019+0.016*rand(i*83+311))"
  let rr "aar+dr*q-dv*zig/gapmag"
  let vv "aav+dv*q+dr*zig/gapmag"
  let zz "aaz+(bbz-aaz)*q+0.032+0.016*sin(PI*q)"
  let width "max(0.075,pow(sin(PI*q),0.59))*(0.70+0.52*rand(i*47+915))"
  let flicker "(0.49+0.50*pow(0.5+0.5*sin(age*1.6+q*8),2))*(0.54+0.46*sin(PI*q))"
  spawn "vec3(0.92718*rr+0.37461*vv,0.92718*vv-0.37461*rr,zz)"
  move set position "vec3(0.92718*rr+0.37461*vv,0.92718*vv-0.37461*rr,zz)"
  spawn set scale width
  move set a "flicker"
  look style soft_dot glow additive color #C5EBFF size 0.022 alpha_curve 0:0.15,1:0.80:ease_out,4:0.45,5:0:ease_in size_curve 0:0.50,1:1:ease_out,5:0.09:ease_in
  life 5 rate 9 max 9
  window 41 until 42 burst
pdraw particle emitter prism_fracture:stress_filament_03 at ~ ~2.4 ~ sample count 9 strand 9
  let aatt "t/50"
  let aap "(1-pow(1-clamp((aatt-17)/11,0,1),3.4))*(1-smoothstep(88,102,aatt))"
  let aah "smoothstep(22,30,aatt)*aap"
  let aaf "aatt*0.075+21.056"
  let aaya "(0.17453)*aap+0.046*sin(aaf)*aah"
  let aapi "(-0.13963)*aap+0.028*cos(0.76*aaf)*aah"
  let aaro "(-0.10472)*aap+0.028*sin(1.13*aaf)*aah"
  let aair "(0)-(-0.09333)"
  let aaiv "(0.93899)-(1.3)"
  let aaar "aair*cos(aaya)"
  let aaaz "-aair*sin(aaya)"
  let aaav "aaiv*cos(aapi)-aaaz*sin(aapi)"
  let aar "(-0.09333)+aaar*cos(aaro)-aaav*sin(aaro)+(-0.099)*aap+0.023*cos(aaf)*aah"
  let aav "(1.3)+aaar*sin(aaro)+aaav*cos(aaro)+(0.026)*aap+0.035*sin(0.92*aaf)*aah"
  let aaz "aaiv*sin(aapi)+aaaz*cos(aapi)+(-0.247)*aap+0.036*cos(0.82*aaf)*aah"
  let bbtt "t/50"
  let bbp "(1-pow(1-clamp((bbtt-17)/11,0,1),3.4))*(1-smoothstep(88,102,bbtt))"
  let bbh "smoothstep(22,30,bbtt)*bbp"
  let bbf "bbtt*0.0526+33.216"
  let bbya "(0.22689)*bbp+0.046*sin(bbf)*bbh"
  let bbpi "(0.12217)*bbp+0.028*cos(0.76*bbf)*bbh"
  let bbro "(-0.08727)*bbp+0.028*sin(1.13*bbf)*bbh"
  let bbir "(0)-(0.22333)"
  let bbiv "(0.97349)-(0.21667)"
  let bbar "bbir*cos(bbya)"
  let bbaz "-bbir*sin(bbya)"
  let bbav "bbiv*cos(bbpi)-bbaz*sin(bbpi)"
  let bbr "(0.22333)+bbar*cos(bbro)-bbav*sin(bbro)+(0.168)*bbp+0.023*cos(bbf)*bbh"
  let bbv "(0.21667)+bbar*sin(bbro)+bbav*cos(bbro)+(0.034)*bbp+0.035*sin(0.92*bbf)*bbh"
  let bbz "bbiv*sin(bbpi)+bbaz*cos(bbpi)+(0.236)*bbp+0.036*cos(0.82*bbf)*bbh"
  let q "u"
  let dr "bbr-aar"
  let dv "bbv-aav"
  let gapmag "max(0.045,sqrt(dr*dr+dv*dv))"
  let zig "(1-2*mod(i,2))*sin(PI*q)*(0.019+0.016*rand(i*83+311))"
  let rr "aar+dr*q-dv*zig/gapmag"
  let vv "aav+dv*q+dr*zig/gapmag"
  let zz "aaz+(bbz-aaz)*q+0.032+0.016*sin(PI*q)"
  let width "max(0.075,pow(sin(PI*q),0.59))*(0.70+0.52*rand(i*47+915))"
  let flicker "(0.49+0.50*pow(0.5+0.5*sin(age*1.6+q*8),2))*(0.54+0.46*sin(PI*q))"
  spawn "vec3(0.92718*rr+0.37461*vv,0.92718*vv-0.37461*rr,zz)"
  move set position "vec3(0.92718*rr+0.37461*vv,0.92718*vv-0.37461*rr,zz)"
  spawn set scale width
  move set a "flicker"
  look style soft_dot glow additive color #C5EBFF size 0.022 alpha_curve 0:0.15,1:0.80:ease_out,5:0.45,6:0:ease_in size_curve 0:0.50,1:1:ease_out,6:0.09:ease_in
  life 6 rate 9 max 9
  window 41 until 42 burst
pdraw particle emitter prism_fracture:stress_filament_04 at ~ ~2.4 ~ sample count 9 strand 9
  let aatt "t/50"
  let aap "(1-pow(1-clamp((aatt-17)/11,0,1),3.4))*(1-smoothstep(88,102,aatt))"
  let aah "smoothstep(22,30,aatt)*aap"
  let aaf "aatt*0.075+21.056"
  let aaya "(0.17453)*aap+0.046*sin(aaf)*aah"
  let aapi "(-0.13963)*aap+0.028*cos(0.76*aaf)*aah"
  let aaro "(-0.10472)*aap+0.028*sin(1.13*aaf)*aah"
  let aair "(0)-(-0.09333)"
  let aaiv "(1.64445)-(1.3)"
  let aaar "aair*cos(aaya)"
  let aaaz "-aair*sin(aaya)"
  let aaav "aaiv*cos(aapi)-aaaz*sin(aapi)"
  let aar "(-0.09333)+aaar*cos(aaro)-aaav*sin(aaro)+(-0.099)*aap+0.023*cos(aaf)*aah"
  let aav "(1.3)+aaar*sin(aaro)+aaav*cos(aaro)+(0.026)*aap+0.035*sin(0.92*aaf)*aah"
  let aaz "aaiv*sin(aapi)+aaaz*cos(aapi)+(-0.247)*aap+0.036*cos(0.82*aaf)*aah"
  let bbtt "t/50"
  let bbp "(1-pow(1-clamp((bbtt-17)/11,0,1),3.4))*(1-smoothstep(88,102,bbtt))"
  let bbh "smoothstep(22,30,bbtt)*bbp"
  let bbf "bbtt*0.0694+25.152"
  let bbya "(-0.19199)*bbp+0.046*sin(bbf)*bbh"
  let bbpi "(-0.12217)*bbp+0.028*cos(0.76*bbf)*bbh"
  let bbro "(0.10472)*bbp+0.028*sin(1.13*bbf)*bbh"
  let bbir "(0)-(0.17667)"
  let bbiv "(1.70595)-(1.34)"
  let bbar "bbir*cos(bbya)"
  let bbaz "-bbir*sin(bbya)"
  let bbav "bbiv*cos(bbpi)-bbaz*sin(bbpi)"
  let bbr "(0.17667)+bbar*cos(bbro)-bbav*sin(bbro)+(0.083)*bbp+0.023*cos(bbf)*bbh"
  let bbv "(1.34)+bbar*sin(bbro)+bbav*cos(bbro)+(0.035)*bbp+0.035*sin(0.92*bbf)*bbh"
  let bbz "bbiv*sin(bbpi)+bbaz*cos(bbpi)+(-0.236)*bbp+0.036*cos(0.82*bbf)*bbh"
  let q "u"
  let dr "bbr-aar"
  let dv "bbv-aav"
  let gapmag "max(0.045,sqrt(dr*dr+dv*dv))"
  let zig "(1-2*mod(i,2))*sin(PI*q)*(0.019+0.016*rand(i*83+311))"
  let rr "aar+dr*q-dv*zig/gapmag"
  let vv "aav+dv*q+dr*zig/gapmag"
  let zz "aaz+(bbz-aaz)*q+0.032+0.016*sin(PI*q)"
  let width "max(0.075,pow(sin(PI*q),0.59))*(0.70+0.52*rand(i*47+915))"
  let flicker "(0.49+0.50*pow(0.5+0.5*sin(age*1.6+q*8),2))*(0.54+0.46*sin(PI*q))"
  spawn "vec3(0.92718*rr+0.37461*vv,0.92718*vv-0.37461*rr,zz)"
  move set position "vec3(0.92718*rr+0.37461*vv,0.92718*vv-0.37461*rr,zz)"
  spawn set scale width
  move set a "flicker"
  look style soft_dot glow additive color #C5EBFF size 0.022 alpha_curve 0:0.15,1:0.80:ease_out,5:0.45,6:0:ease_in size_curve 0:0.50,1:1:ease_out,6:0.09:ease_in
  life 6 rate 9 max 9
  window 53 until 54 burst
pdraw particle emitter prism_fracture:stress_filament_05 at ~ ~2.4 ~ sample count 9 strand 9
  let aatt "t/50"
  let aap "(1-pow(1-clamp((aatt-17)/11,0,1),3.4))*(1-smoothstep(88,102,aatt))"
  let aah "smoothstep(22,30,aatt)*aap"
  let aaf "aatt*0.0582+19.968"
  let aaya "(0.20944)*aap+0.046*sin(aaf)*aah"
  let aapi "(-0.12217)*aap+0.028*cos(0.76*aaf)*aah"
  let aaro "(0.10472)*aap+0.028*sin(1.13*aaf)*aah"
  let aair "(0)-(-0.23667)"
  let aaiv "(-0.00445)-(-0.04667)"
  let aaar "aair*cos(aaya)"
  let aaaz "-aair*sin(aaya)"
  let aaav "aaiv*cos(aapi)-aaaz*sin(aapi)"
  let aar "(-0.23667)+aaar*cos(aaro)-aaav*sin(aaro)+(-0.126)*aap+0.023*cos(aaf)*aah"
  let aav "(-0.04667)+aaar*sin(aaro)+aaav*cos(aaro)+(0.065)*aap+0.035*sin(0.92*aaf)*aah"
  let aaz "aaiv*sin(aapi)+aaaz*cos(aapi)+(-0.261)*aap+0.036*cos(0.82*aaf)*aah"
  let bbtt "t/50"
  let bbp "(1-pow(1-clamp((bbtt-17)/11,0,1),3.4))*(1-smoothstep(88,102,bbtt))"
  let bbh "smoothstep(22,30,bbtt)*bbp"
  let bbf "bbtt*0.0526+33.216"
  let bbya "(0.22689)*bbp+0.046*sin(bbf)*bbh"
  let bbpi "(0.12217)*bbp+0.028*cos(0.76*bbf)*bbh"
  let bbro "(-0.08727)*bbp+0.028*sin(1.13*bbf)*bbh"
  let bbir "(0)-(0.22333)"
  let bbiv "(0.08705)-(0.21667)"
  let bbar "bbir*cos(bbya)"
  let bbaz "-bbir*sin(bbya)"
  let bbav "bbiv*cos(bbpi)-bbaz*sin(bbpi)"
  let bbr "(0.22333)+bbar*cos(bbro)-bbav*sin(bbro)+(0.168)*bbp+0.023*cos(bbf)*bbh"
  let bbv "(0.21667)+bbar*sin(bbro)+bbav*cos(bbro)+(0.034)*bbp+0.035*sin(0.92*bbf)*bbh"
  let bbz "bbiv*sin(bbpi)+bbaz*cos(bbpi)+(0.236)*bbp+0.036*cos(0.82*bbf)*bbh"
  let q "u"
  let dr "bbr-aar"
  let dv "bbv-aav"
  let gapmag "max(0.045,sqrt(dr*dr+dv*dv))"
  let zig "(1-2*mod(i,2))*sin(PI*q)*(0.019+0.016*rand(i*83+311))"
  let rr "aar+dr*q-dv*zig/gapmag"
  let vv "aav+dv*q+dr*zig/gapmag"
  let zz "aaz+(bbz-aaz)*q+0.032+0.016*sin(PI*q)"
  let width "max(0.075,pow(sin(PI*q),0.59))*(0.70+0.52*rand(i*47+915))"
  let flicker "(0.49+0.50*pow(0.5+0.5*sin(age*1.6+q*8),2))*(0.54+0.46*sin(PI*q))"
  spawn "vec3(0.92718*rr+0.37461*vv,0.92718*vv-0.37461*rr,zz)"
  move set position "vec3(0.92718*rr+0.37461*vv,0.92718*vv-0.37461*rr,zz)"
  spawn set scale width
  move set a "flicker"
  look style soft_dot glow additive color #C5EBFF size 0.022 alpha_curve 0:0.15,1:0.80:ease_out,4:0.45,5:0:ease_in size_curve 0:0.50,1:1:ease_out,5:0.09:ease_in
  life 5 rate 9 max 9
  window 54 until 55 burst
pdraw particle emitter prism_fracture:stress_filament_06 at ~ ~2.4 ~ sample count 9 strand 9
  let aatt "t/50"
  let aap "(1-pow(1-clamp((aatt-17)/11,0,1),3.4))*(1-smoothstep(88,102,aatt))"
  let aah "smoothstep(22,30,aatt)*aap"
  let aaf "aatt*0.0526+33.216"
  let aaya "(0.22689)*aap+0.046*sin(aaf)*aah"
  let aapi "(0.12217)*aap+0.028*cos(0.76*aaf)*aah"
  let aaro "(-0.08727)*aap+0.028*sin(1.13*aaf)*aah"
  let aair "(0.38626)-(0.22333)"
  let aaiv "(0.49702)-(0.21667)"
  let aaar "aair*cos(aaya)"
  let aaaz "-aair*sin(aaya)"
  let aaav "aaiv*cos(aapi)-aaaz*sin(aapi)"
  let aar "(0.22333)+aaar*cos(aaro)-aaav*sin(aaro)+(0.168)*aap+0.023*cos(aaf)*aah"
  let aav "(0.21667)+aaar*sin(aaro)+aaav*cos(aaro)+(0.034)*aap+0.035*sin(0.92*aaf)*aah"
  let aaz "aaiv*sin(aapi)+aaaz*cos(aapi)+(0.236)*aap+0.036*cos(0.82*aaf)*aah"
  let bbtt "t/50"
  let bbp "(1-pow(1-clamp((bbtt-17)/11,0,1),3.4))*(1-smoothstep(88,102,bbtt))"
  let bbh "smoothstep(22,30,bbtt)*bbp"
  let bbf "bbtt*0.0638+54.592"
  let bbya "(0.15708)*bbp+0.046*sin(bbf)*bbh"
  let bbpi "(0.12217)*bbp+0.028*cos(0.76*bbf)*bbh"
  let bbro "(-0.12217)*bbp+0.028*sin(1.13*bbf)*bbh"
  let bbir "(0.43651)-(0.4)"
  let bbiv "(0.41077)-(0.68333)"
  let bbar "bbir*cos(bbya)"
  let bbaz "-bbir*sin(bbya)"
  let bbav "bbiv*cos(bbpi)-bbaz*sin(bbpi)"
  let bbr "(0.4)+bbar*cos(bbro)-bbav*sin(bbro)+(0.149)*bbp+0.023*cos(bbf)*bbh"
  let bbv "(0.68333)+bbar*sin(bbro)+bbav*cos(bbro)+(0.097)*bbp+0.035*sin(0.92*bbf)*bbh"
  let bbz "bbiv*sin(bbpi)+bbaz*cos(bbpi)+(-0.146)*bbp+0.036*cos(0.82*bbf)*bbh"
  let q "u"
  let dr "bbr-aar"
  let dv "bbv-aav"
  let gapmag "max(0.045,sqrt(dr*dr+dv*dv))"
  let zig "(1-2*mod(i,2))*sin(PI*q)*(0.019+0.016*rand(i*83+311))"
  let rr "aar+dr*q-dv*zig/gapmag"
  let vv "aav+dv*q+dr*zig/gapmag"
  let zz "aaz+(bbz-aaz)*q+0.032+0.016*sin(PI*q)"
  let width "max(0.075,pow(sin(PI*q),0.59))*(0.70+0.52*rand(i*47+915))"
  let flicker "(0.49+0.50*pow(0.5+0.5*sin(age*1.6+q*8),2))*(0.54+0.46*sin(PI*q))"
  spawn "vec3(0.92718*rr+0.37461*vv,0.92718*vv-0.37461*rr,zz)"
  move set position "vec3(0.92718*rr+0.37461*vv,0.92718*vv-0.37461*rr,zz)"
  spawn set scale width
  move set a "flicker"
  look style soft_dot glow additive color #C5EBFF size 0.022 alpha_curve 0:0.15,1:0.80:ease_out,3:0.45,4:0:ease_in size_curve 0:0.50,1:1:ease_out,4:0.09:ease_in
  life 4 rate 9 max 9
  window 68 until 69 burst
pdraw particle emitter prism_fracture:stress_filament_07 at ~ ~2.4 ~ sample count 9 strand 9
  let aatt "t/50"
  let aap "(1-pow(1-clamp((aatt-17)/11,0,1),3.4))*(1-smoothstep(88,102,aatt))"
  let aah "smoothstep(22,30,aatt)*aap"
  let aaf "aatt*0.0582+19.968"
  let aaya "(0.20944)*aap+0.046*sin(aaf)*aah"
  let aapi "(-0.12217)*aap+0.028*cos(0.76*aaf)*aah"
  let aaro "(0.10472)*aap+0.028*sin(1.13*aaf)*aah"
  let aair "(0)-(-0.23667)"
  let aaiv "(-0.70674)-(-0.04667)"
  let aaar "aair*cos(aaya)"
  let aaaz "-aair*sin(aaya)"
  let aaav "aaiv*cos(aapi)-aaaz*sin(aapi)"
  let aar "(-0.23667)+aaar*cos(aaro)-aaav*sin(aaro)+(-0.126)*aap+0.023*cos(aaf)*aah"
  let aav "(-0.04667)+aaar*sin(aaro)+aaav*cos(aaro)+(0.065)*aap+0.035*sin(0.92*aaf)*aah"
  let aaz "aaiv*sin(aapi)+aaaz*cos(aapi)+(-0.261)*aap+0.036*cos(0.82*aaf)*aah"
  let bbtt "t/50"
  let bbp "(1-pow(1-clamp((bbtt-17)/11,0,1),3.4))*(1-smoothstep(88,102,bbtt))"
  let bbh "smoothstep(22,30,bbtt)*bbp"
  let bbf "bbtt*0.0526+45.888"
  let bbya "(0.20944)*bbp+0.046*sin(bbf)*bbh"
  let bbpi "(-0.08727)*bbp+0.028*cos(0.76*bbf)*bbh"
  let bbro "(0.08727)*bbp+0.028*sin(1.13*bbf)*bbh"
  let bbir "(0)-(0.09333)"
  let bbiv "(-0.66249)-(-1.25333)"
  let bbar "bbir*cos(bbya)"
  let bbaz "-bbir*sin(bbya)"
  let bbav "bbiv*cos(bbpi)-bbaz*sin(bbpi)"
  let bbr "(0.09333)+bbar*cos(bbro)-bbav*sin(bbro)+(0.083)*bbp+0.023*cos(bbf)*bbh"
  let bbv "(-1.25333)+bbar*sin(bbro)+bbav*cos(bbro)+(-0.07)*bbp+0.035*sin(0.92*bbf)*bbh"
  let bbz "bbiv*sin(bbpi)+bbaz*cos(bbpi)+(-0.211)*bbp+0.036*cos(0.82*bbf)*bbh"
  let q "u"
  let dr "bbr-aar"
  let dv "bbv-aav"
  let gapmag "max(0.045,sqrt(dr*dr+dv*dv))"
  let zig "(1-2*mod(i,2))*sin(PI*q)*(0.019+0.016*rand(i*83+311))"
  let rr "aar+dr*q-dv*zig/gapmag"
  let vv "aav+dv*q+dr*zig/gapmag"
  let zz "aaz+(bbz-aaz)*q+0.032+0.016*sin(PI*q)"
  let width "max(0.075,pow(sin(PI*q),0.59))*(0.70+0.52*rand(i*47+915))"
  let flicker "(0.49+0.50*pow(0.5+0.5*sin(age*1.6+q*8),2))*(0.54+0.46*sin(PI*q))"
  spawn "vec3(0.92718*rr+0.37461*vv,0.92718*vv-0.37461*rr,zz)"
  move set position "vec3(0.92718*rr+0.37461*vv,0.92718*vv-0.37461*rr,zz)"
  spawn set scale width
  move set a "flicker"
  look style soft_dot glow additive color #C5EBFF size 0.022 alpha_curve 0:0.15,1:0.80:ease_out,5:0.45,6:0:ease_in size_curve 0:0.50,1:1:ease_out,6:0.09:ease_in
  life 6 rate 9 max 9
  window 80 until 81 burst
pdraw particle emitter prism_fracture:stress_filament_08 at ~ ~2.4 ~ sample count 9 strand 9
  let aatt "t/50"
  let aap "(1-pow(1-clamp((aatt-17)/11,0,1),3.4))*(1-smoothstep(88,102,aatt))"
  let aah "smoothstep(22,30,aatt)*aap"
  let aaf "aatt*0.0582+15.744"
  let aaya "(-0.20944)*aap+0.046*sin(aaf)*aah"
  let aapi "(0.12217)*aap+0.028*cos(0.76*aaf)*aah"
  let aaro "(0.12217)*aap+0.028*sin(1.13*aaf)*aah"
  let aair "(0)-(-0.17667)"
  let aaiv "(-1.65907)-(-1.35667)"
  let aaar "aair*cos(aaya)"
  let aaaz "-aair*sin(aaya)"
  let aaav "aaiv*cos(aapi)-aaaz*sin(aapi)"
  let aar "(-0.17667)+aaar*cos(aaro)-aaav*sin(aaro)+(-0.081)*aap+0.023*cos(aaf)*aah"
  let aav "(-1.35667)+aaar*sin(aaro)+aaav*cos(aaro)+(-0.096)*aap+0.035*sin(0.92*aaf)*aah"
  let aaz "aaiv*sin(aapi)+aaaz*cos(aapi)+(0.27)*aap+0.036*cos(0.82*aaf)*aah"
  let bbtt "t/50"
  let bbp "(1-pow(1-clamp((bbtt-17)/11,0,1),3.4))*(1-smoothstep(88,102,bbtt))"
  let bbh "smoothstep(22,30,bbtt)*bbp"
  let bbf "bbtt*0.0526+45.888"
  let bbya "(0.20944)*bbp+0.046*sin(bbf)*bbh"
  let bbpi "(-0.08727)*bbp+0.028*cos(0.76*bbf)*bbh"
  let bbro "(0.08727)*bbp+0.028*sin(1.13*bbf)*bbh"
  let bbir "(0)-(0.09333)"
  let bbiv "(-1.59307)-(-1.25333)"
  let bbar "bbir*cos(bbya)"
  let bbaz "-bbir*sin(bbya)"
  let bbav "bbiv*cos(bbpi)-bbaz*sin(bbpi)"
  let bbr "(0.09333)+bbar*cos(bbro)-bbav*sin(bbro)+(0.083)*bbp+0.023*cos(bbf)*bbh"
  let bbv "(-1.25333)+bbar*sin(bbro)+bbav*cos(bbro)+(-0.07)*bbp+0.035*sin(0.92*bbf)*bbh"
  let bbz "bbiv*sin(bbpi)+bbaz*cos(bbpi)+(-0.211)*bbp+0.036*cos(0.82*bbf)*bbh"
  let q "u"
  let dr "bbr-aar"
  let dv "bbv-aav"
  let gapmag "max(0.045,sqrt(dr*dr+dv*dv))"
  let zig "(1-2*mod(i,2))*sin(PI*q)*(0.019+0.016*rand(i*83+311))"
  let rr "aar+dr*q-dv*zig/gapmag"
  let vv "aav+dv*q+dr*zig/gapmag"
  let zz "aaz+(bbz-aaz)*q+0.032+0.016*sin(PI*q)"
  let width "max(0.075,pow(sin(PI*q),0.59))*(0.70+0.52*rand(i*47+915))"
  let flicker "(0.49+0.50*pow(0.5+0.5*sin(age*1.6+q*8),2))*(0.54+0.46*sin(PI*q))"
  spawn "vec3(0.92718*rr+0.37461*vv,0.92718*vv-0.37461*rr,zz)"
  move set position "vec3(0.92718*rr+0.37461*vv,0.92718*vv-0.37461*rr,zz)"
  spawn set scale width
  move set a "flicker"
  look style soft_dot glow additive color #C5EBFF size 0.022 alpha_curve 0:0.15,1:0.80:ease_out,4:0.45,5:0:ease_in size_curve 0:0.50,1:1:ease_out,5:0.09:ease_in
  life 5 rate 9 max 9
  window 80 until 81 burst`,
  },
  {
    id: 'glints', poster: 45,
    source: `# Cross-shaped glints follow the shard vertices.
pdraw particle emitter prism_fracture:corner_flash_1_a at ~ ~2.4 ~ sample count 18 strand 9
  let arm "floor(i/9)"
  let q "mod(i,9)/8"
  let spread "(q*2-1)*(0.81+0.19*smoothstep(0,1.5,age))"
  let fixr "-0.71+spread*((1-arm)*(-0.32164)*0.195-arm*(0.94686)*0.082)"
  let fixv "0.27+spread*((1-arm)*(0.94686)*0.195+arm*(-0.32164)*0.082)"
  let kttt "t/50"
  let ktp "(1-pow(1-clamp((kttt-17)/11,0,1),3.4))*(1-smoothstep(88,102,kttt))"
  let kth "smoothstep(22,30,kttt)*ktp"
  let ktf "kttt*0.0498+29.632"
  let ktya "(-0.22689)*ktp+0.046*sin(ktf)*kth"
  let ktpi "(0.13963)*ktp+0.028*cos(0.76*ktf)*kth"
  let ktro "(-0.10472)*ktp+0.028*sin(1.13*ktf)*kth"
  let ktir "(fixr)-(-0.41333)"
  let ktiv "(fixv)-(-0.60333)"
  let ktar "ktir*cos(ktya)"
  let ktaz "-ktir*sin(ktya)"
  let ktav "ktiv*cos(ktpi)-ktaz*sin(ktpi)"
  let ktr "(-0.41333)+ktar*cos(ktro)-ktav*sin(ktro)+(-0.172)*ktp+0.023*cos(ktf)*kth"
  let ktv "(-0.60333)+ktar*sin(ktro)+ktav*cos(ktro)+(-0.072)*ktp+0.035*sin(0.92*ktf)*kth"
  let ktz "ktiv*sin(ktpi)+ktaz*cos(ktpi)+(-0.114)*ktp+0.036*cos(0.82*ktf)*kth"
  let rr "ktr"
  let vv "ktv"
  let zz "ktz+0.051"
  let width "max(0.035,pow(sin(PI*q),1.19))*(0.97-0.25*arm)"
  let flare "0.66+0.34*pow(sin(PI*q),1.8)"
  spawn "vec3(0.92718*rr+0.37461*vv,0.92718*vv-0.37461*rr,zz)"
  move set position "vec3(0.92718*rr+0.37461*vv,0.92718*vv-0.37461*rr,zz)"
  spawn set scale width
  move set a "flare"
  look style soft_dot glow additive color #FFFFFF size 0.026 alpha_curve 0:0.14,1:0.89:ease_out,3:0.55,6:0:ease_in size_curve 0:0.62,1:1:ease_out,6:0.11:ease_in
  life 6 rate 18 max 18
  window 32 until 33 burst
pdraw particle emitter prism_fracture:corner_flash_1_b at ~ ~2.4 ~ sample count 18 strand 9
  let arm "floor(i/9)"
  let q "mod(i,9)/8"
  let spread "(q*2-1)*(0.81+0.19*smoothstep(0,1.5,age))"
  let fixr "0+spread*((1-arm)*(0.63213)*0.195-arm*(-0.77487)*0.082)"
  let fixv "-1.11+spread*((1-arm)*(-0.77487)*0.195+arm*(0.63213)*0.082)"
  let kttt "t/50"
  let ktp "(1-pow(1-clamp((kttt-17)/11,0,1),3.4))*(1-smoothstep(88,102,kttt))"
  let kth "smoothstep(22,30,kttt)*ktp"
  let ktf "kttt*0.0498+29.632"
  let ktya "(-0.22689)*ktp+0.046*sin(ktf)*kth"
  let ktpi "(0.13963)*ktp+0.028*cos(0.76*ktf)*kth"
  let ktro "(-0.10472)*ktp+0.028*sin(1.13*ktf)*kth"
  let ktir "(fixr)-(-0.41333)"
  let ktiv "(fixv)-(-0.60333)"
  let ktar "ktir*cos(ktya)"
  let ktaz "-ktir*sin(ktya)"
  let ktav "ktiv*cos(ktpi)-ktaz*sin(ktpi)"
  let ktr "(-0.41333)+ktar*cos(ktro)-ktav*sin(ktro)+(-0.172)*ktp+0.023*cos(ktf)*kth"
  let ktv "(-0.60333)+ktar*sin(ktro)+ktav*cos(ktro)+(-0.072)*ktp+0.035*sin(0.92*ktf)*kth"
  let ktz "ktiv*sin(ktpi)+ktaz*cos(ktpi)+(-0.114)*ktp+0.036*cos(0.82*ktf)*kth"
  let rr "ktr"
  let vv "ktv"
  let zz "ktz+0.051"
  let width "max(0.035,pow(sin(PI*q),1.19))*(0.97-0.25*arm)"
  let flare "0.66+0.34*pow(sin(PI*q),1.8)"
  spawn "vec3(0.92718*rr+0.37461*vv,0.92718*vv-0.37461*rr,zz)"
  move set position "vec3(0.92718*rr+0.37461*vv,0.92718*vv-0.37461*rr,zz)"
  spawn set scale width
  move set a "flare"
  look style soft_dot glow additive color #FFFFFF size 0.026 alpha_curve 0:0.14,1:0.89:ease_out,3:0.55,7:0:ease_in size_curve 0:0.62,1:1:ease_out,7:0.11:ease_in
  life 7 rate 18 max 18
  window 64 until 65 burst
pdraw particle emitter prism_fracture:corner_flash_2_a at ~ ~2.4 ~ sample count 18 strand 9
  let arm "floor(i/9)"
  let q "mod(i,9)/8"
  let spread "(q*2-1)*(0.81+0.19*smoothstep(0,1.5,age))"
  let fixr "0+spread*((1-arm)*(0.21725)*0.195-arm*(-0.97612)*0.082)"
  let fixv "-1.11+spread*((1-arm)*(-0.97612)*0.195+arm*(0.21725)*0.082)"
  let kttt "t/50"
  let ktp "(1-pow(1-clamp((kttt-17)/11,0,1),3.4))*(1-smoothstep(88,102,kttt))"
  let kth "smoothstep(22,30,kttt)*ktp"
  let ktf "kttt*0.0582+19.968"
  let ktya "(0.20944)*ktp+0.046*sin(ktf)*kth"
  let ktpi "(-0.12217)*ktp+0.028*cos(0.76*ktf)*kth"
  let ktro "(0.10472)*ktp+0.028*sin(1.13*ktf)*kth"
  let ktir "(fixr)-(-0.23667)"
  let ktiv "(fixv)-(-0.04667)"
  let ktar "ktir*cos(ktya)"
  let ktaz "-ktir*sin(ktya)"
  let ktav "ktiv*cos(ktpi)-ktaz*sin(ktpi)"
  let ktr "(-0.23667)+ktar*cos(ktro)-ktav*sin(ktro)+(-0.126)*ktp+0.023*cos(ktf)*kth"
  let ktv "(-0.04667)+ktar*sin(ktro)+ktav*cos(ktro)+(0.065)*ktp+0.035*sin(0.92*ktf)*kth"
  let ktz "ktiv*sin(ktpi)+ktaz*cos(ktpi)+(-0.261)*ktp+0.036*cos(0.82*ktf)*kth"
  let rr "ktr"
  let vv "ktv"
  let zz "ktz+0.051"
  let width "max(0.035,pow(sin(PI*q),1.19))*(0.97-0.25*arm)"
  let flare "0.66+0.34*pow(sin(PI*q),1.8)"
  spawn "vec3(0.92718*rr+0.37461*vv,0.92718*vv-0.37461*rr,zz)"
  move set position "vec3(0.92718*rr+0.37461*vv,0.92718*vv-0.37461*rr,zz)"
  spawn set scale width
  move set a "flare"
  look style soft_dot glow additive color #FFFFFF size 0.026 alpha_curve 0:0.14,1:0.89:ease_out,3:0.55,5:0:ease_in size_curve 0:0.62,1:1:ease_out,5:0.11:ease_in
  life 5 rate 18 max 18
  window 43 until 44 burst
pdraw particle emitter prism_fracture:corner_flash_2_b at ~ ~2.4 ~ sample count 18 strand 9
  let arm "floor(i/9)"
  let q "mod(i,9)/8"
  let spread "(q*2-1)*(0.81+0.19*smoothstep(0,1.5,age))"
  let fixr "0+spread*((1-arm)*(0.30215)*0.195-arm*(0.95326)*0.082)"
  let fixv "0.7+spread*((1-arm)*(0.95326)*0.195+arm*(0.30215)*0.082)"
  let kttt "t/50"
  let ktp "(1-pow(1-clamp((kttt-17)/11,0,1),3.4))*(1-smoothstep(88,102,kttt))"
  let kth "smoothstep(22,30,kttt)*ktp"
  let ktf "kttt*0.0582+19.968"
  let ktya "(0.20944)*ktp+0.046*sin(ktf)*kth"
  let ktpi "(-0.12217)*ktp+0.028*cos(0.76*ktf)*kth"
  let ktro "(0.10472)*ktp+0.028*sin(1.13*ktf)*kth"
  let ktir "(fixr)-(-0.23667)"
  let ktiv "(fixv)-(-0.04667)"
  let ktar "ktir*cos(ktya)"
  let ktaz "-ktir*sin(ktya)"
  let ktav "ktiv*cos(ktpi)-ktaz*sin(ktpi)"
  let ktr "(-0.23667)+ktar*cos(ktro)-ktav*sin(ktro)+(-0.126)*ktp+0.023*cos(ktf)*kth"
  let ktv "(-0.04667)+ktar*sin(ktro)+ktav*cos(ktro)+(0.065)*ktp+0.035*sin(0.92*ktf)*kth"
  let ktz "ktiv*sin(ktpi)+ktaz*cos(ktpi)+(-0.261)*ktp+0.036*cos(0.82*ktf)*kth"
  let rr "ktr"
  let vv "ktv"
  let zz "ktz+0.051"
  let width "max(0.035,pow(sin(PI*q),1.19))*(0.97-0.25*arm)"
  let flare "0.66+0.34*pow(sin(PI*q),1.8)"
  spawn "vec3(0.92718*rr+0.37461*vv,0.92718*vv-0.37461*rr,zz)"
  move set position "vec3(0.92718*rr+0.37461*vv,0.92718*vv-0.37461*rr,zz)"
  spawn set scale width
  move set a "flare"
  look style soft_dot glow additive color #FFFFFF size 0.026 alpha_curve 0:0.14,1:0.89:ease_out,3:0.55,7:0:ease_in size_curve 0:0.62,1:1:ease_out,7:0.11:ease_in
  life 7 rate 18 max 18
  window 73 until 74 burst
pdraw particle emitter prism_fracture:corner_flash_3_a at ~ ~2.4 ~ sample count 18 strand 9
  let arm "floor(i/9)"
  let q "mod(i,9)/8"
  let spread "(q*2-1)*(0.81+0.19*smoothstep(0,1.5,age))"
  let fixr "0+spread*((1-arm)*(-0.23038)*0.195-arm*(0.9731)*0.082)"
  let fixv "1.16+spread*((1-arm)*(0.9731)*0.195+arm*(-0.23038)*0.082)"
  let kttt "t/50"
  let ktp "(1-pow(1-clamp((kttt-17)/11,0,1),3.4))*(1-smoothstep(88,102,kttt))"
  let kth "smoothstep(22,30,kttt)*ktp"
  let ktf "kttt*0.0526+33.216"
  let ktya "(0.22689)*ktp+0.046*sin(ktf)*kth"
  let ktpi "(0.12217)*ktp+0.028*cos(0.76*ktf)*kth"
  let ktro "(-0.08727)*ktp+0.028*sin(1.13*ktf)*kth"
  let ktir "(fixr)-(0.22333)"
  let ktiv "(fixv)-(0.21667)"
  let ktar "ktir*cos(ktya)"
  let ktaz "-ktir*sin(ktya)"
  let ktav "ktiv*cos(ktpi)-ktaz*sin(ktpi)"
  let ktr "(0.22333)+ktar*cos(ktro)-ktav*sin(ktro)+(0.168)*ktp+0.023*cos(ktf)*kth"
  let ktv "(0.21667)+ktar*sin(ktro)+ktav*cos(ktro)+(0.034)*ktp+0.035*sin(0.92*ktf)*kth"
  let ktz "ktiv*sin(ktpi)+ktaz*cos(ktpi)+(0.236)*ktp+0.036*cos(0.82*ktf)*kth"
  let rr "ktr"
  let vv "ktv"
  let zz "ktz+0.051"
  let width "max(0.035,pow(sin(PI*q),1.19))*(0.97-0.25*arm)"
  let flare "0.66+0.34*pow(sin(PI*q),1.8)"
  spawn "vec3(0.92718*rr+0.37461*vv,0.92718*vv-0.37461*rr,zz)"
  move set position "vec3(0.92718*rr+0.37461*vv,0.92718*vv-0.37461*rr,zz)"
  spawn set scale width
  move set a "flare"
  look style soft_dot glow additive color #FFFFFF size 0.026 alpha_curve 0:0.14,1:0.89:ease_out,3:0.55,7:0:ease_in size_curve 0:0.62,1:1:ease_out,7:0.11:ease_in
  life 7 rate 18 max 18
  window 54 until 55 burst
pdraw particle emitter prism_fracture:corner_flash_3_b at ~ ~2.4 ~ sample count 18 strand 9
  let arm "floor(i/9)"
  let q "mod(i,9)/8"
  let spread "(q*2-1)*(0.81+0.19*smoothstep(0,1.5,age))"
  let fixr "0+spread*((1-arm)*(-0.29013)*0.195-arm*(-0.95699)*0.082)"
  let fixv "-0.52+spread*((1-arm)*(-0.95699)*0.195+arm*(-0.29013)*0.082)"
  let kttt "t/50"
  let ktp "(1-pow(1-clamp((kttt-17)/11,0,1),3.4))*(1-smoothstep(88,102,kttt))"
  let kth "smoothstep(22,30,kttt)*ktp"
  let ktf "kttt*0.0526+33.216"
  let ktya "(0.22689)*ktp+0.046*sin(ktf)*kth"
  let ktpi "(0.12217)*ktp+0.028*cos(0.76*ktf)*kth"
  let ktro "(-0.08727)*ktp+0.028*sin(1.13*ktf)*kth"
  let ktir "(fixr)-(0.22333)"
  let ktiv "(fixv)-(0.21667)"
  let ktar "ktir*cos(ktya)"
  let ktaz "-ktir*sin(ktya)"
  let ktav "ktiv*cos(ktpi)-ktaz*sin(ktpi)"
  let ktr "(0.22333)+ktar*cos(ktro)-ktav*sin(ktro)+(0.168)*ktp+0.023*cos(ktf)*kth"
  let ktv "(0.21667)+ktar*sin(ktro)+ktav*cos(ktro)+(0.034)*ktp+0.035*sin(0.92*ktf)*kth"
  let ktz "ktiv*sin(ktpi)+ktaz*cos(ktpi)+(0.236)*ktp+0.036*cos(0.82*ktf)*kth"
  let rr "ktr"
  let vv "ktv"
  let zz "ktz+0.051"
  let width "max(0.035,pow(sin(PI*q),1.19))*(0.97-0.25*arm)"
  let flare "0.66+0.34*pow(sin(PI*q),1.8)"
  spawn "vec3(0.92718*rr+0.37461*vv,0.92718*vv-0.37461*rr,zz)"
  move set position "vec3(0.92718*rr+0.37461*vv,0.92718*vv-0.37461*rr,zz)"
  spawn set scale width
  move set a "flare"
  look style soft_dot glow additive color #FFFFFF size 0.026 alpha_curve 0:0.14,1:0.89:ease_out,3:0.55,6:0:ease_in size_curve 0:0.62,1:1:ease_out,6:0.11:ease_in
  life 6 rate 18 max 18
  window 80 until 81 burst`,
  },
  {
    id: 'closure', poster: 115,
    source: `# The realigned seam closes toward its center.
pdraw particle emitter prism_fracture:healing_slit at ~ ~2.4 ~ sample count 45 strand 45
  let q "clamp(u+sin(PI*u)*(rand(424+i*31)-0.5)*0.023,0,1)"
  let zipv "clamp((t/50-114)/7,0,1)"
  let span "pow(1-zipv,1.32)"
  let vv "1.995*(1-2*q)*span"
  let rr "0"
  let zz "0.018"
  let center "pow(max(0,1-abs(2*q-1)),2.2)"
  let width "max(0.025,pow(sin(PI*q),0.72))*(0.86+0.28*rand(681+i*53))*(0.82+0.46*zipv*center)"
  spawn "vec3(0.92718*rr+0.37461*vv,0.92718*vv-0.37461*rr,zz)"
  move set position "vec3(0.92718*rr+0.37461*vv,0.92718*vv-0.37461*rr,zz)"
  spawn set scale width
  move set scale width
  move set a "0.76+0.24*zipv*center"
  look style soft_dot glow additive color #F2FBFF size 0.049 alpha_curve 0:0,1:0.54:ease_out,2:0.94:ease_out,4:0.96,7:0.64:ease_in,14:0.81,19:1:ease_out,22:0:ease_in size_curve 0:0.45,2:0.91:ease_out,4:1:ease_out,14:0.76,20:0.81,22:0.1:ease_in
  life 22 rate 45
  window 100 until 101 burst
pdraw particle emitter prism_fracture:pin_glint at ~ ~2.4 ~ sample count 15 strand 15
  let q "clamp(u+sin(PI*u)*(rand(813+i*43)-0.5)*0.037,0,1)"
  let rr "0.188*(1-2*q)*(0.76+0.24*smoothstep(0,1.0,age))"
  let vv "0.010*(q-0.5)"
  let zz "0.023"
  let width "max(0.022,pow(sin(PI*q),0.84))*(0.8+0.44*rand(413+i*31))"
  spawn "vec3(0.92718*rr+0.37461*vv,0.92718*vv-0.37461*rr,zz)"
  move set position "vec3(0.92718*rr+0.37461*vv,0.92718*vv-0.37461*rr,zz)"
  spawn set scale width
  look style soft_dot glow additive color #E8F9FF size 0.026 alpha_curve 0:0.72,0.8:1:ease_out,2:0:ease_in size_curve 0:0.74,1:1:ease_out,2:0.09:ease_in
  life 3 rate 15
  window 121 until 122 burst
pdraw particle emitter prism_fracture:last_pin at ~ ~2.4 ~ sample count 1
  spawn vec3(0,0,0.018)
  look style soft_dot texture particledrawing:builtin/keyframe_glow glow additive color #FFFFFF size 0.231 alpha_curve 0:0.85,0.7:1:ease_out,1.6:0.61,3:0:ease_in size_curve 0:0.82,0.85:1:ease_out,3:0.04:ease_in
  life 3 rate 1
  window 121 until 122 burst`,
  },
])
