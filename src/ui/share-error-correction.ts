// Reed–Solomon over GF(256), with shortened blocks.
const exp = new Uint8Array(512)
const log = new Uint8Array(256)
for (let power = 0, value = 1; power < 255; power++) {
  exp[power] = exp[power + 255] = value
  log[value] = power
  value <<= 1
  if (value & 256) value ^= 0x11d
}

function multiply(a: number, b: number): number {
  return a && b ? exp[log[a] + log[b]] : 0
}

function inverse(a: number): number {
  return exp[255 - log[a]]
}

const generators = new Map<number, Uint8Array>()
function generatorFor(paritySymbols: number) {
  const previous = generators.get(paritySymbols)
  if (previous) return previous
  const polynomial = new Uint8Array(paritySymbols + 1)
  polynomial[0] = 1
  for (let root = 0; root < paritySymbols; root++) {
    for (let index = root + 1; index > 0; index--) {
      polynomial[index] ^= multiply(polynomial[index - 1], exp[root])
    }
  }
  generators.set(paritySymbols, polynomial)
  return polynomial
}

export function encodeBlock(data: Uint8Array, paritySymbols: number): Uint8Array {
  const generator = generatorFor(paritySymbols)
  const word = new Uint8Array(data.length + paritySymbols)
  word.set(data)
  for (let index = 0; index < data.length; index++) {
    const value = word[index]
    for (let offset = 1; offset <= paritySymbols; offset++) {
      word[index + offset] ^= multiply(value, generator[offset])
    }
  }
  word.set(data)
  return word
}

function syndromes(word: Uint8Array, paritySymbols: number): Uint8Array {
  return Uint8Array.from({ length: paritySymbols }, (_, root) => {
    let result = 0
    for (const value of word) result = multiply(result, exp[root]) ^ value
    return result
  })
}

export function correctBlock(word: Uint8Array, paritySymbols: number, erasures: readonly number[] = []): boolean {
  const received = syndromes(word, paritySymbols)
  if (received.every(value => value === 0)) return true
  const unknown = erasures.length ? received.slice() : received
  let available = paritySymbols
  // Remove each known location from the syndrome sequence before finding unknown errors.
  for (const position of erasures) {
    const root = exp[word.length - 1 - position]
    available--
    for (let index = 0; index < available; index++) {
      unknown[index] = unknown[index + 1] ^ multiply(unknown[index], root)
    }
  }

  // Berlekamp–Massey derives the error-locator polynomial from the syndromes.
  let locator = new Uint8Array(available + 1)
  let previous = locator.slice()
  locator[0] = previous[0] = 1
  let degree = 0
  let shift = 1
  let lastDiscrepancy = 1
  for (let index = 0; index < available; index++) {
    let discrepancy = unknown[index]
    for (let term = 1; term <= degree; term++) {
      discrepancy ^= multiply(locator[term], unknown[index - term])
    }
    if (!discrepancy) {
      shift++
      continue
    }
    const saved = locator.slice()
    const scale = multiply(discrepancy, inverse(lastDiscrepancy))
    for (let term = shift; term <= available; term++) {
      locator[term] ^= multiply(scale, previous[term - shift])
    }
    if (2 * degree <= index) {
      degree = index + 1 - degree
      previous = saved
      lastDiscrepancy = discrepancy
      shift = 0
    }
    shift++
  }
  if (degree > available / 2) return false

  const positions: number[] = []
  for (let position = 0; position < word.length; position++) {
    const root = exp[255 - (word.length - 1 - position)]
    let value = locator[degree]
    for (let term = degree - 1; term >= 0; term--) value = multiply(value, root) ^ locator[term]
    if (value === 0) positions.push(position)
  }
  if (positions.length !== degree) return false
  positions.push(...erasures)
  const size = positions.length
  if (new Set(positions).size !== size) return false

  // The first syndromes form a Vandermonde system for the error magnitudes.
  const rows = Array.from({ length: size }, (_, row) => {
    const coefficients = positions.map(position => exp[(row * (word.length - 1 - position)) % 255])
    return [...coefficients, received[row]]
  })
  for (let pivot = 0; pivot < size; pivot++) {
    const reciprocal = inverse(rows[pivot][pivot])
    for (let column = pivot; column <= size; column++) {
      rows[pivot][column] = multiply(rows[pivot][column], reciprocal)
    }
    for (let row = 0; row < size; row++) {
      if (row === pivot) continue
      const scale = rows[row][pivot]
      for (let column = pivot; column <= size; column++) {
        rows[row][column] ^= multiply(rows[pivot][column], scale)
      }
    }
  }
  positions.forEach((position, index) => { word[position] ^= rows[index][size] })
  return syndromes(word, paritySymbols).every(value => value === 0)
}

export function visitInterleaved(words: Uint8Array[], visit: (word: Uint8Array, index: number, offset: number) => void): void {
  let offset = 0
  for (let index = 0; index < words[words.length - 1].length; index++) {
    for (const word of words) {
      if (index < word.length) visit(word, index, offset++)
    }
  }
}
