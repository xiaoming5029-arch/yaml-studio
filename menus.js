export function icon(id) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  const use = document.createElementNS(svg.namespaceURI, 'use')
  use.setAttribute('href', '#icon-' + id)
  svg.setAttribute('aria-hidden', 'true')
  svg.append(use)
  return svg
}

export function setupMenus(actions) {
  const menu = document.getElementById('menu')
  const nav = document.querySelector('nav')
  const click = id => () => document.getElementById(id).click()
  const items = {
    文件:[
      ['新建 YAML',click('new'),'Ctrl+N'],['新建 JSON',() => actions.newFile('json')],['新建 TXT',() => actions.newFile('txt')],
      ['打开…',click('open'),'Ctrl+O'],null,
      [actions.associate ? '保存':'下载副本',click('save'),'Ctrl+S'],['另存为…',() => actions.save(true),'Ctrl+Shift+S'],
      ['关闭当前文件',() => actions.closeTab(),'Ctrl+W']
    ],
    编辑:[['撤销',click('undo'),'Ctrl+Z'],['重做',click('redo'),'Ctrl+Shift+Z'],null,
      ['全选',actions.selectAll,'Ctrl+A'],['复制选中内容或全文',click('copy')]],
    查找:[['查找与替换',click('find'),'Ctrl+F'],['跳到行…',actions.goLine]],
    视图:[['自动换行',click('wrap')],['全部折叠',actions.fold],['全部展开',actions.unfold],null,
      ['放大字号',() => actions.zoom(1)],['缩小字号',() => actions.zoom(-1)],['恢复默认字号',() => actions.zoom(0),'Ctrl+0'],
      ['切换深浅主题',click('theme')]],
    格式:[['格式化文档',actions.format,'Shift+Alt+F'],['切换缩进宽度',click('indent')]],
    工具:[['定位语法问题',() => {
      const status = document.getElementById('status')
      if (status.disabled) actions.toast('没有待处理的语法问题')
      else status.click()
    }],...(actions.associate ? [['设置文件关联…',actions.associate]] : [])],
    帮助:[['打开 YAML 示例',actions.example],['关于 foolish',() => actions.toast('foolish v' + APP_VERSION + ' · YAML / JSON / TXT · 本地编辑')]]
  }
  let current
  function hide() {
    menu.hidePopover()
    current?.setAttribute('aria-expanded','false')
  }
  menu.ontoggle = () => {
    if (!menu.matches(':popover-open')) current?.setAttribute('aria-expanded','false')
  }
  for (const [name,entries] of Object.entries(items)) {
    const button = document.createElement('button')
    button.textContent = name
    button.setAttribute('aria-expanded','false')
    button.popoverTargetElement = menu
    button.onclick = event => {
      event.preventDefault()
      if (menu.matches(':popover-open')) {
        hide()
        if (current === button) return
      }
      current = button
      button.setAttribute('aria-expanded','true')
      menu.replaceChildren()
      for (const entry of entries) {
        if (!entry) {
          menu.append(document.createElement('hr'))
          continue
        }
        const [title,run,shortcut] = entry
        const command = document.createElement('button')
        command.textContent = title
        if (shortcut) {
          const keys = document.createElement('kbd')
          keys.textContent = shortcut
          command.append(keys)
        }
        command.onclick = () => { hide(); run() }
        menu.append(command)
      }
      menu.showPopover()
      const rect = button.getBoundingClientRect()
      menu.style.left = Math.max(4, Math.min(rect.left, innerWidth - menu.offsetWidth - 5)) + 'px'
      menu.style.top = rect.bottom + 4 + 'px'
      menu.firstElementChild.focus({preventScroll:true})
    }
    nav.append(button)
  }
  menu.onkeydown = event => {
    if (!['ArrowUp','ArrowDown'].includes(event.key)) return
    event.preventDefault()
    const buttons = [...menu.querySelectorAll('button')]
    const dir = event.key === 'ArrowUp' ? -1 : 1
    buttons[(buttons.indexOf(document.activeElement) + buttons.length + dir) % buttons.length].focus()
  }
}
