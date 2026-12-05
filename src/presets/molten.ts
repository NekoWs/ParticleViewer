import { project } from './project.ts'

const pourTemplate = `pdraw particle template mcc_pour_path at ~ ~ ~ sample count 1
  with variable lane 0
  with variable wake 0
  let grain_phase "i*2.399963+lane*1.71"
  let flight "clamp((age+wake*0.65*sin(grain_phase)*sin(PI*age/(life-1)))/(life-1),0,1)"
  let phase_angle "lane*2.399963+0.3"
  let spread "sin(PI*flight)"
  let landing_x "0.22*sin(phase_angle+0.5)"
  let landing_z "0.16*cos(phase_angle-0.85)"
  let bank "0.49*cos(phase_angle)+0.12*sin(3.7*lane)"
  let lift "0.55*sin(phase_angle-0.6)"
  let twist "8.7*flight+phase_angle"
  let surface "wake*(0.038+0.086*pow(max(0,cos(grain_phase)),4))*spread"
  let peel "wake*max(0,1-abs(mod(i+2*lane,9)-1))*smoothstep(0.21,0.87,flight)"
  let grain_x "surface*cos(grain_phase+6.4*flight)+0.32*peel*sin(phase_angle+1)"
  let grain_y "surface*sin(grain_phase+5*flight)+0.35*peel*(1-flight)"
  let grain_z "surface*cos(grain_phase-5.2*flight)+0.24*peel*cos(phase_angle)"
  let gauge "1+wake*(0.26*sin(1.77*i+lane)+0.19*cos(2.61*i-lane))"
  let stream_x "-2.35+(2.35+landing_x)*flight+spread*(bank+0.22*sin(twist)+0.07*cos(12*flight-phase_angle))"
  let stream_y "2.8+0.36*flight-3.09*flight*flight+spread*(lift+0.21*cos(twist))+(1-flight)*0.055*sin(phase_angle)"
  let stream_z "0.6+(landing_z-0.6)*flight+spread*(0.44*sin(phase_angle)+0.35*cos(twist)+0.07*sin(13*flight+phase_angle))"
  spawn set position "vec3(stream_x+grain_x,stream_y+grain_y,stream_z+grain_z)"
  spawn set scale "gauge"
  move set position "vec3(stream_x+grain_x,stream_y+grain_y,stream_z+grain_z)"
  look style soft_dot color #FFAE2B glow size 0.12 trail 10 trail_linger 7 trail_width 0.030 2.8 trail_color #FF4F128A #FFE699FF
  life 10`

// Adapted from the ParticleDrawing Molten Cinder Cascade data pack.
export const molten = project('molten',
  'execute as @p run pdraw camera look ~1.1 ~3.2 ~5.7 ~ ~.65 ~ 41 0', [
  {
    id: 'charge', poster: 13,
    source: `# Contracting tilted rivulets collect at ignition.
pdraw particle emitter mcc_charge at ~ ~ ~ sample count 14
  let fraction "clamp(age/22,0,1)"
  let phase_angle "2.399963*i+0.43*sin(1.91*i)"
  let radius "(1.18+0.34*sin(2.48*i+0.7)+0.19*cos(0.91*i))*pow(1-fraction,0.72)+0.035"
  let winding "phase_angle+(3.6+0.65*sin(1.33*i))*fraction+2.7*fraction*fraction+0.16*sin(7*fraction+i)"
  let radial_x "radius*cos(winding)"
  let radial_y "radius*sin(winding)"
  let filament_x "-2.35+1.19*radial_x-0.19*(1-fraction)"
  let filament_y "2.8+0.69*radial_y+0.29*radial_x+0.14*(1-fraction)*sin(1.74*i)"
  let filament_z "0.60+0.70*radial_y-0.22*radial_x+0.14*sin(2*winding+i)*radius"
  let gauge "0.81+0.18*sin(2.93*i)+0.09*cos(i+0.22*age)"
  spawn set position "vec3(filament_x,filament_y,filament_z)"
  spawn set scale "gauge"
  move set position "vec3(filament_x,filament_y,filament_z)"
  move set scale "gauge"
  look style soft_dot glow color #FFE699 size 0.132 trail 7 trail_width 0.035 1.30 trail_linger 3 trail_color #FF4F1295 inherit red_curve 0:1,22:1 green_curve 0:0.45,7:0.68,14:0.78,20:0.95,22:1 blue_curve 0:0.14,7:0.24,14:0.32,20:0.65,22:0.90 alpha_curve 0:0.32,3:0.73,9:0.86,17:0.94,22:1
  life 23 rate 14 max 14 burst`,
  },
  {
    id: 'pour', poster: 29,
    setup: pourTemplate,
    source: `# Six main lanes and two specular filaments share a ballistic template.
pdraw particle use mcc_pour_path as mcc_pour_lead
  with variable lane 0
  look size 0.158
  window 22
  life 9 burst
pdraw particle use mcc_pour_path as mcc_pour_scallop
  with variable lane 1
  look size 0.104
  window 22
  life 11 burst
pdraw particle use mcc_pour_path as mcc_pour_fork
  with variable lane 2
  look size 0.138
  window 23
  life 10 burst
pdraw particle use mcc_pour_path as mcc_pour_curl
  with variable lane 3
  look size 0.081
  window 23
  life 12 burst
pdraw particle use mcc_pour_path as mcc_pour_rill
  with variable lane 4
  look size 0.105
  window 24
  life 10 burst
pdraw particle use mcc_pour_path as mcc_pour_spill
  with variable lane 5
  look size 0.063
  window 24
  life 11 burst
pdraw particle use mcc_pour_path as mcc_pour_lead_glint
  with variable lane 0
  look texture particledrawing:builtin/keyframe_glow size 0.110 color #FFFDF0 additive trail_width 0.018 1.75 trail_color #FFAE2B88 #FFFDF0F0 trail_linger 3
  window 22
  life 9 burst
pdraw particle use mcc_pour_path as mcc_pour_fork_glint
  with variable lane 2
  look texture particledrawing:builtin/keyframe_glow size 0.083 color #FFE699 additive trail_width 0.024 1.75 trail_color #FFAE2B77 #FFE699D8 trail_linger 3
  window 23
  life 10 burst`,
  },
  {
    id: 'droplets', poster: 31,
    setup: pourTemplate,
    source: `# Forty droplets overlap the main pour in small waves.
pdraw particle use mcc_pour_path as mcc_pour_lead_wake
  with variable lane 0
  with variable wake 1 sample count 7 rate 2
  look color #FFE699F2 size 0.096 trail 3 trail_linger 2 trail_width 0.055 0.88 trail_color #FF4F1269 #FFE699DD green_curve 0:0.92,3:1,8:0.82,12:0.57 blue_curve 0:0.70,3:1,8:0.38,12:0.19 alpha_curve 0:0.37,2:0.96,8:0.88,12:0.42
  window 23
  life 9 burst
pdraw particle template mcc_wake_path from emitter mcc_pour_lead_wake
pdraw particle use mcc_wake_path as mcc_pour_scallop_wake
  with variable lane 1 sample count 7
  look size 0.075
  window 23
  life 11 burst
pdraw particle use mcc_wake_path as mcc_pour_fork_wake
  with variable lane 2 sample count 8
  look size 0.091
  window 24
  life 10 burst
pdraw particle use mcc_wake_path as mcc_pour_curl_wake
  with variable lane 3 sample count 6
  look size 0.074
  window 24
  life 12 burst
pdraw particle use mcc_wake_path as mcc_pour_rill_wake
  with variable lane 4 sample count 7
  look size 0.082
  window 25
  life 10 burst
pdraw particle use mcc_wake_path as mcc_pour_spill_wake
  with variable lane 5 sample count 5
  look size 0.072
  window 25
  life 11 burst`,
  },
  {
    id: 'impact', poster: 33,
    source: `# A short white core and slower glare mark contact.
pdraw particle emitter mcc_impact_core at ~ ~0.16 ~
  look texture particledrawing:builtin/keyframe_glow size_world 0.88 0.72 color #FFFDF0 glow additive size_curve 0:0.58,1:1,2:0.92,3:0.66,4:0 alpha_curve 0:0.77,1:1,2:0.97,3:0.54,4:0 green_curve 0:1,3:0.909 blue_curve 0:1,3:0.638
  life 5
  window 30 until 31 burst
pdraw particle emitter mcc_impact_glare at ~0.10 ~0.135 ~-0.03
  look texture particledrawing:builtin/keyframe_glow size_world 1.76 0.46 color #FFAE2B glow additive size_curve 0:0.48,2:1,6:0.63,8:0 alpha_curve 0:0.48,2:0.95,4:0.72,8:0
  life 9
  window 30 until 31 burst`,
  },
  {
    id: 'splash', poster: 36,
    source: `# The timed spark launches are preserved with a flat preview cutoff.
pdraw particle emitter mcc_spark_first at ~ ~ ~ sample count 9
  let grain "i+0"
  let bearing "grain*2.39996323+0.48*sin(grain*1.11)+0.36*sin(grain*0.71+0.6)"
  let speedh "0.081+0.035*sin(grain*1.31+0.41)+0.021*cos(grain*2.17+0.7)"
  let quench "life-3+1.8*sin(grain*1.03)+1.1*cos(grain*2.11)"
  spawn "vec3(0.082*cos(bearing)+0.05*sin(grain*0.78),0.10+0.041*(1+sin(grain*1.34)),0.063*sin(bearing))"
  spawn set velocity "vec3(0.032+speedh*cos(bearing),max(0.155,0.217+0.047*sin(grain*1.73+1)+0.026*cos(grain*0.71+0.87)),-0.012+speedh*0.68*sin(bearing))"
  spawn set ay -0.018
  spawn set scale "clamp(1+0.285*sin(grain*1.97+0.39)+0.155*cos(grain*0.91),0.58334,1.41666)"
  move set a "clamp((quench-age)/6,0,1)"
  kill "age>=quench || (age>2 && pos.y<-.18)"
  life 57
  window 30 until 31 rate 9 max 9
  look style soft_dot size 0.06 color #FFFDF0 glow additive stretch 3.85 trail 3 trail_width 0.025 0.45 trail_color inherit inherit trail_linger 2 red_curve 0:1,20:1,44:0.47843 green_curve 0:1,1:0.90909,6:0.68775,20:0.31225,44:0.07905 blue_curve 0:1,1:0.63750,6:0.17917,20:0.075,44:0.03333 alpha_curve 0:0.61,1:0.94,20:0.88,44:0.80,57:0 burst
pdraw particle emitter mcc_spark_low at ~ ~ ~ sample count 13
  let grain "i+9"
  let bearing "grain*2.39996323+0.48*sin(grain*1.11)+0.36*sin(grain*0.71+0.6)"
  let speedh "0.084+0.035*sin(grain*1.31+0.41)+0.021*cos(grain*2.17+0.7)"
  let quench "life-3+1.8*sin(grain*1.03)+1.1*cos(grain*2.11)"
  spawn "vec3(0.082*cos(bearing)+0.05*sin(grain*0.78),0.10+0.041*(1+sin(grain*1.34)),0.063*sin(bearing))"
  spawn set velocity "vec3(0.032+speedh*cos(bearing),max(0.155,0.165+0.047*sin(grain*1.73+1)+0.026*cos(grain*0.71+0.87)),-0.012+speedh*0.68*sin(bearing))"
  spawn set ay -0.0185
  spawn set scale "clamp(1+0.285*sin(grain*1.97+0.39)+0.155*cos(grain*0.91),0.58334,1.41666)"
  move set a "clamp((quench-age)/6,0,1)"
  kill "age>=quench || (age>2 && pos.y<-.18)"
  life 50
  window 30 until 31 rate 13 max 13
  look style soft_dot size 0.06 color #FFFDF0 glow stretch 2.66 red_curve 0:1,16:1,37:0.47843 green_curve 0:1,1:0.90909,4:0.68775,16:0.31225,37:0.07905 blue_curve 0:1,1:0.63750,4:0.17917,16:0.075,37:0.03333 alpha_curve 0:0.61,1:0.94,16:0.88,37:0.80,50:0 burst
pdraw particle emitter mcc_spark_broad at ~ ~ ~ sample count 14
  let grain "i+22"
  let bearing "grain*2.39996323+0.48*sin(grain*1.11)+0.36*sin(grain*0.71+0.6)"
  let speedh "0.102+0.035*sin(grain*1.31+0.41)+0.021*cos(grain*2.17+0.7)"
  let quench "life-3+1.8*sin(grain*1.03)+1.1*cos(grain*2.11)"
  spawn "vec3(0.082*cos(bearing)+0.05*sin(grain*0.78),0.10+0.041*(1+sin(grain*1.34)),0.063*sin(bearing))"
  spawn set velocity "vec3(0.032+speedh*cos(bearing),max(0.155,0.186+0.047*sin(grain*1.73+1)+0.026*cos(grain*0.71+0.87)),-0.012+speedh*0.68*sin(bearing))"
  spawn set ay -0.0198
  spawn set scale "clamp(1+0.285*sin(grain*1.97+0.39)+0.155*cos(grain*0.91),0.58334,1.41666)"
  move set a "clamp((quench-age)/6,0,1)"
  kill "age>=quench || (age>2 && pos.y<-.18)"
  life 58
  window 31 until 32 rate 14 max 14
  look style soft_dot size 0.06 color #FFFDF0 glow stretch 3.15 red_curve 0:1,16:1,45:0.47843 green_curve 0:1,1:0.90909,4:0.68775,16:0.31225,45:0.07905 blue_curve 0:1,1:0.63750,4:0.17917,16:0.075,45:0.03333 alpha_curve 0:0.61,1:0.94,16:0.88,45:0.80,58:0 burst
pdraw particle emitter mcc_spark_split at ~ ~ ~ sample count 12
  let grain "i+36"
  let bearing "grain*2.39996323+0.48*sin(grain*1.11)+0.36*sin(grain*0.71+0.6)"
  let speedh "0.104+0.035*sin(grain*1.31+0.41)+0.021*cos(grain*2.17+0.7)"
  let quench "life-3+1.8*sin(grain*1.03)+1.1*cos(grain*2.11)"
  spawn "vec3(0.082*cos(bearing)+0.05*sin(grain*0.78),0.10+0.041*(1+sin(grain*1.34)),0.063*sin(bearing))"
  spawn set velocity "vec3(0.032+speedh*cos(bearing),max(0.155,0.208+0.047*sin(grain*1.73+1)+0.026*cos(grain*0.71+0.87)),-0.012+speedh*0.68*sin(bearing))"
  spawn set ay -0.0188
  spawn set scale "clamp(1+0.285*sin(grain*1.97+0.39)+0.155*cos(grain*0.91),0.58334,1.41666)"
  move set a "clamp((quench-age)/6,0,1)"
  kill "age>=quench || (age>2 && pos.y<-.18)"
  life 61
  window 31 until 32 rate 12 max 12
  look style soft_dot size 0.06 color #FFFDF0 glow stretch 3.55 trail 2 trail_width 0.025 0.45 trail_color inherit inherit trail_linger 2 red_curve 0:1,20:1,48:0.47843 green_curve 0:1,1:0.90909,4:0.68775,20:0.31225,48:0.07905 blue_curve 0:1,1:0.63750,4:0.17917,20:0.075,48:0.03333 alpha_curve 0:0.61,1:0.94,20:0.88,48:0.80,61:0 burst
pdraw particle emitter mcc_spark_scales at ~ ~ ~ sample count 17
  let grain "i+48"
  let bearing "grain*2.39996323+0.48*sin(grain*1.11)+0.36*sin(grain*0.71+0.6)"
  let speedh "0.074+0.035*sin(grain*1.31+0.41)+0.021*cos(grain*2.17+0.7)"
  let quench "life-3+1.8*sin(grain*1.03)+1.1*cos(grain*2.11)"
  spawn "vec3(0.082*cos(bearing)+0.05*sin(grain*0.78),0.10+0.041*(1+sin(grain*1.34)),0.063*sin(bearing))"
  spawn set velocity "vec3(0.032+speedh*cos(bearing),max(0.155,0.18+0.047*sin(grain*1.73+1)+0.026*cos(grain*0.71+0.87)),-0.012+speedh*0.68*sin(bearing))"
  spawn set ay -0.019
  spawn set scale "clamp(1+0.285*sin(grain*1.97+0.39)+0.155*cos(grain*0.91),0.58334,1.41666)"
  move set a "clamp((quench-age)/6,0,1)"
  kill "age>=quench || (age>2 && pos.y<-.18)"
  life 54
  window 32 until 33 rate 17 max 17
  look style soft_dot size 0.06 color #FFFDF0 glow stretch 2.82 red_curve 0:1,16:1,41:0.47843 green_curve 0:1,1:0.90909,4:0.68775,16:0.31225,41:0.07905 blue_curve 0:1,1:0.63750,4:0.17917,16:0.075,41:0.03333 alpha_curve 0:0.61,1:0.94,16:0.88,41:0.80,54:0 burst
pdraw particle emitter mcc_spark_needle at ~ ~ ~ sample count 10
  let grain "i+65"
  let bearing "grain*2.39996323+0.48*sin(grain*1.11)+0.36*sin(grain*0.71+0.6)"
  let speedh "0.09+0.035*sin(grain*1.31+0.41)+0.021*cos(grain*2.17+0.7)"
  let quench "life-3+1.8*sin(grain*1.03)+1.1*cos(grain*2.11)"
  spawn "vec3(0.082*cos(bearing)+0.05*sin(grain*0.78),0.10+0.041*(1+sin(grain*1.34)),0.063*sin(bearing))"
  spawn set velocity "vec3(0.032+speedh*cos(bearing),max(0.155,0.212+0.047*sin(grain*1.73+1)+0.026*cos(grain*0.71+0.87)),-0.012+speedh*0.68*sin(bearing))"
  spawn set ay -0.0196
  spawn set scale "clamp(1+0.285*sin(grain*1.97+0.39)+0.155*cos(grain*0.91),0.58334,1.41666)"
  move set a "clamp((quench-age)/6,0,1)"
  kill "age>=quench || (age>2 && pos.y<-.18)"
  life 63
  window 32 until 33 rate 10 max 10
  look style soft_dot size 0.06 color #FFFDF0 glow additive stretch 4 trail 4 trail_width 0.025 0.45 trail_color inherit inherit trail_linger 2 red_curve 0:1,20:1,50:0.47843 green_curve 0:1,1:0.90909,6:0.68775,20:0.31225,50:0.07905 blue_curve 0:1,1:0.63750,6:0.17917,20:0.075,50:0.03333 alpha_curve 0:0.61,1:0.94,20:0.88,50:0.80,63:0 burst
pdraw particle emitter mcc_spark_skate at ~ ~ ~ sample count 11
  let grain "i+75"
  let bearing "grain*2.39996323+0.48*sin(grain*1.11)+0.36*sin(grain*0.71+0.6)"
  let speedh "0.09+0.035*sin(grain*1.31+0.41)+0.021*cos(grain*2.17+0.7)"
  let quench "life-3+1.8*sin(grain*1.03)+1.1*cos(grain*2.11)"
  spawn "vec3(0.082*cos(bearing)+0.05*sin(grain*0.78),0.10+0.041*(1+sin(grain*1.34)),0.063*sin(bearing))"
  spawn set velocity "vec3(0.032+speedh*cos(bearing),max(0.155,0.166+0.047*sin(grain*1.73+1)+0.026*cos(grain*0.71+0.87)),-0.012+speedh*0.68*sin(bearing))"
  spawn set ay -0.0185
  spawn set scale "clamp(1+0.285*sin(grain*1.97+0.39)+0.155*cos(grain*0.91),0.58334,1.41666)"
  move set a "clamp((quench-age)/6,0,1)"
  kill "age>=quench || (age>2 && pos.y<-.18)"
  life 53
  window 33 until 34 rate 11 max 11
  look style soft_dot size 0.06 color #FFFDF0 glow stretch 2.5 red_curve 0:1,16:1,40:0.47843 green_curve 0:1,1:0.90909,4:0.68775,16:0.31225,40:0.07905 blue_curve 0:1,1:0.63750,4:0.17917,16:0.075,40:0.03333 alpha_curve 0:0.61,1:0.94,16:0.88,40:0.80,53:0 burst
pdraw particle emitter mcc_spark_last at ~ ~ ~ sample count 10
  let grain "i+86"
  let bearing "grain*2.39996323+0.48*sin(grain*1.11)+0.36*sin(grain*0.71+0.6)"
  let speedh "0.079+0.035*sin(grain*1.31+0.41)+0.021*cos(grain*2.17+0.7)"
  let quench "life-3+1.8*sin(grain*1.03)+1.1*cos(grain*2.11)"
  spawn "vec3(0.082*cos(bearing)+0.05*sin(grain*0.78),0.10+0.041*(1+sin(grain*1.34)),0.063*sin(bearing))"
  spawn set velocity "vec3(0.032+speedh*cos(bearing),max(0.155,0.2+0.047*sin(grain*1.73+1)+0.026*cos(grain*0.71+0.87)),-0.012+speedh*0.68*sin(bearing))"
  spawn set ay -0.0185
  spawn set scale "clamp(1+0.285*sin(grain*1.97+0.39)+0.155*cos(grain*0.91),0.58334,1.41666)"
  move set a "clamp((quench-age)/6,0,1)"
  kill "age>=quench || (age>2 && pos.y<-.18)"
  life 60
  window 34 until 35 rate 10 max 10
  look style soft_dot size 0.06 color #FFFDF0 glow stretch 3.06 red_curve 0:1,16:1,47:0.47843 green_curve 0:1,1:0.90909,4:0.68775,16:0.31225,47:0.07905 blue_curve 0:1,1:0.63750,4:0.17917,16:0.075,47:0.03333 alpha_curve 0:0.61,1:0.94,16:0.88,47:0.80,60:0 burst`,
  },
  {
    id: 'slag', poster: 51,
    source: `# Smoke sheets and cooled seams hold the landing area.
pdraw particle emitter mcc_low_smoke at ~ ~0.15 ~ sample count 13
  let phase "2.39996*i+0.36*cos(i*5.21)"
  let reach "(0.14+1.62*(1-exp(-age/11)))*(0.82+0.36*cos(phase)+0.14*sin(5.17*i))"
  spawn vec3(0.13*cos(phase),0.024,0.10*sin(phase))
  spawn set scale "0.87+0.24*sin(3.57*i)"
  move set x "reach*cos(phase)+0.018*age"
  move set y "0.047+0.009*age+0.020*sin(0.16*age+phase)"
  move set z "0.72*reach*sin(phase)-0.011*age"
  look style soft_dot glow size_world 1.39 0.60 color #FF4F1238 soft 2.0 depth_fade 0.13 red_curve 0:1,32:0.479 green_curve 0:1,32:0.253 blue_curve 0:1,32:0.444 size_curve 0:0.44,9:1,32:1.62 alpha_curve 0:0,3:0.85,9:1,18:0.62,32:0
  life 33 rate 4
  window 31 until 35 burst
pdraw particle emitter mcc_melt_beads at ~ ~0.042 ~ sample count 17
  let phase "2.39996*i+0.38*sin(4.61*i)"
  let runout "0.13+0.72*pow(0.5+0.5*sin(i*3.73+1.6),2)"
  let sweep "(1-exp(-age/4.2))*runout"
  spawn vec3(0.05*cos(phase),0,0.05*sin(phase))
  spawn set scale "0.55+0.76*pow(0.5+0.5*sin(3.83*i+0.9),2)"
  move set x "initial.pos.x+sweep*(0.62+cos(phase))"
  move set z "initial.pos.z+sweep*(0.58*sin(phase)-0.23)"
  look style soft_dot size_world 0.34 0.095 glow color #FFAE2B green_curve 0:1,6:0.78,21:0.454,63:0.115 blue_curve 0:1,6:0.76,21:0.419,63:0.186 red_curve 0:1,22:1,63:0.479 alpha_curve 0:0.62,4:0.91,23:0.88,45:0.73,57:0.39,64:0 size_curve 0:0.58,5:1,39:0.94,64:0.58
  life 65 rate 6
  window 31 until 34 burst
pdraw particle emitter mcc_slag_seams at ~ ~0.068 ~ sample count 24
  let lane "floor(i/8)"
  let tip "(i-8*lane)/7"
  let spread "(0.16+0.84*(1-exp(-age/4.8)))*tip"
  let bend "0.15*sin(5*tip+1.9*lane)+0.052*sin(13*tip+lane)"
  spawn vec3(0.11+0.12*tip,0,(lane-1)*0.071)
  spawn set scale "0.70+0.23*sin(4.1*i+0.6)+0.46*(1-tip)"
  move set x "0.11+spread*(1.25-0.27*lane)+0.12*sin(2.4*lane)*tip"
  move set z "(lane-1)*0.071+spread*((lane-1)*0.38-0.18+bend)"
  look style soft_dot glow size_world 0.32 0.115 color #FFAE2B green_curve 0:1,8:0.73,26:0.454,62:0.33,86:0.115 blue_curve 0:1,8:0.72,26:0.419,62:0.32,86:0.186 red_curve 0:1,36:1,62:0.90,86:0.479 alpha_curve 0:0.42,3:0.91,17:0.95,39:0.64,46:0.87,54:0.58,61:0.73,70:0.43,76:0.55,83:0.18,87:0 size_curve 0:0.48,6:1,41:0.94,69:0.83,87:0.56
  life 88 rate 8
  window 31 until 34 burst`,
  },
  {
    id: 'updraft', poster: 79,
    source: `# Cooling embers rise in an uneven, seeded breeze.
pdraw particle emitter mcc_updraft at ~ ~0.15 ~ sample count 36
  let phase "2.399963*i+0.21*sin(3.31*i)"
  let pocket "0.23+1.17*pow(0.5+0.5*sin(4.47*i+0.92),1.5)"
  let lift "2.12+1.23*(0.5+0.5*cos(3.47*i+0.75))"
  let flight "age/57"
  let eddy "0.078+0.029*sin(3.84*i+0.6)"
  let drift_x "0.59*flight+0.19*(sin(phase+age*eddy)-sin(phase))+0.061*(sin(i+age*0.161)-sin(i))"
  let drift_z "-0.23*flight+0.17*(cos(phase+age*0.073)-cos(phase))+0.049*(sin(phase+age*0.137)-sin(phase))"
  let coal "clamp(0.02+0.43*(0.5+0.5*sin(3.83*i))+0.51*pow(flight,2.3),0,1)"
  let shimmer "0.66+0.34*pow(0.5+0.5*sin(phase+age*(0.30+0.055*sin(i))+0.81*sin(1.8*i+0.108*age)),1.7)"
  spawn vec3(0.18+pocket*(0.48+0.83*cos(phase)),0.03+0.075*(0.5+0.5*cos(phase)),pocket*(0.59*sin(phase)-0.28))
  spawn set scale "0.72+0.62*(0.5+0.5*sin(i*4.37+1.8))"
  spawn set r "1-0.52157*coal"
  spawn set g "0.30980-0.23137*coal"
  spawn set b "0.07059-0.03922*coal"
  spawn set a "shimmer"
  move set x "initial.pos.x+drift_x"
  move set y "initial.pos.y+lift*flight*(1.32-0.32*flight)"
  move set z "initial.pos.z+drift_z"
  move set r "1-0.52157*coal"
  move set g "0.30980-0.23137*coal"
  move set b "0.07059-0.03922*coal"
  move set a "shimmer"
  look style soft_dot glow size_world 0.100 0.130 alpha_curve 0:0.20,3:0.94,9:1,47:1,52:0.91,55:0.56,57:0 size_curve 0:0.86,5:1,45:0.97,53:0.88,57:0.66
  life 58 rate 2 max 36
  window 55 until 73 burst`,
  },
])
