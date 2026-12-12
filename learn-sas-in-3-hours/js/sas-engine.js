/* ============================================================================
   Learn SAS in 3 Hours — Client-Side SAS Execution Engine (Zero-eval)
   Supports: DATA step (SET, MERGE+BY+IN=, DATALINES, WHERE, IF/THEN/ELSE,
             KEEP, DROP, RENAME, FORMAT, LENGTH), PROC SORT, PROC MEANS,
             PROC SUMMARY, PROC FREQ, PROC SQL, PROC PRINT, PROC REPORT
   ============================================================================ */
(function () {
  window.SASLearn = window.SASLearn || {};

  // ---- Utilities ----
  function isMissing(val) {
    return val === null || val === undefined || (typeof val === 'number' && Number.isNaN(val)) || val === '';
  }

  function isNumMissing(val) {
    return val === null || val === undefined || (typeof val === 'number' && Number.isNaN(val));
  }

  function sasCompare(a, b) {
    // Authentic SAS: numeric missing (null) is smaller than any number
    const aIsNum = typeof a === 'number' || a === null || a === undefined;
    const bIsNum = typeof b === 'number' || b === null || b === undefined;
    if (aIsNum && bIsNum && (typeof a === 'number' || typeof b === 'number')) {
      const av = isNumMissing(a) ? -Infinity : a;
      const bv = isNumMissing(b) ? -Infinity : b;
      return av < bv ? -1 : av > bv ? 1 : 0;
    }
    const as = (a === null || a === undefined) ? '' : String(a);
    const bs = (b === null || b === undefined) ? '' : String(b);
    return as < bs ? -1 : as > bs ? 1 : 0;
  }

  function formatValue(val, fmt) {
    if (val === null || val === undefined || (typeof val === 'number' && Number.isNaN(val))) {
      return '.';
    }
    if (typeof val === 'string') return val;
    if (!fmt) {
      if (Number.isInteger(val)) return String(val);
      return Number(val.toFixed(4)).toString();
    }
    const f = String(fmt).toLowerCase().trim();
    const decMatch = f.match(/\.(\d+)/);
    const dec = decMatch ? parseInt(decMatch[1], 10) : 0;
    if (f.startsWith('dollar') || f.startsWith('gbp') || f.startsWith('pound')) {
      const sym = f.startsWith('dollar') ? '$' : '£';
      const sign = val < 0 ? '-' : '';
      return sign + sym + Math.abs(val).toLocaleString('en-GB', { minimumFractionDigits: dec, maximumFractionDigits: dec });
    }
    if (f.startsWith('comma')) {
      return val.toLocaleString('en-GB', { minimumFractionDigits: dec, maximumFractionDigits: dec });
    }
    if (f.startsWith('percent')) {
      return (val * 100).toFixed(dec) + '%';
    }
    if (decMatch) {
      return val.toFixed(dec);
    }
    return Number(val.toFixed(2)).toString();
  }

  function normalizeDsName(raw) {
    const clean = raw.trim().replace(/^work\./i, '');
    return clean.toLowerCase();
  }

  // ---- Comment Stripper (preserves string literals) ----
  function stripComments(src) {
    let out = '';
    let i = 0;
    let inStr = null;
    let atStmtStart = true;
    while (i < src.length) {
      const ch = src[i];
      const next = src[i + 1];
      if (inStr) {
        out += ch;
        if (ch === inStr) {
          if (next === inStr) { out += next; i += 2; continue; }
          inStr = null;
        }
        i++;
        continue;
      }
      if (ch === "'" || ch === '"') {
        inStr = ch;
        atStmtStart = false;
        out += ch;
        i++;
        continue;
      }
      // Block comment /* ... */
      if (ch === '/' && next === '*') {
        i += 2;
        while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) {
          if (src[i] === '\n') out += '\n';
          i++;
        }
        i += 2;
        continue;
      }
      // Statement comment * ... ;
      if (atStmtStart && ch === '*') {
        while (i < src.length && src[i] !== ';') {
          if (src[i] === '\n') out += '\n';
          i++;
        }
        i++; // skip ;
        continue;
      }
      if (ch === ';') {
        atStmtStart = true;
      } else if (!/\s/.test(ch)) {
        atStmtStart = false;
      }
      out += ch;
      i++;
    }
    return out;
  }

  // ---- Split SAS Program into Statements (respecting DATALINES) ----
  function splitStatements(src) {
    const stmts = [];
    let cur = '';
    let i = 0;
    let inStr = null;
    while (i < src.length) {
      const ch = src[i];
      if (inStr) {
        cur += ch;
        if (ch === inStr) {
          if (src[i + 1] === inStr) { cur += src[i + 1]; i += 2; continue; }
          inStr = null;
        }
        i++;
        continue;
      }
      if (ch === "'" || ch === '"') {
        inStr = ch;
        cur += ch;
        i++;
        continue;
      }
      if (ch === ';') {
        const trimmed = cur.trim();
        if (trimmed) {
          stmts.push(trimmed);
          // Handle DATALINES / CARDS raw block
          if (/^(datalines|cards)$/i.test(trimmed)) {
            i++;
            let rawData = '';
            while (i < src.length && src[i] !== ';') {
              rawData += src[i];
              i++;
            }
            stmts.push('__DATALINES__:' + rawData);
          }
        }
        cur = '';
        i++;
        continue;
      }
      cur += ch;
      i++;
    }
    const leftover = cur.trim();
    if (leftover) {
      return { stmts, error: `Missing semicolon (;) near: "${leftover.slice(0, 60)}"` };
    }
    if (inStr) {
      return { stmts, error: `Unterminated string literal (${inStr}) in SAS program.` };
    }
    return { stmts, error: null };
  }

  // ---- Expression Tokenizer & Safe Recursive-Descent Evaluator ----
  function tokenizeExpr(expr) {
    const tokens = [];
    let i = 0;
    while (i < expr.length) {
      const ch = expr[i];
      if (/\s/.test(ch)) { i++; continue; }
      if (ch === "'" || ch === '"') {
        const q = ch;
        let s = '';
        i++;
        while (i < expr.length) {
          if (expr[i] === q) {
            if (expr[i + 1] === q) { s += q; i += 2; continue; }
            i++;
            break;
          }
          s += expr[i++];
        }
        // Date literal e.g. '01JAN2025'd
        if (expr[i] === 'd' || expr[i] === 'D') {
          i++;
          tokens.push({ type: 'STR', value: s });
        } else {
          tokens.push({ type: 'STR', value: s });
        }
        continue;
      }
      // Missing literal standalone dot
      if (ch === '.' && (i + 1 >= expr.length || !/\d/.test(expr[i + 1]))) {
        tokens.push({ type: 'MISSING', value: null });
        i++;
        continue;
      }
      if (/\d/.test(ch) || (ch === '.' && /\d/.test(expr[i + 1]))) {
        let num = '';
        while (i < expr.length && /[\d.]/.test(expr[i])) num += expr[i++];
        tokens.push({ type: 'NUM', value: parseFloat(num) });
        continue;
      }
      // Two-char operators
      const two = expr.slice(i, i + 2);
      if (['<=', '>=', '^=', '~=', '<>', '!=', '**', '||'].includes(two)) {
        tokens.push({ type: 'OP', value: two });
        i += 2;
        continue;
      }
      if ('+-*/=<>(),?'.includes(ch)) {
        tokens.push({ type: 'OP', value: ch });
        i++;
        continue;
      }
      if (/[A-Za-z_]/.test(ch)) {
        let id = '';
        while (i < expr.length && /[A-Za-z0-9_.]/.test(expr[i])) id += expr[i++];
        tokens.push({ type: 'ID', value: id });
        continue;
      }
      i++;
    }
    return tokens;
  }

  const SAS_FUNCTIONS = {
    upcase: (args) => args[0] == null ? '' : String(args[0]).toUpperCase(),
    lowcase: (args) => args[0] == null ? '' : String(args[0]).toLowerCase(),
    propcase: (args) => args[0] == null ? '' : String(args[0]).replace(/\w\S*/g, t => t[0].toUpperCase() + t.slice(1).toLowerCase()),
    strip: (args) => args[0] == null ? '' : String(args[0]).trim(),
    trim: (args) => args[0] == null ? '' : String(args[0]).replace(/\s+$/, ''),
    substr: (args) => {
      const s = args[0] == null ? '' : String(args[0]);
      const start = Math.max(0, (Number(args[1]) || 1) - 1);
      return args.length >= 3 ? s.substr(start, Number(args[2])) : s.substr(start);
    },
    length: (args) => args[0] == null ? 0 : String(args[0]).trim().length,
    catx: (args) => {
      const sep = args[0] == null ? '' : String(args[0]);
      return args.slice(1).filter(v => !isMissing(v)).map(v => String(v).trim()).join(sep);
    },
    round: (args) => {
      if (isNumMissing(args[0])) return null;
      const unit = args[1] != null ? Number(args[1]) : 1;
      return Math.round(Number(args[0]) / unit) * unit;
    },
    abs: (args) => isNumMissing(args[0]) ? null : Math.abs(Number(args[0])),
    sum: (args) => {
      const nums = args.filter(v => typeof v === 'number' && !Number.isNaN(v));
      return nums.length ? nums.reduce((a, b) => a + b, 0) : null;
    },
    mean: (args) => {
      const nums = args.filter(v => typeof v === 'number' && !Number.isNaN(v));
      return nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null;
    },
    min: (args) => {
      const nums = args.filter(v => typeof v === 'number' && !Number.isNaN(v));
      return nums.length ? Math.min(...nums) : null;
    },
    max: (args) => {
      const nums = args.filter(v => typeof v === 'number' && !Number.isNaN(v));
      return nums.length ? Math.max(...nums) : null;
    },
    coalesce: (args) => {
      for (const a of args) if (!isMissing(a)) return a;
      return null;
    },
    missing: (args) => isMissing(args[0]) ? 1 : 0,
    year: (args) => {
      if (!args[0]) return null;
      const m = String(args[0]).match(/(\d{4})/);
      return m ? parseInt(m[1], 10) : null;
    },
    month: (args) => {
      if (!args[0]) return null;
      const m = String(args[0]).match(/\d{4}-(\d{2})/);
      return m ? parseInt(m[1], 10) : null;
    },
    day: (args) => {
      if (!args[0]) return null;
      const m = String(args[0]).match(/\d{4}-\d{2}-(\d{2})/);
      return m ? parseInt(m[1], 10) : null;
    },
    today: () => '2026-01-15'
  };

  function evalExpr(exprStr, row, allowedCols) {
    const tokens = tokenizeExpr(exprStr);
    let pos = 0;

    function peek(offset = 0) { return tokens[pos + offset]; }
    function consume() { return tokens[pos++]; }
    function matchId(word) {
      const t = peek();
      if (t && t.type === 'ID' && t.value.toUpperCase() === word) { pos++; return true; }
      return false;
    }

    function lookupVar(name) {
      const low = name.toLowerCase();
      // Support table.col alias in SQL or direct col
      if (allowedCols && !allowedCols.has(low)) {
        throw new Error(`Variable ${name} is not on file.`);
      }
      if (Object.prototype.hasOwnProperty.call(row, low)) return row[low];
      // Check case-insensitive
      for (const k of Object.keys(row)) {
        if (k.toLowerCase() === low) return row[k];
      }
      // If table.col, try col part
      if (low.includes('.')) {
        const bare = low.split('.').pop();
        if (Object.prototype.hasOwnProperty.call(row, bare)) return row[bare];
      }
      return null;
    }

    function parseOr() {
      let left = parseAnd();
      while (matchId('OR')) {
        const right = parseAnd();
        left = (Boolean(left) || Boolean(right)) ? 1 : 0;
      }
      return left;
    }

    function parseAnd() {
      let left = parseNot();
      while (matchId('AND')) {
        const right = parseNot();
        left = (Boolean(left) && Boolean(right)) ? 1 : 0;
      }
      return left;
    }

    function parseNot() {
      if (matchId('NOT')) {
        return !Boolean(parseNot()) ? 1 : 0;
      }
      return parseComparison();
    }

    function parseComparison() {
      let left = parseAdd();
      const t = peek();
      if (!t) return left;

      // IS [NOT] MISSING / NULL
      if (t.type === 'ID' && t.value.toUpperCase() === 'IS') {
        consume();
        const neg = matchId('NOT');
        if (matchId('MISSING') || matchId('NULL')) {
          const m = isMissing(left);
          return (neg ? !m : m) ? 1 : 0;
        }
      }

      // [NOT] IN (...)
      if (t.type === 'ID' && t.value.toUpperCase() === 'NOT' && peek(1) && peek(1).type === 'ID' && peek(1).value.toUpperCase() === 'IN') {
        consume(); consume();
        const list = parseInList();
        return list.some(v => sasCompare(left, v) === 0) ? 0 : 1;
      }
      if (t.type === 'ID' && t.value.toUpperCase() === 'IN') {
        consume();
        const list = parseInList();
        return list.some(v => sasCompare(left, v) === 0) ? 1 : 0;
      }

      // [NOT] BETWEEN a AND b
      if (t.type === 'ID' && t.value.toUpperCase() === 'BETWEEN') {
        consume();
        const lo = parseAdd();
        matchId('AND');
        const hi = parseAdd();
        if (isNumMissing(left)) return 0;
        return (sasCompare(left, lo) >= 0 && sasCompare(left, hi) <= 0) ? 1 : 0;
      }

      // CONTAINS / ?
      if ((t.type === 'ID' && t.value.toUpperCase() === 'CONTAINS') || (t.type === 'OP' && t.value === '?')) {
        consume();
        const right = parseAdd();
        if (left == null || right == null) return 0;
        return String(left).includes(String(right)) ? 1 : 0;
      }

      // Standard comparison ops
      const opMap = { '=': 'EQ', 'EQ': 'EQ', '^=': 'NE', '~=': 'NE', '<>': 'NE', '!=': 'NE', 'NE': 'NE', '<': 'LT', 'LT': 'LT', '<=': 'LE', 'LE': 'LE', '>': 'GT', 'GT': 'GT', '>=': 'GE', 'GE': 'GE' };
      const key = t.type === 'OP' ? t.value : (t.type === 'ID' ? t.value.toUpperCase() : null);
      if (key && opMap[key]) {
        consume();
        const right = parseAdd();
        const cmp = sasCompare(left, right);
        switch (opMap[key]) {
          case 'EQ': return cmp === 0 ? 1 : 0;
          case 'NE': return cmp !== 0 ? 1 : 0;
          case 'LT': return cmp < 0 ? 1 : 0;
          case 'LE': return cmp <= 0 ? 1 : 0;
          case 'GT': return cmp > 0 ? 1 : 0;
          case 'GE': return cmp >= 0 ? 1 : 0;
        }
      }
      return left;
    }

    function parseInList() {
      const items = [];
      if (peek() && peek().type === 'OP' && peek().value === '(') consume();
      while (peek() && !(peek().type === 'OP' && peek().value === ')')) {
        items.push(parseAdd());
        if (peek() && peek().type === 'OP' && peek().value === ',') consume();
      }
      if (peek() && peek().type === 'OP' && peek().value === ')') consume();
      return items;
    }

    function parseAdd() {
      let left = parseMul();
      while (peek() && peek().type === 'OP' && ['+', '-', '||'].includes(peek().value)) {
        const op = consume().value;
        const right = parseMul();
        if (op === '||') {
          left = (left == null ? '' : String(left)) + (right == null ? '' : String(right));
        } else if (isNumMissing(left) || isNumMissing(right)) {
          left = null;
        } else {
          left = op === '+' ? Number(left) + Number(right) : Number(left) - Number(right);
        }
      }
      return left;
    }

    function parseMul() {
      let left = parsePower();
      while (peek() && peek().type === 'OP' && ['*', '/'].includes(peek().value)) {
        const op = consume().value;
        const right = parsePower();
        if (isNumMissing(left) || isNumMissing(right)) {
          left = null;
        } else if (op === '/') {
          left = Number(right) === 0 ? null : Number(left) / Number(right);
        } else {
          left = Number(left) * Number(right);
        }
      }
      return left;
    }

    function parsePower() {
      let left = parseUnary();
      if (peek() && peek().type === 'OP' && peek().value === '**') {
        consume();
        const right = parsePower();
        left = (isNumMissing(left) || isNumMissing(right)) ? null : Math.pow(Number(left), Number(right));
      }
      return left;
    }

    function parseUnary() {
      if (peek() && peek().type === 'OP' && peek().value === '-') {
        consume();
        const v = parseUnary();
        return isNumMissing(v) ? null : -Number(v);
      }
      if (peek() && peek().type === 'OP' && peek().value === '+') {
        consume();
        return parseUnary();
      }
      return parsePrimary();
    }

    function parsePrimary() {
      const t = peek();
      if (!t) return null;
      if (t.type === 'NUM' || t.type === 'STR' || t.type === 'MISSING') {
        consume();
        return t.value;
      }
      if (t.type === 'OP' && t.value === '(') {
        consume();
        const val = parseOr();
        if (peek() && peek().type === 'OP' && peek().value === ')') consume();
        return val;
      }
      if (t.type === 'ID') {
        const upper = t.value.toUpperCase();
        // CASE WHEN ... THEN ... ELSE ... END
        if (upper === 'CASE') {
          consume();
          let result = null;
          let matched = false;
          while (peek() && !(peek().type === 'ID' && peek().value.toUpperCase() === 'END')) {
            if (matchId('WHEN')) {
              const cond = parseOr();
              matchId('THEN');
              const val = parseOr();
              if (!matched && Boolean(cond)) { result = val; matched = true; }
            } else if (matchId('ELSE')) {
              const val = parseOr();
              if (!matched) { result = val; matched = true; }
            } else {
              consume();
            }
          }
          matchId('END');
          return result;
        }
        consume();
        // Function call
        if (peek() && peek().type === 'OP' && peek().value === '(') {
          consume();
          const args = [];
          while (peek() && !(peek().type === 'OP' && peek().value === ')')) {
            args.push(parseOr());
            if (peek() && peek().type === 'OP' && peek().value === ',') consume();
          }
          if (peek() && peek().type === 'OP' && peek().value === ')') consume();
          const fn = SAS_FUNCTIONS[t.value.toLowerCase()];
          if (fn) return fn(args);
          return null;
        }
        return lookupVar(t.value);
      }
      consume();
      return null;
    }

    return parseOr();
  }

  // ---- Parse Dataset Reference with Options: work.claims(in=a keep=x y rename=(a=b) where=(...)) ----
  function parseDatasetRef(text) {
    const m = text.trim().match(/^([A-Za-z_][A-Za-z0-9_.]*)\s*(?:\((.*)\))?$/i);
    if (!m) return null;
    const rawName = m[1];
    const name = normalizeDsName(rawName);
    const opts = { inVar: null, keep: null, drop: null, rename: {}, where: null, obs: null };
    const optStr = m[2];
    if (optStr) {
      const inM = optStr.match(/\bin\s*=\s*([A-Za-z_][A-Za-z0-9_]*)/i);
      if (inM) opts.inVar = inM[1].toLowerCase();
      const obsM = optStr.match(/\bobs\s*=\s*(\d+)/i);
      if (obsM) opts.obs = parseInt(obsM[1], 10);
      const renM = optStr.match(/\brename\s*=\s*\(([^)]+)\)/i);
      if (renM) {
        renM[1].trim().split(/\s+/).forEach(pair => {
          const [o, n] = pair.split('=');
          if (o && n) opts.rename[o.toLowerCase()] = n.toLowerCase();
        });
      }
      const whM = optStr.match(/\bwhere\s*=\s*\(([^)]+)\)/i);
      if (whM) opts.where = whM[1].trim();
      const keepM = optStr.match(/\bkeep\s*=\s*([^()=]+?)(?=\s+(?:drop|rename|where|in|obs)\s*=|$)/i);
      if (keepM) opts.keep = keepM[1].trim().split(/\s+/).map(s => s.toLowerCase());
      const dropM = optStr.match(/\bdrop\s*=\s*([^()=]+?)(?=\s+(?:keep|rename|where|in|obs)\s*=|$)/i);
      if (dropM) opts.drop = dropM[1].trim().split(/\s+/).map(s => s.toLowerCase());
    }
    return { rawName, name, opts };
  }

  // Split multiple dataset refs in SET or MERGE respecting parentheses
  function splitDatasetRefs(str) {
    const refs = [];
    let cur = '';
    let depth = 0;
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      if (ch === '(') depth++;
      else if (ch === ')') depth--;
      if (depth === 0 && /\s/.test(ch)) {
        if (cur.trim()) {
          // Check if next non-space char is '(' -> belongs to same ref
          let j = i + 1;
          while (j < str.length && /\s/.test(str[j])) j++;
          if (str[j] === '(') { cur += ch; continue; }
          refs.push(cur.trim());
          cur = '';
        }
      } else {
        cur += ch;
      }
    }
    if (cur.trim()) refs.push(cur.trim());
    return refs.map(parseDatasetRef).filter(Boolean);
  }

  // ---- Execute DATA Step ----
  function executeDataStep(headerStmt, bodyStmts, work, log) {
    const outSpec = headerStmt.replace(/^data\s+/i, '').trim();
    const outRef = parseDatasetRef(outSpec) || { name: 'data1', rawName: 'WORK.DATA1', opts: {} };
    const outName = outRef.name;

    let setRefs = [];
    let mergeRefs = [];
    let byVars = [];
    let inputCols = null;
    let datalinesRaw = null;
    let keepCols = outRef.opts.keep ? outRef.opts.keep.slice() : null;
    let dropCols = outRef.opts.drop ? outRef.opts.drop.slice() : null;
    const renameMap = Object.assign({}, outRef.opts.rename);
    const formats = {};
    const whereClauses = [];
    const execStmts = [];

    for (let i = 0; i < bodyStmts.length; i++) {
      const s = bodyStmts[i];
      if (s.startsWith('__DATALINES__:')) {
        datalinesRaw = s.slice('__DATALINES__:'.length);
        continue;
      }
      if (/^datalines$/i.test(s) || /^cards$/i.test(s)) continue;
      if (/^set\s+/i.test(s)) {
        setRefs = splitDatasetRefs(s.replace(/^set\s+/i, ''));
      } else if (/^merge\s+/i.test(s)) {
        mergeRefs = splitDatasetRefs(s.replace(/^merge\s+/i, ''));
      } else if (/^by\s+/i.test(s)) {
        byVars = s.replace(/^by\s+/i, '').trim().split(/\s+/).filter(w => !/^descending$/i.test(w)).map(w => w.toLowerCase());
      } else if (/^input\s+/i.test(s)) {
        const toks = s.replace(/^input\s+/i, '').trim().split(/\s+/);
        inputCols = [];
        for (let t = 0; t < toks.length; t++) {
          if (toks[t] === '$') continue;
          const isChar = toks[t + 1] === '$';
          inputCols.push({ name: toks[t].toLowerCase(), type: isChar ? 'char' : 'num' });
          if (isChar) t++;
        }
      } else if (/^keep\s+/i.test(s)) {
        keepCols = s.replace(/^keep\s+/i, '').trim().split(/\s+/).map(c => c.toLowerCase());
      } else if (/^drop\s+/i.test(s)) {
        dropCols = (dropCols || []).concat(s.replace(/^drop\s+/i, '').trim().split(/\s+/).map(c => c.toLowerCase()));
      } else if (/^rename\s+/i.test(s)) {
        s.replace(/^rename\s+/i, '').trim().split(/\s+/).forEach(pair => {
          const [o, n] = pair.split('=');
          if (o && n) renameMap[o.toLowerCase()] = n.toLowerCase();
        });
      } else if (/^format\s+/i.test(s)) {
        const parts = s.replace(/^format\s+/i, '').trim().split(/\s+/);
        let pending = [];
        for (const p of parts) {
          if (p.includes('.')) {
            pending.forEach(c => { formats[c.toLowerCase()] = p; });
            pending = [];
          } else {
            pending.push(p);
          }
        }
      } else if (/^length\s+/i.test(s)) {
        // Accepted silently for beginner SAS compatibility
      } else if (/^where\s+/i.test(s)) {
        whereClauses.push(s.replace(/^where\s+/i, '').trim());
      } else {
        execStmts.push(s);
      }
    }

    // Build source rows & schema
    let sourceRows = [];
    let colOrder = [];
    const colTypes = {};
    const inFlagVars = new Set();

    if (inputCols && datalinesRaw !== null) {
      inputCols.forEach(c => { colOrder.push(c.name); colTypes[c.name] = c.type; });
      const lines = datalinesRaw.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
      for (const line of lines) {
        const vals = line.split(/\s+/);
        const row = {};
        inputCols.forEach((c, idx) => {
          const raw = vals[idx];
          if (c.type === 'num') {
            row[c.name] = (raw === undefined || raw === '.') ? null : Number(raw);
          } else {
            row[c.name] = raw === undefined ? '' : raw;
          }
        });
        sourceRows.push(row);
      }
    } else if (setRefs.length > 0) {
      for (const ref of setRefs) {
        const ds = work[ref.name];
        if (!ds) {
          log.push({ level: 'ERROR', text: `ERROR: File WORK.${ref.name.toUpperCase()} does not exist.` });
          return null;
        }
        log.push({ level: 'NOTE', text: `NOTE: There were ${ds.rows.length} observations read from the data set WORK.${ref.name.toUpperCase()}.` });
        ds.columns.forEach(c => {
          const cname = ref.opts.rename[c.name] || c.name;
          if (!colOrder.includes(cname)) colOrder.push(cname);
          colTypes[cname] = c.type;
        });
        let rows = ds.rows.map(r => {
          const nr = {};
          Object.keys(r).forEach(k => {
            const nk = ref.opts.rename[k] || k;
            nr[nk] = r[k];
          });
          return nr;
        });
        if (ref.opts.where) {
          rows = rows.filter(r => Boolean(evalExpr(ref.opts.where, r)));
        }
        sourceRows = sourceRows.concat(rows);
      }
    } else if (mergeRefs.length > 0) {
      if (byVars.length === 0) {
        log.push({ level: 'WARNING', text: 'WARNING: MERGE without BY statement performs a 1-to-1 positional merge. Use BY <key> for relational joins.' });
      }
      const datasets = [];
      for (const ref of mergeRefs) {
        const ds = work[ref.name];
        if (!ds) {
          log.push({ level: 'ERROR', text: `ERROR: File WORK.${ref.name.toUpperCase()} does not exist.` });
          return null;
        }
        if (byVars.length > 0) {
          const byKey = byVars[0];
          const isSorted = ds.sortedBy && ds.sortedBy[0] === byKey;
          // Also check if rows are already in ascending order
          let actuallySorted = true;
          for (let r = 1; r < ds.rows.length; r++) {
            if (sasCompare(ds.rows[r - 1][byKey], ds.rows[r][byKey]) > 0) {
              actuallySorted = false;
              break;
            }
          }
          if (!isSorted && !actuallySorted) {
            log.push({ level: 'ERROR', text: `ERROR: BY variables are not properly sorted on data set WORK.${ref.name.toUpperCase()}. Run PROC SORT DATA=work.${ref.name}; BY ${byKey}; RUN; first!` });
            return null;
          }
        }
        log.push({ level: 'NOTE', text: `NOTE: There were ${ds.rows.length} observations read from the data set WORK.${ref.name.toUpperCase()}.` });
        ds.columns.forEach(c => {
          const cname = ref.opts.rename[c.name] || c.name;
          if (!colOrder.includes(cname)) colOrder.push(cname);
          colTypes[cname] = c.type;
        });
        if (ref.opts.inVar) inFlagVars.add(ref.opts.inVar);
        datasets.push({ ref, ds });
      }

      if (byVars.length > 0) {
        const byKey = byVars[0];
        // Group each dataset by key
        const keySet = new Set();
        const grouped = datasets.map(({ ref, ds }) => {
          const map = new Map();
          ds.rows.forEach(r => {
            const k = r[byKey];
            keySet.add(k);
            if (!map.has(k)) map.set(k, []);
            map.get(k).push(r);
          });
          return { ref, map };
        });
        const sortedKeys = Array.from(keySet).sort(sasCompare);
        for (const k of sortedKeys) {
          const maxLen = Math.max(...grouped.map(g => (g.map.get(k) || []).length));
          for (let idx = 0; idx < maxLen; idx++) {
            const merged = {};
            colOrder.forEach(c => { merged[c] = colTypes[c] === 'num' ? null : ''; });
            grouped.forEach(({ ref, map }) => {
              const arr = map.get(k) || [];
              const hasMatch = arr.length > 0;
              if (ref.opts.inVar) merged[ref.opts.inVar] = hasMatch ? 1 : 0;
              if (hasMatch) {
                const srcRow = arr[Math.min(idx, arr.length - 1)];
                Object.keys(srcRow).forEach(col => {
                  const targetCol = ref.opts.rename[col] || col;
                  merged[targetCol] = srcRow[col];
                });
              }
            });
            sourceRows.push(merged);
          }
        }
      } else {
        // Positional 1-to-1 merge
        const maxLen = Math.max(...datasets.map(d => d.ds.rows.length));
        for (let idx = 0; idx < maxLen; idx++) {
          const merged = {};
          datasets.forEach(({ ref, ds }) => {
            const r = ds.rows[idx];
            if (ref.opts.inVar) merged[ref.opts.inVar] = r ? 1 : 0;
            if (r) Object.assign(merged, r);
          });
          sourceRows.push(merged);
        }
      }
    } else {
      // Single-row DATA step with no SET/INPUT
      sourceRows = [{}];
    }

    // Track input column set for authentic WHERE validation
    const inputColSet = new Set(colOrder);
    inFlagVars.forEach(v => inputColSet.add(v));

    // Apply WHERE clauses BEFORE DATA step body (authentic SAS behavior)
    if (whereClauses.length > 0) {
      try {
        sourceRows = sourceRows.filter(row => {
          return whereClauses.every(w => Boolean(evalExpr(w, row, inputColSet)));
        });
      } catch (err) {
        log.push({ level: 'ERROR', text: `ERROR: ${err.message} (Remember: WHERE filters input columns BEFORE new variables are created. Use IF to filter newly computed variables!)` });
        return null;
      }
    }

    // Execute DATA step body statements row-by-row (PDV simulation)
    const outRows = [];
    for (const srcRow of sourceRows) {
      const row = Object.assign({}, srcRow);
      let keepRow = true;

      for (let sIdx = 0; sIdx < execStmts.length; sIdx++) {
        const stmt = execStmts[sIdx];
        if (!keepRow) break;

        // IF ... THEN ... ELSE ... chain
        if (/^if\s+/i.test(stmt)) {
          const thenMatch = stmt.match(/^if\s+(.+?)\s+then\s+(.+)$/i);
          if (!thenMatch) {
            // Subsetting IF
            const cond = stmt.replace(/^if\s+/i, '').trim();
            if (!Boolean(evalExpr(cond, row))) {
              keepRow = false;
            }
          } else {
            // Collect IF / ELSE IF / ELSE chain
            let branchTaken = false;
            const cond = thenMatch[1].trim();
            const action = thenMatch[2].trim();
            if (Boolean(evalExpr(cond, row))) {
              branchTaken = true;
              if (/^delete$/i.test(action)) { keepRow = false; }
              else if (!/^do$/i.test(action)) { applyAssignment(action, row, colOrder, colTypes); }
            }
            // Handle following ELSE IF / ELSE statements
            while (sIdx + 1 < execStmts.length && /^else\b/i.test(execStmts[sIdx + 1])) {
              sIdx++;
              const elseStmt = execStmts[sIdx].replace(/^else\s+/i, '').trim();
              if (/^if\s+/i.test(elseStmt)) {
                const em = elseStmt.match(/^if\s+(.+?)\s+then\s+(.+)$/i);
                if (em && !branchTaken && Boolean(evalExpr(em[1].trim(), row))) {
                  branchTaken = true;
                  if (/^delete$/i.test(em[2].trim())) keepRow = false;
                  else applyAssignment(em[2].trim(), row, colOrder, colTypes);
                }
              } else {
                if (!branchTaken) {
                  branchTaken = true;
                  if (/^delete$/i.test(elseStmt)) keepRow = false;
                  else applyAssignment(elseStmt, row, colOrder, colTypes);
                }
              }
            }
          }
          continue;
        }

        // Assignment: var = expr
        if (/^[A-Za-z_][A-Za-z0-9_]*\s*=/.test(stmt)) {
          applyAssignment(stmt, row, colOrder, colTypes);
        }
      }

      if (keepRow) outRows.push(row);
    }

    // Remove temporary IN= variables
    let finalCols = colOrder.filter(c => !inFlagVars.has(c));
    if (keepCols) {
      finalCols = finalCols.filter(c => keepCols.includes(c));
    }
    if (dropCols) {
      finalCols = finalCols.filter(c => !dropCols.includes(c));
    }

    // Apply RENAME
    const renamedCols = finalCols.map(c => ({
      name: renameMap[c] || c,
      type: colTypes[c] || 'num',
      format: formats[renameMap[c] || c] || formats[c] || null
    }));

    const finalRows = outRows.map(r => {
      const nr = {};
      finalCols.forEach(c => {
        const target = renameMap[c] || c;
        nr[target] = Object.prototype.hasOwnProperty.call(r, c) ? r[c] : (colTypes[c] === 'char' ? '' : null);
      });
      return nr;
    });

    const newDs = {
      name: outName,
      library: 'WORK',
      sortedBy: byVars.slice(),
      columns: renamedCols,
      rows: finalRows
    };
    work[outName] = newDs;
    log.push({ level: 'NOTE', text: `NOTE: The data set WORK.${outName.toUpperCase()} has ${finalRows.length} observations and ${renamedCols.length} variables.` });
    return outName;
  }

  function applyAssignment(stmt, row, colOrder, colTypes) {
    const eqIdx = stmt.indexOf('=');
    if (eqIdx === -1) return;
    const varName = stmt.slice(0, eqIdx).trim().toLowerCase();
    const expr = stmt.slice(eqIdx + 1).trim();
    const val = evalExpr(expr, row);
    row[varName] = val;
    if (!colOrder.includes(varName)) {
      colOrder.push(varName);
      colTypes[varName] = typeof val === 'string' ? 'char' : 'num';
    }
  }

  // ---- Execute PROC SORT ----
  function executeProcSort(header, body, work, log) {
    const dataM = header.match(/\bdata\s*=\s*([A-Za-z_][A-Za-z0-9_.]*)/i);
    if (!dataM) { log.push({ level: 'ERROR', text: 'ERROR: PROC SORT requires DATA=<dataset>.' }); return null; }
    const inName = normalizeDsName(dataM[1]);
    const ds = work[inName];
    if (!ds) { log.push({ level: 'ERROR', text: `ERROR: File WORK.${inName.toUpperCase()} does not exist.` }); return null; }
    const outM = header.match(/\bout\s*=\s*([A-Za-z_][A-Za-z0-9_.]*)/i);
    const outName = outM ? normalizeDsName(outM[1]) : inName;
    const nodupkey = /\bnodupkey\b/i.test(header);

    const byStmt = body.find(s => /^by\s+/i.test(s));
    if (!byStmt) { log.push({ level: 'ERROR', text: 'ERROR: PROC SORT requires a BY statement.' }); return null; }

    const tokens = byStmt.replace(/^by\s+/i, '').trim().split(/\s+/);
    const keys = [];
    let nextDesc = false;
    for (const t of tokens) {
      if (/^descending$/i.test(t)) { nextDesc = true; continue; }
      keys.push({ col: t.toLowerCase(), desc: nextDesc });
      nextDesc = false;
    }

    let rows = ds.rows.map(r => Object.assign({}, r));
    rows.sort((a, b) => {
      for (const k of keys) {
        const cmp = sasCompare(a[k.col], b[k.col]);
        if (cmp !== 0) return k.desc ? -cmp : cmp;
      }
      return 0;
    });

    let dupCount = 0;
    if (nodupkey) {
      const seen = new Set();
      const deduped = [];
      for (const r of rows) {
        const sig = keys.map(k => String(r[k.col])).join('||');
        if (!seen.has(sig)) { seen.add(sig); deduped.push(r); }
        else dupCount++;
      }
      rows = deduped;
      log.push({ level: 'NOTE', text: `NOTE: ${dupCount} observations with duplicate key values were deleted.` });
    }

    work[outName] = {
      name: outName,
      library: 'WORK',
      sortedBy: keys.map(k => k.col),
      columns: ds.columns.map(c => Object.assign({}, c)),
      rows
    };
    log.push({ level: 'NOTE', text: `NOTE: The data set WORK.${outName.toUpperCase()} has ${rows.length} observations and ${ds.columns.length} variables.` });
    return outName;
  }

  // ---- Execute PROC MEANS / PROC SUMMARY ----
  function executeProcMeans(isSummary, header, body, work, log, outputs, currentTitle) {
    const dataM = header.match(/\bdata\s*=\s*([A-Za-z_][A-Za-z0-9_.]*)/i);
    if (!dataM) { log.push({ level: 'ERROR', text: `ERROR: PROC ${isSummary ? 'SUMMARY' : 'MEANS'} requires DATA=<dataset>.` }); return null; }
    const inName = normalizeDsName(dataM[1]);
    const ds = work[inName];
    if (!ds) { log.push({ level: 'ERROR', text: `ERROR: File WORK.${inName.toUpperCase()} does not exist.` }); return null; }

    const noprint = isSummary ? !/\bprint\b/i.test(header) : /\bnoprint\b/i.test(header);
    const statKeywords = ['N', 'MEAN', 'MIN', 'MAX', 'SUM', 'STD'];
    const headerUpper = header.toUpperCase().split(/\s+/);
    let stats = statKeywords.filter(st => headerUpper.includes(st));
    if (stats.length === 0) stats = ['N', 'MEAN', 'MIN', 'MAX', 'SUM'];

    let classVars = [];
    let varCols = [];
    let whereCond = null;
    let outputStmt = null;

    for (const s of body) {
      if (/^class\s+/i.test(s)) classVars = s.replace(/^class\s+/i, '').trim().split(/\s+/).map(v => v.toLowerCase());
      else if (/^var\s+/i.test(s)) varCols = s.replace(/^var\s+/i, '').trim().split(/\s+/).map(v => v.toLowerCase());
      else if (/^where\s+/i.test(s)) whereCond = s.replace(/^where\s+/i, '').trim();
      else if (/^output\s+/i.test(s)) outputStmt = s;
    }

    if (varCols.length === 0) {
      varCols = ds.columns.filter(c => c.type === 'num').map(c => c.name);
    }

    let rows = ds.rows;
    if (whereCond) rows = rows.filter(r => Boolean(evalExpr(whereCond, r)));

    // Group rows
    const groups = new Map();
    for (const r of rows) {
      const key = classVars.length ? classVars.map(c => String(r[c] ?? '.')).join('||') : '__ALL__';
      if (!groups.has(key)) groups.set(key, { keys: classVars.map(c => r[c]), rows: [] });
      groups.get(key).rows.push(r);
    }

    function calcStats(vals) {
      const nums = vals.filter(v => typeof v === 'number' && !Number.isNaN(v));
      const n = nums.length;
      const sum = n ? nums.reduce((a, b) => a + b, 0) : null;
      const mean = n ? sum / n : null;
      const min = n ? Math.min(...nums) : null;
      const max = n ? Math.max(...nums) : null;
      const std = n > 1 ? Math.sqrt(nums.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / (n - 1)) : null;
      return { N: n, SUM: sum, MEAN: mean, MIN: min, MAX: max, STD: std };
    }

    const reportCols = [...classVars, ...(varCols.length > 1 ? ['variable'] : []), ...stats.map(s => s.toLowerCase())];
    const reportRows = [];
    const sortedGroups = Array.from(groups.values()).sort((a, b) => sasCompare(a.keys[0], b.keys[0]));

    for (const g of sortedGroups) {
      for (const vc of varCols) {
        const st = calcStats(g.rows.map(r => r[vc]));
        const outRow = {};
        classVars.forEach((cv, idx) => { outRow[cv] = g.keys[idx]; });
        if (varCols.length > 1) outRow.variable = vc;
        stats.forEach(s => {
          const val = st[s];
          outRow[s.toLowerCase()] = val === null ? null : (s === 'N' ? val : Number(val.toFixed(2)));
        });
        reportRows.push(outRow);
      }
    }

    log.push({ level: 'NOTE', text: `NOTE: There were ${rows.length} observations read from the data set WORK.${inName.toUpperCase()}.` });

    if (!noprint) {
      outputs.push({
        type: 'report',
        title: currentTitle || `The ${isSummary ? 'SUMMARY' : 'MEANS'} Procedure — Analysis Variable: ${varCols.join(', ')}`,
        columns: reportCols,
        rows: reportRows
      });
    }

    let createdOut = null;
    if (outputStmt) {
      const outM = outputStmt.match(/\bout\s*=\s*([A-Za-z_][A-Za-z0-9_.]*)/i);
      if (outM) {
        createdOut = normalizeDsName(outM[1]);
        // Parse stat=alias pairs e.g. sum=total_claims mean=avg_claim n=claim_count
        const rest = outputStmt.replace(/^output\s+out\s*=\s*[A-Za-z_][A-Za-z0-9_.]*/i, '').trim();
        const mappings = [];
        const pairRegex = /\b(sum|mean|min|max|n|std)(?:\(([A-Za-z_][A-Za-z0-9_]*)\))?\s*=\s*([A-Za-z_][A-Za-z0-9_]*)?/gi;
        let pm;
        while ((pm = pairRegex.exec(rest)) !== null) {
          const stat = pm[1].toUpperCase();
          const vname = (pm[2] || varCols[0]).toLowerCase();
          const alias = (pm[3] || `${vname}_${stat.toLowerCase()}`).toLowerCase();
          mappings.push({ stat, vname, alias });
        }
        if (mappings.length === 0) {
          mappings.push({ stat: 'SUM', vname: varCols[0], alias: `${varCols[0]}_sum` });
        }
        const dsCols = [
          ...classVars.map(c => ({ name: c, type: (ds.columns.find(x => x.name === c) || {}).type || 'char' })),
          ...mappings.map(m => ({ name: m.alias, type: 'num' }))
        ];
        const dsRows = sortedGroups.map(g => {
          const r = {};
          classVars.forEach((cv, idx) => { r[cv] = g.keys[idx]; });
          mappings.forEach(m => {
            const st = calcStats(g.rows.map(x => x[m.vname]));
            const v = st[m.stat];
            r[m.alias] = v === null ? null : (m.stat === 'N' ? v : Number(v.toFixed(2)));
          });
          return r;
        });
        work[createdOut] = { name: createdOut, library: 'WORK', sortedBy: classVars.slice(), columns: dsCols, rows: dsRows };
        log.push({ level: 'NOTE', text: `NOTE: The data set WORK.${createdOut.toUpperCase()} has ${dsRows.length} observations and ${dsCols.length} variables.` });
      }
    }
    return createdOut;
  }

  // ---- Execute PROC FREQ ----
  function executeProcFreq(header, body, work, log, outputs, currentTitle) {
    const dataM = header.match(/\bdata\s*=\s*([A-Za-z_][A-Za-z0-9_.]*)/i);
    if (!dataM) { log.push({ level: 'ERROR', text: 'ERROR: PROC FREQ requires DATA=<dataset>.' }); return; }
    const inName = normalizeDsName(dataM[1]);
    const ds = work[inName];
    if (!ds) { log.push({ level: 'ERROR', text: `ERROR: File WORK.${inName.toUpperCase()} does not exist.` }); return; }

    let whereCond = null;
    const tableStmts = [];
    for (const s of body) {
      if (/^where\s+/i.test(s)) whereCond = s.replace(/^where\s+/i, '').trim();
      else if (/^tables?\s+/i.test(s)) tableStmts.push(s.replace(/^tables?\s+/i, '').replace(/\/.*$/, '').trim());
    }
    let rows = ds.rows;
    if (whereCond) rows = rows.filter(r => Boolean(evalExpr(whereCond, r)));
    log.push({ level: 'NOTE', text: `NOTE: There were ${rows.length} observations read from the data set WORK.${inName.toUpperCase()}.` });

    for (const tbl of tableStmts) {
      if (tbl.includes('*')) {
        const [v1, v2] = tbl.split('*').map(x => x.trim().toLowerCase());
        const rVals = Array.from(new Set(rows.map(r => r[v1] ?? '.'))).sort(sasCompare);
        const cVals = Array.from(new Set(rows.map(r => r[v2] ?? '.'))).sort(sasCompare);
        const matrix = rVals.map(rv => {
          const obj = { [v1]: rv };
          let total = 0;
          cVals.forEach(cv => {
            const cnt = rows.filter(r => (r[v1] ?? '.') === rv && (r[v2] ?? '.') === cv).length;
            obj[String(cv)] = cnt;
            total += cnt;
          });
          obj.Total = total;
          return obj;
        });
        outputs.push({
          type: 'report',
          title: currentTitle || `The FREQ Procedure — Table of ${v1} by ${v2}`,
          columns: [v1, ...cVals.map(String), 'Total'],
          rows: matrix
        });
      } else {
        const vars = tbl.split(/\s+/).filter(Boolean).map(v => v.toLowerCase());
        for (const v of vars) {
          const counts = new Map();
          let validTotal = 0;
          rows.forEach(r => {
            const val = r[v];
            if (!isMissing(val)) {
              counts.set(val, (counts.get(val) || 0) + 1);
              validTotal++;
            }
          });
          const sorted = Array.from(counts.entries()).sort((a, b) => sasCompare(a[0], b[0]));
          let cumFreq = 0;
          const outRows = sorted.map(([val, freq]) => {
            cumFreq += freq;
            return {
              [v]: val,
              Frequency: freq,
              Percent: Number(((freq / validTotal) * 100).toFixed(2)),
              'Cumulative Frequency': cumFreq,
              'Cumulative Percent': Number(((cumFreq / validTotal) * 100).toFixed(2))
            };
          });
          outputs.push({
            type: 'report',
            title: currentTitle || `The FREQ Procedure — ${v}`,
            columns: [v, 'Frequency', 'Percent', 'Cumulative Frequency', 'Cumulative Percent'],
            rows: outRows
          });
        }
      }
    }
  }

  // ---- Execute PROC PRINT ----
  function executeProcPrint(header, body, work, log, outputs, currentTitle) {
    const dataM = header.match(/\bdata\s*=\s*([A-Za-z_][A-Za-z0-9_.]*(?:\([^)]*\))?)/i);
    if (!dataM) { log.push({ level: 'ERROR', text: 'ERROR: PROC PRINT requires DATA=<dataset>.' }); return; }
    const ref = parseDatasetRef(dataM[1]);
    const ds = work[ref.name];
    if (!ds) { log.push({ level: 'ERROR', text: `ERROR: File WORK.${ref.name.toUpperCase()} does not exist.` }); return; }

    const noobs = /\bnoobs\b/i.test(header);
    let varCols = null;
    let sumCols = [];
    let whereCond = ref.opts.where;
    const formats = {};

    for (const s of body) {
      if (/^var\s+/i.test(s)) varCols = s.replace(/^var\s+/i, '').trim().split(/\s+/).map(c => c.toLowerCase());
      else if (/^sum\s+/i.test(s)) sumCols = s.replace(/^sum\s+/i, '').trim().split(/\s+/).map(c => c.toLowerCase());
      else if (/^where\s+/i.test(s)) whereCond = s.replace(/^where\s+/i, '').trim();
      else if (/^format\s+/i.test(s)) {
        const parts = s.replace(/^format\s+/i, '').trim().split(/\s+/);
        let pending = [];
        for (const p of parts) {
          if (p.includes('.')) { pending.forEach(c => { formats[c.toLowerCase()] = p; }); pending = []; }
          else pending.push(p);
        }
      }
    }

    let rows = ds.rows;
    if (whereCond) rows = rows.filter(r => Boolean(evalExpr(whereCond, r)));
    if (ref.opts.obs != null) rows = rows.slice(0, ref.opts.obs);

    const cols = varCols || ds.columns.map(c => c.name);
    const displayCols = noobs ? cols : ['Obs', ...cols];
    const displayRows = rows.map((r, idx) => {
      const obj = {};
      if (!noobs) obj.Obs = idx + 1;
      cols.forEach(c => {
        obj[c] = formats[c] ? formatValue(r[c], formats[c]) : r[c];
      });
      return obj;
    });

    let summaryRow = null;
    if (sumCols.length > 0) {
      summaryRow = {};
      displayCols.forEach(c => { summaryRow[c] = ''; });
      if (!noobs) summaryRow.Obs = 'Total';
      else summaryRow[displayCols[0]] = 'Total';
      sumCols.forEach(sc => {
        const tot = rows.reduce((acc, r) => acc + (typeof r[sc] === 'number' ? r[sc] : 0), 0);
        summaryRow[sc] = formats[sc] ? formatValue(tot, formats[sc]) : Number(tot.toFixed(2));
      });
    }

    log.push({ level: 'NOTE', text: `NOTE: There were ${rows.length} observations read from the data set WORK.${ref.name.toUpperCase()}.` });
    outputs.push({
      type: 'report',
      title: currentTitle || `The PRINT Procedure — WORK.${ref.name.toUpperCase()}`,
      columns: displayCols,
      rows: displayRows,
      summaryRow
    });
  }

  // ---- Execute PROC REPORT ----
  function executeProcReport(header, body, work, log, outputs, currentTitle) {
    const dataM = header.match(/\bdata\s*=\s*([A-Za-z_][A-Za-z0-9_.]*)/i);
    if (!dataM) { log.push({ level: 'ERROR', text: 'ERROR: PROC REPORT requires DATA=<dataset>.' }); return; }
    const inName = normalizeDsName(dataM[1]);
    const ds = work[inName];
    if (!ds) { log.push({ level: 'ERROR', text: `ERROR: File WORK.${inName.toUpperCase()} does not exist.` }); return; }

    let cols = ds.columns.map(c => c.name);
    const defs = {};
    let whereCond = null;
    let summarize = false;

    for (const s of body) {
      if (/^column\s+/i.test(s)) {
        cols = s.replace(/^column\s+/i, '').trim().split(/\s+/).map(c => c.toLowerCase());
      } else if (/^define\s+/i.test(s)) {
        const m = s.match(/^define\s+([A-Za-z_][A-Za-z0-9_]*)\s*\/\s*(.*)$/i);
        if (m) {
          const col = m[1].toLowerCase();
          const rest = m[2];
          const usage = /\bgroup\b/i.test(rest) ? 'GROUP' : (/\bmean\b/i.test(rest) ? 'MEAN' : (/\bsum\b/i.test(rest) || /\banalysis\b/i.test(rest) ? 'SUM' : 'DISPLAY'));
          const fmtM = rest.match(/\bformat\s*=\s*([A-Za-z0-9_.]+)/i);
          const lblM = rest.match(/['"]([^'"]+)['"]/);
          defs[col] = { usage, format: fmtM ? fmtM[1] : null, label: lblM ? lblM[1] : col };
        }
      } else if (/^where\s+/i.test(s)) {
        whereCond = s.replace(/^where\s+/i, '').trim();
      } else if (/^rbreak\s+after/i.test(s) && /\bsummarize\b/i.test(s)) {
        summarize = true;
      }
    }

    let rows = ds.rows;
    if (whereCond) rows = rows.filter(r => Boolean(evalExpr(whereCond, r)));

    const groupCols = cols.filter(c => defs[c] && defs[c].usage === 'GROUP');
    const colHeaders = cols.map(c => (defs[c] && defs[c].label) || c);

    let outRows = [];
    if (groupCols.length > 0) {
      const groups = new Map();
      rows.forEach(r => {
        const k = groupCols.map(g => String(r[g] ?? '.')).join('||');
        if (!groups.has(k)) groups.set(k, []);
        groups.get(k).push(r);
      });
      const sortedEntries = Array.from(groups.entries()).sort((a, b) => sasCompare(a[0], b[0]));
      outRows = sortedEntries.map(([, gRows]) => {
        const obj = {};
        cols.forEach((c, idx) => {
          const h = colHeaders[idx];
          const d = defs[c] || { usage: 'DISPLAY' };
          if (d.usage === 'GROUP' || d.usage === 'DISPLAY') {
            obj[h] = gRows[0][c];
          } else {
            const nums = gRows.map(x => x[c]).filter(v => typeof v === 'number' && !Number.isNaN(v));
            const raw = d.usage === 'MEAN' ? (nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null) : nums.reduce((a, b) => a + b, 0);
            obj[h] = d.format ? formatValue(raw, d.format) : (raw == null ? '.' : Number(raw.toFixed(2)));
          }
        });
        return obj;
      });
    } else {
      outRows = rows.map(r => {
        const obj = {};
        cols.forEach((c, idx) => {
          const h = colHeaders[idx];
          const d = defs[c] || {};
          obj[h] = d.format ? formatValue(r[c], d.format) : r[c];
        });
        return obj;
      });
    }

    let summaryRow = null;
    if (summarize) {
      summaryRow = {};
      cols.forEach((c, idx) => {
        const h = colHeaders[idx];
        const d = defs[c] || {};
        if (idx === 0) { summaryRow[h] = 'Total'; }
        else if (d.usage === 'SUM' || d.usage === 'MEAN') {
          const nums = rows.map(x => x[c]).filter(v => typeof v === 'number' && !Number.isNaN(v));
          const raw = d.usage === 'MEAN' ? (nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null) : nums.reduce((a, b) => a + b, 0);
          summaryRow[h] = d.format ? formatValue(raw, d.format) : (raw == null ? '.' : Number(raw.toFixed(2)));
        } else {
          summaryRow[h] = '';
        }
      });
    }

    log.push({ level: 'NOTE', text: `NOTE: There were ${rows.length} observations read from the data set WORK.${inName.toUpperCase()}.` });
    outputs.push({
      type: 'report',
      title: currentTitle || `The REPORT Procedure — WORK.${inName.toUpperCase()}`,
      columns: colHeaders,
      rows: outRows,
      summaryRow
    });
  }

  // ---- Execute PROC SQL ----
  function executeProcSql(body, work, log, outputs, currentTitle) {
    const created = [];
    for (const stmt of body) {
      if (/^quit$/i.test(stmt)) break;
      let targetTable = null;
      let sql = stmt.trim();
      const createM = sql.match(/^create\s+table\s+([A-Za-z_][A-Za-z0-9_.]*)\s+as\s+(select[\s\S]+)$/i);
      if (createM) {
        targetTable = normalizeDsName(createM[1]);
        sql = createM[2].trim();
      }
      if (!/^select\s+/i.test(sql)) continue;

      // Parse clauses: SELECT ... FROM ... [JOIN ...] [WHERE ...] [GROUP BY ...] [HAVING ...] [ORDER BY ...]
      const clauseRe = /\b(select|from|where|group\s+by|having|order\s+by)\b/gi;
      const matches = [];
      let m;
      // Avoid matching keywords inside parentheses
      let depth = 0;
      const topPositions = [];
      for (let i = 0; i < sql.length; i++) {
        if (sql[i] === '(') depth++;
        else if (sql[i] === ')') depth--;
        if (depth === 0) topPositions.push(i);
      }
      const topSet = new Set(topPositions);
      while ((m = clauseRe.exec(sql)) !== null) {
        if (topSet.has(m.index)) {
          matches.push({ key: m[1].toUpperCase().replace(/\s+/g, ' '), index: m.index, end: m.index + m[0].length });
        }
      }

      const clauses = {};
      for (let i = 0; i < matches.length; i++) {
        const start = matches[i].end;
        const end = i + 1 < matches.length ? matches[i + 1].index : sql.length;
        clauses[matches[i].key] = sql.slice(start, end).trim();
      }

      if (!clauses.FROM) {
        log.push({ level: 'ERROR', text: 'ERROR: PROC SQL SELECT requires a FROM clause.' });
        continue;
      }

      // Parse FROM + JOINs
      const joinParts = clauses.FROM.split(/\b(inner\s+join|left\s+(?:outer\s+)?join|right\s+(?:outer\s+)?join|full\s+(?:outer\s+)?join|join)\b/i);
      const baseSpec = joinParts[0].trim().split(/\s+(?:as\s+)?/i);
      const baseName = normalizeDsName(baseSpec[0]);
      const baseAlias = (baseSpec[1] || baseName).toLowerCase();
      const baseDs = work[baseName];
      if (!baseDs) {
        log.push({ level: 'ERROR', text: `ERROR: File WORK.${baseName.toUpperCase()} does not exist.` });
        continue;
      }

      let combinedRows = baseDs.rows.map(r => {
        const obj = {};
        Object.keys(r).forEach(k => {
          obj[k] = r[k];
          obj[`${baseAlias}.${k}`] = r[k];
        });
        return obj;
      });
      let allColNames = baseDs.columns.map(c => c.name);

      for (let j = 1; j < joinParts.length; j += 2) {
        const joinType = joinParts[j].toUpperCase();
        const rightClause = joinParts[j + 1].trim();
        const onIdx = rightClause.search(/\bon\b/i);
        const tblPart = (onIdx >= 0 ? rightClause.slice(0, onIdx) : rightClause).trim();
        const onExpr = onIdx >= 0 ? rightClause.slice(onIdx + 2).trim() : null;
        const rSpec = tblPart.split(/\s+(?:as\s+)?/i);
        const rName = normalizeDsName(rSpec[0]);
        const rAlias = (rSpec[1] || rName).toLowerCase();
        const rDs = work[rName];
        if (!rDs) {
          log.push({ level: 'ERROR', text: `ERROR: File WORK.${rName.toUpperCase()} does not exist.` });
          combinedRows = [];
          break;
        }
        rDs.columns.forEach(c => { if (!allColNames.includes(c.name)) allColNames.push(c.name); });

        const nextRows = [];
        const matchedRight = new Set();
        for (const lr of combinedRows) {
          let found = false;
          rDs.rows.forEach((rr, rIdx) => {
            const cand = Object.assign({}, lr);
            Object.keys(rr).forEach(k => {
              if (!Object.prototype.hasOwnProperty.call(cand, k)) cand[k] = rr[k];
              cand[`${rAlias}.${k}`] = rr[k];
            });
            if (!onExpr || Boolean(evalExpr(onExpr, cand))) {
              found = true;
              matchedRight.add(rIdx);
              nextRows.push(cand);
            }
          });
          if (!found && (joinType.includes('LEFT') || joinType.includes('FULL'))) {
            const cand = Object.assign({}, lr);
            rDs.columns.forEach(c => {
              if (!Object.prototype.hasOwnProperty.call(cand, c.name)) cand[c.name] = c.type === 'num' ? null : '';
              cand[`${rAlias}.${c.name}`] = c.type === 'num' ? null : '';
            });
            nextRows.push(cand);
          }
        }
        if (joinType.includes('RIGHT') || joinType.includes('FULL')) {
          rDs.rows.forEach((rr, rIdx) => {
            if (!matchedRight.has(rIdx)) {
              const cand = {};
              Object.keys(rr).forEach(k => { cand[k] = rr[k]; cand[`${rAlias}.${k}`] = rr[k]; });
              nextRows.push(cand);
            }
          });
        }
        combinedRows = nextRows;
      }

      // WHERE
      if (clauses.WHERE) {
        combinedRows = combinedRows.filter(r => Boolean(evalExpr(clauses.WHERE, r)));
      }

      // Parse SELECT list
      let selectRaw = clauses.SELECT.trim();
      let isDistinct = false;
      if (/^distinct\s+/i.test(selectRaw)) {
        isDistinct = true;
        selectRaw = selectRaw.replace(/^distinct\s+/i, '').trim();
      }
      const selectItems = splitTopLevelCommas(selectRaw).map(item => {
        const asM = item.match(/^([\s\S]+?)\s+as\s+([A-Za-z_][A-Za-z0-9_]*)$/i);
        const expr = asM ? asM[1].trim() : item.trim();
        const alias = asM ? asM[2].toLowerCase() : expr.split('.').pop().toLowerCase();
        return { expr, alias };
      });

      const hasAgg = selectItems.some(it => /\b(count|sum|avg|mean|min|max)\s*\(/i.test(it.expr));
      const groupByCols = clauses['GROUP BY'] ? clauses['GROUP BY'].split(',').map(s => s.trim().toLowerCase()) : [];

      let resultRows = [];
      let resultCols = [];

      if (selectItems.length === 1 && selectItems[0].expr === '*') {
        resultCols = allColNames;
        resultRows = combinedRows.map(r => {
          const obj = {};
          allColNames.forEach(c => { obj[c] = r[c]; });
          return obj;
        });
      } else if (groupByCols.length > 0 || hasAgg) {
        const groups = new Map();
        combinedRows.forEach(r => {
          const key = groupByCols.length ? groupByCols.map(g => String(evalExpr(g, r) ?? '.')).join('||') : '__ALL__';
          if (!groups.has(key)) groups.set(key, []);
          groups.get(key).push(r);
        });
        resultCols = selectItems.map(it => it.alias);
        for (const [, gRows] of groups.entries()) {
          const out = {};
          selectItems.forEach(it => {
            out[it.alias] = evalSqlAggExpr(it.expr, gRows);
          });
          if (!clauses.HAVING || Boolean(evalExpr(clauses.HAVING, out))) {
            resultRows.push(out);
          }
        }
      } else {
        resultCols = selectItems.map(it => it.alias);
        resultRows = combinedRows.map(r => {
          const out = {};
          selectItems.forEach(it => {
            const v = evalExpr(it.expr, r);
            out[it.alias] = typeof v === 'number' && !Number.isInteger(v) ? Number(v.toFixed(2)) : v;
          });
          return out;
        });
      }

      if (isDistinct) {
        const seen = new Set();
        resultRows = resultRows.filter(r => {
          const sig = resultCols.map(c => String(r[c])).join('||');
          if (seen.has(sig)) return false;
          seen.add(sig);
          return true;
        });
      }

      if (clauses['ORDER BY']) {
        const ordSpecs = clauses['ORDER BY'].split(',').map(s => {
          const parts = s.trim().split(/\s+/);
          return { col: parts[0].split('.').pop().toLowerCase(), desc: parts[1] && /^desc/i.test(parts[1]) };
        });
        resultRows.sort((a, b) => {
          for (const o of ordSpecs) {
            const cmp = sasCompare(a[o.col], b[o.col]);
            if (cmp !== 0) return o.desc ? -cmp : cmp;
          }
          return 0;
        });
      }

      if (targetTable) {
        work[targetTable] = {
          name: targetTable,
          library: 'WORK',
          sortedBy: [],
          columns: resultCols.map(c => ({
            name: c,
            type: resultRows.some(r => typeof r[c] === 'string') ? 'char' : 'num'
          })),
          rows: resultRows
        };
        created.push(targetTable);
        log.push({ level: 'NOTE', text: `NOTE: Table WORK.${targetTable.toUpperCase()} created, with ${resultRows.length} rows and ${resultCols.length} columns.` });
      } else {
        log.push({ level: 'NOTE', text: `NOTE: PROC SQL query returned ${resultRows.length} rows.` });
        outputs.push({
          type: 'report',
          title: currentTitle || 'PROC SQL Query Results',
          columns: resultCols,
          rows: resultRows
        });
      }
    }
    return created;
  }

  function splitTopLevelCommas(str) {
    const res = [];
    let cur = '';
    let depth = 0;
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      if (ch === '(') depth++;
      else if (ch === ')') depth--;
      if (ch === ',' && depth === 0) { res.push(cur.trim()); cur = ''; }
      else cur += ch;
    }
    if (cur.trim()) res.push(cur.trim());
    return res;
  }

  function evalSqlAggExpr(expr, gRows) {
    const aggM = expr.match(/^(count|sum|avg|mean|min|max)\s*\(([^)]+)\)$/i);
    if (aggM) {
      const fn = aggM[1].toUpperCase();
      const inner = aggM[2].trim();
      if (fn === 'COUNT') {
        if (inner === '*') return gRows.length;
        return gRows.filter(r => !isMissing(evalExpr(inner, r))).length;
      }
      const nums = gRows.map(r => evalExpr(inner, r)).filter(v => typeof v === 'number' && !Number.isNaN(v));
      if (!nums.length) return null;
      if (fn === 'SUM') return Number(nums.reduce((a, b) => a + b, 0).toFixed(2));
      if (fn === 'AVG' || fn === 'MEAN') return Number((nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(2));
      if (fn === 'MIN') return Math.min(...nums);
      if (fn === 'MAX') return Math.max(...nums);
    }
    // Otherwise evaluate on first row of group
    const v = evalExpr(expr, gRows[0]);
    return typeof v === 'number' && !Number.isInteger(v) ? Number(v.toFixed(2)) : v;
  }

  // ---- Main Entry Point ----
  function run(code, initialWork) {
    const work = initialWork || window.SASLearn.cloneWorkLibrary();
    const log = [];
    const outputs = [];
    const createdDatasets = [];
    let currentTitle = null;

    const cleaned = stripComments(code || '');
    const { stmts, error } = splitStatements(cleaned);
    if (error) {
      log.push({ level: 'ERROR', text: `ERROR: ${error}` });
      return { ok: false, log, datasets: work, createdDatasets, outputs, error };
    }

    let i = 0;
    while (i < stmts.length) {
      const s = stmts[i];

      // Global TITLE statement
      if (/^title\b/i.test(s)) {
        const tm = s.match(/^title\d*\s*['"]([^'"]*)['"]/i);
        currentTitle = tm ? tm[1] : null;
        i++;
        continue;
      }

      // DATA Step
      if (/^data\s+/i.test(s)) {
        const header = s;
        const body = [];
        i++;
        while (i < stmts.length && !/^run$/i.test(stmts[i]) && !/^(data\s+|proc\s+)/i.test(stmts[i])) {
          body.push(stmts[i]);
          i++;
        }
        if (i < stmts.length && /^run$/i.test(stmts[i])) i++;
        const outDs = executeDataStep(header, body, work, log);
        if (outDs) createdDatasets.push(outDs);
        continue;
      }

      // PROC Step
      if (/^proc\s+/i.test(s)) {
        const header = s;
        const procName = header.replace(/^proc\s+/i, '').trim().split(/\s+/)[0].toUpperCase();
        const body = [];
        i++;
        const terminator = procName === 'SQL' ? /^quit$/i : /^run$/i;
        while (i < stmts.length && !terminator.test(stmts[i]) && !/^(data\s+|proc\s+)/i.test(stmts[i])) {
          if (/^run$/i.test(stmts[i]) && procName === 'SQL') {
            log.push({ level: 'WARNING', text: 'WARNING: PROC SQL should end with QUIT; rather than RUN;.' });
            i++;
            break;
          }
          body.push(stmts[i]);
          i++;
        }
        if (i < stmts.length && terminator.test(stmts[i])) i++;

        if (procName === 'SORT') {
          const outDs = executeProcSort(header, body, work, log);
          if (outDs) createdDatasets.push(outDs);
        } else if (procName === 'MEANS' || procName === 'SUMMARY') {
          const outDs = executeProcMeans(procName === 'SUMMARY', header, body, work, log, outputs, currentTitle);
          if (outDs) createdDatasets.push(outDs);
        } else if (procName === 'FREQ') {
          executeProcFreq(header, body, work, log, outputs, currentTitle);
        } else if (procName === 'PRINT') {
          executeProcPrint(header, body, work, log, outputs, currentTitle);
        } else if (procName === 'REPORT') {
          executeProcReport(header, body, work, log, outputs, currentTitle);
        } else if (procName === 'SQL') {
          const created = executeProcSql(body, work, log, outputs, currentTitle);
          created.forEach(c => createdDatasets.push(c));
        } else {
          log.push({ level: 'WARNING', text: `WARNING: Procedure PROC ${procName} is not needed in this 80/20 beginner course.` });
        }
        continue;
      }

      i++;
    }

    const hasError = log.some(l => l.level === 'ERROR');
    if (!hasError && log.length === 0) {
      log.push({ level: 'NOTE', text: 'NOTE: SAS program submitted with no executable DATA or PROC steps.' });
    }
    return {
      ok: !hasError,
      log,
      datasets: work,
      createdDatasets,
      outputs,
      error: hasError ? log.find(l => l.level === 'ERROR').text : null
    };
  }

  window.SASLearn.Engine = { run, formatValue, isMissing };
})();
