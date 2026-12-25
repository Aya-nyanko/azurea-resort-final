// AZURÉA 05B. Units in metres, +Z offshore, +X right. Distance and gaze
// are independent. Integrate unit tangents once so reverse seeks are exact.
// entry=1 is the original alignment reference for comparison only.
// The normal take lands beyond the source video's baked hotel dissolve.
const oceanEntry = new URLSearchParams(location.search).get('entry') === '1' ? 1 : 36;
const coastAngle = oceanEntry === 1 ? 12 : 21;
const offshorePath = (() => {
  const toRad = Math.PI / 180, length = 150, density = 16;
  const points = [[0, 0]];
  const heading = s => {
    const u = Math.max(0, Math.min(1, (s - 30) / 90));
    // 12 m curvature ramps on both sides of the central circular arc.
    const k = 12 / 90;
    const f = u < k ? u*u/(2*k) : u > 1-k ? 1-k-(1-u)**2/(2*k) : u-k/2;
    return (-5 - 60*f/(1-k)) * toRad;
  };
  for (let i = 0; i < length*density; i++) {
    const angle = heading((i+.5)/density), [x,z] = points[i];
    points.push([x+Math.sin(angle)/density,z+Math.cos(angle)/density]);
  }
  function hermite(t,a,b,v0,v1) {
    return a+(b-a)*t*t*(3-2*t)+t*(1-t)*(v0*(1-t)-v1*t);
  }
  return t => {
    const d = length*t, n = d*density, i = Math.min(points.length-2,Math.floor(n));
    const [x,z] = points[i].map((v,j)=>v+(points[i+1][j]-v)*(n-i));
    // Match the optical flow either side of the flight. Keep the middle
    // of the pan on its original curve and taper the corrections to zero.
    const u=t/.46, v=(1-t)/.54;
    const taper=x=>x*Math.max(0,1-x/.42)**3;
    const yaw = t < .46 ? hermite(u,0,-74,-36,0)+22.5*taper(u) :
      hermite(1-v,-74,coastAngle,0,13)-2.8*taper(v);
    return {d,x,z,y:18+4*Math.sin(Math.PI*t)**2,yaw:yaw*toRad,heading:heading(d)};
  };
})();

function createFlight(base, invalidate) {
  // For local file URLs Chrome blocks WebGL photo textures. Keep the gallery.
  if (location.protocol === 'file:') return null;
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden','true');
  canvas.style.visibility = 'hidden';
  const gl = canvas.getContext('webgl2', {alpha:false, depth:false, stencil:false,
    antialias:false, powerPreference:'low-power'});
  if (!gl) return null;
  const vertex = `#version 300 es
  out vec2 screen;
  void main(){
    vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
    screen=vec2(p.x,1.-p.y);
    gl_Position=vec4(2.*p-1.,0.,1.);
  }`;
  const fragment = `#version 300 es
  precision highp float;
  in vec2 screen;
  out vec4 color;
  uniform sampler2D first, second, vectors, lagoon;
  uniform vec4 crop, pose;
  uniform vec2 offset;
  uniform float phase, tile, rows, sea, clock;
  const float bearing=radians(${coastAngle.toFixed(1)});
  const bool late=${oceanEntry===36};
  const vec2 size=vec2(1280.,720.);
  const vec2 centre=vec2(640.,300.);
  const float lens=1000.;

  // Forward flow is stored at quarter-pixel precision, one tile per pair.
  vec2 flow(vec2 uv) {
    vec2 cell=vec2(mod(tile,12.),floor(tile/12.));
    return (texture(vectors,(cell+clamp(uv,vec2(.004,.007),vec2(.996,.993)))/
      vec2(12.,rows)).rg*255.-128.)/(4.*size);
  }
  // Match two unobstructed exposures across the baked-in terrace dissolve.
  // Anchors are pixel coordinates in frames 69 and 78 respectively.
  float between(float v,float a,float b){return clamp((v-a)/(b-a),0.,1.);}
  vec3 terrace(vec2 uv,float t) {
    vec2 pos=uv*size;
    float x=pos.x,y=pos.y;
    float table=690.+167.*t, tree=988.+62.*t, column=1132.+140.*t;
    float rail=557.+118.*t;
    float roof=111.-32.*t-.228*abs(x-1024.-113.*t);
    float wall=smoothstep(column-72.,column-5.,x);
    vec2 skyD=mix(vec2(15.,-5.),vec2(63.+(x-tree)*.06,-13.),smoothstep(tree-226.,tree-115.,x));
    // Give the skyline a rigid transform right down to the horizon.
    // The top rail lies below the city silhouette, not through it.
    float pane=mix(94.,114.,between(x,88.+94.*t,254.+114.*t));
    pane=mix(pane,119.,between(x,254.+114.*t,410.+119.*t));
    float poolEdge=574.-.116*x+t*29.;
    float slab=mix(-10.,-3.,smoothstep(330.,420.,y));
    slab=mix(slab,43.-.069*x+8.*t,between(y,423.,poolEdge));
    vec2 waterD=vec2(mix(pane,167.,smoothstep(rail,table-28.,x)),slab);
    vec2 away=mix(skyD,waterD,smoothstep(335.-t*10.,340.-t*10.,y));
    // Back of seat and front table are separate depths. Follow the
    // table silhouette instead of pulling the cushion along with it.
    float brass=1.-smoothstep(table+47.,table+124.,x);
    vec2 chair=mix(vec2(141.,-13.),vec2(167.,-13.),brass);
    vec2 d=mix(away,chair,smoothstep(table-68.,table-23.,x));
    d=mix(d,skyD,(1.-smoothstep(328.-9.*t,344.-9.*t,y))*smoothstep(table-74.,table-23.,x));
    // The planter sits behind the chair. Continue its crown and trunk
    // as one layer instead of bending them at the height of the railing.
    // Let the chair occlude the planter, rather than shearing its base.
    float cy=y+13.*t;
    float chairEdge=906.+144.*t-16.*(1.-smoothstep(359.,388.,cy))
      -12.*smoothstep(430.,480.,cy);
    float corner=smoothstep(349.,362.,cy);
    chairEdge-=27.*(1.-corner);
    float rim=smoothstep(298.,338.,y);
    float trunk=smoothstep(min(tree-94.,chairEdge-4.),chairEdge+3.,x);
    trunk=mix(trunk,smoothstep(chairEdge-2.,chairEdge+2.,x),rim);
    trunk*=1.-smoothstep(477.-33.*t,531.-33.*t,y);
    d=mix(d,vec2(62.+.042*(x-tree),-15.-19.*smoothstep(256.,365.,y)),trunk);
    d=mix(d,vec2(97.,-22.),smoothstep(tree+52.,tree+78.,x)*smoothstep(272.,318.,y));
    d=mix(d,vec2(140.,-32.),wall);
    float crown=(1.-smoothstep(274.,324.,y))*smoothstep(tree-176.,tree-124.,x);
    d=mix(d,vec2(62.+.045*(x-tree),-15.),crown*(1.-wall));
    d=mix(d,vec2(155.,48.),smoothstep(max(513.,poolEdge),645.,y));
    d=mix(d,vec2(113.,-32.),(1.-smoothstep(roof+8.,roof+36.,y))*(1.-wall));
    d.y*=smoothstep(0.,80.,y)*(1.-smoothstep(650.,720.,y));
    d.y=mix(d.y,mix(-10.,-3.,smoothstep(330.,420.,y)),(1.-smoothstep(0.,155.,x))*smoothstep(510.,580.,y));
    // Below the two objects the chair no longer occludes the paving.
    float ground=smoothstep(472.-31.*t,484.-29.*t,y);
    d=mix(d,vec2(143.,-13.),ground*smoothstep(chairEdge-3.,chairEdge+5.,x)*(1.-smoothstep(tree,tree+60.,x)));
    vec2 qa=uv-d*t/size,qb=uv+d*(1.-t)/size;
    vec3 a=texture(first,qa).rgb,b=texture(second,qb).rgb;
    // Keep each moving object in a single exposure. Only low-contrast
    // registered areas share samples. The edge source owns disocclusions.
    float residual=length(a-b);
    float floorShadow=smoothstep(506.,559.,y)*smoothstep(716.,848.,x);
    float band=mix(.39,.012,smoothstep(.045,.16,residual));
    // Shadows differ in both exposures. Vary only the low frequency
    // floor light, and keep changes away from the window sill.
    band=max(band,.43*floorShadow*(1.-smoothstep(.22,.46,residual)));
    float foreground=smoothstep(615.,650.,x)*(1.-smoothstep(478.,508.,y));
    float weight=smoothstep(.5-band,.5+band,t);
    // A feature should change owner as it is uncovered, not in a
    // frame-wide cut halfway across the nine-frame gap.
    float handoff=.46+.17*smoothstep(670.,1080.,x-110.*t);
    weight=mix(weight,smoothstep(handoff-band,handoff+band,t),foreground);
    // In the planter plane the later shot contains the foreground seat.
    // Never sample its edge twice. Use the unobstructed shot up to contact.
    float occluded=smoothstep(327.,359.,cy)*(1.-smoothstep(439.,481.,cy));
    occluded*=smoothstep(chairEdge-.4,chairEdge+.6,x)*(1.-smoothstep(1049.,1063.,qb.x*1280.));
    weight=mix(weight,smoothstep(.96,1.,t),occluded);
    if(qa.x<.02)weight=max(weight,1.-smoothstep(0.,.02,qa.x));
    if((x>column-5. && y<565.) || qb.x>=1. || t<=0.)weight=0.;
    if(t>=1.)weight=1.;
    return mix(a,b,weight);
  }
  vec3 exposure(vec2 uv) {
    if(tile< -1.5)return terrace(uv,phase);
    if(tile<0. || phase<=.00001) return texture(first,uv).rgb;
    vec2 v=flow(uv);
    v=flow(uv-phase*v);
    // B047–B058. The thin top rail descends faster than the quarter-
    // pixel flow grid can represent. Track the measured line, not the sea.
    if(rows==11. && tile>=47. && tile<58.) {
      const float railY[12]=float[12](416.,428.,443.,459.,479.,502.,529.,562.,559.,556.,553.,550.);
      const float tilt[12]=float[12](11.,12.,13.,14.,16.,20.,21.,24.,23.,23.,23.,23.);
      int k=int(tile)-47;
      float dx=(uv.x*1280.-85.)/340.;
      float y0=railY[k]-tilt[k]*dx, y1=railY[k+1]-tilt[k+1]*dx;
      float mask=1.-smoothstep(11.,42.,abs(uv.y*720.-mix(y0,y1,phase)-7.));
      v.y=mix(v.y,(y1-y0)/720.,mask);
    }
    vec3 a=texture(first,uv-v*phase).rgb;
    vec3 b=texture(second,uv+v*(1.-phase)).rgb;
    // Occlusion and bad correspondence: use one exposure only.
    float w=mix(phase,step(.5,phase),smoothstep(.065,.18,length(a-b)));
    return mix(a,b,w);
  }

  // The two time domains meet only at shading. 'sampleId' follows the
  // resolved photograph (including substitutes), never the scroll target.
  uniform float sampleId, still, detail;
  uniform vec4 nextCrop;
  float band(float p,float lo,float hi,float feather) {
    return smoothstep(lo,lo+feather,p)*(1.-smoothstep(hi-feather,hi,p));
  }
  // Adapted from the 3D study's lagoon.js. The reference advances its
  // camera along -Z, our offshore trajectory uses +Z.
  uniform sampler2D field;
  float noiseAt(vec2 p){return textureLod(field,(p+.5)/256.,0.).r;}
  float fbm(vec2 p){
    mat2 r=mat2(1.72,1.13,-1.13,1.72);
    float f=.53*noiseAt(p); p=r*p;
    f+=.265*noiseAt(p);p=r*p;f+=.133*noiseAt(p);p=r*p;
    return f+.072*noiseAt(p);
  }
  // Move two decks of density through the photographed sky. Only local
  // cloud contrast is displaced, with zero displacement at the mask edge.
  vec3 cloud(sampler2D tex,vec2 uv,vec3 src,float region,float flip,float id){
    if(region<=0. || clock<=0.)return src;
    vec3 c=textureLod(tex,uv,0.).rgb;
    float dusk=smoothstep(283.,284.,id),night=smoothstep(284.,285.,id);
    float reach=max(step(flip,0.),smoothstep(272.,282.,id));
    float safe=region*mix(smoothstep(.54,.89,c.b),1.,reach)*(1.-smoothstep(.075,.245,length(c-src)));
    if(safe<.002)return src;
    float height=max(.03,(.408-uv.y)*.88);
    vec2 baseUv=vec2((uv.x-.5)*1.54*flip,-1.)*vec2(1.33,1.72)/(height+.057);
    float windTime=clock*(1.+.43*reach);
    vec2 wind=baseUv+windTime*vec2(.052,.006);
    float soft=fbm(wind+fbm(wind*.65)*2.);
    float density=soft*.78+.22*fbm(wind*8.);
    float wisps=fbm(baseUv*vec2(.87,1.94)+vec2(8.21,2.7)+windTime*vec2(.023,.004));
    float light=clamp(.65+2.2*(density-fbm(wind+vec2(.12,.07))),0.,1.);
    float cloudy=smoothstep(.515,.726,density);
    float veil=smoothstep(.52,.74,wisps);
    // Gentle local wind shear. The image supplies all fine edge detail.
    vec2 shift=vec2(-flip*(.012*sin(.173*clock)+.014*(soft-.5)),
                     .0026*sin(.21*clock+6.*uv.x)+.003*(wisps-.5));
    // Wind shear follows the height of each cloud deck. A static blue
    // backdrop remains visible as the denser parts drift past it.
    vec2 drift=vec2(-flip*(.036*sin(.155*clock+uv.y*1.4)+.024*(soft-.5)),
                    .004*sin(.19*clock+uv.x*4.)+.004*(wisps-.5));
    shift=mix(shift,drift,reach);
    vec3 d=textureLod(tex,uv+shift*safe,0.).rgb;
    float white=smoothstep(.26,.69,max(d.r,c.r))*smoothstep(.62,.93,min(c.b,d.b));
    white=mix(white,1.,dusk);
    float start=smoothstep(0.,1.2,clock);
    vec3 moved=src+mix(clamp(d-c,vec3(-.32),vec3(.32)),d-c,reach)*white*.97;
    float air=smoothstep(.06,.22,height);
    vec3 tint=mix(vec3(.71,.81,.91),vec3(1.,.997,.98),light);
    float opacity=(.26*cloudy+.115*veil)*air;
    tint=mix(tint,mix(vec3(.68,.42,.72),vec3(1.,.64,.58),light),dusk);
    tint=mix(tint,mix(vec3(.12,.16,.34),vec3(.36,.38,.57),light),night);
    opacity*=mix(1.,1.36,reach)*(1.-.32*night);
    moved=mix(moved,tint,opacity);
    return mix(src,moved,safe*start);
  }

  vec2 ripple(vec2 p,float t,float lod){
    vec2 a=textureLod(field,(p*vec2(1.4,3.1)+vec2(t,.7*t))/256.,lod).rg;
    vec2 b=textureLod(field,(p.yx*vec2(7.3,3.7)-vec2(t,.8*t)+a)/256.,lod+.3).rg;
    vec2 c=textureLod(field,(p*vec2(9.,17.)+vec2(t,-t)+b)/256.,lod+.65).rg;
    return (a-.5)*.62+(b-.5)*.48+(c-.5)*.26;
  }
  // Return height (metres) and its analytical X/Z slope. The distance
  // envelope suppresses high-frequency displacement near the horizon.
  vec3 swell(vec2 p,float distanceToEye){
    const vec2 k0=vec2(.53,.82),k1=vec2(1.32,-.61),k2=vec2(1.91,.98);
    vec3 angle=vec3(dot(p,k0),dot(p,k1),dot(p,k2))+clock*vec3(1.18,1.52,-1.8);
    vec3 amp=vec3(.118,.055,.051)*(1.-smoothstep(75.,135.,distanceToEye));
    vec3 grad=amp*cos(angle);
    return vec3(dot(amp,sin(angle)),grad.x*k0+grad.y*k1+grad.z*k2);
  }
  // Two distorted cellular samples approximate changing pool caustics.
  float caustics(vec2 p,vec2 r,float t){
    vec2 q=(p+r*.085)*.24+vec2(t*.013,t*.006)+r*.032;
    return textureLod(field,q,.45).b+.68*textureLod(field,q.yx*.78-t*.009,.45).b;
  }
  float cyan(vec3 c){return smoothstep(.085,.26,min(c.g,c.b)-c.r);}
  // Coordinates measured on the three 750-wide architecture plates.
  // Along-shore distance varies with depth. Each knot is day/dusk/night.
  float shoreline(float y,float dusk,float night){
    const vec3 knots[12]=vec3[12](
      vec3(284,287,284),vec3(295,295,291),vec3(288,288,283),
      vec3(274,276,273),vec3(271,271,267),vec3(264,263,257),
      vec3(252,250,245),vec3(239,239,233),vec3(231,227,222),
      vec3(221,216,210),vec3(207,199,193),vec3(185,180,177));
    float q=clamp((y-218.)/18.,0.,10.999);
    int i=int(q);
    vec3 a=knots[i],b=knots[i+1];
    vec3 m=.5*(b-knots[max(i-1,0)]),n=.5*(knots[min(i+2,11)]-a);
    float u=fract(q);
    vec3 p=mix(a,b,u*u*(3.-2.*u))+u*(1.-u)*((1.-u)*m-u*n);
    return mix(mix(p.x,p.y,dusk),p.z,night);
  }

  vec3 waterfront(sampler2D tex,vec2 uv,vec3 src,float id){
    vec2 sz=vec2(750.,421.875), p=uv*sz;
    float x=p.x,y=p.y,t=clock;
    float dusk=smoothstep(283.,284.,id),night=smoothstep(284.,285.,id);
    float mask=0.,pool=0.,runup=0.,foam=0.,wet=0.;
    vec2 offsetPx=vec2(0.);
    if(x<320.){
      // Keep the breakwaters and the sand behind the wash out of the water.
      float scale=clamp(.38+(y-219.)*.0031,.38,1.);
      float distancePx=shoreline(y,dusk,night)-x;
      float shore=smoothstep(218.,241.,y);
      float offshore=(1.-smoothstep(139.,148.,x))+
        band(y,201.,221.,4.)*band(x,148.,195.,6.);
      mask=max(offshore*smoothstep(171.,184.,y),shore*smoothstep(-19.,-13.,distancePx/scale));
      if(mask<.001)return src;
      if(shore>0. && abs(distancePx)<54.*scale){
        // A crest advances quickly, drains slowly and trails broken foam.
        float along=log(max(.3,(y-100.)/170.))*23.;
        float a=1.08*t+.31*along+.65*sin(.63*along)+.38*sin(.47*t+.7*along);
        float tide=sin(a)+.19*sin(2.*a+.6);
        vec2 q=vec2(distancePx/scale,along);
        float noise=fbm(q*vec2(.12,.68)+vec2(.64*t,.12*t))-.5;
        float edge=distancePx/scale+9.*tide+5.*noise;
        float fade=1.-smoothstep(12.,54.,abs(distancePx)/scale);
        runup=scale*(9.*tide+4.*noise)*fade;
        float crest=14.+7.*sin(1.23*t+.38*along)+7.*noise;
        float lace=textureLod(field,(q*vec2(4.,16.)+vec2(15.*t,2.*t))/256.,.45).b;
        float lip=1.-smoothstep(.4,3.8,abs(edge));
        float residue=band(edge,-1.,16.,3.);
        float breaking=1.-smoothstep(.3,2.7,abs(edge-crest));
        foam=(lip*(.45+.33*noise)+residue*(.27*lace+.09)+breaking*(.13+.48*lace))*
          smoothstep(-.8,.5,tide+.53+noise)*fade;
        wet=band(edge,-12.,1.,5.)*(1.-smoothstep(8.,17.,-distancePx/scale));
      }
    }else{
      // Interior of the winding pool. Exclude islands, loungers and coping.
      pool=1.;
      float left=377.+47.*pow(max(0.,(306.-y)/61.),1.6)+max(y-364.,0.)*.39;
      float right=467.+28.*smoothstep(243.,267.,y)-23.*band(y,271.,290.,4.)
        +49.*smoothstep(281.,294.,y)-56.*band(y,302.,332.,5.)-24.*smoothstep(323.,332.,y)+max(0.,y-334.)*1.19;
      mask=band(x,left,right,6.)*smoothstep(242.,260.,y);
      mask*=1.-band(x,503.,520.,4.)*band(y,264.,315.,4.);
      if(mask<.001)return src;
    }
    float depth=clamp((y-166.)/250.,.05,1.);
    vec2 uvWater=vec2((x-330.)/(.75+depth),log(depth+.14)*105.);
    vec2 r=ripple(uvWater*.17,t*.76,.55)+ripple(uvWater*.039,-t*.47,.8)*.74;
    offsetPx=r*vec2(3.5,6.2)*(.51+depth)+vec2(runup,0.);
    vec3 tap=textureLod(tex,uv+offsetPx*mask/sz,0.).rgb;
    float beam=smoothstep(.14,.83,max(tap.r,tap.g));
    float sparkle=smoothstep(.21,.54,r.x+.53*r.y);
    vec3 water=tap*(1.+(.12+.24*dusk)*r.y)+
      vec3(.32,.77,.94)*(.071*r.x+.11*sparkle)*(1.-.63*night);
    water+=dusk*beam*vec3(1.,.71,.38)*(.37*sparkle+.12*r.x);
    if(pool>0.)water+=vec3(.21,.82,1.)*(caustics(uvWater*.24,r,t)-.23)*.089;
    water*=1.-.085*wet;
    water+=wet*vec3(.94,.78,.65)*(.05+.07*dusk)*(.7+r.y);
    vec3 white=mix(vec3(.96,1.,1.),vec3(.85,.81,.94),dusk)*(1.-.27*night);
    water=mix(water,white,clamp(foam*(1.+.33*dusk+.28*night),0.,.86));
    return mix(src,water,mask);
  }

  vec3 shadePlate(sampler2D tex,vec2 uv,vec3 c,float id){
    if(clock<=0.)return c;
    bool hotel=id>=246.;
    float openWindow=smoothstep(1.,38.,id);
    float deck=smoothstep(56.,108.,id);
    float clear=smoothstep(120.,160.,id);
    float offshoreView=smoothstep(207.,242.,id);
    float left=mix(.172,-.04,openWindow);
    float right=hotel?mix(.57,.43,smoothstep(246.,282.,id)):.558+.14*deck+.27*clear;
    if(uv.y<.325) {
      // Stay inside the sky and leave the skyline and roof silhouette fixed.
      if(id>=282.){
        vec2 p=uv*vec2(750.,421.875);
        float top=119.-17.*smoothstep(350.,414.,p.x)-20.*smoothstep(432.,560.,p.x)
          -14.*smoothstep(561.,606.,p.x)-43.*smoothstep(606.,661.,p.x);
        float sky=band(p.y,-10.,top,13.)*band(p.x,0.,750.,30.);
        return cloud(tex,uv,c,sky,1.,id);
      }
      float roof=mix(.214+.12*(uv.x-.18),-.025,smoothstep(2.,95.,id));
      float region=band(uv.x,left,right,.036)*band(uv.y,roof,.322,.032);
      return cloud(tex,uv,c,region,1.,id);
    }
    if(id>=282.)return mix(c,waterfront(tex,uv,c,id),smoothstep(0.,.85,clock));
    if(uv.y<.453)return c;
    float shore=hotel?mix(.306,.177,smoothstep(246.,282.,id)):
      .343+.011*deck+.012*clear+.297*offshoreView;
    float seaMask=band(uv.x,left,shore,.028)*band(uv.y,.453,.61+.42*clear,.031);
    // Below the glass, the pool lip moves down as the camera rises.
    float lip=.59+.013*openWindow+.064*deck+.46*smoothstep(132.,172.,id);
    float poolMask=band(uv.y,lip,lip+.21+.18*deck,.026)*
      band(uv.x,left,.36+.164*deck,.037)*(1.-smoothstep(141.,167.,id));
    if(hotel)poolMask=band(uv.x,.548,.667,.02)*band(uv.y,.662,1.03,.045);
    float mask=max(seaMask,poolMask);
    if(mask<.001)return c;
    vec3 source=textureLod(tex,uv,0.).rgb;
    mask*=cyan(c)*cyan(source)*(1.-smoothstep(.052,.165,length(source-c)));
    if(mask<.002)return c;
    float deep=clamp((uv.y-.45)*1.9,0.,1.);
    float pool=poolMask;
    float t=clock*.76;
    // Anchors are evaluated in the actual displayed image, not the
    // next requested frame. Match phase at the two projected coasts.
    vec2 q=(uv*size-centre)/lens;
    float range=mix(18.,2.3,pool)/max(q.y,.042);
    vec2 p=vec2(q.x,-1.)*range;
    float lod=clamp(-log2(max(.12,deep)*3.4),0.,.85);
    vec2 r=ripple(p*mix(.52,1.65,pool),t*mix(1.,.82,pool),lod);
    if(pool<1.)r+=ripple(p*.098,-t*.62,lod)*.73*(1.-pool);
    // No refractive warp through the glass. On open water both the
    // source and the offset tap must pass the photo and edge masks.
    float refractMask=max(poolMask,smoothstep(213.,230.,id))*mask;
    vec2 displaced=uv+vec2(3.,5.)*r*refractMask/size;
    vec3 other=textureLod(tex,displaced,0.).rgb;
    float stable=cyan(other)*(1.-smoothstep(.10,.29,length(other-source)));
    float light=r.y*.081+r.x*.035;
    // Broad slopes survive through glass even when the distant normal
    // field is filtered. Leave the window and skyline coordinates fixed.
    float farSea=(1.-smoothstep(.16,.54,deep))*(1.-pool);
    if(farSea>.001){
      vec3 roll=swell(p*.42,range*.32);
      light+=farSea*(roll.x*.23+roll.z*.17+.095*r.y);
    }
    if(pool>.001)light+=pool*(caustics(p,r,t)-.23)*.128;
    float glint=smoothstep(.32,.54,r.x+r.y*.5);
    float incidence=.42+.58*smoothstep(.06,.58,deep);
    vec3 radiance=vec3(.71,.96,1.)*light+vec3(1.,.97,.86)*glint*.26*detail;
    vec3 bend=(other-source)*stable*refractMask*.82;
    return c+mask*smoothstep(0.,.85,clock)*(bend+radiance*incidence);
  }

  vec3 atmosphere(sampler2D tex,vec2 uv,vec3 c,float id){
    vec3 base=shadePlate(tex,uv,c,id);
    if(clock<=0. || id<=278. || id>=282.)return base;
    return mix(base,shadePlate(tex,uv,c,282.),smoothstep(278.,282.,id));
  }

  // Real water samples from ocean-flight-master-v2. Sample world position on
  // the y=0 plane. Separate scales prevent the reef from tracking the camera.
  vec2 mirrorUV(vec2 p){return 1.-abs(mod(p,2.)-1.);}
  vec3 water(vec2 world,float down,float az) {
    float distanceFade=smoothstep(.018,.155,down);
    float enabled=smoothstep(0.,.85,clock)*distanceFade;
    vec2 axis=vec2(1.,-1.);
    vec2 plane=world*axis;
    float dist=pose.y/max(.004,down);
    vec3 wave=swell(plane,dist);
    // Move the ray/plane intersection to the wave height, keeping
    // the reef on the undisturbed ground plane.
    vec2 rayXZ=vec2(sin(az),-cos(az));
    vec2 surface=plane-rayXZ*wave.x*enabled/max(.06,down);
    float roughLod=clamp(-log2(max(.015,down)*5.),0.,3.);
    vec2 rip=ripple(surface*.52,clock*.76,roughLod);
    rip+=ripple(surface*.098,-clock*.76*.62,roughLod)*.73;
    vec2 slope=wave.yz*.55+rip*vec2(.36,.49);
    vec2 p=surface*axis+slope*.62*enabled;
    vec2 r=mat2(.96,.28,-.28,.96)*p;
    vec2 a=mirrorUV(r/vec2(37.,36.)+.04*sin(r.yx*.23));
    vec2 b=mirrorUV((p+vec2(9.,7.))/vec2(21.,20.));
    // The seabed is stationary. Broader patches below the finer ripples
    // prevent the repeated reflections from reading as moving reef.
    vec2 c=mirrorUV(mat2(.82,-.572,.572,.82)*world/vec2(166.,129.)+.04*cos(world.yx*.064));
    float lod=clamp(-log2(max(.004,down)*2.6),.36,5.);
    vec3 fine=textureLod(lagoon,vec2(.135,.54)+a*vec2(.39,.25),lod).rgb;
    vec3 chop=textureLod(lagoon,vec2(.061,.57)+b*vec2(.45,.23),lod).rgb;
    vec3 reef=textureLod(lagoon,vec2(.32,.699)+c*vec2(.47,.286),max(2.6,lod)).rgb;
    float shallows=smoothstep(.04,.42,down);
    float sun=exp(-pow(abs(az+.56)*1.58,2.));
    vec3 blue=mix(vec3(.055,.477,.692),vec3(.025,.586,.654),shallows);
    blue+=vec3(.16,.11,.08)*sun*(1.-.42*shallows);
    vec3 waterDetail=(fine-vec3(.025,.51,.69))*.56+(chop-vec3(.02,.50,.69))*.31;
    vec3 result=blue+waterDetail*mix(.21,1.,distanceFade)+
      (reef-vec3(.02,.57,.63))*.34*shallows;
    if(enabled>0.){
      vec3 normal=normalize(vec3(slope.x,1.,slope.y));
      vec3 eye=normalize(vec3(-rayXZ.x,down,-rayXZ.y));
      vec3 ray=reflect(-eye,normal);
      float fresnel=pow(1.-clamp(dot(eye,normal),0.,1.),4.);
      float shine=max(0.,dot(ray,normalize(vec3(-.57,.41,-.71))));
      // Only sample sky above the skyline, never a second projected hotel.
      vec2 skyUV=vec2(clamp(.5-.46*ray.x,.015,.98),clamp(.268-ray.y*.46,.018,.257));
      vec3 sky=textureLod(lagoon,skyUV,2.).rgb;
      vec3 reflection=mix(vec3(.43,.76,.92),sky,.78);
      float broken=fbm(ray.xz*vec2(2.,3.)/(.1+abs(ray.y))+clock*vec2(.052,.006));
      reflection+=.081*smoothstep(.54,.71,broken);
      result=mix(result,reflection,enabled*(.07+.34*fresnel));
      result+=enabled*(vec3(.105,.24,.22)*rip.y+
        vec3(1.,.97,.84)*(.15*pow(shine,35.)+1.36*detail*pow(shine,450.)));
    }
    return mix(vec3(.45,.713,.827),result,smoothstep(0.,.063,down));
  }

  vec3 openWater(vec2 q,float elevation,vec2 hit,float az){
    vec3 openSea;
    if(q.y>0.) openSea=water(hit,q.y,az);
    else {
      float u=clamp((-.043-az)/1.89,0.,1.);
      float v=clamp(.316+elevation*.98,.002,.316);
      vec3 sky=textureLod(lagoon,vec2(.016+.94*u,v),0.).rgb;
      if(clock>0.)sky=cloud(lagoon,vec2(.016+.94*u,v),sky,band(v,.01,.271,.04),-1.,0.);
      openSea=mix(sky,vec3(.85,.926,.979),smoothstep(-.073,0.,elevation));
      openSea=mix(openSea,vec3(.96,.978,1.),.13*smoothstep(-1.,-.38,az));
    }
    return openSea;
  }
  // A single coastal projection is in view at any time. The common sky and
  // sea continue through the whole turn, including the unseen backs of both plates.
  vec3 offshore(vec2 uv) {
    vec2 q=(uv*size-centre)/lens;
    float theta=atan(q.x), az=pose.w+theta;
    vec2 ray=vec2(sin(az),cos(az))/cos(theta);
    float elevation=q.y*cos(theta);
    vec2 hit=pose.xz+ray*(pose.y/max(.004,q.y));
    bool arriving=phase>.46;
    float rel=az-(arriving ? bearing : 0.);
    // Opaque coastal areas never need a second water/sky evaluation.
    if(rel<-.57)return openWater(q,elevation,hit,az);
    // Project onto the calibrated end planes. The far skyline is effectively
    // at infinity. Near the right shore use a finite depth for parallax.
    float ref=arriving?bearing:0.;
    vec2 right=vec2(cos(ref),-sin(ref)), ahead=vec2(sin(ref),cos(ref));
    float px=tan(rel)*lens+centre.x;
    float py=elevation*lens/cos(rel)+centre.y;
    float shore=smoothstep(arriving?(late?365.:610.):845.,arriving?(late?755.:965.):1140.,px)
      *smoothstep(302.,337.,py);
    float building=arriving?smoothstep(late?654.:925.,late?758.:1000.,px)*smoothstep(80.,140.,py):0.;
    // Keep the entire hotel facade on one plane. The closing tangent
    // accounts for the sideways travel measured in O036 and O037.
    float hotel=arriving && late?smoothstep(624.,770.,px):building;
    float invDepth=mix(1./4200.,1./440.,shore);
    invDepth=mix(invDepth,1./1420.,hotel);
    vec2 delta=offset*invDepth;
    float distanceScale=1.-dot(delta,ahead);
    px=centre.x+lens*(dot(delta,right)+tan(rel)*distanceScale);
    py=centre.y+((pose.y-18.)*invDepth+elevation*distanceScale/cos(rel))*lens;
    // Extrapolate the top and bottom of the image only in texture-only regions.
    vec2 coord=vec2(px,max(py,-py*.25))/size;
    vec3 coast=arriving?textureLod(second,coord,0.).rgb:textureLod(first,coord,0.).rgb;
    float edgeDist=arriving?1.-phase:phase;
    float seam=clamp((px+1.)/max(1.,min(218.,edgeDist*2400.)),0.,1.);
    float edge=smoothstep(.0,1.,seam);

    float beach=arriving ? 665.+min(186.,max(0.,py-343.)*2.92)+max(py-402.,0.)*.25 :
      880.+min(430.,max(0.,py-344.)*3.75);
    if(arriving && late)beach=417.+min(185.,max(0.,py-336.)*3.2)+max(0.,py-400.)*.09;
    float wet=smoothstep(303.,353.,py)*(1.-smoothstep(beach-120.,beach,px));
    // Only water changes material. No blending of two shorelines or buildings.
    float matte=edge*(1.-wet*smoothstep(0.,.136,edgeDist));
    if(matte>.001){
      if(arriving)coast=atmosphere(second,coord,coast,246.);
      else coast=atmosphere(first,coord,coast,245.);
    }
    if(matte>=1.)return coast;
    return mix(openWater(q,elevation,hit,az),coast,matte);
  }
  void main(){
    vec2 uv=crop.xy+screen*crop.zw;
    vec3 pixel;
    if(sea>.5)pixel=offshore(uv);
    else if(still>.5){
      pixel=atmosphere(first,uv,texture(first,uv).rgb,sampleId);
      if(phase>0.){
        vec2 other=nextCrop.xy+screen*nextCrop.zw;
        pixel=mix(pixel,atmosphere(second,other,texture(second,other).rgb,sampleId+1.),phase);
      }
    }else {
      // Shade the one motion-compensated view. Transfer only the lighting
      // residual to the next reference, so integer frames (including F141)
      // never reset cloud contrast or reflected light to a previous plate.
      vec3 base=exposure(uv);
      pixel=atmosphere(first,uv,base,sampleId);
      if(tile!=-1. && phase>0. && clock>0.){
        vec3 nextLight=atmosphere(second,uv,base,sampleId)-base;
        pixel=base+mix(pixel-base,nextLight,phase);
      }
    }
    color=vec4(pixel,1.);
  }`;
  const program=gl.createProgram();
  for(const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]) {
    const s=gl.createShader(type);
    gl.shaderSource(s,source);
    gl.compileShader(s);
    gl.attachShader(program,s);
    gl.deleteShader(s);
  }
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS)){
    console.warn('Flight shader',gl.getProgramInfoLog(program));
    gl.deleteProgram(program);
    return null;
  }
  gl.useProgram(program);
  base.after(canvas);
  const uniform=name=>gl.getUniformLocation(program,name);
  const uniforms=Object.fromEntries(['crop','phase','tile','rows','pose','offset','sea','clock','sampleId','detail','still','nextCrop']
    .map(name=>[name,uniform(name)]));
  const textures = Array.from({length:7},(_,i)=>{
    const tex=gl.createTexture();
    gl.activeTexture(gl.TEXTURE0+i);
    gl.bindTexture(gl.TEXTURE_2D,tex);
    for(const k of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,k,gl.CLAMP_TO_EDGE);
    for(const k of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,k,gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));
    return tex;
  });
  // Same deterministic lookup as studio.js + lagoon.js in the 3D project.
  // Build once per GL context. No external images or frame-by-frame upload.
  let seed=7041;
  function rand(){seed=(1664525*seed+1013904223)>>>0;return seed/4294967296;}
  // Periodic random values and cellular ridges. Only a small lookup table is uploaded.
  const size=256, pixels=new Uint8Array(size*size*4);
  const cells=Array.from({length:256},()=>[rand(),rand()]);
  for(let i=0;i<size*size;i++){
    const x=(i%size)/16,y=Math.floor(i/size)/16;
    let a=5,b=5;
    for(let v=Math.floor(y)-1;v<=Math.floor(y)+1;v++)
      for(let u=Math.floor(x)-1;u<=Math.floor(x)+1;u++){
        const pt=cells[(v&15)*16+(u&15)],d=(u+pt[0]-x)**2+(v+pt[1]-y)**2;
        if(d<a){b=a;a=d}else if(d<b)b=d;
      }
    const j=i*4;
    pixels[j]=rand()*255; pixels[j+1]=rand()*255;
    pixels[j+2]=255*Math.exp(-12*(Math.sqrt(b)-Math.sqrt(a)));
    pixels[j+3]=255;
  }
  gl.activeTexture(gl.TEXTURE6);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,size,size,0,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.REPEAT);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  gl.uniform1i(uniform('field'),6);
  gl.uniform1i(uniform('lagoon'),4);
  const first=uniform('first'), second=uniform('second'), vectors=uniform('vectors');
  const loaded=new Set(), pending=new Map(), slots=[0,0], end=offshorePath(1);
  let active=true;
  function upload(i,img) {
    gl.activeTexture(gl.TEXTURE0+i);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,img);
    if(i===4){
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
    }
  }
  function need(i,attempt=0){
    if(!active || loaded.has(i)||pending.has(i))return;
    const img=new Image();
    pending.set(i,img);
    img.decoding='async';
    img.onload=()=>{
      if(!active)return;
      upload(i,img);
      pending.delete(i);
      loaded.add(i);

      invalidate();
    };
    img.onerror=()=>{
      if(attempt<2)setTimeout(()=>{pending.delete(i);need(i,attempt+1);},350*(attempt+1));
      else if(i===4) base.dispatchEvent(new Event('flightfailure'));
    };
    img.src='./img/'+['flow','departure-flow','lagoon'][i-2]+'.webp';
  }
  // The first 12 pairs are the unchanged R/G bytes of row 0 of flow.webp.
  // Reuse its texture slot. The full atlas always wins a network race.
  let openingReady=false, openingRequest;
  async function needOpening(){
    if(loaded.has(2) || pending.has(2) || openingRequest) return;
    if(!window.DecompressionStream || !window.AbortController) return need(2);
    openingRequest=new AbortController();
    const timeout=setTimeout(()=>openingRequest.abort(),2500);
    try {
      const response=await fetch('./js/opening-vectors.bin',{
        signal:openingRequest.signal,priority:'high'
      });
      if(!response.ok) throw Error('Opening vectors');
      const data=response.body.pipeThrough(new DecompressionStream('gzip'));
      const pairs=new Uint8Array(await new Response(data).arrayBuffer());
      if(pairs.length!==1536*72*2) throw Error('Invalid motion data');
      if(!active || loaded.has(2))return;
      gl.activeTexture(gl.TEXTURE2);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RG8,1536,72,0,gl.RG,gl.UNSIGNED_BYTE,pairs);
      openingReady=true;
      invalidate();
    } catch {
      if(active) need(2);
    } finally {
      clearTimeout(timeout);
    }
  }
  function canBlend(id){
    if(id===69 || id===245)return true;
    if(id<=12 && openingReady)return true;
    return loaded.has(id>=120 && id<245 ? 3 : 2);
  }
  function prepare(id, sparse=false){
    // During a fast swipe the sparse anchors have no consecutive pairs.
    if(sparse){
      if(id>=200)need(4);
      return;
    }
    if(id<=12)needOpening();
    if((id>=10 && id<120) || id>=245)need(2);
    if(id>=96 && id<=248)need(3);
    if(id>=200 && id<=262)need(4);
  }
  let posterLoaded=false;
  let sky, dayPosition=null;
  function setDay(value){
    dayPosition=value;
    if(value!==null && sky===undefined)sky=createSky(gl,vertex);
  }
  function present(seconds,quality=1) {
    gl.uniform1f(uniforms.clock,seconds);
    gl.uniform1f(uniforms.detail,quality);
    if(!sky || dayPosition===null || dayPosition<-.105){
      gl.drawArrays(gl.TRIANGLES,0,3);
    }
    if(sky && dayPosition!==null){
      sky.draw(dayPosition,seconds);
      gl.useProgram(program);
    }
  }
  function draw(a,b,id,fraction,anchor,environmentTime,quality=1,stillFrame=false,nextAnchor=anchor){
    const air=id===245, bridge=id>=120 && id<245;
    const next=id===69 ? 78 : id+1;
    if(air && (!b||!loaded.has(4)))return false;
    const size=canvas.width/canvas.height/(stillFrame?a.naturalWidth/a.naturalHeight:16/9), w=Math.min(1,size), h=Math.min(1,1/size);
    gl.uniform4f(uniforms.crop,(1-w)*anchor,(1-h)*.5,w,h);
    gl.uniform1f(uniforms.still,stillFrame?1:0);
    gl.uniform1f(uniforms.sampleId,stillFrame?id:id+(id===69?9:1)*fraction);
    if(stillFrame && b){
      const k=canvas.width/canvas.height/(b.naturalWidth/b.naturalHeight);
      const nw=Math.min(1,k), nh=Math.min(1,1/k);
      gl.uniform4f(uniforms.nextCrop,(1-nw)*nextAnchor,(1-nh)*.5,nw,nh);
    }
    // Keep the native poster outside the opening pair. Release it after
    // the intro so the flight uses the same surfaces as 05C-2.
    let slot=id===0?5:slots.indexOf(id);
    if(id===0 && !posterLoaded){upload(5,a);posterLoaded=true;}
    if(id>12 && posterLoaded){
      gl.activeTexture(gl.TEXTURE5);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
      posterLoaded=false;
    }
    if(slot<0){
      slot=slots[0]===next ? 1 : 0;
      upload(slot,a);
      slots[slot]=id;
    }
    const vector=bridge?3:2;
    const other=id===0 ? (slots[1]===1?1:0) : 1-slot;
    const interpolate=b && (stillFrame || canBlend(id));
    if(interpolate && slots[other]!==next){
      upload(other,b);
      slots[other]=next;
    }
    gl.uniform1i(first,slot);
    gl.uniform1i(second,other);
    gl.uniform1i(vectors,vector);
    gl.uniform1f(uniforms.phase,fraction);
    gl.uniform1f(uniforms.rows,bridge?11:loaded.has(2)?16:1);
    gl.uniform1f(uniforms.tile,id===69 && b ? -2 : interpolate&&!air ? (bridge?id-120:id>=246?id-126+oceanEntry-1:id-1) : -1);
    gl.uniform1f(uniforms.sea,air?1:0);
    if(air){
      const p=offshorePath(fraction);
      gl.uniform4f(uniforms.pose,p.x,p.y,p.z,p.yaw);
      gl.uniform2f(uniforms.offset,p.x-(fraction>.46?end.x:0),p.z-(fraction>.46?end.z:0));
    }
    present(environmentTime,quality);
    canvas.style.visibility='visible';
    base.style.visibility='hidden';
    return true;
  }
  canvas.addEventListener('webglcontextlost',()=>base.dispatchEvent(new Event('flightfailure')));
  return {
    prepare, canBlend, draw, present, setDay,
    // Fill the same two GPU slots behind the poster. No extra surfaces.
    stageFirst(id,image){
      if(slots[id-1]===0){
        upload(id-1,image);
        slots[id-1]=id;
      }
    },
    hide(){canvas.style.visibility='hidden';},
    resize(w,h){
      const scale=Math.min(1,Math.sqrt((matchMedia('(max-width:930px)').matches?900000:1800000)/(w*h)));
      canvas.width=Math.round(w*scale);
      canvas.height=Math.round(h*scale);
      gl.viewport(0,0,canvas.width,canvas.height);
    },
    destroy(){
      sky?.destroy();
      active=false;
      openingRequest?.abort();
      for(const tex of textures)gl.deleteTexture(tex);
      gl.deleteProgram(program);
      canvas.remove();
    }
  };
}
