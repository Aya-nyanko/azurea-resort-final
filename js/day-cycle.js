// One clock for the air and water. Only the path of the sun follows the reader.
function createSky(gl, vertex) {
  const fragment = `#version 300 es
  precision highp float;
  in vec2 screen;
  out vec4 color;
  uniform sampler2D field;
  uniform float u, clock, aspect;
  float cloudNoise(vec2 p) {
    vec2 drift=vec2(clock*.034,clock*.004);
    vec2 q=p+drift;
    float n=textureLod(field,q/256.,0.).r*.51;
    n+=textureLod(field,(q*2.05+drift)/256.,0.).r*.26;
    n+=textureLod(field,(q*4.1+n*1.5)/256.,0.).r*.15;
    n+=textureLod(field,q*8.3/256.,0.).r*.08;
    return n;
  }
  void main(){
    vec2 p=screen;
    float narrow=min(1.,aspect);
    vec2 metric=vec2(aspect,1.)/narrow;
    float night=smoothstep(.69,.86,u);
    float stars=max(night,1.-smoothstep(-.085,0.,u));
    vec2 grid=p*metric*155.;
    vec2 seed=textureLod(field,(floor(grid)+.5)/256.,0.).rg;
    float spark=step(.988,seed.r)*(1.-smoothstep(.0,.19,length(fract(grid)-seed.yx)));
    spark*=stars*(.6+.3*sin(clock*1.4+seed.y*99.));
    float rise=smoothstep(.71,1.,u);
    vec2 moon=vec2(.12+.41*rise,.62-.415*sin(rise*1.82));
    if(aspect<=1.)moon=vec2(.065+.055*rise,.5-.31*sin(rise*1.82));
    float radius=length((p-moon)*metric);
    float noon=smoothstep(.02,.30,u)*(1.-smoothstep(.40,.64,u));
    float late=smoothstep(.39,.65,u);
    float horizon=.72;
    float arc=clamp(u/.70,0.,1.);
    vec2 sun=vec2(.105+.80*arc,horizon-.013-.52*sin(3.141593*arc)+.067*smoothstep(.93,1.,arc));
    if(aspect<=1.){
      sun.x=.08+.84*arc;
      sun.y=mix(sun.y,.147,smoothstep(.025,.265,arc)*(1.-smoothstep(.735,.975,arc)));
    }
    vec3 zenith=mix(vec3(.20,.29,.43),vec3(.05,.44,.72),noon);
    vec3 glow=mix(vec3(1.,.737,.526),vec3(.81,.927,.926),noon);
    zenith=mix(zenith,vec3(.21,.16,.354),late);
    glow=mix(glow,vec3(.98,.485,.245),late);
    zenith=mix(zenith,vec3(.019,.048,.148),night);
    glow=mix(glow,vec3(.18,.31,.51),night);
    vec3 base;
    float delta=p.y-horizon;
    if(delta<0.){
      float height=-delta;
      vec2 q=vec2((p.x-.5)*aspect*.65,1.)/(height+.09);
      float n=cloudNoise(q*vec2(3.,2.));
      base=mix(zenith,glow,pow(p.y/horizon,1.48));
      float d=length((p-sun)*metric);
      base+=vec3(.56,.38,.16)*exp(-d*5.2)*(1.-night);
      base=mix(base,vec3(1.,.972,.81),1.-smoothstep(.033,.035,d));
      float wisp=smoothstep(.48,.79,n)*smoothstep(.01,.26,height);
      base+=night*(.39*exp(-radius*20.)+1.-smoothstep(.024,.026,radius))*vec3(.87,.93,1.);
      base=mix(base,mix(glow,vec3(1.),.46),wisp*(.55-.37*night));
    }else{
      float depth=delta+.022;
      vec2 q=vec2((p.x-.5)*aspect,1.)/depth;
      float t=clock*.63;
      vec2 ripple=textureLod(field,(q*vec2(8.,23.)+vec2(t,t))/256.,.5).rg-.5;
      ripple+=.55*(textureLod(field,(q*vec2(17.,36.)-t+ripple)/256.,.8).rg-.5);
      float path=(p.x-mix(sun.x,moon.x,night)+.18*ripple.x*depth)*aspect;
      float beam=exp(-abs(path)*16.)*(1.-noon*.78);
      base=mix(vec3(.13,.32,.40),vec3(.015,.57,.64),noon);
      base=mix(base,glow,.48*exp(-delta*18.));
      base=mix(base,vec3(.017,.105,.22),night);
      base*=.94-delta+.19*ripple.y;
      base+=mix(vec3(1.,.82,.58),vec3(.63,.83,1.),night)*beam*(.34+smoothstep(.12,.51,ripple.y));
    }
    float enter=smoothstep(-.085,-.02,u);
    base=mix(vec3(.032,.119,.16),base,enter);
    base+=spark*(1.-smoothstep(.45,.70,p.y));
    color=vec4(base,smoothstep(-.18,-.105,u));
  }`;
  const program=gl.createProgram();
  for(const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
    const shader=gl.createShader(type);
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    gl.attachShader(program,shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS)){
    console.warn(gl.getProgramInfoLog(program));
    gl.deleteProgram(program);
    return null;
  }
  const uniform=name=>gl.getUniformLocation(program,name);
  const progress=uniform('u'),time=uniform('clock'),aspect=uniform('aspect'),field=uniform('field');
  return {
    draw(u,seconds){
      gl.useProgram(program);
      gl.uniform1i(field,6);
      gl.uniform1f(progress,u);
      gl.uniform1f(time,seconds);
      gl.uniform1f(aspect,gl.drawingBufferWidth/gl.drawingBufferHeight);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArrays(gl.TRIANGLES,0,3);
      gl.disable(gl.BLEND);
    },
    destroy(){gl.deleteProgram(program)}
  };
}

function createDayCycle(main,stage,experience,travel){
  const story=main.querySelector('.day');
  const moments=[...story.querySelectorAll('article')];
  const steps=[...story.querySelectorAll('.hours a')];
  const at=moments.map(el=>Number(el.dataset.at));
  const introEnd=travel;
  const height=stage.clientHeight;
  const distance=height*(matchMedia('(pointer:fine)').matches?5.5:5);
  const start=introEnd+height*1.25;
  const positions=Object.fromEntries(moments.map(el=>['#'+el.id,start+distance*Number(el.dataset.at)]));
  positions['#day']=start-height*.46;
  main.style.setProperty('--travel',Math.round(start+distance+height*.38)+'px');
  stage.append(story);
  let current=-2;
  let captionVisible=false;
  const announceCaption=()=>story.dispatchEvent(new Event("azur:moment"));
  const photos=moments.map(el=>el.querySelector('img'));
  function dissolve(left,amount){
    const right=Math.min(left+1,photos.length-1);
    const blend=amount*amount*(3-2*amount);
    for(const i of [left,right]){
      photos[i].classList.add('ready');
      if(photos[i].loading==='lazy')photos[i].loading='eager';
    }
    if(!photos[left].naturalWidth || (blend>0 && !photos[right].naturalWidth))return;
    photos.forEach((photo,i)=>{
      photo.style.opacity=i===left?1:i===right?blend:0;
    });
  }
  photos.forEach(photo=>photo.addEventListener('load',render));
  const unit=n=>Math.min(1,Math.max(0,n));
  function render(){
    const y=window.scrollY;
    const u=Math.min(1,(y-start)/distance);
    if(y<introEnd){
      stage.classList.remove('after-film');
      if(captionVisible){
        captionVisible=false;
        announceCaption();
      }
      stage.querySelectorAll('canvas').forEach(canvas=>canvas.style.clipPath='');
      experience.setDay(null);
      return;
    }
    const cover=unit((y-introEnd)/(height*.62));
    stage.classList.toggle('after-film',cover>0);
    story.style.setProperty('--cover',cover);
    story.style.setProperty('--retreat',(100*unit((u-.46)/.1))+'%');
    const inset=6*Math.sin(Math.PI*unit((y-introEnd)/(height*1.25)));
    stage.querySelectorAll('canvas').forEach(canvas=>{
      canvas.style.clipPath=inset>.01?'inset('+inset+'% round '+inset*3+'px)':'none';
    });
    story.classList.toggle('late',u>=.58);
    story.style.setProperty('--shade',unit((u-.48)/.18));

    const left=Math.max(0,at.reduce((i,v,n)=>u>=v?n:i,0));
    const segment=left===at.length-1?0:unit((u-at[left])/(at[left+1]-at[left]));
    story.style.setProperty('--position',(left+segment)/(at.length-1));
    let index=u<-.035?-1:left+Math.round(segment);
    // Keep the current caption through tiny changes at the midpoint.
    if(index>=0 && current>=0 && Math.abs(current-index)===1 &&
       Math.abs(u-(at[current]+at[index])*.5)<.002)index=current;
    if(u>=-.1)dissolve(left,unit((segment-.18)/.64));
    story.style.setProperty('--appear',unit((u+.047)/.047));
    const changed=index!==current;
    if(changed){
      current=index;
      story.classList.toggle('title-only',index<0);
      moments.forEach((el,i)=>{
        el.classList.toggle('active',i===index);
        el.setAttribute('aria-hidden',i!==index);
        if(i===index)steps[i].setAttribute('aria-current','step');
        else steps[i].removeAttribute('aria-current');
        const image=el.querySelector('img');
        if(i===index+1 && image){
          image.classList.add('ready');
          image.loading='eager';
        }
      });
    }
    const canRead=cover>.22;
    if(changed || captionVisible!==canRead){
      captionVisible=canRead;
      announceCaption();
    }
    experience.setDay(u);
    experience.update(1,1);
  }
  return {
    positions,render, introEnd,
    destroy(){
      photos.forEach(photo=>{
        photo.removeEventListener('load',render);
        photo.style.removeProperty('opacity');
      });
      main.append(story);
      stage.classList.remove('after-film');
      if(captionVisible){
        captionVisible=false;
        announceCaption();
      }
      stage.querySelectorAll('canvas').forEach(canvas=>canvas.style.clipPath='');
      moments.forEach(el=>el.removeAttribute('aria-hidden'));
    }
  };
}
