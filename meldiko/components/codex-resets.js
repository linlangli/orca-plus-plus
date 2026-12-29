function resetReplay() {
  return { day: 12, synced: false, feed: false }
}

// Historical demo, Beijing time. Announcement times are separate from account delivery.
function codexResets({ ib, btn, ic, fill }, { day, synced, feed }) {
  const items = [
    [
      1,
      '14:13',
      false,
      '预告全球重置，预计北京时间 12 月 2 日早上 8 点左右。',
      '2127647342405054646'
    ],
    [2, '12:44', true, '本轮已完成，另预告明天还有一次重置。', '2127987172976529572'],
    [3, '15:47', true, 'Tibo 确认本轮额度重置已经完成。', '2128395632465576043'],
    [12, '05:00', false, 'Tibo 预告重置将在太平洋标准时间 20:00 前完成。', '2131494304573215049']
  ]
  const row = ([d, time, confirmed, text, id]) => `<div class="reset-post">
  <div><time>12 月 ${d} 日 ${time}</time><span class="${confirmed ? 'green' : 'blue'}">${confirmed ? '活动重置' : '活动预告'}</span>${fill}
  <a target="_blank" rel="noopener noreferrer" href="https://x.com/thsottiaux/status/${id}">X 原帖 ${ic('ArrowUpRight', 13)}</a></div>
  <p>${text}</p></div>`
  const grid = Array.from({ length: 31 }, (_, i) => {
    const d = i + 1,
      posts = items.filter((p) => p[0] === d)
    const status = posts.some((p) => p[2]) ? '活动重置' : posts.length ? '活动预告' : ''
    const title = '12 月 ' + d + ' 日 ' + status
    return `<button data-act="reset-day:${d}" aria-pressed="${day === d}" aria-label="${title}" ${d > 12 ? 'disabled' : ''}>${d}<span>${status ? `<i class="${status === '活动预告' ? 'forecast' : ''}"></i>` : ''}</span></button>`
  }).join('')
  const selected = items.filter((p) => p[0] === day).toReversed()
  const tab = (key, name, active) =>
    `<button data-act="reset-tab:${key}" aria-pressed="${active}">${name}</button>`
  return `<section class="pop quotamenu reset-monitor" role="dialog" aria-label="Codex 重置雷达">
    <header>${ib('reset-view:back', 'ArrowLeft', '返回消费详情')}<strong>Codex 重置雷达</strong>${fill}<a href="https://x.com/thsottiaux" target="_blank" rel="noopener noreferrer">Tibo · @thsottiaux ${ic('ArrowUpRight', 13)}</a>${ib('pop:quota', 'X', '关闭重置雷达')}</header>
    <div class="reset-summary">
      <div>上次活动重置<b>12 月 3 日 15:47</b></div>
      <div>下次活动 <em>中置信度</em><b>今天 12:00 前</b></div>
    </div>
    <div class="reset-info">社区预告 · 北京时间，个人到账以账户为准</div>
    <div class="reset-stats"><span>活动重置 <b>63 次</b></span><span>重置卡 <b>11 次</b></span><span>平均间隔 <b>5.8 天</b></span><span>最长 <b>19 天</b></span></div>
    <div class="reset-nav">${tab('calendar', '重置日历', !feed)}${tab('feed', '消息动态', feed)}${fill}2026 年 12 月</div>
    ${
      feed
        ? `<div class="reset-feed">${items.toReversed().map(row).join('')}</div>`
        : `
    <div class="reset-grid">${[...'一二三四五六日'].map((x) => '<span>' + x + '</span>').join('')}<span></span>${grid}</div>
    <div class="reset-key"><i></i>活动重置<i class="forecast"></i>活动预告${fill}按发帖日标记 · 下方显示当日最新消息</div>
    <div class="reset-detail">${selected.length ? row(selected[0]) : '12 月 ' + day + ' 日没有收录活动消息'}</div>`
    }
  <div class="reset-sources"><a href="https://tibo.cc" target="_blank" rel="noreferrer">Tibo.cc</a> · <a href="https://codex-resets.com" target="_blank" rel="noreferrer">Codex Resets</a>${fill}${synced ? '刚刚同步' : '12/12 05:02 同步'}${btn('reset-sync', '刷新')}</div>
  <small>社区历史样例，非官方承诺，信息可能延迟或有误。</small>
  </section>`
}
