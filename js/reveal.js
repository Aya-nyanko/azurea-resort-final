(() => {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  if (!window.IntersectionObserver || !Element.prototype.animate ||
      !CSS.supports('clip-path', 'polygon(0 0, 100% 0, 100% 100%, 0 100%)')) return;

  // Range returns the visible line boxes without changing Japanese line wrapping
  // or interrupting the text exposed to search engines and assistive technology.
  function lineBands(element) {
    const bounds = element.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return [];
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    const rects = [];
    while (walker.nextNode()) {
      if (!walker.currentNode.textContent.trim()) continue;
      range.selectNodeContents(walker.currentNode);
      for (const rect of range.getClientRects()) {
        if (rect.width && rect.height) rects.push(rect);
      }
    }
    rects.sort((first, second) => first.top - second.top);
    const lines = [];
    for (const rect of rects) {
      const center = rect.top + rect.height / 2 - bounds.top;
      const last = lines.at(-1);
      if (last && Math.abs(last.center - center) < Math.min(rect.height, last.height) * .45) {
        last.right = Math.max(last.right, rect.right - bounds.left);
        last.left = Math.min(last.left, rect.left - bounds.left);
      } else {
        lines.push({center, height:rect.height, left:rect.left-bounds.left, right:rect.right-bounds.left});
      }
    }
    return lines.map((line, index) => ({
      left:line.left - 2,
      right:line.right + 3,
      top:index ? (lines[index-1].center + line.center) / 2 : Math.min(-6, line.center-line.height/2-3),
      bottom:index < lines.length - 1 ? (line.center + lines[index+1].center) / 2 :
        Math.max(bounds.height+6, line.center+line.height/2+3)
    }));
  }

  const played = new WeakSet();
  const running = new Map();
  function stop(element) {
    running.get(element)?.cancel();
    running.delete(element);
  }
  function play(element, delay = 0) {
    if (played.has(element) || reduce.matches) return;
    const bands = lineBands(element);
    if (!bands.length) return;
    played.add(element);
    const heading = element.matches('h1,h2,h3,time,strong,.day-title');
    const speed = heading ? 950 : element.matches('small,.eyebrow,.location') ? 700 : 530;
    const step = bands.length > 4 ? 170 : 235;
    const duration = speed + (bands.length - 1) * step;
    const gutter = Math.min(...bands.map(band => band.left)) - 4;
    const keyframes = Array.from({length:25}, (_, frame) => {
      const time = duration * frame / 24;
      const path = bands.flatMap(({left,right,top,bottom}, index) => {
        const progress = Math.max(0, Math.min(1, (time-index*step)/speed));
        const edge = left + (right-left) * (1 - (1-progress)**2.6);
        const topEdge = progress ? edge : gutter;
        return [gutter+'px '+top+'px', topEdge+'px '+top+'px',
          topEdge+'px '+bottom+'px', gutter+'px '+bottom+'px'];
      });
      return {clipPath:'polygon('+path.join(',')+')', opacity:.5 + .5 * Math.min(time/390,1)};
    });
    const animation = element.animate(keyframes, {duration, delay, fill:'backwards'});
    running.set(element, animation);
    animation.onfinish = () => running.delete(element);
  }

  const targets = new Map([
    ['.intro', ':scope > *'],
    ['.day > h2', '.day-title, small'],
    ['.day article > div', ':scope > *'],
    ['.room-copy', ':scope > .eyebrow, :scope > h2'],
    ['.room-note p', null],
    ['#experiences', ':scope > .eyebrow, :scope > h2'],
    ['.activities figcaption', 'small, h3, p'],
    ['.invitation', ':scope > .eyebrow, :scope > h2, :scope > p:not(.eyebrow)'],
    ['.farewell', 'h2, small']
  ]);
  const seen = new Set();
  function update(group) {
    const article = group.closest('.immersive .day article');
    const title = group.matches('.immersive .day > h2');
    const immersiveDay = group.closest('.immersive .day');
    const curtainOpen = !immersiveDay || parseFloat(immersiveDay.style.getPropertyValue('--cover')) > .22;
    const canPlay = seen.has(group) && !document.hidden && curtainOpen &&
      (!article || article.classList.contains('active')) &&
      (!title || group.parentElement.classList.contains('title-only'));
    if (!canPlay) {
      group.querySelectorAll('*').forEach(stop);
      stop(group);
      return;
    }
    group.revealTargets.forEach((element,index) => {
      const interval = title ? 510 : 105;
      play(element, index * interval);
    });
  }
  const observer = new IntersectionObserver(entries => {
    for (const {target,isIntersecting} of entries) {
      if (isIntersecting) seen.add(target);
      else seen.delete(target);
      update(target);
    }
  }, {threshold:.15});
  const momentGroups = [];
  for (const [selector, children] of targets) {
    for (const group of document.querySelectorAll(selector)) {
      group.revealTargets = children ? [...group.querySelectorAll(children)] : [group];
      if (group.closest('.day')) momentGroups.push(group);
      observer.observe(group);
    }
  }
  // All time captions overlap in the sticky layout. Only the selected one plays.
  document.querySelector('.day').addEventListener('azur:moment', () => momentGroups.forEach(update));
  function clearAnimations() {
    for (const element of running.keys()) stop(element);
  }
  addEventListener('resize', clearAnimations, {passive:true});
  reduce.addEventListener('change', clearAnimations);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) clearAnimations();
  });
})();
