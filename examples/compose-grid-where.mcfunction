# Sample 1,681 positions and keep only the 948 positions in the annular band.
pdraw particle compose annular_floor at ~ ~2 ~ { \
  draw grid from -4 0 -4 to 4 0 4 step 0.2 \
    where (length(sample.pos) >= 2 && length(sample.pos) <= 4) render points { \
      look { color = rgb(0.35, 0.8, 1); alpha = 0.3 + 0.7 * pow(0.5 + 0.5 * cos(TAU * (sample.u - time.s)), 6); size 0.09; glow additive } \
    } \
  life 120 \
}
