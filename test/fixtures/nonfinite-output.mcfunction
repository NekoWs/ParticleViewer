pdraw particle compose finite_output at ~ ~ ~ {
  life 20
  draw curve vec3(sample.index == 0 && time.ms < 50 ? pow(-0.01, 2.2) : sample.index, 0, 0) render points samples 2 {
    look {
      color = time.ms < 50 ? rgb(sqrt(-1), exp(1000), -exp(1000)) : rgb(0.25, 0.5, 0.75)
      alpha = time.ms < 50 ? acos(2) : 1
      scale = time.ms < 50 ? exp(1000) : 1
    }
  }
  draw curve vec3(0, 1, 0) render points samples 1
}
