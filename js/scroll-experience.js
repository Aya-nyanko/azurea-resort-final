// Frame 245 is F141 (the final half step), 246 is the selected hotel entry.
// The distance between these two real frames has no numbered image requests.
const resortRoute = (() => {
  const pool=120, depart=245, ocean=246, last=ocean+72-oceanEntry;
  const start=.035, end=.745, leg=168, joint=244.5, span=joint+leg+last-ocean;
  const at=id=>start+(end-start)*(id>=ocean?joint+leg+id-ocean:id===depart?joint:id-1)/span;
  function sample(p) {
    const x=Math.min(span,Math.max(0,(p-start)*span/(end-start)));
    if(x>=joint && x<joint+leg)return [depart,ocean,(x-joint)/leg];
    if(x>=span)return [last];
    let n=x>=joint+leg ? ocean+(x-joint-leg) : x>=244 ? 244+2*(x-244) : 1+x;
    // The top rail changes vertical direction at B054. Ease the final
    // approach and release locally. Both endpoints and all chapters stay fixed.
    if(n>166 && n<178) {
      const r=n-174;
      const u=Math.abs(r)/(r<0?8:4);
      n-=r*(1-u)**3;
    }
    if(n>=69 && n<78)return [69,78,(n-69)/9];
    const a=Math.floor(n);
    return [a,a+1,n-a];
  }
  return {pool,depart,ocean,last,start,end,at,sample};
})();

window.createResortExperience = function (stage, context) {
  const { pool, depart, ocean, last, start } = resortRoute;
  const day = last + 1;
  const night = last + 3;
  const poster = stage.querySelector('.poster');
  const canvas = context.canvas;
  const times = ['day', 'sunset', 'night'];
  const clamp = gsap.utils.clamp(0, 1);
  const ramp = (p, start, end) => clamp((p - start) / (end - start));
  const fade = (p, start, end) => {
    const t = ramp(p, start, end);
    return t * t * (3 - 2 * t);
  };

  function source(id) {
    if (id === depart) return compact ? './img/offshore-sm.webp' : './img/offshore.webp';
    if (id > last) return './img/architecture/' + times[id - day] + '.webp';
    const scene = id <= pool ? 'suite' : id < ocean ? 'bridge' : 'ocean';
    const frame = id <= pool ? id : id < ocean ? id - pool : id - ocean + oceanEntry;
    return './img/sequences/' + scene + '/frame-' + String(frame).padStart(4, '0') + '.webp';
  }

  // The poster and time-of-day dissolves stay outside the camera path.
  function shot(p) {
    if (p < start) return [0, 1, fade(p, .006, start)];
    if (p < .75) return resortRoute.sample(p);
    if (p < .78) return [last, day, fade(p, .75, .78)];
    if (p < .90) return [day, day + 1, fade(p, .805, .89)];
    return [day + 1, night, fade(p, .91, .995)];
  }

  // Keep compressed bytes and decoded surfaces separate. Only decoded images
  // in the moving window are retained, including a short reverse buffer.
  const cache = new Map();
  const packets = new Map();
  const fetching = new Map();
  const decoding = new Set();
  const attempts = new Map();
  const retries = new Map();
  const compact = matchMedia('(max-width: 930px)').matches;
  const limit = compact ? 14 : 24;
  const byteLimit = (compact ? 9 : 14) * 1024 * 1024;
  const networkSlots = compact ? 3 : 5;
  const decodeSlots = compact ? 2 : 3;
  const direct = location.protocol === 'file:' || !window.fetch || !URL.createObjectURL;
  let bytes = 0;
  let active = true;
  let pending = [];
  let wanted = new Set();
  let frame = [0];
  let destination = frame;
  let direction = 1;
  let progress = 0;
  let previous = '';
  let raf = 0;
  let lastDraw = '';
  let shown = 0;
  let portrait = false;
  let settleTimer;
  let settled = true;
  let lastInput = 0;
  let fastUntil = 0;
  let cruiseUntil = 0;
  let sweepUntil = 0;

  const flight = createFlight(canvas, queueDraw);
  if (!flight) return null;
  const stats = new URLSearchParams(location.search).has('inspect') ?
    window.flightStats = { draws:0, maxCache:0, maxBytes:0, maxWait:0, waiting:0 } : null;
  // A monotonic clock independent of route position. Only one display
  // callback can be outstanding. At rest refresh uniforms, never the loader.
  const motion=!new URLSearchParams(location.search).has('still');
  let clock=0, lastTime=0, lastPaint=0, visible=true, presented=false, dirty=true;
  let quality=1, slow=0, windowMs=0, goodWindows=0;
  // Adapt only the idle cadence and lighting, never camera input or image size.
  const interval=()=>1000/(quality===1?60:compact?24:30);
  function adapt(dt){
    if(!motion || !presented || dt<=0)return;
    windowMs+=dt;
    if(dt>29)slow+=dt;
    if(windowMs<2400)return;
    if(slow>1450){quality=.55;goodWindows=0;}
    else if(slow<260 && ++goodWindows>=3)quality=1;
    else if(slow>=260)goodWindows=0;
    windowMs=slow=0;
  }
  function visibility(){
    lastTime=0;
    if(document.hidden || !visible) {
      cancelAnimationFrame(raf);
      raf=0;
    } else queueDraw();
  }
  document.addEventListener('visibilitychange',visibility);
  const observer=window.IntersectionObserver && new IntersectionObserver(entries=>{
    const on=entries[entries.length-1].intersectionRatio>.10;
    if(on!==visible){visible=on;visibility();}
  },{threshold:[0,.1,.11]});
  observer?.observe(stage);
  function note(id, t) {
    presented=true;
    lastPaint=lastTime;
    if (!stats) return;
    const now=performance.now();
    if (stats.waiting) stats.maxWait=Math.max(stats.maxWait,now-stats.waiting);
    Object.assign(stats,{id,t,now,progress,waiting:0,draws:stats.draws+1,cache:cache.size,bytes});
  }
  function waiting() {
    if (stats && !stats.waiting) stats.waiting=performance.now();
  }

  // Coalesce input, data-ready notifications and presentation. The camera
  // step runs first, so paint uses the position for this same display cycle.
  let nextTick=null, flushing=false;
  function queueDraw() {
    dirty=true;
    schedule();
  }
  function schedule() {
    if (active && !raf && !flushing && visible && !document.hidden) {
      raf = requestAnimationFrame(flush);
    }
  }
  function flush(now) {
    raf=0;
    flushing=true;
    const elapsed=lastTime?Math.max(0,now-lastTime):0;
    if(motion)clock+=Math.min(120,elapsed)/1000;
    lastTime=now;
    adapt(elapsed);
    const advance=nextTick;
    nextTick=null;
    try {
      if (advance) advance(now);
      if(active){
        // Camera/decode notifications may change texture bindings. At rest
        // issue just the timed draw on the existing surfaces.
        if(dirty){dirty=false;paint();}
        if(motion && presented && now-lastPaint>=interval()-1.2){
          flight.present(clock,quality);
          lastPaint=now;
          if(stats)stats.environmentDraws=(stats.environmentDraws||0)+1;
        }
        if(stats)Object.assign(stats,{clock,quality});
      }
    } finally {
      flushing=false;
      if(nextTick || dirty || (motion && presented))schedule();
    }
  }

  function forget(id) {
    bytes -= packets.get(id).size;
    packets.delete(id);
  }

  function recover(id) {
    if (!active) return;
    const count = (attempts.get(id) || 0) + 1;
    attempts.set(id, count);
    if (count < 3) {
      retries.set(id, setTimeout(() => {
        retries.delete(id);
        pump();
      }, count * 250));
    }
    queueDraw();
  }

  // Prefer reusing sparse anchors for a fast return, without pinning
  // decoded surfaces. Frames 69 and 78 straddle the omitted terrace range.
  const isAnchor = id => id===69 || id===78 || id===depart || id===ocean || id===last || id===last-1 || (id-1)%(compact?12:24)===0;
  async function acquire(id) {
    const controller = window.AbortController ? new AbortController() : null;
    fetching.set(id, controller);
    const timeout = setTimeout(() => controller?.abort(), 12000);
    try {
      const response = await fetch(source(id), { signal: controller?.signal });
      if (!response.ok) throw new Error('Frame ' + response.status);
      const blob = await response.blob();
      if (!active) return;
      while (bytes + blob.size > byteLimit) {
        const keys = [...packets.keys()];
        const idle = key => !pending.includes(key) && !decoding.has(key);
        const oldest = keys.find(key => !isAnchor(key) && idle(key))
          ?? keys.find(idle)
          ?? keys.find(key => !wanted.has(key) && !decoding.has(key));
        if (oldest === undefined) { recover(id); return; }
        forget(oldest);
      }
      packets.set(id, blob);
      bytes += blob.size;
      if(stats) stats.maxBytes=Math.max(stats.maxBytes,bytes);
    } catch {
      recover(id);
    } finally {
      clearTimeout(timeout);
      fetching.delete(id);
      pump();
    }
  }

  async function unpack(id) {
    decoding.add(id);
    const image = new Image();
    image.decoding = 'async';
    let url;
    try {
      url = direct ? source(id) : URL.createObjectURL(packets.get(id));
      if (image.decode) {
        image.src = url;
        await image.decode();
      } else {
        await new Promise((resolve, reject) => {
          image.onload = resolve;
          image.onerror = reject;
          image.src = url;
        });
      }
      attempts.delete(id);
      if (!active || !wanted.has(id)) return;
      if (cache.size >= limit) {
        const victim = [...cache.keys()].find(key => !wanted.has(key));
        cache.delete(victim ?? cache.keys().next().value);
      }
      cache.set(id, image);
      if (progress===0 && id<=2) flight.stageFirst(id,image);
      if(stats) stats.maxCache=Math.max(stats.maxCache,cache.size);
      if(id===frame[0] || id===frame[1] || !cache.has(frame[0])) queueDraw();
    } catch {
      if (packets.has(id)) forget(id);
      recover(id);
    } finally {
      if (url && !direct) URL.revokeObjectURL(url);
      decoding.delete(id);
      pump();
    }
  }

  function available(id) {
    return !cache.has(id) && !decoding.has(id) && !retries.has(id) && !(attempts.get(id) >= 3);
  }

  function pump() {
    if (!active) return;
    if (!direct) {
      const slots = frame[0]<=3 && destination[0]<=12 ? Math.min(networkSlots,3) : networkSlots;
      for (const id of pending) {
        if (fetching.size >= slots) break;
        if (available(id) && !packets.has(id) && !fetching.has(id)) acquire(id);
      }
    }
    for (const id of wanted) {
      if (decoding.size >= decodeSlots) break;
      if (available(id) && (direct || packets.has(id))) unpack(id);
    }
  }

  function requestFrames(a, b) {
    const focus = a || 1;
    const sparse=compact && !settled && direction>0 && performance.now()<fastUntil && frame===destination;
    const order = new Set();
    const near = new Set([focus]);
    if (b) near.add(b);
    const add = id => {
      if (id > 0 && id <= night && (id<=69 || id>=78)) order.add(id);
    };
    // The compressed poster hand-off is not a fling. Never schedule
    // distant grid samples ahead of the first consecutive room pairs.
    if (focus<=13 && direction>0 && destination[0]<=14 && (progress>0 || destination[0])) {
      flight.prepare(focus,sparse);
      const lastNeeded = Math.min(14,Math.max(9,focus+4,destination[0]+1));
      // On sustained movement reserve a small number of future anchors
      // as well. Never decode the distant ones ahead of the visible pair.
      if (performance.now()<sweepUntil) {
        const anchors=compact ? [4,7,13,19,25,31,37] : [4,6,8,10,13,16,19,22,25];
        for (const id of anchors) if (id>=focus) add(id);
      }
      for(let id=focus;id<=lastNeeded;id++) {add(id);near.add(id);}
      // A cold image may arrive after the wheel has advanced several
      // positions. Decode it until a newer image actually reaches the screen.
      for(let id=focus-1;id>Math.max(0,shown);id--){
        if((packets.has(id)||fetching.has(id)||decoding.has(id)) && near.size<limit)near.add(id);
      }
      for(let id=focus-1;id>=Math.max(1,focus-3);id--) {add(id);near.add(id);}
      pending=[...order];
      wanted=new Set([...near].slice(0,limit));
      pump();
      return;
    }
    if (focus<=10 && direction>0 && destination[0]>12 && destination[0]<=48) {
      for(const id of [4,6,9,12,16,destination[0]]) if(id>=focus)add(id);
      flight.prepare(focus,sparse);
    }
    if (progress >= .006) {
      flight.prepare(focus,sparse);
      if (destination[0] && destination[0] !== focus) flight.prepare(destination[0]);
    }
    if (focus === depart) {
      // Both directions share the same two pinned projection surfaces.
      for(const id of [depart,ocean,depart-1,ocean+1,depart-2,ocean+2]) near.add(id);
      if(direction<0 && compact)for(const id of [241,235,229,223])near.add(id);
      for(const id of destination.slice(0,2)) if(id) near.add(id);
      for(const id of near)add(id);
      if (direction>0) {
        // The rounded native landing can be on either side of the last pair.
        if(compact){add(last-1);add(last);}
        for(let n=4;ocean+n<=last;n+=4)add(ocean+n);
        add(last);
      } else {
        for(let n=4;n<=60;n+=4)add(depart-n);
      }
      for(const id of cache.keys()) if(!near.has(id)) cache.delete(id);
      wanted=near;
      pending=[...order];
      pump();
      return;
    }
    // A 50-sample/s sweep outruns the network even on desktop. Reserve
    // anchors far enough ahead to survive one round trip, then fill the gaps.
    // Keep late anchors eligible for decode until the camera passes them.
    const now=performance.now();
    const rapid=now<fastUntil;
    if (!settled && focus<=last && progress>=.006 && now<cruiseUntil) {
      const paced=compact && now<sweepUntil && focus<depart && frame===destination;
      const step=rapid ? (compact?18:12) : (compact?6:3);
      const low=focus>=ocean?ocean:1,high=focus>=ocean?last:depart;
      const lead=rapid ? (compact?96:55) : (compact?48:17);
      // Space the large projection plates apart on a narrow connection.
      // Give the flight origin a longer runway than the hotel photograph.
      // A rapid touch sweep can reach the offshore pair within two seconds.
      if(paced && direction>0){
        if(focus>=(rapid?52:126))add(depart);
        if(rapid && focus>=86)add(ocean);
      }
      const approach=(focus<depart && direction>0 && depart-focus<(rapid?158:83)) ||
        (focus>=ocean && direction<0 && focus-ocean<65);
      if(approach && (!paced || focus>=(rapid?104:195))){
        add(depart);add(ocean);
        if(Math.abs(focus-depart)<32){near.add(depart);near.add(ocean);}
        flight.prepare(depart,sparse);
      }
      if(paced && !rapid && direction>0 && focus>=164)add(ocean);
      if(paced && Math.abs(focus-74)<(rapid?32:16)){
        add(69);add(78);near.add(69);near.add(78);
      }
      for(let i=0;i<=lead;i++){
        const id=focus+direction*i;
        if(id<low || id>high)break;
        // Within the same fetch budget replace 67 and 79 with the two
        // clean exposures. Never schedule the baked-in terrace dissolve.
        if(paced && !rapid && id>=67 && id<=79){
          if(id===69 || id===78)add(id);
        }else if((id-low)%step===0 || id===high)add(id);
      }
      for(let i=1;i<=(rapid?42:24);i++){
        const id=focus-direction*i;
        if(id<low || id>high)break;
        if((packets.has(id)||fetching.has(id)||decoding.has(id)) && !cache.has(id)
           && (id-shown)*direction>0 && near.size<limit-3)near.add(id);
      }
      for(const id of order)if(Math.abs(id-focus)<=lead && near.size<limit-2) near.add(id);
      // Do not let a full queue of trailing samples steal bandwidth from
      // the next anchors. Refill the local window when motion slows.
      if(paced && focus>=14 && focus<depart-20){
        for(const id of [a,b])if(id && (packets.has(id)||fetching.has(id)))near.add(id);
        if(direction>0 && focus>depart-48){near.add(depart);near.add(ocean);}
        // Use spare bandwidth for adjacent frames if the entire forward
        // grid is covered. Limit to a single pair to avoid stale requests.
        if(focus>86 && [...order].every(id=>packets.has(id)||cache.has(id)||fetching.has(id))){
          const n=focus+direction*12;
          if(n>1 && n<depart-1){add(n);add(n+1);}
        }
        pending=[...order];
        wanted=new Set([...near].slice(0,limit));
        pump();
        return;
      }
    }
    if(focus>=44 && focus<=(compact && rapid && direction<0 ? 135 : 93)){add(69);add(78);near.add(69);near.add(78);}
    if (focus >= depart-34 && focus <= ocean+20) {
      add(focus); add(b); add(depart); add(ocean);
      near.add(depart); near.add(ocean);
    }
    // Reserve the wheel destination without expanding the decode window.
    if (destination[0] !== a || destination[1] !== b) {
      add(focus);
      if (b) add(b);
      for (const id of destination.slice(0, 2)) {
        if (id && !near.has(id)) {
          add(id);
          near.add(id);
        }
      }
    }
    if (progress < .006) {
      near.add(2);
      near.add(3);
    } else {
      if (Math.abs(shown - focus) > 60) add(focus);
      // A fling can travel several dozen frames during one network round trip.
      // Secure sparse upcoming anchors before filling the usual local window.
      if (!settled && performance.now() < fastUntil && focus <= last) {
        for (let i = 0; i <= 116; i++) {
          const id = focus + i * direction;
          if (id <= last && ((id - 1) % 24 === 0 || id === last)) {
            if (i >= 10 || id === last) add(id);
          }
        }
        if (direction > 0 && focus > last - 92) add(day);
        for (let i = 1; i <= 22; i++) {
          const id = focus - i * direction;
          if (id > 0 && id <= last && (id - 1) % 24 === 0 && (packets.has(id) || fetching.has(id))) near.add(id);
        }
      }
      // Prioritise the exact destination after a pause or a discontinuous jump.
      if (settled || b || Math.abs(shown - focus) > 18) add(focus);
      if (!compact && direction > 0 && focus <= 6) {
        for (let id = 4; id <= 8; id++) add(id);
      }
      if (b) add(b);
      if (focus >= day) [day, day + 1, night].forEach(add);

      // Keep the sparse grid continuous across both joins. Include the
      // preceding anchor if it arrives just after its scheduled position.
      const stride = compact ? 6 : 4;
      const ahead = compact ? 64 : 40;
      for (let i = 1; i < stride; i++) {
        const id = focus - i * direction;
        if (id > 0 && id <= last && (id - 1) % stride === 0 &&
            (packets.has(id) || fetching.has(id))) near.add(id);
      }
      for (let i = 0; i <= ahead; i++) {
        const id = focus + i * direction;
        if (id <= last && ((id - 1) % stride === 0 || id === last)) add(id);
      }
      if (direction > 0 && focus >= last - (compact ? 47 : 26)) add(day);
      if (direction > 0 && focus >= last - (compact ? 18 : 4)) add(day + 1);
      if (direction > 0 && focus >= last) add(night);
      // Fill intermediate positions before consecutive samples. Work already
      // in flight is shared across plans, including direction changes.
      for (let i = 0; i <= 30; i++) {
        const id = focus + i * direction;
        if (id <= last && (id - 1) % (stride / 2) === 0) add(id);
      }
      for (let i = compact ? 5 : 7; i <= 22; i++) {
        const id = focus + i * direction;
        if (id <= last) add(id);
      }
      for (let i = 1; i <= 4; i++) {
        const id = focus - i * direction;
        if (id > 0 && id <= last) near.add(id);
      }
      for (let i = 1; i <= limit; i++) {
        const id = focus + i * direction;
        if (id > 0 && id <= night && near.size < limit) near.add(id);
      }
    }
    for (const id of near) add(id);
    // At rest stop fetching the distant sparse grid. Retain the decoded
    // moving window in both directions; fast motion still gets anchors.
    pending = settled ? [...order].filter(id=>near.has(id)) : [...order];
    wanted = new Set([...near].filter(id=>id<=69 || id>=78).slice(0,limit));
    pump();
  }

  // Prefer a prepared frame on the travelled side of the target. Do not
  // cross a cut or move backwards while the user continues in one direction.
  function nearby(id) {
    if (id === 0 || cache.has(id)) return id;
    if (id > last) {
      if (!attempts.has(id)) return id;
      return [id - 1, id + 1, day, night].find(key => key >= day && cache.has(key));
    }
    const low = id >= ocean ? ocean : 1;
    const high = id >= ocean ? last : depart-1;
    let best;
    let score = Infinity;
    for (const key of cache.keys()) {
      if (key < low || key > high || Math.abs(key - id) > (performance.now() < fastUntil ? 42 : 24)) continue;
      if (shown >= low && shown <= high && (key - shown) * direction < 0 && !settled) continue;
      const delta = (key - id) * direction;
      if (delta > 0 && !settled) continue;
      const distance = Math.abs(delta);
      if (distance < score) {
        score = distance;
        best = key;
      }
    }
    return best;
  }

  let dayPosition=null;
  function setDay(value){
    if(dayPosition===value)return;
    dayPosition=value;
    flight.setDay(value);
    lastDraw='';
    queueDraw();
  }
  function anchor(id) {
    if(portrait && id>=day){
      const viewTime=dayPosition ?? (.56+.44*fade(progress,.79,1));
      return .575-.33*fade(viewTime,.56,.70)*(1-fade(viewTime,.84,1));
    }
    if(!portrait) return .45;
    if(id<=pool)return .16+.26*fade(id,5,115);
    if(id<=depart)return .42+.13*fade(id,pool,depart);
    const arrival=oceanEntry===1?.818:.68;
    if(id<ocean)return .55+(arrival-.55)*fade(id,depart+.56,ocean);
    return arrival-(arrival-.575)*fade(id,ocean,last);
  }

  function paint() {
    let [a, b, mix = 0] = frame;
    if (a && a<=last && progress<.75) {
      const air=a===depart;
      const resolved=air ? a : nearby(a);
      const left=cache.get(resolved);
      const right=resolved===a ? cache.get(b) : null;
      if(!left || (air && !right)){waiting();return;}
      // Track what the shader can actually display. Until its motion data
      // arrives, a changing requested fraction is still the same image.
      const f=right && flight.canBlend(resolved) ? mix : 0;
      const key=['gl',resolved,f].join('/');
      if(lastDraw===key)return;
      if(!flight.draw(left,right,resolved,f,anchor(resolved+f*(resolved===69?9:1)),clock,quality)){waiting();return;}
      shown=resolved;
      lastDraw=key;
      note(shown,f);
      return;
    }
    if (a === 0 && !poster.naturalWidth) a = 1;
    if (mix === 1 && cache.has(b)) {
      a = b;
      b = undefined;
      mix = 0;
    }
    a = nearby(a);
    const base = a === 0 ? poster : cache.get(a);
    const overlay = mix > 0 ? cache.get(b) : null;
    if (!base) return;
    shown = a;
    const key = [a, overlay ? b : '', overlay ? mix : 0].join('/');
    if (key === lastDraw) return;
    lastDraw = key;
    flight.draw(base,overlay,a,overlay?mix:0,anchor(a),clock,quality,true,anchor(b||a));
    note(shown,mix);
  }

  function resize() {
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    const ratio = Math.min(devicePixelRatio || 1, 2, 2560 / w, 1440 / h);
    portrait = w <= h;
    const width = Math.round(w * ratio);
    const height = Math.round(h * ratio);
    if (width === canvas.width && height === canvas.height) return;
    flight.resize(width,height);
    canvas.width = width;
    canvas.height = height;
    context.imageSmoothingQuality = 'high';
    lastDraw = '';
    queueDraw();
  }

  function update(p, goal = p) {
    if (p !== progress) {
      const now = performance.now();
      const dt = now - lastInput;
      const distance = Math.abs(p - progress);
      // The first wheel/touch event can cross the opening threshold before
      // a second timestamp is available.
      if ((dt > 0 && dt < 100 && distance > (compact ? .000115 : .00025) * dt) ||
          (dt >= 100 && distance >= .006)) fastUntil = now + 120;
      // Estimate actual continuous travel, ignoring the remapped poster
      // phase of a wheel step; that jump is not a sustained high speed.
      if (goal===p && dt>0 && dt<100 && distance/dt>.000060) sweepUntil=now+150;
      if (dt > 0 && dt < 150 && distance > (compact ? .000015 : .000035)*dt) cruiseUntil=now+125;
      lastInput = now;
      direction = p > progress ? 1 : -1;
      settled = false;
      clearTimeout(settleTimer);
      settleTimer = setTimeout(() => {
        settled = true;
        fastUntil = 0;
        requestFrames(frame[0], frame[1]);
        queueDraw();
      }, 90);
    }
    progress = p;
    frame = shot(p);
    destination = goal === p ? frame : shot(goal);
    const plan = [frame[0], frame[1], destination[0], destination[1], direction, p < .006, p>0 && p<start].join('/');
    if (previous !== plan) {
      previous = plan;
      requestFrames(frame[0], frame[1]);
    }
    queueDraw();
  }

  return {
    update, resize, setDay,
    tick(advance) {
      nextTick=advance;
      queueDraw();
      return true;
    },
    cancelTick() { nextTick=null; },
    destroy() {
      active = false;
      observer?.disconnect();
      document.removeEventListener('visibilitychange',visibility);
      flight.destroy();
      cancelAnimationFrame(raf);
      clearTimeout(settleTimer);
      retries.forEach(clearTimeout);
      fetching.forEach(controller => controller?.abort());
      packets.clear();
      cache.clear();
      canvas.width = 0;
      canvas.height = 0;
    }
  };
};
