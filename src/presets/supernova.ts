import { project } from './project.ts'

// Adapted from the ParticleDrawing Supernova Impact data pack.
export const supernova = project('supernova',
  'execute as @p run pdraw camera look ~9 ~12 ~24 ~ ~8 ~ 41 0', [
  {
    id: 'core', poster: 16,
    camera: 'execute as @p run pdraw camera look ~3 ~10 ~8 ~ ~8 ~ 38 0',
    source: `# The rotating gold core contracts before ignition.
pdraw particle emitter nova_core at ~ ~8 ~ sample count 1365
  let sec "t/1000"
  let envelope "smoothstep(0.10,0.68,sec)*(1-smoothstep(5.64,6.34,sec))"
  let ring "floor(i/105)"
  let theta "2*PI*mod(i,105)/104"
  let squeeze "smoothstep(0.57,1.04,sec)"
  let charge "smoothstep(0.74,1.00,sec)*(1-smoothstep(1.05,1.25,sec))"
  let pre_spin "clamp(sec-0.47,0,0.61)"
  let radius "1.77-1.45*squeeze+0.21*smoothstep(1.08,1.43,sec)"
  let tilt "0.33+0.39*ring+0.12*squeeze*sin(0.9*ring)"
  let yaw "0.77*ring+1.17*sec+3.8*pre_spin*pre_spin+1.7*max(0,sec-1.08)"
  let flat_x "radius*cos(theta)"
  let flat_z "radius*sin(theta)"
  let beat "0.32+0.68*pow(0.5+0.5*cos(2*PI*(0.14*ring-0.84*sec-1.45*pre_spin*pre_spin)+theta),5)"
  let brightness "(0.23+0.48*(1-squeeze)+0.43*charge)*beat*(1-0.57*smoothstep(1.25,2.95,sec))"
  let light_out "clamp(brightness*envelope,0,1)"
  spawn set pos.x "flat_x*cos(yaw)+flat_z*cos(tilt)*sin(yaw)"
  spawn set pos.y "-flat_z*sin(tilt)"
  spawn set pos.z "flat_z*cos(tilt)*cos(yaw)-flat_x*sin(yaw)"
  spawn set scale "0.40+0.67*(1-squeeze)+0.33*charge"
  spawn set r "light_out*(1.000+(-0.170)*(0.28+0.46*beat+0.25*charge))"
  spawn set g "light_out*(0.850+(0.100)*(0.28+0.46*beat+0.25*charge))"
  spawn set b "light_out*(0.490+(0.510)*(0.28+0.46*beat+0.25*charge))"
  move set pos.x "flat_x*cos(yaw)+flat_z*cos(tilt)*sin(yaw)"
  move set pos.y "-flat_z*sin(tilt)"
  move set pos.z "flat_z*cos(tilt)*cos(yaw)-flat_x*sin(yaw)"
  move set scale "0.40+0.67*(1-squeeze)+0.33*charge"
  move set r "light_out*(1.000+(-0.170)*(0.28+0.46*beat+0.25*charge))"
  move set g "light_out*(0.850+(0.100)*(0.28+0.46*beat+0.25*charge))"
  move set b "light_out*(0.490+(0.510)*(0.28+0.46*beat+0.25*charge))"
  look texture particledrawing:builtin/keyframe_glow size 0.245 glow additive strand 105
  life 129 rate 1365 max 1365 burst instanced`,
  },
  {
    id: 'flash', poster: 22,
    camera: 'execute as @p run pdraw camera look ~3 ~10 ~8 ~ ~8 ~ 38 0',
    source: `# The two sprites peak just after the ignition clock.
pdraw particle emitter nova_flash at ~ ~8 ~ sample count 2
  let sec "t/1000"
  let envelope "smoothstep(0.10,0.68,sec)*(1-smoothstep(5.64,6.34,sec))"
  let since "max(0,sec-1.04)"
  let flash_on "smoothstep(0.975,1.065,sec)"
  let decay "1-smoothstep(1.075+0.03*i,1.24+0.10*i,sec)"
  let brightness "flash_on*decay*(1-0.56*i)"
  let light_out "clamp(brightness*envelope,0,1)"
  spawn set pos.x "0"
  spawn set pos.y "0"
  spawn set pos.z "0"
  spawn set scale "(0.38+1.62*smoothstep(0,0.25,since))*(1+1.4*i)"
  spawn set r "light_out*(1-0.16*i)"
  spawn set g "light_out*(0.93-0.36*i)"
  spawn set b "light_out*(0.74-0.51*i)"
  move set pos.x "0"
  move set pos.y "0"
  move set pos.z "0"
  move set scale "(0.38+1.62*smoothstep(0,0.25,since))*(1+1.4*i)"
  move set r "light_out*(1-0.16*i)"
  move set g "light_out*(0.93-0.36*i)"
  move set b "light_out*(0.74-0.51*i)"
  look texture particledrawing:builtin/keyframe_glow size 1.45 glow additive
  life 129 rate 2 max 2 burst instanced`,
  },
  {
    id: 'shock', poster: 29,
    source: `# Three distinct tilted fronts depart in quick succession.
pdraw particle emitter nova_shock at ~ ~8 ~ sample count 387
  let sec "t/1000"
  let envelope "smoothstep(0.10,0.68,sec)*(1-smoothstep(5.64,6.34,sec))"
  let wave "floor(i/129)"
  let theta "2*PI*mod(i,129)/128"
  let lead "sec-1.04-0.075*wave"
  let sweep "max(0,lead)"
  let radius "(0.46+8.7*(1-exp(-4.75*sweep)))*(1+0.031*sin(7*theta-11*sweep+2*wave))"
  let tilt "0.24+0.56*wave+0.23*sweep"
  let yaw "0.63+1.59*wave-0.72*sweep"
  let flat_x "radius*cos(theta)"
  let flat_z "radius*sin(theta)"
  let crest "0.64+0.36*pow(0.5+0.5*cos(5*theta-13*sweep+wave),5)"
  let brightness "(0.91-0.16*wave)*smoothstep(0,0.085,lead)*(1-smoothstep(0.23,0.73,lead))*crest"
  let light_out "clamp(brightness*envelope,0,1)"
  spawn set pos.x "flat_x*cos(yaw)+flat_z*cos(tilt)*sin(yaw)"
  spawn set pos.y "-flat_z*sin(tilt)"
  spawn set pos.z "flat_z*cos(tilt)*cos(yaw)-flat_x*sin(yaw)"
  spawn set scale "0.88+0.22*crest-0.40*smoothstep(0.1,0.72,sweep)"
  spawn set r "light_out*(1.000+(-0.450)*(0.32*wave+0.18*smoothstep(0,0.4,sweep)))"
  spawn set g "light_out*(0.760+(0.140)*(0.32*wave+0.18*smoothstep(0,0.4,sweep)))"
  spawn set b "light_out*(0.340+(0.660)*(0.32*wave+0.18*smoothstep(0,0.4,sweep)))"
  move set pos.x "flat_x*cos(yaw)+flat_z*cos(tilt)*sin(yaw)"
  move set pos.y "-flat_z*sin(tilt)"
  move set pos.z "flat_z*cos(tilt)*cos(yaw)-flat_x*sin(yaw)"
  move set scale "0.88+0.22*crest-0.40*smoothstep(0.1,0.72,sweep)"
  move set r "light_out*(1.000+(-0.450)*(0.32*wave+0.18*smoothstep(0,0.4,sweep)))"
  move set g "light_out*(0.760+(0.140)*(0.32*wave+0.18*smoothstep(0,0.4,sweep)))"
  move set b "light_out*(0.340+(0.660)*(0.32*wave+0.18*smoothstep(0,0.4,sweep)))"
  look texture particledrawing:builtin/keyframe_glow size 0.27 glow additive strand 129
  life 129 rate 387 max 387 burst instanced`,
  },
  {
    id: 'jets', poster: 39,
    source: `# Warp the authored set of jet directions into advancing strips.
pdraw particle pointset define nova_axes_0 formula 714 "i<357?i<168?i<84?i<42?i<21?vec3(0.085387,-0.317079,0.944548):(vec3(-0.555842,-0.108961,-0.824116)):(i<63?vec3(0.803351,-0.177321,0.568494):(vec3(-0.325207,-0.925606,0.193634))):(i<126?i<105?vec3(0.069914,-0.752054,0.655383):(vec3(-0.925732,0.199929,-0.321012)):(i<147?vec3(0.918367,0.163415,0.360414):(vec3(0.568751,-0.576160,-0.586994)))):(i<252?i<210?i<189?vec3(-0.381774,0.906514,0.180226):(vec3(-0.211592,-0.567515,0.795711)):(i<231?vec3(-0.568896,-0.213918,0.794101):(vec3(-0.743218,0.417407,0.522875))):(i<294?i<273?vec3(-0.591176,-0.719008,-0.365430):(vec3(0.066426,-0.811127,0.581085)):(i<315?vec3(-0.658499,0.040683,0.751481):(i<336?vec3(0.925158,-0.318336,0.206747):(vec3(0.836830,0.409386,0.363481)))))):(i<525?i<441?i<399?i<378?vec3(-0.305065,-0.947166,-0.099059):(vec3(-0.628404,0.417821,0.656151)):(i<420?vec3(0.287442,-0.076796,0.954714):(vec3(-0.337316,0.938385,0.075182))):(i<483?i<462?vec3(-0.130922,0.341059,-0.930880):(vec3(-0.333342,-0.318939,-0.887221)):(i<504?vec3(-0.093908,-0.473585,0.875727):(vec3(-0.969226,-0.114475,0.217936)))):(i<609?i<567?i<546?vec3(-0.373233,0.676224,0.635152):(vec3(-0.580348,-0.071391,-0.811233)):(i<588?vec3(-0.213128,-0.632312,0.744820):(vec3(-0.055191,-0.826080,0.560844))):(i<651?i<630?vec3(-0.233715,0.140548,0.962093):(vec3(0.311833,0.764650,-0.563978)):(i<672?vec3(-0.184397,-0.963386,-0.194641):(i<693?vec3(-0.561859,0.786788,-0.255497):(vec3(-0.606667,-0.774265,-0.180193)))))))"
pdraw particle pointset define nova_axes_1 formula 714 "i<357?i<168?i<84?i<42?i<21?vec3(0.157237,0.452334,0.877878):(vec3(0.977417,0.202497,0.060416)):(i<63?vec3(-0.150331,-0.509933,0.846976):(vec3(-0.504093,0.854137,-0.127830))):(i<126?i<105?vec3(-0.638167,0.633537,-0.437463):(vec3(-0.600467,-0.638975,-0.480782)):(i<147?vec3(0.767541,-0.585404,0.261119):(vec3(-0.853495,-0.199888,0.481240)))):(i<252?i<210?i<189?vec3(0.030369,0.604216,0.796242):(vec3(0.789245,-0.411326,0.455964)):(i<231?vec3(0.870114,0.145289,0.470949):(vec3(0.146338,0.624411,-0.767265))):(i<294?i<273?vec3(0.552223,0.464469,-0.692328):(vec3(0.289263,0.955132,0.063632)):(i<315?vec3(0.976954,-0.211339,-0.029948):(i<336?vec3(0.609976,0.139545,-0.780036):(vec3(-0.141297,-0.160347,-0.976895)))))):(i<525?i<441?i<399?i<378?vec3(0.216432,0.431589,-0.875722):(vec3(-0.642554,-0.172888,0.746481)):(i<420?vec3(-0.572829,0.084785,0.815278):(vec3(0.771545,-0.597441,-0.218591))):(i<483?i<462?vec3(-0.584255,-0.340834,0.736531):(vec3(0.859581,0.164230,-0.483889)):(i<504?vec3(-0.444638,0.887602,-0.120253):(vec3(0.556030,0.371750,-0.743392)))):(i<609?i<567?i<546?vec3(-0.953194,-0.302359,0.000644):(vec3(-0.207459,0.928510,0.307943)):(i<588?vec3(-0.295117,0.097699,0.950453):(vec3(-0.555563,0.333381,-0.761713))):(i<651?i<630?vec3(-0.044790,-0.040753,0.998165):(vec3(0.143439,-0.942320,0.302422)):(i<672?vec3(0.241468,0.953687,0.179374):(i<693?vec3(-0.511157,0.845565,0.154071):(vec3(0.178009,0.630252,-0.755709)))))))"
pdraw particle pointset combine nova_axes_0 sequence nova_axes_1 as nova_axes
pdraw particle emitter nova_jets at ~ ~8 ~ sample pointset nova_axes
  let sec "t/1000"
  let envelope "smoothstep(0.10,0.68,sec)*(1-smoothstep(5.64,6.34,sec))"
  let jet "floor(i/21)"
  let tail "mod(i,21)/20"
  let delay "0.11*(0.5+0.5*sin(jet*2.39996))"
  let flight "max(0,sec-1.04-delay)"
  let reach "0.61*(1-exp(-3.12*flight))+0.39*(1-exp(-0.80*flight))"
  let flex "exp(-0.47*flight)*smoothstep(0.03,0.23,flight)"
  let bend "sin(11*tail-7.2*flight+jet*2.39996)"
  let dist "(0.52+(5.4+0.82*sin(jet*4.7))*reach)*tail+0.16*tail*flex*bend"
  let curl "tail*tail*(0.69*(1-exp(-1.84*flight))+0.48*flight+0.42*flex*bend)*(1+0.32*sin(jet))"
  let sway "0.36*tail*tail*flex*sin(8*tail-9*flight+jet*1.73)"
  let flat_x "sx*dist+(0.25*sy-sz)*curl+sy*sway"
  let flat_z "sz*dist+(sx-0.19*sy)*curl-0.4*sy*sway"
  let yaw "0.36*sec+0.77*(1-exp(-1.47*flight))"
  let tip "max(0,sin(PI*tail))"
  let packet "pow(0.5+0.5*cos(2*PI*(1.38*tail-1.95*flight)+jet*2.39996),6)"
  let front "exp(-30*pow(tail-min(1.5,3.6*flight),2))"
  let heat "clamp(1-tail+0.47*packet+0.22*front,0,1)"
  let reveal "smoothstep(0.015,0.12,flight)*smoothstep(-0.17,0.02,3.8*flight-tail)"
  let brightness "reveal*(1-smoothstep(2.65+2*delay,5.37,sec))*(0.22+0.39*heat+0.32*packet+0.40*front)*pow(tip,0.58)"
  let light_out "clamp(brightness*envelope,0,1)"
  spawn set pos.x "flat_x*cos(yaw)+flat_z*sin(yaw)"
  spawn set pos.y "sy*dist+(0.19*sz-0.25*sx)*curl+(0.4*sz-sx)*sway"
  spawn set pos.z "flat_z*cos(yaw)-flat_x*sin(yaw)"
  spawn set scale "0.61+0.48*tail+0.29*packet+0.24*front"
  spawn set r "light_out*(0.200+(0.800)*(heat))"
  spawn set g "light_out*(0.650+(-0.110)*(heat))"
  spawn set b "light_out*(1.000+(-0.810)*(heat))"
  move set pos.x "flat_x*cos(yaw)+flat_z*sin(yaw)"
  move set pos.y "sy*dist+(0.19*sz-0.25*sx)*curl+(0.4*sz-sx)*sway"
  move set pos.z "flat_z*cos(yaw)-flat_x*sin(yaw)"
  move set scale "0.61+0.48*tail+0.29*packet+0.24*front"
  move set r "light_out*(0.200+(0.800)*(heat))"
  move set g "light_out*(0.650+(-0.110)*(heat))"
  move set b "light_out*(1.000+(-0.810)*(heat))"
  look texture particledrawing:builtin/keyframe_glow size 0.225 glow additive strand 21
  life 129 rate 1428 max 1428 burst instanced`,
  },
  {
    id: 'shell', poster: 51,
    source: `# A staggered shell rebounds while highlights travel along its rings.
pdraw particle emitter nova_shell at ~ ~8 ~ sample count 1179
  let sec "t/1000"
  let envelope "smoothstep(0.10,0.68,sec)*(1-smoothstep(5.64,6.34,sec))"
  let ring "floor(i/131)"
  let theta "2*PI*mod(i,131)/130"
  let lead "sec-1.04-0.065*ring"
  let since "max(0,lead)"
  let reach "0.51*(1-exp(-2.50*since))+0.49*(1-exp(-0.74*since))"
  let rebound "smoothstep(0.10,0.41,since)*exp(-1.25*since)*sin(8.7*since-0.34*ring)"
  let ripple "0.028*sin(10*theta+ring+3.7*sec)+0.060*exp(-0.91*since)*sin(6*theta-8.4*since+ring)"
  let radius "(0.91+6.25*reach+0.59*rebound)*(1+ripple)"
  let tilt "0.47*ring+0.15*sin(3.2*since+ring)*exp(-0.53*since)"
  let yaw "0.85*ring+(0.52-0.12*mod(ring,3))*sec+0.64*(1-exp(-1.29*since))"
  let flat_x "radius*cos(theta)"
  let flat_z "radius*sin(theta)"
  let crest "pow(0.5+0.5*cos(3*theta-(8.8-0.38*ring)*since+ring),5)"
  let echo "pow(0.5+0.5*cos(5*theta+6.2*since-1.8*ring),7)"
  let brightness "smoothstep(0.02,0.27,lead)*(1-smoothstep(3.10+0.039*ring,5.40,sec))*(0.25+0.44*crest+0.15*echo)"
  let tint_mix "clamp(ring/8+0.12*echo-0.10*crest,0,1)"
  let light_out "clamp(brightness*envelope,0,1)"
  spawn set pos.x "flat_x*cos(yaw)+flat_z*cos(tilt)*sin(yaw)"
  spawn set pos.y "-flat_z*sin(tilt)"
  spawn set pos.z "flat_z*cos(tilt)*cos(yaw)-flat_x*sin(yaw)"
  spawn set scale "0.86+0.12*crest+0.09*echo"
  spawn set r "light_out*(1.000+(-0.780)*(tint_mix))"
  spawn set g "light_out*(0.540+(0.440)*(tint_mix))"
  spawn set b "light_out*(0.190+(0.680)*(tint_mix))"
  move set pos.x "flat_x*cos(yaw)+flat_z*cos(tilt)*sin(yaw)"
  move set pos.y "-flat_z*sin(tilt)"
  move set pos.z "flat_z*cos(tilt)*cos(yaw)-flat_x*sin(yaw)"
  move set scale "0.86+0.12*crest+0.09*echo"
  move set r "light_out*(1.000+(-0.780)*(tint_mix))"
  move set g "light_out*(0.540+(0.440)*(tint_mix))"
  move set b "light_out*(0.190+(0.680)*(tint_mix))"
  look texture particledrawing:builtin/keyframe_glow size 0.222 glow additive strand 131
  life 129 rate 1179 max 1179 burst instanced`,
  },
  {
    id: 'embers', poster: 43,
    source: `# Seeded sparks spread and cool independently.
pdraw particle emitter nova_embers at ~ ~8 ~ sample count 1200
  let sec "t/1000"
  let envelope "smoothstep(0.10,0.68,sec)*(1-smoothstep(5.64,6.34,sec))"
  let seed_id "9341+13*i"
  let axis_y "2*rand(seed_id)-1"
  let tail "0.11+1.05*rand(seed_id+2)"
  let delay "0.28*pow(rand(seed_id+5),2)"
  let flight "max(0,sec-1.04-delay-(0))"
  let rush "0.61*(1-exp(-(2.4+1.5*rand(seed_id+7))*flight))+0.39*(1-exp(-0.78*flight))"
  let radius "1.30*(1-smoothstep(0.54,1.05,sec))+0.42+6.95*rush*tail"
  let yaw "2*PI*rand(seed_id+1)+0.24*flight+(0.98+0.53*sin(seed_id))*(1-exp(-1.45*flight))"
  let tilted_y "clamp(axis_y+0.18*(1-axis_y*axis_y)*sin(yaw+flight*3.0)*(1-exp(-1.55*flight)),-1,1)"
  let flat "sqrt(max(0,1-tilted_y*tilted_y))*radius"
  let flicker "0.52+0.48*pow(0.5+0.5*cos(8.1*sec+seed_id),3)"
  let release "smoothstep(0,0.16,flight)*exp(-1.16*flight)"
  let cool "clamp(0.30*tail+0.58*smoothstep(0.04,1.48,flight),0,1)"
  let brightness "(0.18+0.54*rand(seed_id+3))*(0.53+0.47*flicker+0.77*release)*(1-smoothstep(2.8+tail,5.39+0.60*tail,sec))"
  let light_out "clamp(brightness*envelope,0,1)"
  spawn set pos.x "flat*cos(yaw)"
  spawn set pos.y "tilted_y*radius"
  spawn set pos.z "-flat*sin(yaw)"
  spawn set scale "(0.49+0.94*rand(seed_id+4))*(0.73+0.60*release+0.25*flicker)"
  spawn set r "light_out*(1.000+(-0.710)*(cool))"
  spawn set g "light_out*(0.690+(0.030)*(cool))"
  spawn set b "light_out*(0.310+(0.690)*(cool))"
  move set pos.x "flat*cos(yaw)"
  move set pos.y "tilted_y*radius"
  move set pos.z "-flat*sin(yaw)"
  move set scale "(0.49+0.94*rand(seed_id+4))*(0.73+0.60*release+0.25*flicker)"
  move set r "light_out*(1.000+(-0.710)*(cool))"
  move set g "light_out*(0.690+(0.030)*(cool))"
  move set b "light_out*(0.310+(0.690)*(cool))"
  look texture particledrawing:builtin/keyframe_glow size 0.242 glow additive
  life 129 rate 1200 max 1200 burst instanced`,
  },
  {
    id: 'streaks', poster: 41,
    source: `# Four samples per wake evaluate the same flight at earlier times.
pdraw particle emitter nova_streaks at ~ ~8 ~ sample count 864
  let sec "t/1000"
  let envelope "smoothstep(0.10,0.68,sec)*(1-smoothstep(5.64,6.34,sec))"
  let node "mod(i,4)/3"
  let seed_id "9341+13*floor(i/4)"
  let axis_y "2*rand(seed_id)-1"
  let tail "0.11+1.05*rand(seed_id+2)"
  let delay "0.28*pow(rand(seed_id+5),2)"
  let flight "max(0,sec-1.04-delay-(0.20*(1-node)))"
  let rush "0.61*(1-exp(-(2.4+1.5*rand(seed_id+7))*flight))+0.39*(1-exp(-0.78*flight))"
  let radius "1.30*(1-smoothstep(0.54,1.05,sec))+0.42+6.95*rush*tail"
  let yaw "2*PI*rand(seed_id+1)+0.24*flight+(0.98+0.53*sin(seed_id))*(1-exp(-1.45*flight))"
  let tilted_y "clamp(axis_y+0.18*(1-axis_y*axis_y)*sin(yaw+flight*3.0)*(1-exp(-1.55*flight)),-1,1)"
  let flat "sqrt(max(0,1-tilted_y*tilted_y))*radius"
  let flicker "0.52+0.48*pow(0.5+0.5*cos(8.1*sec+seed_id),3)"
  let release "smoothstep(0,0.16,flight)*exp(-1.16*flight)"
  let cool "clamp(0.30*tail+0.58*smoothstep(0.04,1.48,flight),0,1)"
  let brightness "smoothstep(0.015,0.11,flight)*smoothstep(0.03,0.66,tail)*(1-smoothstep(1.87+0.34*tail,3.94,flight))*node*node*(0.39+0.28*flicker+0.59*release)"
  let light_out "clamp(brightness*envelope,0,1)"
  spawn set pos.x "flat*cos(yaw)"
  spawn set pos.y "tilted_y*radius"
  spawn set pos.z "-flat*sin(yaw)"
  spawn set scale "0.44+0.52*node+0.34*release"
  spawn set r "light_out*(1.000+(-0.630)*(cool))"
  spawn set g "light_out*(0.660+(0.070)*(cool))"
  spawn set b "light_out*(0.300+(0.700)*(cool))"
  move set pos.x "flat*cos(yaw)"
  move set pos.y "tilted_y*radius"
  move set pos.z "-flat*sin(yaw)"
  move set scale "0.44+0.52*node+0.34*release"
  move set r "light_out*(1.000+(-0.630)*(cool))"
  move set g "light_out*(0.660+(0.070)*(cool))"
  move set b "light_out*(0.300+(0.700)*(cool))"
  look texture particledrawing:builtin/keyframe_glow size 0.154 glow additive strand 4
  life 129 rate 864 max 864 burst instanced`,
  },
  {
    id: 'dust', poster: 51,
    source: `# Low-intensity flecks hold the outer volume.
pdraw particle emitter nova_dust at ~ ~8 ~ sample count 280
  let sec "t/1000"
  let envelope "smoothstep(0.10,0.68,sec)*(1-smoothstep(5.64,6.34,sec))"
  let seed_id "27191+17*i"
  let axis_y "2*rand(seed_id)-1"
  let yaw "2*PI*rand(seed_id+1)+0.08*sec"
  let radius "7.8*(0.65+0.35*rand(seed_id+2))"
  let flat "sqrt(max(0,1-axis_y*axis_y))*radius"
  let brightness "(0.03+0.11*rand(seed_id+3))*(0.22+0.78*pow(sin(2*PI*rand(seed_id+4)+0.95*sec),4))"
  let light_out "clamp(brightness*envelope,0,1)"
  spawn set pos.x "flat*cos(yaw)"
  spawn set pos.y "0.84*axis_y*radius"
  spawn set pos.z "-flat*sin(yaw)"
  spawn set scale "0.65+0.70*rand(seed_id+5)"
  spawn set r "light_out*(1)"
  spawn set g "light_out*(0.85)"
  spawn set b "light_out*(0.49)"
  move set pos.x "flat*cos(yaw)"
  move set pos.y "0.84*axis_y*radius"
  move set pos.z "-flat*sin(yaw)"
  move set scale "0.65+0.70*rand(seed_id+5)"
  move set r "light_out*(1)"
  move set g "light_out*(0.85)"
  move set b "light_out*(0.49)"
  look texture particledrawing:builtin/keyframe_glow size 0.150 glow additive
  life 129 rate 280 max 280 burst instanced`,
  },
])
