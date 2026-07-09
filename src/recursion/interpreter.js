export class RecursionLimitError extends Error {}

const BUILTINS = {
  abs: Math.abs,
  min: Math.min,
  max: Math.max,
  pow: Math.pow,
  sqrt: Math.sqrt,
  floor: Math.floor,
  ceil: Math.ceil,
}

export function formatValue(v) {
  if (typeof v === 'boolean') return v ? 'true' : 'false'
  if (Number.isInteger(v)) return String(v)
  return String(Math.round(v * 1e6) / 1e6)
}

function applyBinary(op, a, b) {
  switch (op) {
    case '+': return a + b
    case '-': return a - b
    case '*': return a * b
    case '/': return Number.isInteger(a) && Number.isInteger(b) ? Math.trunc(a / b) : a / b
    case '%': return a % b
    case '<': return a < b
    case '>': return a > b
    case '<=': return a <= b
    case '>=': return a >= b
    case '==': return a === b
    case '!=': return a !== b
    default: throw new Error(`Unknown operator '${op}'.`)
  }
}

export function runRecursion(func, argValues, options = {}) {
  const maxCalls = options.maxCalls || 4000
  const maxDepth = options.maxDepth || 400
  let callCounter = 0
  let callOrder = 0
  let returnOrder = 0
  let nodeIdSeq = 0

  function makeNode(parent, args, depth) {
    callCounter++
    if (callCounter > maxCalls) {
      throw new RecursionLimitError(`Stopped after ${maxCalls} calls — the input is too large to visualize fully. Try a smaller value.`)
    }
    if (depth > maxDepth) {
      throw new RecursionLimitError(`Recursion depth exceeded ${maxDepth} — check for a missing/incorrect base case (infinite recursion), or try a smaller input.`)
    }
    return {
      id: nodeIdSeq++,
      name: func.name,
      args: args.slice(),
      depth,
      children: [],
      callOrder: callOrder++,
      returnOrder: null,
      value: undefined,
      raw: null,
      sub: null,
    }
  }

  function execCall(args, parent, depth) {
    const node = makeNode(parent, args, depth)
    if (parent) parent.children.push(node)
    const env = Object.create(null)
    func.params.forEach((p, idx) => { env[p] = args[idx] })
    const result = execBlock(func.body, env, node, depth)
    if (!result || !result.returned) {
      node.value = 0
      node.raw = '(no return — falls off the end)'
      node.sub = '0'
    } else {
      node.value = result.value
      node.raw = result.raw
      node.sub = result.sub
    }
    node.returnOrder = returnOrder++
    return node
  }

  function execBlock(block, env, node, depth) {
    for (const stmt of block.body) {
      const r = execStmt(stmt, env, node, depth)
      if (r && r.returned) return r
    }
    return null
  }

  function execStmt(stmt, env, node, depth) {
    switch (stmt.type) {
      case 'Block':
        return execBlock(stmt, env, node, depth)
      case 'If': {
        const t = evalExpr(stmt.test, env, node, depth)
        if (t.value) return execStmt(stmt.cons, env, node, depth)
        if (stmt.alt) return execStmt(stmt.alt, env, node, depth)
        return null
      }
      case 'Return': {
        if (!stmt.expr) return { returned: true, value: 0, raw: '', sub: '' }
        const e = evalExpr(stmt.expr, env, node, depth)
        return { returned: true, value: e.value, raw: e.raw, sub: e.sub }
      }
      case 'VarDecl': {
        for (const d of stmt.decls) {
          env[d.name] = d.init ? evalExpr(d.init, env, node, depth).value : 0
        }
        return null
      }
      case 'ExprStmt': {
        evalExpr(stmt.expr, env, node, depth)
        return null
      }
      default:
        throw new Error(`Unsupported statement: ${stmt.type}`)
    }
  }

  function evalExpr(expr, env, node, depth) {
    switch (expr.type) {
      case 'Num':
        return { value: expr.value, raw: formatValue(expr.value), sub: formatValue(expr.value) }
      case 'Ident': {
        if (!(expr.name in env)) throw new Error(`Unknown variable '${expr.name}'.`)
        const v = env[expr.name]
        return { value: v, raw: formatValue(v), sub: formatValue(v) }
      }
      case 'Unary': {
        const e = evalExpr(expr.expr, env, node, depth)
        const value = expr.op === '-' ? -e.value : (e.value ? false : true)
        return { value, raw: `${expr.op}${e.raw}`, sub: `${expr.op}${e.sub}` }
      }
      case 'Cond': {
        const t = evalExpr(expr.test, env, node, depth)
        return t.value ? evalExpr(expr.cons, env, node, depth) : evalExpr(expr.alt, env, node, depth)
      }
      case 'Binary': {
        if (expr.op === '&&') {
          const l = evalExpr(expr.left, env, node, depth)
          if (!l.value) return { value: false, raw: `${l.raw} && …`, sub: `${l.sub} && …` }
          const r = evalExpr(expr.right, env, node, depth)
          return { value: !!(l.value && r.value), raw: `${l.raw} && ${r.raw}`, sub: `${l.sub} && ${r.sub}` }
        }
        if (expr.op === '||') {
          const l = evalExpr(expr.left, env, node, depth)
          if (l.value) return { value: true, raw: `${l.raw} || …`, sub: `${l.sub} || …` }
          const r = evalExpr(expr.right, env, node, depth)
          return { value: !!(l.value || r.value), raw: `${l.raw} || ${r.raw}`, sub: `${l.sub} || ${r.sub}` }
        }
        const l = evalExpr(expr.left, env, node, depth)
        const r = evalExpr(expr.right, env, node, depth)
        const value = applyBinary(expr.op, l.value, r.value)
        return { value, raw: `${l.raw} ${expr.op} ${r.raw}`, sub: `${l.sub} ${expr.op} ${r.sub}` }
      }
      case 'Assign': {
        const v = evalExpr(expr.value, env, node, depth)
        env[expr.target.name] = v.value
        return v
      }
      case 'Call': {
        const argResults = expr.args.map((a) => evalExpr(a, env, node, depth))
        const argVals = argResults.map((a) => a.value)
        const argSub = argResults.map((a) => a.sub).join(', ')
        if (expr.name === func.name) {
          const childNode = execCall(argVals, node, depth + 1)
          return { value: childNode.value, raw: `${expr.name}(${argSub})`, sub: formatValue(childNode.value) }
        }
        if (expr.name in BUILTINS) {
          const value = BUILTINS[expr.name](...argVals)
          const s = `${expr.name}(${argSub})`
          return { value, raw: s, sub: s }
        }
        throw new Error(`Unsupported function call '${expr.name}(...)'. Only recursive calls to '${func.name}' and abs/min/max/pow/sqrt/floor/ceil are supported.`)
      }
      default:
        throw new Error(`Unsupported expression: ${expr.type}`)
    }
  }

  const root = execCall(argValues, null, 0)
  return { root, totalCalls: callCounter }
}

export function buildEvents(root) {
  const events = []
  function visit(node) {
    events.push({ type: 'call', node })
    for (const c of node.children) visit(c)
    events.push({ type: 'return', node })
  }
  visit(root)
  return events
}

export function buildNodeMap(root) {
  const map = new Map()
  function visit(node) {
    map.set(node.id, node)
    for (const c of node.children) visit(c)
  }
  visit(root)
  return map
}

export function maxDepthOf(root) {
  let max = root.depth
  function visit(node) {
    if (node.depth > max) max = node.depth
    for (const c of node.children) visit(c)
  }
  visit(root)
  return max
}
