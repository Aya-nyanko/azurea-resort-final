(() => {
  const main = document.querySelector('.journey');
  const stage = main.querySelector('.stage');
  const poster = stage.querySelector('.poster');
  const context = stage.querySelector('canvas').getContext('2d');
  const explore = stage.querySelector('.explore');
  const back = stage.querySelector('.return');
  const chapter = stage.querySelector('.chapter');
  const links = [...stage.querySelectorAll('nav a')];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  if (!context || !window.gsap || !window.ScrollTrigger || !window.createResortExperience) return;

  gsap.registerPlugin(ScrollTrigger);
  const { at, pool, ocean } = resortRoute;
  const stops = { '#suite': 0, '#terrace': at(pool), '#ocean': at(ocean - 1), '#arrival': at(ocean), '#turn': (at(ocean - 1) + at(ocean)) / 2, '#architecture': .79, '#hotel-sunset': .90, '#hotel-night': 1 };
  const overWater = at(pool + 60);
  // 05C-1. Sensitivity changes only the native travel. Do not scale wheel deltas.
  // responseMs is time to 95% from rest, not the animation duration.
  const follow = Object.freeze({
    sensitivity: 2, responseMs: 800, wheelWindowMs: 120,
    stopPx: .35, stopRatio: .01, stopSpeed: .002, // CSS px/ms
    brakeMs: 65, finishMs: 160, streamMs: 340, minStep: 1.5, noisePx: 3,
    singleDelayMs: 68, burstGapMs: 190
  });
  const omega = 4.744 / follow.responseMs;
  let dispose;

  function enable() {
    // Keep the travel distance stable through rotation and browser toolbar changes.
    const desktop = matchMedia('(hover: hover) and (pointer: fine)').matches;
    const base = gsap.utils.clamp(10800, 22500, Math.round(stage.clientHeight * 18));
    const travel = Math.round(base / (desktop ? follow.sensitivity : 1));

    // Only retime the poster hand-off. Title, chapter anchors and the route
    // from the pool onward keep their original native scroll coordinates.
    const filmStart = resortRoute.start;
    const step = at(2) - at(1);
    const intro = .55 * step;
    const poolAt = at(pool);
    function film(p) {
      if (!desktop || p >= poolAt) return p;
      if (p <= intro) return filmStart * p / intro;
      const u = (p - intro) / (poolAt - intro);
      return p + (filmStart - intro) * (1 - u*u*(3 - 2*u));
    }
    // Invert the same monotone map for the Explore link.
    function nativeAt(p) {
      if (!desktop || p >= poolAt) return p;
      let lo = 0, hi = poolAt;
      for (let i = 0; i < 20; i++) {
        const mid = (lo + hi) / 2;
        if (film(mid) < p) lo = mid;
        else hi = mid;
      }
      return (lo + hi) / 2;
    }
    main.style.setProperty('--travel', travel + 'px');
    main.classList.add('immersive');
    const experience = createResortExperience(stage, context);
    if (!experience) {
      main.classList.remove('immersive');
      main.style.removeProperty('--travel');
      return;
    }
    const day=createDayCycle(main,stage,experience,travel);
    let current = -1;
    let lastOpening;
    let started = false;

    let position = 0;
    let goal = 0;
    let velocity = 0;
    let lastTick = 0;
    let animation = 0;
    let wheelUntil = 0;
    let lastWheel = -Infinity, burst = 0, stream = false;
    let targetDirection = 0, stopDistance = 0, quietFrames = 0;
    let minimumTimer, brakeLeft = 0, rate = omega, finishLeft = 0;
    let isolated = false, eventDirection = 0;
    const pxPerLine = parseFloat(getComputedStyle(stage).lineHeight) || 16;

    function render(progress) {
      const opening = Math.max(0, 1 - progress / .06);
      if (opening !== lastOpening) {
        lastOpening = opening;
        stage.style.setProperty('--opening', opening);
        explore.style.opacity = opening;
        explore.hidden = opening === 0;
        stage.classList.toggle('touring', opening === 0);
      }
      back.hidden = progress < .97;
      const index = progress < .06 ? 0 : progress < overWater ? 1 : progress < .765 ? 2 : 3;
      if (index !== current) {
        current = index;
        chapter.querySelector('span').textContent = '0' + (index + 1);
        chapter.querySelector('p').textContent = links[index].ariaLabel;
        for (const link of links) link.removeAttribute('aria-current');
        links[index].setAttribute('aria-current', 'step');
      }
      if (started || progress > 0) experience.update(film(progress), film(goal));
    }

    function sync({ progress }) {
      experience.cancelTick();
      clearTimeout(minimumTimer);
      animation = velocity = brakeLeft = quietFrames = finishLeft = 0;
      position = goal = progress;
      render(position);
    }

    function advance(now) {
      let dt = Math.max(0, now - lastTick);
      lastTick = Math.max(lastTick, now);

      // Analytically integrate a short brake only when momentum points away
      // from the new target. A new event never restarts the frame loop.
      if (brakeLeft > 0) {
        const used = Math.min(dt, brakeLeft);
        const nextV = velocity * (1 - used / brakeLeft);
        position = Math.max(0, Math.min(1, position + (velocity + nextV) * used / 2));
        velocity = nextV;
        brakeLeft -= used;
        dt -= used;
      }
      if (finishLeft > 0) {
        // A short cubic Hermite tail lands at zero speed, including fractions
        // of a pixel. Keep position and velocity continuous on the next input.
        if (dt >= finishLeft) return sync({ progress: goal });
        const u = dt / finishLeft, v = 1 - u;
        const gap = goal - position;
        position += gap * u*u*(3 - 2*u) + velocity * finishLeft * u*v*v;
        velocity = 6 * gap * u*v / finishLeft + velocity * v*(1 - 3*u);
        finishLeft -= dt;
      } else if (!brakeLeft) {
        const desired = stream ? 4.744 / Math.min(follow.streamMs, follow.responseMs) : omega;
        rate += (desired - rate) * (1 - Math.exp(-dt / 85));
        const offset = position - goal;
        const b = velocity + rate * offset;
        const decay = Math.exp(-rate * dt);
        const next = (offset + b * dt) * decay;
        velocity = (velocity - rate * b * dt) * decay;
        const close = Math.abs(next) * travel <= stopDistance &&
          Math.abs(velocity) * travel <= follow.stopSpeed;
        quietFrames = close ? quietFrames + 1 : 0;
        if (offset * next <= 0) return sync({ progress: goal });
        position = goal + next;
        if (quietFrames >= 2) {
          const duration = stream ? follow.finishMs / 2 : follow.finishMs;
          finishLeft = Math.min(duration, 2 * Math.abs(next / velocity));
        }
      }
      render(position);
      animation = experience.tick(advance);
    }

    function aim(target, now) {
      goal = target;
      quietFrames = finishLeft = 0;
      stopDistance = Math.min(follow.stopPx, Math.abs(goal - position) * travel * follow.stopRatio);
      if (velocity * (goal - position) < 0) {
        if (!brakeLeft) brakeLeft = follow.brakeMs;
      } else {
        brakeLeft = 0;
      }
      if (!animation) {
        lastTick = now;
        rate = omega;
        animation = experience.tick(advance);
      }
    }

    // Only corrective moves use scrollTo. Publish the actual rounded native
    // coordinate as the target so its subsequent scroll event is a no-op.
    function correct(px) {
      const top = Math.max(0, Math.min(day.introEnd, Math.round(px)));
      window.scrollTo({ top, behavior: 'instant' });
      aim(window.scrollY / travel, performance.now());
    }

    function onScroll(state) {
      const now = performance.now();
      if (now >= wheelUntil || document.hidden) return sync(state);
      const delta = (state.progress - goal) * travel;
      if (Math.abs(delta) < .01) return;
      const direction = Math.sign(delta);
      const reversing = animation && direction !== targetDirection &&
        direction === eventDirection && Math.abs(delta) > follow.noisePx;
      if (Math.abs(delta) > follow.noisePx) targetDirection = direction;
      if (reversing && (goal - position) * direction < 0) {
        // Cancel leftover forward travel once, preserving this real input.
        correct(position * travel + delta);
        return;
      }
      aim(state.progress, now);

      // Only a solitary, meaningful notch may receive a top-up. Wait briefly
      // for the next event, but begin the actual motion immediately.
      const floor = follow.minStep * step * travel;
      if (isolated && direction === eventDirection && Math.abs(delta) > follow.noisePx &&
          Math.abs(delta) < floor && state.progress > 0 && state.progress < 1) {
        isolated = false;
        const dest = goal;
        minimumTimer = setTimeout(() => {
          if (window.scrollY<day.introEnd && goal === dest && !document.hidden && performance.now() < wheelUntil)
            correct(dest * travel + direction * (floor - Math.abs(delta)));
        }, follow.singleDelayMs);
      }
    }

    function wheel(event) {
      clearTimeout(minimumTimer);
      isolated = false;
      if (event.ctrlKey || event.metaKey || event.shiftKey ||
          Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
      const now = performance.now(), gap = now - lastWheel;
      const unit = event.deltaMode === 1 ? pxPerLine : event.deltaMode === 2 ? innerHeight : 1;
      const dy = event.deltaY * unit;
      eventDirection = Math.sign(dy);
      // High-cadence pixel bursts often already include the OS momentum.
      burst = gap < 46 && !event.deltaMode ? burst + 1 : 1;
      if (gap > follow.burstGapMs || event.deltaMode) stream = false;
      if (burst >= 3) stream = true;
      isolated = desktop && gap > follow.burstGapMs && !stream &&
        Math.abs(dy) > follow.noisePx && Number.isInteger(event.deltaY);
      lastWheel = now;
      wheelUntil = now + follow.wheelWindowMs;
    }
    function nativeInput() {
      clearTimeout(minimumTimer);
      wheelUntil = burst = targetDirection = 0;
      lastWheel = -Infinity;
      stream = isolated = false;
      if (animation) sync({ progress: goal });
    }
    const nativeEvents = ['pointerdown', 'touchstart', 'keydown', 'visibilitychange'];
    document.addEventListener('wheel', wheel, { passive: true, capture: true });
    for (const type of nativeEvents) document.addEventListener(type, nativeInput, { passive: true, capture: true });

    const trigger = ScrollTrigger.create({
      trigger: main, start: 'top top', end: day.introEnd,
      onUpdate(state){
        const progress=state.progress;
        if(progress>=1)sync({progress});
        else onScroll({progress});
      },
      onRefresh(state){
        sync({progress:state.progress});
        day.render();
      }
    });
    const daylight=ScrollTrigger.create({
      trigger:main,start:day.introEnd-1,end:'bottom bottom',
      onUpdate:day.render
    });
    day.render();
    const resize = new ResizeObserver(() => {
      experience.resize();
      ScrollTrigger.refresh();
    });
    resize.observe(stage);
    function start() {
      started = true;
      render(position);
    }
    if (poster.complete) start();
    else {
      poster.addEventListener('load', start);
      poster.addEventListener('error', start);
    }

    function jump(event) {
      const link = event.target.closest('a');
      if (!link || !(link.hash in stops || link.hash in day.positions) || event.metaKey || event.ctrlKey || event.shiftKey) return;
      event.preventDefault();
      nativeInput();
      const target = link === explore ? nativeAt(at(35))*travel : day.positions[link.hash] ?? travel*stops[link.hash];
      window.scrollTo({ top: target, behavior: Math.abs(scrollY-target)>innerHeight*2?'instant':'smooth' });
    }
    document.addEventListener('click', jump);
    function deepLink(){
      const anchor=location.hash;
      if(anchor in day.positions)window.scrollTo(0,day.positions[anchor]);
      else if(anchor in stops)window.scrollTo(0,travel*stops[anchor]);
    }
    window.addEventListener('hashchange',deepLink);
    deepLink();
    window.addEventListener('load',deepLink,{once:true});

    return () => {
      experience.cancelTick();
      clearTimeout(minimumTimer);
      document.removeEventListener('wheel', wheel, true);
      for (const type of nativeEvents) document.removeEventListener(type, nativeInput, true);
      resize.disconnect();
      window.removeEventListener('hashchange',deepLink);
      window.removeEventListener('load',deepLink);
      daylight.kill();
      day.destroy();
      trigger.kill();
      experience.destroy();
      document.removeEventListener('click', jump);
      poster.removeEventListener('load', start);
      poster.removeEventListener('error', start);
      stage.style.removeProperty('--opening');
      explore.style.removeProperty('opacity');
      explore.hidden = false;
      back.hidden = true;
      stage.classList.remove('touring');
      main.classList.remove('immersive');
      main.style.removeProperty('--travel');
    };
  }

  context.canvas.addEventListener('flightfailure', () => {
    if (dispose) dispose();
    dispose = null;
  });
  function applyPreference() {
    if (dispose) dispose();
    dispose = reduced.matches ? null : enable();
  }
  reduced.addEventListener('change', applyPreference);
  applyPreference();
})();
