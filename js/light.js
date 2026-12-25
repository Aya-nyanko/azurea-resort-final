(() => {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const compact = matchMedia('(max-width: 930px)');
  const sea = document.querySelector('.seascape');
  const photo = sea.querySelector('img');
  const canvas = sea.querySelector('canvas');
  const context = canvas.getContext('2d');
  if (!context) return;

  const plate = document.createElement('canvas');
  const plateContext = plate.getContext('2d');
  const moon = {x:.118, y:.151};
  const seeded = n => (Math.sin(n * 23.37) * 43758.55) % 1 + 1;
  const jitter = n => seeded(n) % 1;
  const stars = Array.from({length:60}, (_, i) => ({
    x:jitter(i+7), y:jitter(i+133)*.40,
    size:.6 + jitter(i+59)*1.12, phase:jitter(i+181)*6.28,
    rate:.31 + jitter(i+207)*1.24
  }));
  const sparkles = Array.from({length:54}, (_, i) => ({
    x:jitter(i+361), y:.512 + jitter(i+112)*.45,
    phase:jitter(i+602)*6.28, rate:.65 + jitter(i+42)*1.85
  }));
  let visible = false;
  let request = 0;
  let last = 0;
  let seconds = 0;
  let halo;

  function resize() {
    if (!visible || reduce.matches || document.hidden || !photo.naturalWidth) return;
    const bounds = sea.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const width = Math.min(compact.matches ? 700 : 1430, Math.round(bounds.width * 1.25));
    const height = Math.round(width * bounds.height / bounds.width);
    canvas.width = plate.width = width;
    canvas.height = plate.height = height;
    plateContext.drawImage(photo, 0, 0, width, height);
    halo = context.createRadialGradient(moon.x*width, moon.y*height, 0,
      moon.x*width, moon.y*height, width*.075);
    halo.addColorStop(0, '#e1f1ff4a');
    halo.addColorStop(.22, '#c5ddff23');
    halo.addColorStop(.58, '#9dbff50d');
    halo.addColorStop(1, '#9dbff500');
  }

  function waves(now) {
    request = requestAnimationFrame(waves);
    const interval = compact.matches ? 48 : 31;
    if (last && now-last < interval-1) return;
    seconds += last ? Math.min(100,now-last) / 1000 : 0;
    last = now;
    const {width,height} = canvas;
    if (!width || !height || !plate.width) return;
    const time = seconds;
    context.clearRect(0, 0, width, height);

    // Keep the horizon and skyline above the animated area at every width.
    const start = Math.ceil(height * .488);
    const strip = compact.matches ? 3 : 2;
    for (let y = start; y < height; y += strip) {
      const depth = (y/height-.488)/.512;
      const phase = Math.log(depth+.13)*32;
      const shift = (Math.sin(phase+time*1.15)+.46*Math.sin(phase*2.2-time*1.67))*depth;
      const bandHeight = Math.min(strip,height-y);
      const sourceY = Math.max(start, Math.min(height-bandHeight, y + shift*height*.013));
      const inset = Math.min(width*.007,depth*width*.009);
      const x = inset + inset*.8*Math.sin(phase*.65+time*.74);
      context.drawImage(plate,x,sourceY,width-2*inset,bandHeight,0,y,width,bandHeight);
    }

    context.globalAlpha = .53 + .16 * Math.sin(time*.72);
    context.fillStyle = halo;
    context.fillRect(0,0,width,height*.37);
    context.fillStyle = '#e4f2ff';
    const count = compact.matches ? 32 : stars.length;
    for (let i = 0; i < count; i++) {
      const {x,y,size,rate,phase} = stars[i];
      context.globalAlpha = .62*Math.pow(Math.max(0,Math.sin(time*rate+phase)),6);
      context.fillRect(x*width,y*height,size,size);
    }
    for (const {x,y,phase,rate} of sparkles) {
      const depth = (y-.488)/.512;
      const reflectionX = moon.x + (x-.5)*(.085+.20*depth) + .013*Math.sin(y*47+time*.68);
      const widthOfLight = width * (.0014+.006*depth);
      const pulse = Math.max(0,Math.sin(time*rate+phase)) ** 7;
      context.globalAlpha = pulse * (.22+.34*depth);
      context.fillRect(reflectionX*width,y*height,widthOfLight,1.1+depth);
      context.globalAlpha *= .35;
      context.fillRect((.71+x*.27)*width,y*height,widthOfLight*.62,1);
    }
    context.globalAlpha = 1;
  }

  function sync() {
    cancelAnimationFrame(request);
    last = 0;
    canvas.hidden = reduce.matches;
    if (visible && !document.hidden && !reduce.matches && photo.naturalWidth) {
      resize();
      request = requestAnimationFrame(waves);
    } else if (plate.width) {
      plate.width = plate.height = 0;
    }
  }
  new ResizeObserver(resize).observe(sea);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    sync();
  }).observe(sea);
  photo.addEventListener('load',sync);
  reduce.addEventListener('change',sync);
  document.addEventListener('visibilitychange',sync);
  const links=[...document.querySelectorAll('header a,footer a')];
  const sections=['stay','experiences','reservation'].map(id=>document.getElementById(id));
  let current;
  function highlight(){
    const section=sections.filter(s=>s.getBoundingClientRect().top<=innerHeight*.4).pop();
    const id=section?.id || (document.querySelector('.after-film')?'day':'suite');
    if(id===current)return;
    current=id;
    for(const link of links){
      if(link.hash==='#'+id)link.setAttribute('aria-current','location');
      else link.removeAttribute('aria-current');
    }
  }
  addEventListener('scroll',highlight,{passive:true});
  highlight();
  if(!matchMedia('(hover:hover) and (pointer:fine)').matches)return;
  const colors=['#ffe3ad','#fae5bd','#a1fbff','#efffff','#ffb098','#b3ccff','#e4f2ff'];
  let prev=0,count=0,previousX,previousY;
  addEventListener('pointermove',event=>{
    if(reduce.matches||document.hidden||event.pointerType!=='mouse'||event.target.closest('form')||
       event.timeStamp-prev<48||count>=16)return;
    prev=event.timeStamp;
    const color=colors[document.querySelector('.hours [aria-current]')?.dataset.index]||colors[0];
    const heading = previousX === undefined ? 0 : Math.atan2(event.clientY-previousY,event.clientX-previousX);
    previousX=event.clientX;
    previousY=event.clientY;
    const particle=document.createElement('i');
    particle.className='spark';
    const angle=heading+Math.PI+(Math.random()-.5)*1.2;
    Object.assign(particle.style,{left:event.clientX+'px',top:event.clientY+'px',color});
    document.body.append(particle);
    count++;
    const motion=particle.animate([{opacity:.74,transform:'rotate('+angle+'rad)'},{opacity:0,transform:'translate('+Math.cos(angle)*26+'px,'+Math.sin(angle)*26+'px) rotate('+angle+'rad) scale(.16)'}],{duration:520,easing:'ease-out'});
    motion.onfinish=()=>{particle.remove();count--};
  },{passive:true});
  document.querySelectorAll('.hours a').forEach((a,i)=>a.dataset.index=i);
})();
