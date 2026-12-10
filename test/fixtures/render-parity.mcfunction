pdraw camera look 0 128 14 0 128 0 45 0

# Display RGB from the same value written as a formula and a hexadecimal color.
pdraw particle compose gray_rgb at -5 131.5 0 { draw dot render points samples 1 { look { color = rgb(0.1,0.1,0.1); size 1.25; glow normal } }; life 200 }
pdraw particle emitter gray_hex at -3 131.5 0 sample count 1 look color #1a1a1a size 1.25 glow normal life 200 burst

# The near face of a fading cube covers a core at the same center.
pdraw particle emitter cube_shell at 0 131.5 0 sample count 1 look color #1a1a1a model particledrawing:builtin/cube size 2.4 glow normal alpha_curve 0:1,1:0.99,4:0.99,22:0.5,40:0 life 200 burst
pdraw particle emitter cube_core at 0 131.5 0 sample count 1 look color #bf260d size 0.7 glow additive emission 4 life 200 burst

# Progressively reveal an emissive, additive core behind a dark shell.
pdraw particle compose shell_opaque at -4.5 129 0 { draw dot render points samples 1 { look { color = rgb(0.1,0.1,0.1); size 2; glow normal } }; draw dot offset local.z (-1) render points samples 1 { look { color = rgb(0.75,0.15,0.05); size 0.9; glow additive; emission 4 } }; life 200 }
pdraw particle compose shell_99 at -1.5 129 0 { draw dot render points samples 1 { look { color = rgb(0.1,0.1,0.1); size 2; glow normal; alpha = 0.99 } }; draw dot offset local.z (-1) render points samples 1 { look { color = rgb(0.75,0.15,0.05); size 0.9; glow additive; emission 4 } }; life 200 }
pdraw particle compose shell_half at 1.5 129 0 { draw dot render points samples 1 { look { color = rgb(0.1,0.1,0.1); size 2; glow normal; alpha = 0.5 } }; draw dot offset local.z (-1) render points samples 1 { look { color = rgb(0.75,0.15,0.05); size 0.9; glow additive; emission 4 } }; life 200 }
pdraw particle compose shell_clear at 4.5 129 0 { draw dot render points samples 1 { look { color = rgb(0.1,0.1,0.1); size 2; glow normal; alpha = 0 } }; draw dot offset local.z (-1) render points samples 1 { look { color = rgb(0.75,0.15,0.05); size 0.9; glow additive; emission 4 } }; life 200 }

# Fog at 6% opacity and three non-additive cube faces with 14.5% overlap.
pdraw particle compose fog at -3.5 125 0 { draw dot render points samples 1 { look { color = rgb(1,1,1); size 2.2; glow normal; texture particledrawing:builtin/soft_dot_hd; alpha = 0.06 } }; life 200 }
pdraw particle emitter seam at 1 125 0 sample count 3 spawn vec3(i,0,0) look color #211208 model particledrawing:builtin/cube size 2.0265 glow normal emission 2 life 200 burst

# A formula failure in one sample, a neighboring valid sample, and recovery after one second.
pdraw particle compose nonfinite at 3 131.5 0 { draw line from 0 0 0 to 2 0 0 offset local.x (sample.index == 0 && time.s < 1 ? pow(-0.01, 2.2) : 0) render points samples 2 { look { color = rgb(0.1,0.5,0.1); size 0.8; glow normal } }; life 200 }
