const TYPE_KEYWORDS = new Set([
  'int', 'long', 'short', 'double', 'float', 'bool', 'void', 'char',
  'unsigned', 'signed', 'auto', 'size_t',
  'int8_t', 'int16_t', 'int32_t', 'int64_t',
  'uint8_t', 'uint16_t', 'uint32_t', 'uint64_t',
  'const', 'static', 'inline',
])

const SKIP_TOP_LEVEL_KEYWORDS = new Set([
  'if', 'else', 'return', 'for', 'while', 'do', 'switch', 'case', 'break',
  'continue', 'using', 'namespace', 'struct', 'class', 'public', 'private',
  'protected', 'template', 'typename',
])

const FORBIDDEN_IDENTIFIERS = ['cout', 'cin', 'printf', 'scanf', 'cerr', 'puts', 'getline']

function tokenize(src) {
  const tokens = []
  let i = 0
  const n = src.length
  const twoChar = new Set(['==', '!=', '<=', '>=', '&&', '||', '++', '--', '+=', '-=', '*=', '/=', '%=', '->', '::'])
  while (i < n) {
    const c = src[i]
    if (/\s/.test(c)) { i++; continue }
    if (c === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; continue }
    if (c === '/' && src[i + 1] === '*') {
      i += 2
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) i++
      i += 2
      continue
    }
    if (c === '#') { while (i < n && src[i] !== '\n') i++; continue }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] || ''))) {
      let j = i
      while (j < n && /[0-9.]/.test(src[j])) j++
      while (j < n && /[uUlLfF]/.test(src[j])) j++
      tokens.push({ type: 'NUM', value: parseFloat(src.slice(i, j)) })
      i = j
      continue
    }
    if (/[A-Za-z_]/.test(c)) {
      let j = i
      while (j < n && /[A-Za-z0-9_]/.test(src[j])) j++
      tokens.push({ type: 'ID', value: src.slice(i, j) })
      i = j
      continue
    }
    if (c === '"' || c === "'") {
      const quote = c
      let j = i + 1
      while (j < n && src[j] !== quote) { if (src[j] === '\\') j++; j++ }
      j++
      tokens.push({ type: 'STR', value: src.slice(i, j) })
      i = j
      continue
    }
    const two = src.slice(i, i + 2)
    if (twoChar.has(two)) { tokens.push({ type: 'PUNCT', value: two }); i += 2; continue }
    tokens.push({ type: 'PUNCT', value: c })
    i++
  }
  tokens.push({ type: 'EOF', value: null })
  return tokens
}

function matchClose(tokens, openIdx, openCh, closeCh) {
  let depth = 1
  let j = openIdx + 1
  while (j < tokens.length) {
    if (tokens[j].type === 'PUNCT' && tokens[j].value === openCh) depth++
    else if (tokens[j].type === 'PUNCT' && tokens[j].value === closeCh) {
      depth--
      if (depth === 0) return j
    }
    j++
  }
  return -1
}

function extractFunctions(tokens) {
  const funcs = []
  let i = 0
  const n = tokens.length
  while (i < n && tokens[i].type !== 'EOF') {
    const tok = tokens[i]
    if (tok.type === 'ID' && !SKIP_TOP_LEVEL_KEYWORDS.has(tok.value)) {
      let j = i
      let lastIdBeforeParen = -1
      while (j < n) {
        if (tokens[j].type === 'ID') { lastIdBeforeParen = j; j++ }
        else if (tokens[j].type === 'PUNCT' && (tokens[j].value === '*' || tokens[j].value === '&')) { j++ }
        else break
      }
      if (lastIdBeforeParen !== -1 && tokens[j] && tokens[j].type === 'PUNCT' && tokens[j].value === '(') {
        const nameIdx = lastIdBeforeParen
        const openParen = j
        const closeParen = matchClose(tokens, openParen, '(', ')')
        if (closeParen !== -1) {
          const afterParen = tokens[closeParen + 1]
          if (afterParen && afterParen.type === 'PUNCT' && afterParen.value === '{') {
            const openBrace = closeParen + 1
            const closeBrace = matchClose(tokens, openBrace, '{', '}')
            if (closeBrace !== -1) {
              funcs.push({
                name: tokens[nameIdx].value,
                paramTokens: tokens.slice(openParen + 1, closeParen),
                bodyTokens: tokens.slice(openBrace + 1, closeBrace),
              })
              i = closeBrace + 1
              continue
            }
          } else if (afterParen && afterParen.type === 'PUNCT' && afterParen.value === ';') {
            i = closeParen + 2
            continue
          }
        }
      }
    }
    if (tok.type === 'PUNCT' && tok.value === '{') {
      const close = matchClose(tokens, i, '{', '}')
      i = close !== -1 ? close + 1 : i + 1
      continue
    }
    i++
  }
  return funcs
}

function parseParams(paramTokens) {
  if (paramTokens.length === 0) return []
  const groups = []
  let cur = []
  let depth = 0
  for (const t of paramTokens) {
    if (t.type === 'PUNCT' && (t.value === '(' || t.value === '[')) depth++
    if (t.type === 'PUNCT' && (t.value === ')' || t.value === ']')) depth--
    if (t.type === 'PUNCT' && t.value === ',' && depth === 0) { groups.push(cur); cur = [] }
    else cur.push(t)
  }
  groups.push(cur)
  return groups.filter((g) => g.length > 0).map((g) => {
    if (g.some((t) => t.type === 'PUNCT' && t.value === '[')) {
      throw new Error('Array parameters are not supported by this visualizer.')
    }
    const eqIdx = g.findIndex((t) => t.type === 'PUNCT' && t.value === '=')
    const effective = eqIdx === -1 ? g : g.slice(0, eqIdx)
    const idTokens = effective.filter((t) => t.type === 'ID')
    if (idTokens.length === 0) throw new Error('Could not parse a parameter — check the function signature.')
    return idTokens[idTokens.length - 1].value
  })
}

class Parser {
  constructor(tokens) {
    this.toks = tokens
    this.pos = 0
  }
  peek(offset = 0) { return this.toks[this.pos + offset] }
  isValue(v) {
    const t = this.peek()
    return (t.type === 'PUNCT' || t.type === 'ID') && t.value === v
  }
  next() { return this.toks[this.pos++] }
  expect(v) {
    if (!this.isValue(v)) {
      const t = this.peek()
      throw new Error(`Expected '${v}' but found '${t.value ?? t.type}'.`)
    }
    return this.next()
  }
  parseProgramBlock() {
    const body = []
    while (this.peek().type !== 'EOF') body.push(this.parseStmt())
    return { type: 'Block', body }
  }
  parseBlock() {
    this.expect('{')
    const body = []
    while (!this.isValue('}')) body.push(this.parseStmt())
    this.expect('}')
    return { type: 'Block', body }
  }
  parseStmt() {
    if (this.isValue('{')) return this.parseBlock()
    if (this.isValue('if')) return this.parseIf()
    if (this.isValue('return')) return this.parseReturn()
    for (const kw of ['for', 'while', 'do', 'switch']) {
      if (this.isValue(kw)) throw new Error(`'${kw}' is not supported — this tool only visualizes pure recursive calls (no loops/switch).`)
    }
    for (const kw of ['break', 'continue']) {
      if (this.isValue(kw)) throw new Error(`'${kw}' is not supported outside of loops, and loops aren't supported here.`)
    }
    const t = this.peek()
    if (t.type === 'ID' && TYPE_KEYWORDS.has(t.value)) return this.parseVarDecl()
    const expr = this.parseExpr()
    this.expect(';')
    return { type: 'ExprStmt', expr }
  }
  parseVarDecl() {
    while (this.peek().type === 'ID' && TYPE_KEYWORDS.has(this.peek().value)) this.next()
    const decls = []
    const readOne = () => {
      const nameTok = this.next()
      if (nameTok.type !== 'ID') throw new Error('Expected a variable name.')
      let init = null
      if (this.isValue('=')) { this.next(); init = this.parseAssign() }
      decls.push({ name: nameTok.value, init })
    }
    readOne()
    while (this.isValue(',')) { this.next(); readOne() }
    this.expect(';')
    return { type: 'VarDecl', decls }
  }
  parseIf() {
    this.next()
    this.expect('(')
    const test = this.parseExpr()
    this.expect(')')
    const cons = this.parseStmt()
    let alt = null
    if (this.isValue('else')) { this.next(); alt = this.parseStmt() }
    return { type: 'If', test, cons, alt }
  }
  parseReturn() {
    this.next()
    let expr = null
    if (!this.isValue(';')) expr = this.parseExpr()
    this.expect(';')
    return { type: 'Return', expr }
  }
  parseExpr() { return this.parseAssign() }
  parseAssign() {
    const left = this.parseTernary()
    if (this.isValue('=') && left.type === 'Ident') {
      this.next()
      const value = this.parseAssign()
      return { type: 'Assign', target: left, value }
    }
    return left
  }
  parseTernary() {
    const test = this.parseLogicalOr()
    if (this.isValue('?')) {
      this.next()
      const cons = this.parseAssign()
      this.expect(':')
      const alt = this.parseAssign()
      return { type: 'Cond', test, cons, alt }
    }
    return test
  }
  parseLogicalOr() {
    let left = this.parseLogicalAnd()
    while (this.isValue('||')) { this.next(); left = { type: 'Binary', op: '||', left, right: this.parseLogicalAnd() } }
    return left
  }
  parseLogicalAnd() {
    let left = this.parseEquality()
    while (this.isValue('&&')) { this.next(); left = { type: 'Binary', op: '&&', left, right: this.parseEquality() } }
    return left
  }
  parseEquality() {
    let left = this.parseRelational()
    while (this.isValue('==') || this.isValue('!=')) {
      const op = this.next().value
      left = { type: 'Binary', op, left, right: this.parseRelational() }
    }
    return left
  }
  parseRelational() {
    let left = this.parseAdditive()
    while (this.isValue('<') || this.isValue('>') || this.isValue('<=') || this.isValue('>=')) {
      const op = this.next().value
      left = { type: 'Binary', op, left, right: this.parseAdditive() }
    }
    return left
  }
  parseAdditive() {
    let left = this.parseMultiplicative()
    while (this.isValue('+') || this.isValue('-')) {
      const op = this.next().value
      left = { type: 'Binary', op, left, right: this.parseMultiplicative() }
    }
    return left
  }
  parseMultiplicative() {
    let left = this.parseUnary()
    while (this.isValue('*') || this.isValue('/') || this.isValue('%')) {
      const op = this.next().value
      left = { type: 'Binary', op, left, right: this.parseUnary() }
    }
    return left
  }
  parseUnary() {
    if (this.isValue('-') || this.isValue('!')) {
      const op = this.next().value
      return { type: 'Unary', op, expr: this.parseUnary() }
    }
    return this.parsePrimary()
  }
  parsePrimary() {
    const tok = this.peek()
    if (tok.type === 'NUM') { this.next(); return { type: 'Num', value: tok.value } }
    if (tok.type === 'PUNCT' && tok.value === '(') {
      this.next()
      const e = this.parseExpr()
      this.expect(')')
      return e
    }
    if (tok.type === 'ID') {
      this.next()
      if (this.isValue('(')) {
        this.next()
        const args = []
        if (!this.isValue(')')) {
          args.push(this.parseAssign())
          while (this.isValue(',')) { this.next(); args.push(this.parseAssign()) }
        }
        this.expect(')')
        return { type: 'Call', name: tok.value, args }
      }
      return { type: 'Ident', name: tok.value }
    }
    throw new Error(`Unexpected token '${tok.value ?? tok.type}' in expression.`)
  }
}

export function parseCppFunction(source, preferredName) {
  const tokens = tokenize(source)
  const funcs = extractFunctions(tokens)
  const candidates = funcs.filter((f) => f.name !== 'main')
  if (candidates.length === 0) {
    throw new Error(
      funcs.length
        ? "Only found a 'main' function — paste the recursive function itself, e.g.\nint fib(int n) {\n  if (n <= 1) return n;\n  return fib(n - 1) + fib(n - 2);\n}"
        : 'No function definition found. Paste a C++ function like:\nint fib(int n) {\n  if (n <= 1) return n;\n  return fib(n - 1) + fib(n - 2);\n}'
    )
  }
  let chosen = candidates[0]
  if (preferredName) {
    const match = candidates.find((f) => f.name === preferredName)
    if (match) chosen = match
  }
  for (const t of chosen.bodyTokens) {
    if (t.type === 'ID' && FORBIDDEN_IDENTIFIERS.includes(t.value)) {
      throw new Error(`Remove I/O statements ('${t.value}') — paste just the recursive function's logic (no printing/reading).`)
    }
  }
  const params = parseParams(chosen.paramTokens)
  const bodyTokens = [...chosen.bodyTokens, { type: 'EOF', value: null }]
  const parser = new Parser(bodyTokens)
  const body = parser.parseProgramBlock()
  return { name: chosen.name, params, body }
}

function evalConst(node) {
  switch (node.type) {
    case 'Num': return node.value
    case 'Unary': {
      const v = evalConst(node.expr)
      return node.op === '-' ? -v : (v ? 0 : 1)
    }
    case 'Binary': {
      const l = evalConst(node.left)
      const r = evalConst(node.right)
      switch (node.op) {
        case '+': return l + r
        case '-': return l - r
        case '*': return l * r
        case '/': return l / r
        case '%': return l % r
        default: throw new Error('Only +, -, *, /, % are allowed in the call arguments.')
      }
    }
    default: throw new Error('Call arguments must be plain numbers, e.g. fib(5) or f(3 + 2, 4).')
  }
}

export function parseCallExpression(str) {
  const tokens = tokenize(str)
  const parser = new Parser(tokens)
  if (parser.peek().type !== 'ID') throw new Error('Enter a call like fib(5) or f(3, 4).')
  const expr = parser.parseAssign()
  if (parser.peek().type !== 'EOF') throw new Error('Unexpected extra text after the call — use a single call like fib(5).')
  if (expr.type !== 'Call') throw new Error('Enter a function call like fib(5).')
  const args = expr.args.map(evalConst)
  return { name: expr.name, args }
}
