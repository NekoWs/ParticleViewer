import { project } from './project.ts'

const geometryTemplate = `pdraw particle template gravity_geometry param layer 2 param radius 1.58 param begin .05 param ready .84 param turn 1.42 param red 1 param green .68 param blue .31 at ~ ~7 ~ sample count 2
  let sec "t/1000"
  let strip "floor(i/samples)"
  let along "mod(i,samples)/max(1,samples-1)"
  let run_pos "2*along-1"
  let sign_a "2*floor(mod(strip,4)/2)-1"
  let sign_b "2*mod(strip,2)-1"
  let lx "sign_a+(run_pos-sign_a)*(1-step(4,strip))"
  let ly "sign_a+(sign_b-sign_a)*step(8,strip)+(run_pos-sign_a)*(step(4,strip)-step(8,strip))"
  let lz "sign_b+(run_pos-sign_b)*step(8,strip)"
  let half_edge "half_width*(1+0.022*sin(2*sec+layer_no))"
  let bank_cos "cos(0.25+layer_no*0.29)"
  let bank_sin "sin(0.25+layer_no*0.29)"
  let pitch "0.45+0.24*sin(sec*0.9+layer_no)"
  let pitch_cos "cos(pitch)"
  let pitch_sin "sin(pitch)"
  let yaw "sec*turn_rate+layer_no*0.42"
  let yaw_cos "cos(yaw)"
  let yaw_sin "sin(yaw)"
  let bank_x "lx*bank_cos-ly*bank_sin"
  let bank_y "lx*bank_sin+ly*bank_cos"
  let pitch_y "bank_y*pitch_cos-lz*pitch_sin"
  let pitch_z "bank_y*pitch_sin+lz*pitch_cos"
  let hot "pow(0.5+0.5*cos(2*PI*(along-sec*0.54+0.0057*leave_ticks)+strip*0.48+layer_no),8)"
  let light_delay "0.26*(1-abs(run_pos))"
  let out_start "0.35*abs(run_pos)"
  let out_end "0.56+0.32*abs(run_pos)"
  let flux "0.49+0.46*hot"
  let white_mix "hot*0.56"
  let width_gain "0.76+0.24*hot"
  let radiance "smoothstep(entry,open_at,reveal_clock-light_delay)*(1-smoothstep(out_start,out_end,leave_ticks/30))*flux"
  spawn set pos.x "half_edge*(bank_x*yaw_cos+pitch_z*yaw_sin)"
  spawn set pos.y "half_edge*pitch_y"
  spawn set pos.z "half_edge*(pitch_z*yaw_cos-bank_x*yaw_sin)"
  spawn set r "radiance*(hue_r+(0.87-hue_r)*white_mix)"
  spawn set g "radiance*(hue_g+(0.98-hue_g)*white_mix)"
  spawn set b "radiance*(hue_b+(1-hue_b)*white_mix)"
  spawn set scale "width_gain"
  move set pos.x "half_edge*(bank_x*yaw_cos+pitch_z*yaw_sin)"
  move set pos.y "half_edge*pitch_y"
  move set pos.z "half_edge*(pitch_z*yaw_cos-bank_x*yaw_sin)"
  move set r "radiance*(hue_r+(0.87-hue_r)*white_mix)"
  move set g "radiance*(hue_g+(0.98-hue_g)*white_mix)"
  move set b "radiance*(hue_b+(1-hue_b)*white_mix)"
  move set scale "width_gain"
  move set reveal_clock sec
  look texture particledrawing:builtin/keyframe_glow size 0.210 glow additive
  life 126 rate 1024
  with variable samples 47
  with variable layer_no {layer}
  with variable half_width {radius}
  with variable entry {begin}
  with variable open_at {ready}
  with variable turn_rate {turn}
  with variable hue_r {red}
  with variable hue_g {green}
  with variable hue_b {blue}
  with variable leave_ticks 0
  with state reveal_clock 0`

// Adapted from the ParticleDrawing Gravity Cube GPU HD data pack.
export const gravity = project('gravity',
  'execute as @p run pdraw camera look ~10 ~12 ~18 ~ ~7 ~ 42 0', [
  {
    id: 'edges', poster: 48,
    setup: geometryTemplate,
    source: `# Three nested layers use the same twelve-edge template.
pdraw particle use gravity_geometry as gravity_core_edges
  arg layer 2
  arg radius 1.58
  arg begin 0.05
  arg ready 0.84
  arg turn 1.42
  arg red 1
  arg green 0.68
  arg blue 0.31 sample count 564 strand 47 burst instanced
pdraw particle use gravity_geometry as gravity_middle_edges
  arg layer 1
  arg radius 2.6
  arg begin 0.44
  arg ready 1.27
  arg turn -0.83
  arg red 0.22
  arg green 0.98
  arg blue 0.87 sample count 564 strand 47 burst instanced
pdraw particle use gravity_geometry as gravity_outer_edges
  arg layer 0
  arg radius 3.62
  arg begin 0.94
  arg ready 1.92
  arg turn 0.6
  arg red 0.2
  arg green 0.65
  arg blue 1 sample count 564 strand 47 burst instanced`,
  },
  {
    id: 'ticks', poster: 50,
    setup: geometryTemplate,
    source: `# The same template switches edge density for traveling marks.
pdraw particle use gravity_geometry as gravity_core_ticks
  arg layer 2
  arg radius 1.58
  arg begin 0.05
  arg ready 0.84
  arg turn 1.42
  arg red 1
  arg green 0.68
  arg blue 0.31 sample count 132
  let along "(mod(i,samples)+1)/(samples+1)"
  let flux "0.16+0.60*hot"
  let width_gain "0.72+0.43*hot"
  with variable samples 11 burst instanced
pdraw particle use gravity_geometry as gravity_middle_ticks
  arg layer 1
  arg radius 2.6
  arg begin 0.44
  arg ready 1.27
  arg turn -0.83
  arg red 0.22
  arg green 0.98
  arg blue 0.87 sample count 132
  let along "(mod(i,samples)+1)/(samples+1)"
  let flux "0.16+0.60*hot"
  let width_gain "0.72+0.43*hot"
  with variable samples 11 burst instanced
pdraw particle use gravity_geometry as gravity_outer_ticks
  arg layer 0
  arg radius 3.62
  arg begin 0.94
  arg ready 1.92
  arg turn 0.6
  arg red 0.2
  arg green 0.65
  arg blue 1 sample count 132
  let along "(mod(i,samples)+1)/(samples+1)"
  let flux "0.16+0.60*hot"
  let width_gain "0.72+0.43*hot"
  with variable samples 11 burst instanced`,
  },
  {
    id: 'corners', poster: 50,
    setup: geometryTemplate,
    source: `# Eight sign combinations share the live cube transform.
pdraw particle use gravity_geometry as gravity_core_corners
  arg layer 2
  arg radius 1.58
  arg begin 0.05
  arg ready 0.84
  arg turn 1.42
  arg red 1
  arg green 0.68
  arg blue 0.31 sample count 8
  let lx "2*floor(i/4)-1"
  let ly "2*floor(mod(i,4)/2)-1"
  let lz "2*mod(i,2)-1"
  let light_delay "0"
  let out_start "0.54"
  let out_end "0.98"
  let flux "0.62"
  let white_mix "0.92"
  let width_gain "2.20" burst instanced
pdraw particle use gravity_geometry as gravity_middle_corners
  arg layer 1
  arg radius 2.6
  arg begin 0.44
  arg ready 1.27
  arg turn -0.83
  arg red 0.22
  arg green 0.98
  arg blue 0.87 sample count 8
  let lx "2*floor(i/4)-1"
  let ly "2*floor(mod(i,4)/2)-1"
  let lz "2*mod(i,2)-1"
  let light_delay "0"
  let out_start "0.54"
  let out_end "0.98"
  let flux "0.62"
  let white_mix "0.92"
  let width_gain "2.20" burst instanced
pdraw particle use gravity_geometry as gravity_outer_corners
  arg layer 0
  arg radius 3.62
  arg begin 0.94
  arg ready 1.92
  arg turn 0.6
  arg red 0.2
  arg green 0.65
  arg blue 1 sample count 8
  let lx "2*floor(i/4)-1"
  let ly "2*floor(mod(i,4)/2)-1"
  let lz "2*mod(i,2)-1"
  let light_delay "0"
  let out_start "0.54"
  let out_end "0.98"
  let flux "0.62"
  let white_mix "0.92"
  let width_gain "2.20" burst instanced`,
  },
  {
    id: 'grids', poster: 54,
    setup: geometryTemplate,
    source: `# Top and bottom grids arrive after the wireframes.
pdraw particle use gravity_geometry as gravity_middle_grid
  arg layer 1
  arg radius 2.6
  arg begin 0.44
  arg ready 1.27
  arg turn -0.83
  arg red 0.22
  arg green 0.98
  arg blue 0.87 sample count 340
  let lx "run_pos+( (floor(mod(strip,10)/2)-2)/3-run_pos)*mod(strip,2)"
  let ly "2*floor(strip/10)-1"
  let lz "(floor(mod(strip,10)/2)-2)/3+(run_pos-(floor(mod(strip,10)/2)-2)/3)*mod(strip,2)"
  let light_delay "0.34"
  let out_start "0.05"
  let out_end "0.55"
  let flux "0.13+0.060*pow(cos(strip*0.65+2*sec),2)"
  let white_mix "0"
  let width_gain "0.65" strand 17
  with variable samples 17 burst instanced
pdraw particle use gravity_geometry as gravity_outer_grid
  arg layer 0
  arg radius 3.62
  arg begin 0.94
  arg ready 1.92
  arg turn 0.6
  arg red 0.2
  arg green 0.65
  arg blue 1 sample count 340
  let lx "run_pos+( (floor(mod(strip,10)/2)-2)/3-run_pos)*mod(strip,2)"
  let ly "2*floor(strip/10)-1"
  let lz "(floor(mod(strip,10)/2)-2)/3+(run_pos-(floor(mod(strip,10)/2)-2)/3)*mod(strip,2)"
  let light_delay "0.34"
  let out_start "0.05"
  let out_end "0.55"
  let flux "0.13+0.060*pow(cos(strip*0.65+2*sec),2)"
  let white_mix "0"
  let width_gain "0.65" strand 17
  with variable samples 17 burst instanced`,
  },
  {
    id: 'orbit', poster: 59,
    source: `# A phase-based tilted stream with a separate background population.
pdraw particle emitter gravity_orbit at ~ ~7 ~ sample count 800
  let sec "t/1000"
  let ambient "step(565,i)"
  let loop_q "fract(fract(sin((i+1)*12.9898)*43758.5453)+0.145*sec)"
  let orbit_angle "fract(sin((i+1)*78.233)*43758.5453)*2*PI+1.48*sec+3*loop_q"
  let orbit_dist "3.65+2.15*loop_q"
  let alt "(fract(sin((i+1)*37.7)*43758.5453)+fract(sin((i+1)*19.2)*43758.5453)-1)*2.25"
  let ring_x "orbit_dist*cos(orbit_angle)*cos(-0.52)-alt*sin(-0.52)"
  let ring_y "orbit_dist*cos(orbit_angle)*sin(-0.52)+alt*cos(-0.52)"
  let ring_z "orbit_dist*sin(orbit_angle)"
  let sky_y "2*fract(sin((i+1)*34.51)*43758.5453)-1"
  let sky_ang "fract(sin((i+1)*24.2)*43758.5453)*2*PI+sec*0.08"
  let sky_span "5.1+2.45*fract(sin((i+1)*29.39)*43758.5453)"
  let sky_flat "sqrt(1-sky_y*sky_y)*sky_span"
  let show "smoothstep(0.42,1.61,reveal_clock)*(1-smoothstep(0.08,0.76,leave_ticks/30))"
  let glint "0.35+0.65*pow(sin(fract(sin((i+1)*91.2)*43758.5453)*2*PI+sec*1.18),4)"
  let flux "show*glint*(ambient*0.18+(1-ambient)*0.48*pow(sin(PI*loop_q),1.35))"
  let width_gain "(1-ambient)*(0.72+0.60*loop_q)+ambient*(0.53+0.35*fract(sin((i+1)*11.4)*43758.5453))"
  spawn set pos.x "(1-ambient)*(ring_x*cos(0.54)+ring_z*sin(0.54))+ambient*sky_flat*cos(sky_ang)"
  spawn set pos.y "(1-ambient)*ring_y+ambient*0.84*sky_y*sky_span"
  spawn set pos.z "(1-ambient)*(ring_z*cos(0.54)-ring_x*sin(0.54))+ambient*sky_flat*sin(sky_ang)"
  spawn set r "flux*((1-ambient)*(1-0.73*loop_q)+0.29*ambient)"
  spawn set g "flux*(0.71+0.11*loop_q)"
  spawn set b "flux*((1-ambient)*(0.37+0.63*loop_q)+ambient)"
  spawn set scale "width_gain"
  move set pos.x "(1-ambient)*(ring_x*cos(0.54)+ring_z*sin(0.54))+ambient*sky_flat*cos(sky_ang)"
  move set pos.y "(1-ambient)*ring_y+ambient*0.84*sky_y*sky_span"
  move set pos.z "(1-ambient)*(ring_z*cos(0.54)-ring_x*sin(0.54))+ambient*sky_flat*sin(sky_ang)"
  move set r "flux*((1-ambient)*(1-0.73*loop_q)+0.29*ambient)"
  move set g "flux*(0.71+0.11*loop_q)"
  move set b "flux*((1-ambient)*(0.37+0.63*loop_q)+ambient)"
  move set scale "width_gain"
  move set reveal_clock sec
  look texture particledrawing:builtin/keyframe_glow size 0.206 glow additive
  life 126 rate 800
  with variable leave_ticks 0
  with state reveal_clock 0 burst instanced`,
  },
])
