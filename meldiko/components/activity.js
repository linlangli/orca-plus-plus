function nexusStudio(feed) {
  const profiles = ['个人', '工作', '主账户', '备用'],
    plans = ['ChatGPT Plus', 'Claude Pro', 'Antigravity', '中转站']
  const emails = [
    'linlang@example.com',
    'team@example.com',
    'studio@example.com',
    'relay.example.com'
  ]
  const models = [
    'GPT-6.3 Astra',
    'GPT-6.2 Sol',
    'Claude Opus',
    'Claude Sonnet',
    'Gemini Pro',
    'Gemini Flash'
  ]
  const maps = [
      [0, 1],
      [2, 3],
      [4, 5],
      [1, 3]
    ],
    tools = ['Codex', 'Claude Code', 'Antigravity CLI', 'Codex']
  const modelSet = [
    ['GPT-6.3 Astra', 'GPT-6.2 Sol', 'GPT-6.2 Astra'],
    ['Claude Opus', 'Claude Sonnet', 'Claude Haiku'],
    ['Gemini Pro', 'Gemini Flash'],
    ['GPT-6.2 Sol', 'Claude Sonnet']
  ]
  const allNames = [
    profiles,
    models,
    ['Field Notes', 'Studio Index', 'Archive', 'Nexus', 'Render Lab'],
    ['Pixel', 'Atlas', 'Forge', 'Muse', 'Vector'],
    ['Mac mini', 'MacBook Pro', 'Studio PC']
  ]
  const categories = ['账户', '模型', '项目', 'Bot', '主机'],
    durations = [7, 30, 90, 183, 365],
    periodNames = ['近 7 天', '近 30 天', '近 90 天', '近 6 个月', '过去一年']
  const marks = ['markOpenAI', 'markClaude', 'markAntigravity', 'Waypoints:7956BA:2.1'],
    colors = ['#168260', '#D97757', '#487ED1', '#8058B6', '#AF681E', '#617882']
  const levels = ['低', '中', '高', '极高'],
    quota = ['剩余 78%', '剩余 34%', '剩余 86%', '¥128.60'],
    resets = ['2 小时后重置', '48 分钟后重置', '3 小时后重置', '按量计费']
  const altQuota = ['剩余 56%', '剩余 62%', '剩余 18%', ''],
    altReset = ['周一重置', '周四重置', '1 小时后重置', '']
  const locale = (n) => n.toLocaleString('en-US'),
    sum = (a) => a.reduce((t, v) => t + v, 0),
    buckets = ['5 小时', '5 小时', 'Gemini', '账户余额']
  const brands = [0, 1, 2, 3]
  const protocols = ['OpenAI 兼容', 'Anthropic 兼容', 'Gemini 兼容']
  const protocolByAccount = { 3: 0 }
  function engine(name, protocol = 0) {
    if (/(?:^|[/.-])claude/i.test(name)) return 1
    if (/(?:^|[/.-])gemini/i.test(name)) return 2
    if (/(?:^|[/.-])(?:gpt|o[134])/i.test(name)) return 0
    return protocol
  }
  const family = (j, m) =>
    brands[j] === 3 ? engine(modelSet[j][m], protocolByAccount[j]) : brands[j]
  const cli = (j, m) => tools[family(j, m)]
  function syncSources(state) {
    for (const [key, source] of Object.entries(state.sources || {})) {
      const id = Number(key),
        brand = source.brand,
        custom = brand === 3
      brands[id] = brand
      profiles[id] = state.accounts.aliases[id]
      plans[id] = custom ? 'API 供应商' : ['ChatGPT', 'Claude', 'Antigravity'][brand]
      emails[id] = custom ? source.url : source.email
      modelSet[id] = custom ? source.models : modelSet[brand]
      protocolByAccount[id] = source.protocol
      tools[id] = cli(id, 0)
      if (id >= 4) {
        quota[id] = '未提供'
        resets[id] = custom ? '按量计费' : '等待同步'
        buckets[id] = custom ? '账户余额' : '账户额度'
      }
    }
  }
  const modes = ['切换前询问', '停止并提醒', '自动切换至备用账户']
  const seedState = () => ({
    user: 0,
    base: [0, 0, 2],
    prefs: [
      [0, 2],
      [0, 1],
      [0, 1],
      [0, 2]
    ],
    period: 1,
    by: 0,
    filter: null,
    sort: 0,
    page: 0,
    descending: true,
    policy: 0,
    aliases: profiles.slice(),
    menu: -1,
    sample: -1
  })
  let seed = 73156
  function random() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
  function pick(list) {
    let r = random()
    for (let i = 0; i < list.length - 1; i++) {
      r -= list[i]
      if (r <= 0) {
        return i
      }
    }
    return list.length - 1
  }
  const dates = feed.map((_, i) => new Date(Date.UTC(2025, 11, 17 + i)))
  let records = []
  feed.forEach((total, i) => {
    if (!total) {
      return
    }
    let n = Math.floor(10 + random() * 12),
      remain = total
    for (let r = 0; r < n; r++) {
      let a = pick([0.44 + 0.12 * Math.cos(i * 0.47), 0.3, 0.17, 0.09]),
        m = maps[a][random() < 0.77 ? 0 : 1],
        p = pick([0.37, 0.25, 0.14, 0.15, 0.09]),
        h = Math.max(0, p - 2),
        b = h ? h + 2 : pick([0.5, 0.32, 0.18])
      let value =
        r === n - 1 ? remain : Math.min(remain, Math.round(remaining() * (0.45 + 1.1 * random())))
      remain -= value
      let sent = Math.round(value * (0.6 + 0.29 * random()))
      const minute = Math.floor((1200 * (r + 0.15 + (value % 70) / 100)) / n)
      records.push({ i, minute, keys: [a, m, p, b, h], value, sent })
      function remaining() {
        return remain / (n - r)
      }
    }
  })
  const dayLabel = (i, full = false) => {
    let d = dates[i]
    return `${
      (full ? d.getUTCFullYear() + ' 年 ' : '') + (d.getUTCMonth() + 1)
    } 月 ${d.getUTCDate()} 日`
  }
  function stat(c) {
    let n = durations[c.period],
      first = 365 - n,
      groups = allNames[c.by].map((v, i) => ({
        v: c.by ? v : c.aliases[i],
        id: i,
        sent: 0,
        total: 0,
        old: 0,
        days: Array(n).fill(0)
      }))
    let values = Array(n).fill(0),
      inputs = values.slice(),
      before = 0
    for (let { i, keys, value, sent } of records) {
      if (i < first - n || (c.filter && keys[c.filter[0]] !== c.filter[1])) {
        continue
      }
      let g = groups[keys[c.by]]
      if (i < first) {
        g.old += value
        before += value
        continue
      }
      g.total += value
      g.sent += sent
      g.days[i - first] += value
      values[i - first] += value
      inputs[i - first] += sent
    }
    let total = sum(values),
      input = sum(inputs),
      ar = groups.filter((g) => g.total)
    ar.forEach((g) => (g.out = g.total - g.sent))
    ar.sort(
      (a, b) =>
        (c.descending ? 1 : -1) *
        (b[['total', 'sent', 'out'][c.sort]] - a[['total', 'sent', 'out'][c.sort]])
    )
    let units = []
    for (let j = 0; j < n; j++) {
      let k = j + first,
        d = dates[k],
        id = n <= 30 ? k : n === 365 ? d.getUTCFullYear() * 12 + d.getUTCMonth() : Math.floor(j / 7)
      if (!units.length || id !== units.at(-1).id) {
        units.push({ id, a: k, b: k, val: 0, sent: 0 })
      }
      let pt = units.at(-1)
      pt.val += values[j]
      pt.sent += inputs[j]
      pt.b = k
    }
    let max = Math.max(...units.map((u) => u.val), 100)
    let mag = 10 ** Math.floor(Math.log10(max / 4)),
      tick = (Math.ceil((max / 4 / mag) * 2) * mag) / 2
    if (tick === 0) {
      tick = 1
    }
    let divs = 4
    if (max >= 192000 && max <= 250000) {
      tick = 50000
      divs = 5
    }
    if (max > 2000000 && max <= 2500000) {
      tick = 500000
      divs = 5
    }
    let limit = tick * divs
    return {
      n,
      first,
      values,
      ar,
      total,
      input,
      before,
      units,
      limit,
      tick,
      divs,
      current: units.map((a) => a.val)
    }
  }
  function ink(ctx, width, height, vals, cap, color, thick, area, endpoint = false, pad = 3) {
    const unit = (width - 2 * pad) / (vals.length - 1),
      base = height - pad
    let points = vals.map((v, i) => [i * unit + pad, base - (v * (height - 2 * pad)) / cap])
    function line() {
      ctx.beginPath()
      ctx.moveTo(...points[0])
      for (let j = 1; j < points.length; j++) {
        let [x0, y0] = points[j - 1],
          [x1, y1] = points[j]
        let slope = (k) => {
          if (k === 0 || k === points.length - 1) {
            return 0
          }
          let a = points[k][1] - points[k - 1][1],
            b = points[k + 1][1] - points[k][1]
          return a * b > 0 ? (2 * a * b) / (a + b) : 0
        }
        ctx.bezierCurveTo(
          x0 + unit * 0.34,
          y0 + slope(j - 1) / 3,
          x1 - unit * 0.34,
          y1 - slope(j) / 3,
          x1,
          y1
        )
      }
    }
    if (area) {
      line()
      ctx.lineTo(width - pad, base)
      ctx.lineTo(pad, base)
      ctx.closePath()
      let grad = ctx.createLinearGradient(0, pad, 0, height)
      grad.addColorStop(0, `${color}3D`)
      grad.addColorStop(1, `${color}03`)
      ctx.fillStyle = grad
      ctx.fill()
    }
    line()
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.lineWidth = thick
    ctx.strokeStyle = color
    ctx.stroke()
    if (endpoint) {
      ctx.beginPath()
      ctx.arc(...points.at(-1), 4.5, 0, Math.PI * 2)
      ctx.fillStyle = color
      ctx.fill()
      ctx.strokeStyle = '#FFFFFF'
      ctx.lineWidth = 2
      ctx.stroke()
    }
  }
  function focus(c, i) {
    if (i === 61) {
      c.user = 1
    }
    if (i === 62) {
      c.menu = 1
    }
    if (i === 63) {
      c.filter = [0, 0]
      c.by = 1
    }
    if (i === 64) {
      c.by = 2
      c.sample = 22
    }
    if (i === 65) {
      c.by = 3
      c.period = 0
    }
    if (i === 66) {
      c.by = 4
      c.period = 4
    }
    return c
  }
  return {
    brands,
    protocols,
    engine,
    family,
    cli,
    syncSources,
    profiles,
    plans,
    emails,
    models,
    maps,
    tools,
    modelSet,
    allNames,
    categories,
    durations,
    periodNames,
    marks,
    colors,
    levels,
    quota,
    resets,
    altQuota,
    altReset,
    locale,
    sum,
    buckets,
    modes,
    seedState,
    dates,
    records,
    dayLabel,
    stat,
    ink,
    focus
  }
}

const tokensByDay = [
  99399, 76310, 120499, 8082, 0, 7458, 49239, 79542, 0, 86189, 42577, 0, 32181, 13028, 78655, 12507,
  14094, 22427, 34182, 19237, 124392, 58110, 46268, 17508, 0, 0, 144563, 96459, 8325, 28454, 104600,
  76406, 0, 65660, 0, 146337, 66967, 45352, 13648, 14851, 60836, 25122, 77753, 26488, 52987, 0,
  37907, 0, 54429, 80286, 47503, 65811, 0, 16687, 30188, 18633, 65453, 65425, 23518, 18301, 0,
  48668, 12674, 65256, 103738, 49049, 9748, 8801, 54628, 70983, 8363, 0, 15335, 0, 0, 28915, 0,
  84021, 19333, 86591, 53707, 0, 50515, 27103, 64235, 65998, 0, 0, 0, 114024, 116037, 71144, 26262,
  0, 0, 64757, 109837, 18898, 112658, 156211, 11981, 95417, 0, 107510, 32427, 64643, 18265, 87744,
  0, 0, 73731, 149359, 0, 111718, 88300, 20807, 42518, 126723, 14532, 36137, 0, 56745, 28490, 0,
  129609, 151038, 10011, 27556, 0, 66867, 0, 100175, 89957, 34245, 15641, 94418, 0, 5333, 0, 79266,
  99034, 96237, 55037, 54580, 12753, 104623, 76534, 90709, 86982, 38562, 0, 21669, 15479, 7005, 0,
  50383, 87024, 0, 0, 30937, 82191, 10152, 15854, 130476, 5641, 40684, 132043, 0, 10463, 116207,
  164129, 27606, 7697, 41751, 103653, 56182, 26071, 68851, 0, 58125, 159281, 82315, 0, 28064,
  154399, 91904, 79773, 16943, 121314, 88350, 177507, 12205, 90383, 72135, 170640, 40870, 33791,
  129900, 97481, 20520, 51698, 93239, 203195, 73274, 40872, 91599, 0, 0, 0, 53033, 35992, 189610,
  188772, 30353, 0, 145814, 85198, 0, 61155, 0, 5920, 38660, 37327, 121987, 66610, 20749, 9277,
  84143, 0, 0, 30439, 32770, 0, 9756, 5764, 0, 13429, 153502, 111488, 13785, 23539, 40321, 34350,
  29150, 152145, 0, 32917, 148248, 0, 36837, 107675, 74755, 0, 48248, 147524, 0, 6401, 112707,
  18975, 10388, 10095, 190071, 0, 79455, 29571, 49696, 0, 158931, 26756, 0, 8906, 138936, 74552, 0,
  69790, 21642, 17288, 0, 67492, 136567, 208744, 49611, 53810, 55528, 0, 110422, 181615, 172292,
  103463, 198788, 0, 0, 68594, 185560, 18710, 29286, 19500, 0, 0, 161913, 13278, 60735, 72434,
  125573, 0, 90768, 155150, 42854, 65596, 40145, 48724, 39647, 0, 38058, 93380, 38670, 57401, 12907,
  0, 0, 38612, 8877, 0, 9404, 114964, 88381, 0, 192338, 110312, 178919, 12289, 63734, 6107, 0,
  104789, 98391, 20370, 70832, 82457, 0, 63860, 155328, 13626, 38626, 169740, 58307, 86146, 0,
  13116, 165946, 56838, 24524, 107920, 45934, 69958, 44327, 19093, 182083, 176454, 171605, 54181,
  44935, 95260, 24607, 238851
]
const usageData = nexusStudio(tokensByDay)
