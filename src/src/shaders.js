// One small lighting library shared by every material. There is no post chain: fog, tone mapping,
// grade and dither happen in the material, so the frame costs one pass at the scene's resolution.
import * as THREE from 'three';
import { GLOVES } from './kit.js';
import { TILE_K } from './core.js';

export const U = {
  uTime: { value: 0 }, uWind: { value: 1 }, uWindV: { value: new THREE.Vector2(3, 1.6) },
  uSunDir: { value: new THREE.Vector3(0.55, 0.62, 0.35).normalize() },
  uSunCol: { value: new THREE.Color(1, 1, 1) }, uSkyCol: { value: new THREE.Color() }, uGndCol: { value: new THREE.Color() },
  uFogCol: { value: new THREE.Color() }, uFogDen: { value: 0.003 }, uExposure: { value: 1 },
  uShadowMap: { value: null }, uShadowMat: { value: new THREE.Matrix4() }, uShadowOn: { value: 1 },
  uPL: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] },
  uPC: { value: [new THREE.Color(0, 0, 0), new THREE.Color(0, 0, 0), new THREE.Color(0, 0, 0), new THREE.Color(0, 0, 0)] },
  uSurf: { value: null }, uFol: { value: null }, uHeight: { value: null }, uCtrl: { value: null },
  uEye: { value: new THREE.Vector3() }, uDamage: { value: 0 },
  // Weather. uCover: underside of the lowest roof over each square metre. uFlk: colour and amount of flakes, snow or dust; uMix: share of drops that are flakes here.
  uSnowL: { value: new THREE.Vector2(-150, -215) }, uWet: { value: 0 }, uRain: { value: 0 }, uCloud: { value: 0 }, uCover: { value: null }, uBolt: { value: new THREE.Vector4() },
  uFlk: { value: new THREE.Vector4() }, uSel: { value: new THREE.Vector2() }, uMix: { value: 0 }, uFallR: { value: new THREE.Vector3() }, uFallS: { value: new THREE.Vector3() }, uVelR: { value: new THREE.Vector3(1, -10, 0) },
  // uAir: how dry and how snowy it is here, how clear the air is, exposure for this place. uLook: tier 0 to 2, 1 in the world (0 on the title and the bench).
  uAir: { value: new THREE.Vector4(0, 0, 0, 1) }, uLook: { value: new THREE.Vector2(2, 0) },
};

const COMMON = /* glsl */`
precision highp float; precision highp sampler2DArray; precision highp sampler2DShadow;
uniform vec2 uWindV; uniform float uTime,uWind,uFogDen,uExposure,uShadowOn,uDamage,uCloud;
uniform vec3 uSunDir,uSunCol,uSkyCol,uGndCol,uFogCol,uEye;
uniform mat4 uShadowMat; uniform vec4 uAir; uniform vec2 uLook;
float hash21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x),mix(hash21(i+vec2(0,1)),hash21(i+vec2(1,1)),f.x),f.y); }
float cloudField(vec2 p){ return vnoise(p)*.67+vnoise(p*1.72+vec2(7.1,3.7))*.24+vnoise(p*3.15+vec2(13.2,8.4))*.09; }
float cloudShade(vec3 wp){ if(uCloud<.12) return 1.; vec2 p=wp.xz*.00235+uWindV*uTime*.00042; float n=cloudField(p); float cover=smoothstep(.46-uCloud*.24,.70-uCloud*.18,n); float strength=mix(.12,.56,clamp((uCloud-.12)/.88,0.,1.)); return 1.-cover*strength; }
`;
export const FRAG = COMMON + /* glsl */`
uniform sampler2DShadow uShadowMap;
uniform vec4 uPL[4]; uniform vec3 uPC[4]; uniform highp sampler2D uCover; uniform float uWet,uRain; uniform vec2 uSnowL;
// How wet a point is: nothing under a roof. Walls look half a metre outwards, so only their outside gets wet.
float wetAt(vec3 wp, vec3 n){ if(uWet<.01) return 0.; vec2 q=wp.xz+n.xz*.6+(vnoise(wp.xz*1.7)-.5)*.5; return wp.y<texelFetch(uCover,ivec2(clamp(floor(q+512.),vec2(0.),vec2(1023.))),0).r?0.:uWet; }
// Rings where drops land in standing water.
vec2 ripple(vec2 p){ vec2 o=vec2(0.); for(int i=0;i<2;i++){ vec2 q=p*(2.6+float(i)*1.3)+float(i)*5.3, g=floor(q); float h=hash21(g), t=fract(uTime*1.35+h*7.); vec2 e=fract(q)-.5-(vec2(hash21(g+3.1),hash21(g+7.7))-.5)*.5; float r=length(e), k=r-t*.42; o+=e/max(r,.01)*sin(k*46.)*smoothstep(.09,0.,abs(k))*(1.-t); } return o; }
float sunVis(vec3 wp, vec3 n){
  if(uShadowOn<.5) return 1.;
  float sl=max(dot(n,uSunDir),0.); vec4 s=uShadowMat*vec4(wp+n*(.05+.2*sqrt(1.-sl*sl)),1.); vec3 c=s.xyz*.5+.5;
  vec2 e=abs(c.xy-.5); float edge=smoothstep(.5,.44,max(e.x,e.y)); float v=1.;
  if(edge>0.&&c.z<1.){ c.z-=.0006; float t=1./2048.;
    v=mix(1.,(texture(uShadowMap,c+vec3(-t,-t*.4,0.))+texture(uShadowMap,c+vec3(t*.4,-t,0.))+texture(uShadowMap,c+vec3(t,t*.4,0.))+texture(uShadowMap,c+vec3(-t*.4,t,0.)))*.25,edge); }
  return v*cloudShade(wp);
}
// The sun a little less orange and the sky a little cooler, as the other renderer has them.
vec3 sunC(){ return mix(uSunCol,vec3(dot(uSunCol,vec3(.2126,.7152,.0722))),.25*uLook.y); }
vec3 skyC(){ return uSkyCol*mix(vec3(1.),vec3(.9,.97,1.1),uLook.y); }
float gSv=1.;
vec3 light(vec3 alb, vec3 n, vec3 wp, float ao, float spec, float gloss){
  float nl=max(dot(n,uSunDir),0.), sv=sunVis(wp,n); nl*=smoothstep(0.,.2,nl); gSv=sv; vec3 sc=sunC(), kc=skyC();
  vec3 amb=mix(uGndCol+sc*.03*uLook.y,kc,n.y*.5+.5)*mix(mix(.62,.74,uLook.y),1.,sv)*ao;
  vec3 c=alb*(amb+sc*nl*sv);
  vec3 v=normalize(uEye-wp);
  if(spec>0.){ vec3 h=normalize(v+uSunDir); float f=pow(clamp(1.-dot(n,v),0.,1.),4.);
    c+=sc*sv*spec*pow(max(dot(n,h),0.),gloss)*nl; vec3 r=reflect(-v,n), e=mix(uGndCol*.8,kc*1.15,smoothstep(-.12,.38,r.y)); c+=mix(vec3(dot(e,vec3(.3,.6,.1))),e,.45)*spec*(.16+f)*ao; }
  for(int i=0;i<4;i++){ if(uPL[i].w>0.){ vec3 d=uPL[i].xyz-wp; float q=dot(d,d),a=max(1.-q/(uPL[i].w*uPL[i].w),0.); c+=alb*uPC[i]*a*a*(max(dot(n,d)*inversesqrt(q+.001),0.)*.8+.2); } }
  return c;
}
vec3 fogTint(vec3 dir){ float s=max(dot(dir,uSunDir),0.), k=uAir.z*(1.-uAir.x*.7)*(1.-uAir.y*.5); return uFogCol*mix(vec3(1.),vec3(.94,1.04,1.2),k)+uSunCol*(pow(s,6.)*.1+pow(s,40.)*.12); }
// Clear air scatters blue first: thin haze is cooler and dimmer than the horizon it ends in.
vec3 fog(vec3 c, vec3 wp){ vec3 d=wp-uEye; float l=length(d); float k=l*uFogDen; float low=mix(1.35,.75,clamp((wp.y-4.)/60.,0.,1.)); float f=clamp(1.-exp(-k*sqrt(k)*low*mix(1.,.7,uAir.z)),0.,1.); vec3 thin=mix(vec3(.62,.78,1.05),vec3(.92,.88,.9),uAir.x*.8); return mix(c,fogTint(d/max(l,.001))*mix(vec3(1.),thin,uAir.z*(1.-smoothstep(.3,.95,f))),f); }
// The same film-like curve as the other renderer (engine/wgsl/post.js).
vec3 film(vec3 x){ vec3 q=pow(max(x,vec3(0.)),vec3(1.2)); return clamp(q/(q*.9574+.5164),0.,1.); }
vec3 tone(vec3 c){
  const vec3 Y=vec3(.2126,.7152,.0722); c=max(c*uExposure*uAir.w*1.3,vec3(0.)); float l0=dot(c,Y); vec3 m=mix(vec3(l0),c,.88); c=mix(film(m),clamp(m*(film(vec3(l0)).x/max(l0,1e-5)),0.,1.),.2);
  float l=dot(c,Y); c=clamp(mix(vec3(l),c,mix(1.06,.35,uDamage)),0.,1.); c=mix(c*vec3(.96,1.,1.04),c*vec3(1.03,1.,.96),smoothstep(.1,.6,l));
  c=mix(1.055*pow(clamp(c,0.,1.),vec3(1./2.4))-.055,c*12.92,step(c,vec3(.0031308))); c=mix(c,c*c*(3.-2.*c),.25); return c+(hash21(gl_FragCoord.xy+fract(uTime)*61.)-.5)/255.;
}
vec3 lin(vec3 c){ return c*c*(c*.305+.695); }
vec3 bump(vec3 n, vec3 wp, float h, float k){ vec3 dx=dFdx(wp),dy=dFdy(wp); float hx=dFdx(h),hy=dFdy(h); vec3 r1=cross(dy,n),r2=cross(n,dx); float det=dot(dx,r1); vec3 g=sign(det)*(hx*r1+hy*r2); float q=sqrt(max(dot(dx,dx),dot(dy,dy))); float fade=smoothstep(.022,.003,q)/(1.+length(wp-uEye)*.08); vec3 m=abs(det)*n-g*k*fade; float l=dot(m,m); return l>1e-24?m*inversesqrt(l):n; }
`;
export const VERT = COMMON;

const pick = (names) => { const o = {}; for (const n of names) o[n] = U[n]; return o; };
const BASE = ['uTime', 'uWind', 'uWindV', 'uSunDir', 'uSunCol', 'uSkyCol', 'uGndCol', 'uFogCol', 'uFogDen', 'uExposure', 'uShadowMap', 'uShadowMat', 'uShadowOn', 'uCloud', 'uPL', 'uPC', 'uEye', 'uDamage', 'uWet', 'uRain', 'uCover', 'uSnowL', 'uAir', 'uLook'];
export function mat(vertexShader, fragmentShader, extra = [], opts = {}, uniforms = {}) {
  return new THREE.ShaderMaterial({ vertexShader: VERT + vertexShader, fragmentShader: FRAG + fragmentShader, uniforms: { ...pick([...BASE, ...extra]), ...uniforms }, ...opts });
}
const depth = (vs, fs = 'void main(){}', extra = [], opts = {}) => new THREE.ShaderMaterial({ vertexShader: COMMON + vs, fragmentShader: COMMON + fs, uniforms: pick(['uTime', 'uWind', 'uWindV', 'uEye', ...extra]), colorWrite: false, side: THREE.DoubleSide, ...opts });

// ---------------------------------------------------------------- terrain
const terrainMat_ = () => mat(/* glsl */`
  varying vec3 vW; varying vec3 vN;
  void main(){ vW=position; vN=normal; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`, /* glsl */`
  uniform sampler2DArray uSurf; uniform sampler2D uCtrl; varying vec3 vW; varying vec3 vN;
  vec2 gx,gy; vec4 S(float l,float s){ return textureGrad(uSurf,vec3(vW.xz*s,l),gx*s,gy*s); }
  void main(){
    gx=dFdx(vW.xz); gy=dFdy(vW.xz);
    vec3 n=normalize(vN); vec4 k=texture(uCtrl,vW.xz/1024.+.5);
    float nz=vnoise(vW.xz*.21)*.6+vnoise(vW.xz*.9)*.4, big=vnoise(vW.xz*.031);
    float dry=smoothstep(.35,.65,k.r+(nz-.5)*.35), snow=smoothstep(.3,.6,k.g+(nz-.5)*.4), path=smoothstep(.35,.7,k.b+(nz-.5)*.45), fl=smoothstep(.3,.7,k.a+(nz-.5)*.5);
    float rock=smoothstep(.80,.68,n.y+(nz-.5)*.12); snow*=smoothstep(.62,.8,n.y+(nz-.5)*.1)*(1.-path*.55);
    float w[6]; w[4]=rock; float r=1.-rock; w[5]=snow*r; r*=1.-snow; w[2]=path*r; r*=1.-path; w[3]=dry*r; r*=1.-dry; w[1]=fl*r; w[0]=r*(1.-fl);
    vec4 c=vec4(0.);
    if(w[0]>.02) c+=S(0.,.385)*w[0]; if(w[1]>.02) c+=S(1.,.32)*w[1]; if(w[2]>.02) c+=S(2.,.455)*w[2]; if(w[3]>.02) c+=S(3.,.335)*w[3]; if(w[5]>.02) c+=S(5.,.24)*w[5];
    if(w[4]>.02){ vec3 a=abs(n); vec2 u=a.x>a.z?vW.zy:vW.xy; vec2 du=a.x>a.z?dFdx(vW.zy):dFdx(vW.xy), dv=a.x>a.z?dFdy(vW.zy):dFdy(vW.xy); vec4 q=textureGrad(uSurf,vec3(u*.19,4.),du*.19,dv*.19); q.rgb*=mix(vec3(1.),vec3(1.16,1.,.8),dry); c+=q*w[4]; }
    c/=max(w[0]+w[1]+w[2]+w[3]+w[4]+w[5],.01);
    vec3 alb=lin(c.rgb)*mix(.7,1.2,big)*mix(.88,1.12,nz); float ds=distance(vW,uEye), mid=smoothstep(14.,90.,ds);
    // From afar the same ground read many times larger gives hillsides their mottling.
    if(mid>0.&&uLook.x>.5){ float ml=0., mw=w[0]; for(int i=1;i<6;i++) if(w[i]>mw){ mw=w[i]; ml=float(i); } vec3 a=abs(n); bool st=ml==4., sx=a.x>a.z; vec2 u=st?(sx?vW.zy:vW.xy):vW.xz, du=st?(sx?dFdx(vW.zy):dFdx(vW.xy)):gx, dv=st?(sx?dFdy(vW.zy):dFdy(vW.xy)):gy; float mk=st?.028:.045;
      float A=dot(lin(textureGrad(uSurf,vec3(u*mk,ml),du*mk,dv*mk).rgb),vec3(.3,.6,.1)), B=dot(lin(textureLod(uSurf,vec3(.5,.5,ml),12.).rgb),vec3(.3,.6,.1)); alb*=mix(1.,clamp((A+.01)/(B+.01),.45,1.8),mid*(ml==5.?.5:.65)); }
    if(w[4]>.02){ float bed=vnoise(vec2((vW.x+vW.z)*.04,vW.y*.35+nz*2.)); alb*=mix(1.,mix(.7,.9,dry)*mix(.78,1.18,bed),w[4]); }
    // Under and beyond the blades the ground carries the colour of the grass.
    float turf=w[0]+w[1]*.35, far=smoothstep(8.,40.,ds), lush=vnoise(vW.xz*.11); vec3 blade=mix(mix(vec3(.07,.09,.03),vec3(.13,.13,.052),lush),vec3(.22,.17,.09),dry);
    float gr=clamp(dot(lin(c.rgb),vec3(.3,.6,.1))/.09,.4,1.8); alb=mix(alb,blade*mix(gr,.6+.8*c.a,.4)*mix(.75,1.2,big)*mix(.85,1.15,nz),turf*mix(.3,.7,far)*(1.-dry*.6));
    n=bump(n,vW,c.a,.085);
    float ao=mix(.8,1.,c.a), sp=w[5]*.05+w[2]*.05, gl=24.;
    if(uWet>.01){ vec3 gn=normalize(vN); float wt=wetAt(vW,gn)*(1.-w[5]), pd=smoothstep(.985,.997,gn.y)*smoothstep(.60,.78,vnoise(vW.xz*.23+9.)*.66+vnoise(vW.xz*.9)*.12+(1.-c.a)*.2+path*.05+wt*.05)*wt*(1.-rock); alb*=mix(1.,.56,wt); sp+=wt*.07; gl=mix(24.,48.,wt);
      if(pd>.01){ vec3 f=vec3(0.,1.,0.); float d=distance(vW,uEye); if(uRain>.02&&d<20.) f.xz+=ripple(vW.xz)*.16*uRain*smoothstep(20.,8.,d); n=normalize(mix(n,normalize(f),pd)); alb*=mix(1.,.38,pd); sp=mix(sp,.34,pd); gl=mix(gl,260.,pd); ao=mix(ao,1.,pd); } }
    vec3 col=light(alb,n,vW,ao,sp,gl);
    gl_FragColor=vec4(tone(fog(col,vW)),1.);
  }`, ['uSurf', 'uCtrl']);
const terrainDepth_ = () => depth('void main(){ gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }');

// ---------------------------------------------------------------- built pieces (instanced boxes, cylinders, prisms, bags, rocks)
// carve: the few panels somebody has shot. Bores are traced per pixel, so they have walls, a floor or daylight behind them.
const CUT_V = 'flat varying vec3 vE; flat varying vec3 vH; flat varying vec2 vY; flat varying int vR;', CUT_D = 'uniform highp sampler2D uHoles;', CUT_F = /* glsl */`
    vec3 ad=abs(vLN); int ax=ad.x>.5?0:(ad.y>.5?1:2); float sd=ax==0?sign(vLN.x):(ax==1?sign(vLN.y):sign(vLN.z)); vec3 dl=normalize(vL-vE);
    vec2 p2=ax==0?vL.zy:(ax==1?vL.xz:vL.xy), d2=ax==0?dl.zy:(ax==1?dl.xz:dl.xy); float dz=max(abs(ax==0?dl.x:(ax==1?dl.y:dl.z)),.03), th=2.*(ax==0?vH.x:(ax==1?vH.y:vH.z)), px=length(fwidth(p2)), ring=0., soot=0., cz=-1., rr=1., bore=0.; vec2 rn=vec2(0.);
    int cnt=int(vI.w*.125+.01);
    for(int i=0;i<cnt;i++){ vec4 a=texelFetch(uHoles,ivec2(i*2,vR),0); if(int(a.w+.1)!=ax) continue; vec2 e=p2-a.xy; float l=length(e); if(l>a.z) continue;
      vec4 b=texelFetch(uHoles,ivec2(i*2+1,vR),0); float sp=sd>0.?b.y:b.z; if(sp<=0.) continue; vec2 q=e/max(l,1e-4);
      float rs=sp*(.72+.5*vnoise(q*1.9+a.xy*37.+7.)), rc=b.x*(.84+.32*vnoise(q*2.7+a.xy*53.));
      if(b.x<=0.) soot=max(soot,1.-l/a.z);
      if(l<rs){ float k=1.-l/rs; if(k>ring){ ring=k; rn=q; } }
      if(l<rc){ float D=min(abs(b.w),th), A=dot(d2,d2), B=dot(e,d2), t=A>1e-6?(-B+sqrt(max(B*B-A*(l*l-rc*rc),0.)))/A:1e3, zw=dz*t; bool thr=D>=th-.001;
        if(thr&&zw>=D&&px<rc*1.3) discard; float z=min(zw,D); if(z>cz){ cz=z; rr=rc; bore=zw<D?1.:0.; rn=q; } } }
    float hao=1.; vec3 rl=ax==0?vec3(0.,rn.y,rn.x):(ax==1?vec3(rn.x,0.,rn.y):vec3(rn,0.)); rl=vec3(rl.x*vY.x+rl.z*vY.y,rl.y,-rl.x*vY.y+rl.z*vY.x);
    if(ring>0.||soot>0.){ vec3 raw=vI.x<6.5?vec3(.46,.445,.41):vI.x<7.5?vec3(.6,.55,.46):vI.x<8.5?vec3(.42,.2,.13):vI.x<9.5?vec3(.5,.36,.2):vI.x<10.5?vec3(.42,.42,.43):vI.x<11.5?vec3(.42,.22,.14):vI.x<12.5?vec3(.47,.36,.24):vI.x<13.5?vec3(.16,.13,.09):vec3(.4,.4,.41);
      float g=vnoise(p2*90.)*.6+vnoise(p2*37.)*.4; raw*=mix(.68,1.12,g); alb*=mix(1.,.3,soot*soot); snow*=1.-min(ring*6.,1.);
      if(ring>0.){ alb=mix(alb,raw*(soot>0.?.5:1.),smoothstep(.0,.16,ring)); n=normalize(n-rl*(.75*smoothstep(0.,.25,ring)*(1.-smoothstep(.55,1.,ring)))+(g-.5)*.35*smoothstep(0.,.3,ring)); hao=1.-.4*smoothstep(.1,.8,ring); }
      if(cz>=0.){ vec3 in2=vI.x>6.5&&vI.x<7.5?vec3(.33,.17,.11):raw*.8; alb=in2; if(bore>.5) n=normalize(n*.25-rl); hao=exp(-1.15*cz/max(rr,.004))*.75; if(px>rr*1.3) hao=.12; } }`;
const PROP_V = /* glsl */`
  attribute vec4 iInfo; attribute vec3 iTint; varying vec3 vW; varying vec3 vN; varying vec3 vL; varying vec3 vLN; varying vec4 vI; varying vec3 vT; varying vec3 vO; CUT_DECL
  void main(){
    mat4 m=instanceMatrix; vec3 sc=vec3(length(m[0].xyz),length(m[1].xyz),length(m[2].xyz));
    vec4 w=m*vec4(position,1.); vW=w.xyz; vL=position*sc; vLN=normal; vN=normalize(mat3(m)*(normal/max(sc*sc,vec3(1e-6)))); vI=iInfo; vT=iTint; vO=step(6.5,mod(iInfo.w,8.))*vec3(dot(m[3].xyz,m[0].xyz)/sc.x,dot(m[3].xyz,m[1].xyz)/sc.y,dot(m[3].xyz,m[2].xyz)/sc.z); CUT_MAIN
    gl_Position=projectionMatrix*viewMatrix*w; }`;
const propMat_ = (holes) => mat(PROP_V.replace('CUT_DECL', holes ? CUT_V : '').replace('CUT_MAIN', holes ? 'vH=sc*.5; vec3 q=uEye-m[3].xyz; vE=vec3(dot(q,m[0].xyz)/sc.x,dot(q,m[1].xyz)/sc.y,dot(q,m[2].xyz)/sc.z); vY=vec2(m[0].x,-m[0].z)/sc.x; vR=gl_InstanceID;' : ''), /* glsl */`
  uniform sampler2DArray uSurf; varying vec3 vW; varying vec3 vN; varying vec3 vL; varying vec3 vLN; varying vec4 vI; varying vec3 vT; varying vec3 vO; const float TK[16]=float[16](${TILE_K.map((v) => v.toFixed(4)).join(',')}); ${holes ? CUT_V + CUT_D : ''}
  void main(){
    vec3 a=abs(vLN), lo=vL+vO; vec2 uv=a.y>a.x&&a.y>a.z?lo.xz:(a.x>a.z?lo.zy:lo.xy); uv=uv*vI.y*TK[int(vI.x+.5)]+mod(vI.w,8.)*vec2(.37,.0);
    vec4 t=texture(uSurf,vec3(uv,vI.x)); vec3 n=normalize(vN);
    vec3 alb=lin(t.rgb)*vT*mix(.8,1.14,vnoise(vW.xz*.4+vW.y*.7))*mix(.88,1.1,vnoise(vW.xz*.07+vW.y*.11+mod(vI.w,8.)*9.));
    float up=max(n.y,0.), gh=vW.y-vI.z; float dirt=smoothstep(1.3,0.,gh+vnoise(vW.xz*2.+vW.y)*.6-.2);
    alb=mix(alb,alb*vec3(.6,.53,.45),dirt*(1.-up)); alb*=mix(1.,.72,smoothstep(.22,0.,gh)*(1.-up));
    float snow=0.; if(vW.z<uSnowL.x+35.){ snow=smoothstep(uSnowL.x,uSnowL.y,vW.z+(vnoise(vW.xz*.05)-.5)*60.)*smoothstep(.45,.75,n.y+(t.a-.5)*.4); alb=mix(alb,vec3(.72,.77,.85),snow*.92); }
    else if(n.y<.5){ float s=vnoise(vec2((vW.x+vW.z)*2.6,vW.y*.32)); alb*=1.-.34*smoothstep(.5,.9,s); }
    n=bump(n,vW,t.a,.04); ${holes ? CUT_F : 'float hao=1.;'}
    float metal=(abs(vI.x-10.)<.4||abs(vI.x-14.)<.4)?.35:.025;
    if(uWet>.01){ float wt=wetAt(vW,normalize(vN))*(1.-snow); alb*=mix(1.,.62,wt*(.5+.5*up)); metal+=wt*(.05+.2*up)*mix(.6,1.,1.-t.a); }
    vec3 col=light(alb,n,vW,mix(.68,1.,t.a)*mix(1.,.75,dirt)*mix(.7,1.,smoothstep(0.,.6,gh))*hao,metal*(1.-snow)*hao,metal>.1?40.:20.);
    gl_FragColor=vec4(tone(fog(col,vW)),1.);
  }`, ['uSurf'], {}, holes ? { uHoles: { value: holes } } : {});
const propDepth_ = () => depth('void main(){ gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.); }');

// ---------------------------------------------------------------- foliage (instanced card trees)
const FOL_V = /* glsl */`
  attribute vec3 iTint; attribute float aSway; attribute float aAo; varying vec2 vUv; varying vec3 vW; varying vec3 vN; varying vec3 vT; varying float vAo; varying float vCard; varying float vUp;
  void main(){ vec4 w=instanceMatrix*vec4(position,1.); float ph=instanceMatrix[3].x*.13+instanceMatrix[3].z*.17;
    float s=aSway*uWind; vec2 wd=uWindV/max(length(uWindV),.01); w.xz+=wd*(.35+sin(uTime*1.1+ph)+.4*sin(uTime*3.7+ph*3.+position.y))*s*.15+vec2(-wd.y,wd.x)*cos(uTime*.9+ph*1.3)*s*.08;
    vUv=uv; vW=w.xyz; vT=iTint; vAo=aAo; vCard=step(.001,aSway); vUp=normalize(mat3(instanceMatrix)*normal).y; vec3 m=normal;
    // A fir is lit as one cone: each bough's light turns across it.
    if(vCard>.5&&uv.x<.5&&uv.y<.5&&normal.y>.7&&normal.y<.8){ vec2 o=position.xz/max(length(position.xz),.05); m=normalize(vec3(o.x*1.1,.55+.25*clamp(position.y/12.,0.,1.),o.y)+normal*.35); }
    vN=normalize(mat3(instanceMatrix)*m);
    gl_Position=projectionMatrix*viewMatrix*w; }`;
const foliageMat_ = () => mat(FOL_V, /* glsl */`
  uniform sampler2D uFol; varying vec2 vUv; varying vec3 vW; varying vec3 vN; varying vec3 vT; varying float vAo; varying float vCard; varying float vUp;
  void main(){ vec4 t=texture(uFol,vUv); float a=(t.a-.42)/max(fwidth(t.a),.0001)+.5; if(vCard<.5) a=1.; else a*=smoothstep(.3,1.5,distance(vW,uEye)); if(a<.05) discard;
    vec3 n=normalize(vN); vec3 alb=lin(t.rgb)*mix(vec3(1.),vT,vCard); alb=mix(vec3(dot(alb,vec3(.3,.6,.1))),alb,.8); alb*=mix(vec3(1.),mix(vec3(.85,.95,.9),vec3(1.18,1.06,.85),vnoise(vW.xz*.19+vW.y*.23)),vCard);
    float snow=smoothstep(uSnowL.x,uSnowL.y,vW.z+(vnoise(vW.xz*.05)-.5)*60.)*smoothstep(.15,.65,vUp+(vnoise(vW.xz*1.7+vW.y*2.)-.5)*.7)*vCard; alb=mix(alb*mix(1.,.74,uWet),vec3(.7,.75,.84),snow*.85);
    vec3 c=light(alb,n,vW,vAo,0.,1.); float back=clamp(.45-dot(n,uSunDir)*.7,0.,1.)*vCard*(1.-snow), thru=pow(max(dot(normalize(vW-uEye),uSunDir),0.),5.); c+=alb*vec3(1.3,1.12,.6)*sunC()*back*(.25+1.1*thru)*vAo*mix(.35,1.,gSv);
    gl_FragColor=vec4(tone(fog(c,vW)),clamp(a,0.,1.)); }`, ['uFol'], { side: THREE.DoubleSide, alphaToCoverage: true });
const foliageDepth_ = () => depth('varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.); }', 'uniform sampler2D uFol; varying vec2 vUv; void main(){ if(texture(uFol,vUv).a<.42) discard; }', ['uFol']);

const GROUND = /* glsl */`uniform sampler2D uHeight,uCtrl;
  float H(vec2 p){ p=(p+512.)*.5; ivec2 i=ivec2(clamp(floor(p),vec2(0.),vec2(511.))); vec2 f=clamp(p-vec2(i),0.,1.);
    float a=texelFetch(uHeight,i,0).r,b=texelFetch(uHeight,i+ivec2(1,0),0).r,c=texelFetch(uHeight,i+ivec2(0,1),0).r,d=texelFetch(uHeight,i+ivec2(1,1),0).r;
    return f.x+f.y<=1.?a+(b-a)*f.x+(c-a)*f.y:d+(c-d)*(1.-f.x)+(b-d)*(1.-f.y); }`;
// ---------------------------------------------------------------- grass: a wrapped patch around the eye, placed entirely on the GPU
export const grassMat = (radius) => mat(/* glsl */`
  uniform float uR; attribute vec4 iPos; attribute float aTip; varying vec3 vC; varying vec3 vW; varying float vTip;
  ${GROUND}
  void main(){
    vec2 q=iPos.xy*2.*uR; vec2 p=mod(q-uEye.xz+uR,2.*uR)-uR+uEye.xz; vec4 k=texture(uCtrl,p/1024.+.5);
    float n=vnoise(p*.11), dens=(1.-smoothstep(.2,.5,k.b))*(1.-k.g*1.05)*mix(1.,.3,k.r)*mix(1.,.5,k.a);
    float d=distance(p,uEye.xz), keep=step(iPos.z,dens*(.45+n))*smoothstep(uR,uR*.62,d);
    float h=mix(.24,.62,n*iPos.w+.15)*mix(1.,.7,k.r)*keep; float an=iPos.w*6.283; mat2 R=mat2(cos(an),sin(an),-sin(an),cos(an));
    vec3 v=position; v.xz=R*v.xz*(.85+iPos.w*.5)*(1.+d*.012); v.y*=h; float gy=H(p);
    vec2 wd=uWindV/max(length(uWindV),.01); float w=aTip*aTip*h*uWind*(.16+sin(uTime*1.7-dot(p.xy,wd)*.4)*.2+sin(uTime*4.1+p.x*1.9)*.06); v.xz+=wd*w;
    vec3 wp=vec3(p.x+v.x,gy+v.y-.03,p.y+v.z); if(keep<.01) wp=vec3(0.,-999.,0.);
    vC=mix(mix(vec3(.062,.088,.026),vec3(.125,.13,.046),n*.7+fract(iPos.w*5.3)*.3),vec3(.27,.21,.115),max(k.r,smoothstep(.92,1.,fract(iPos.w*7.7))*.6))*mix(.7,1.15,iPos.w); vTip=aTip; vW=wp;
    gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.); }`, /* glsl */`
  varying vec3 vC; varying vec3 vW; varying float vTip;
  void main(){ vec3 a=vC*mix(.5,1.1,vTip)*mix(1.,.76,uWet); vec3 c=light(a,normalize(vec3(.12,1.,.08)),vW,mix(.5,1.,vTip),0.,1.); c+=a*vec3(1.3,1.12,.6)*sunC()*gSv*vTip*(.04+.7*pow(max(dot(normalize(vW-uEye),uSunDir),0.),5.)); gl_FragColor=vec4(tone(fog(c,vW)),1.); }`,
['uHeight', 'uCtrl'], { side: THREE.DoubleSide }, { uR: { value: radius } });

// ---------------------------------------------------------------- gear: soldiers, guns, hands. aMat: 0 steel 1 polymer 2 camo 3 skin 4 glove/leather 5 lens 6 wood 7 emissive
/** Ribbed knit of the balaclava under a ghillie hood, on a point of the head. fw: a pixel's size there. x: height, y: shade. */
const KNIT_F = /* glsl */`vec2 knit(vec3 p,float fw){ float a=atan(p.x,-(p.z+.012)+1e-6)*.159155, u=a*.56, nr=1.-smoothstep(.0012,.0034,fw);
    float cu=fract(a*136.+vnoise(vec2(u*30.,p.y*40.))*.8)-.5, rib=cos(cu*6.2832)*.5+.5, vee=sin(fract(p.y*320.-abs(cu)*1.4)*3.1416), k=mix(.5,rib*(.4+.6*vee),nr);
    float low=1.-smoothstep(.03,.12,p.y), w=vnoise(vec2(u*14.,p.y*20.)), fold=vnoise(vec2(u*16.+w*1.5,p.y*85.+w*3.+u*20.)), soft=vnoise(vec2(u*22.+7.,p.y*26.));
    float f=(fold-.5)*(.5+1.1*low)+(soft-.5), fuzz=mix(.5,vnoise(vec2(u*700.,p.y*500.)),nr);
    return vec2(k*.0004+f*.005,(.84+.32*k)*(1.+.5*f)*(.88+.24*fuzz)); }
  bool slit(vec3 p){ float t=abs(p.x)/.056; if(t>=1.||p.z>-.04) return false; float k=sqrt(1.-t*t*t*t), y=p.y-.1362, n=p.x/.014; return y<.017*k+.001&&y>-.016*k*(1.-.35*exp(-n*n))-.001; }`;
const GEAR_F = /* glsl */`
  varying vec3 vW; varying vec3 vN; varying vec3 vC; centroid varying float vM; varying vec3 vP; varying vec3 vA; varying vec3 vB;
  ${KNIT_F}
  void main(){ vec3 n=normalize(vN), alb=vC; float pt=floor(vA.x*.5+.01); vec3 cA=vec3(vA.x-pt*2.,vA.yz); float mt=floor(vM+.02), ao=1.-clamp(vM-mt,0.,.9)*.85, sp=.03, gl=16., d=distance(uEye,vW); bool nr=d<14.;
    float g=nr?vnoise(vP.xy*90.+vP.z*70.):.5;
    float edge=d<5.?smoothstep(120.,320.,length(fwidth(n))/max(length(fwidth(vP)),1e-5))*smoothstep(5.,2.,d):0.;
    if(mt<.5){ float m=nr?vnoise(vP.zy*34.+vP.x*21.):.5, hp=nr?vnoise(vP.zy*11.+vP.x*13.):.5; alb*=.26+.14*m+.16*hp; sp=.1+.05*m-.04*hp; gl=mix(30.,14.,hp);
      if(edge>0.||d<2.){ float sc=smoothstep(.8,.96,vnoise(vec2(vP.z*22.,(vP.y+vP.x)*330.)))*.35, w=clamp(edge*(.12+.88*smoothstep(.5,.78,g*.45+m*.65))+sc*smoothstep(.45,.7,m),0.,1.); alb=mix(alb,vec3(.2,.195,.187),w*.7); sp=mix(sp,.32,w); } }
    else if(mt<1.5){ float gr=nr?smoothstep(.42,.74,vnoise(vP.zy*7.+vP.x*9.)*.6+vnoise(vP.zy*23.-vP.x*17.)*.4):.4; alb*=mix(.5,.3,gr)*(.86+.24*g); alb+=edge*.024*(.4+g); sp=mix(.034,.02,gr)+.015*edge; gl=mix(16.,9.,gr); if(d<2.) n=bump(n,vW,vnoise(vP.zy*700.+vP.x*510.),.00009); }
    else if(mt<2.5){ vec2 q=vP.xy*vec2(17.,13.)+vP.z*vec2(12.,15.); q+=vnoise(q*.8+5.)*1.5; vec3 k; if(pt>2.5) k=mix(cA,vB,.4)*.84;
      else { float w=.05; if(pt>1.5){ if(d<16.) q=(floor(q*4.5)+.5)/4.5; w=.012; } float a=pt>.5&&pt<1.5?vnoise(vec2(vP.x*5.+vP.z*6.+vnoise(vP.xy*11.)*1.6,vP.y*27.+vnoise(vP.xz*9.+3.)*3.)):vnoise(q);
        k=mix(cA*.8,mix(cA,vB,.62)*.86,smoothstep(.49-w,.49+w,a)); k=mix(k,cA*.4,smoothstep(.635-w*.7,.635+w*.7,vnoise(pt>.5&&pt<1.5?vec2(vP.x*7.-vP.z*5.,vP.y*33.+vnoise(vP.xy*8.)*4.):q.yx*1.7+9.))*.85); }
      if(nr){ float f=vnoise(vec2(vP.x*9.+vP.z*7.,vP.y*30.))*.65+vnoise(vec2(vP.x*31.-vP.z*27.,vP.y*17.+4.))*.35; n=bump(n,vW,f,.02); k*=(.66+.42*f)*(.92+.16*g); } alb*=k; sp=.012; }
    else if(mt<3.5){ alb*=.9+.2*g; sp=.05; } else if(mt<4.5){ alb*=.62+.34*g; if(d<3.) n=bump(n,vW,vnoise(vP.zy*150.+vP.x*170.)*.6+vnoise(vP.yx*46.+vP.z*31.),.0011); sp=.02; } else if(mt<5.5){ sp=.07; gl=90.; }
    else if(mt<6.5){ float a=vnoise(vec2(vP.x*46.+vP.y*60.,vP.z*5.)), b=nr?vnoise(vec2(vP.y*310.+vP.x*240.,vP.z*17.)):.5; alb*=(.34+.5*a)*(.72+.42*b); alb=mix(alb,vec3(.23,.15,.09),edge*.45*g); sp=.055; gl=30.; }
    else if(mt>11.5){ vec2 kn=knit(vP,length(abs(dFdx(vP))+abs(dFdy(vP)))); alb*=kn.y*.95; if(nr) n=bump(n,vW,kn.x,1.); sp=.01; }
    else if(mt>9.5){ sp=.07; gl=22.; }
    else if(mt>8.5){ float b=vnoise(vP.zy*2.6+vP.x*3.1), s=vnoise(vec2(vP.z*8.5+vP.x*3.,vP.y*1.1)); alb*=(.7+.16*b+.05*g)*(1.-.2*smoothstep(.52,.86,s)); alb=mix(alb,vec3(.27,.26,.23),edge*.55*g); sp=.06+.03*b; gl=20.; }
    else if(mt>7.5){ alb*=mix(cA,vB,.45)*(.7+.26*g); if(nr){ float r=fract(vP.y*21.), s=smoothstep(0.,.1,r)*smoothstep(.62,.52,r), t=abs(fract((vP.x+vP.z)*26.)-.5); s*=.55+.45*smoothstep(.02,.1,t); alb*=.7+.36*s; n=bump(n,vW,s,.0022); } sp=.015; }
    vec3 c=mt>6.5&&mt<7.5?vC*3.:light(alb,n,vW,ao,sp,gl); gl_FragColor=vec4(tone(fog(c,vW)),1.); }`;
export const gearMat = () => mat(/* glsl */`
  attribute vec3 color; attribute float aMat; uniform vec3 uTA,uTB; varying vec3 vW; varying vec3 vN; varying vec3 vC; centroid varying float vM; varying vec3 vP; varying vec3 vA; varying vec3 vB;
  void main(){
    #ifdef USE_INSTANCING
      mat4 m=modelMatrix*instanceMatrix;
    #else
      mat4 m=modelMatrix;
    #endif
    vec4 w=m*vec4(position,1.); vW=w.xyz; vN=normalize(mat3(m)*normal); vC=color; vM=aMat; vP=position; vA=uTA; vB=uTB; gl_Position=projectionMatrix*viewMatrix*w; }`, GEAR_F, [], {}, { uTA: { value: new THREE.Color(0.2, 0.22, 0.14) }, uTB: { value: new THREE.Color(0.34, 0.31, 0.2) } });
/** See-through glass in hand, as LENS in engine/wgsl/world.js. color: across and up the lens, and how near its rim. uTA.r: how much of it is there. The first multiplies what is behind, the second adds what the glass mirrors, the third is the frame: polished metal (aMat 0) or horn (1). */
export const lensMats = () => {
  const vs = /* glsl */`attribute vec3 color; attribute float aMat; varying vec3 vW; varying vec3 vN; varying vec3 vC; varying float vM; void main(){ vM=aMat; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vN=normalize(mat3(modelMatrix)*normal); vC=color; gl_Position=projectionMatrix*viewMatrix*w; }`;
  const head = /* glsl */`uniform vec3 uTA; varying vec3 vW; varying vec3 vN; varying vec3 vC; varying float vM; float f0(float nv){ float q=1.-nv; return .1+.9*q*q*q*q*q; }`;
  const u = { uTA: { value: new THREE.Color(1, 0, 0) }, uTB: { value: new THREE.Color(0, 0, 0) } }, o = { transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.CustomBlending, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };
  // The picture here is already in display values, so the share let through is taken to the same curve.
  const tint = mat(vs, head + /* glsl */`void main(){ float nv=clamp(abs(dot(normalize(vN),normalize(uEye-vW))),.05,1.); vec3 t=mix(vec3(.78,.64,.48),vec3(.4,.3,.22),smoothstep(.1,.95,vC.y)); t=pow(t,vec3(1./max(nv,.45)))*(1.-f0(nv))*mix(1.,.5,smoothstep(.86,1.,vC.z)); gl_FragColor=vec4(mix(vec3(1.),pow(t,vec3(.62)),uTA.r),1.); }`, [], { ...o, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor }, u);
  const sheen = mat(vs, head + /* glsl */`void main(){ vec3 v=normalize(uEye-vW), n=normalize(vN); if(dot(n,v)<0.) n=-n; float nv=clamp(dot(n,v),.05,1.); vec3 r=reflect(-v,n); float a=atan(r.z,r.x+1e-5), line=.1+.22*vnoise(vec2(a*5.1,3.))+.1*vnoise(vec2(a*17.,9.));
    vec3 e=mix((uGndCol+sunC()*.04)*(.7+.6*vnoise(vec2(a*9.,r.y*14.)))*.75, mix(uFogCol,skyC()*1.6,smoothstep(.0,.6,r.y)), smoothstep(line-.04,line+.04,r.y)), coat=mix(vec3(.85,.95,1.1),vec3(1.1,.95,.8),smoothstep(.3,.9,nv));
    float sv=sunVis(vW,n), s=min(pow(max(dot(r,uSunDir),0.),900.)*30.,12.), sm=vnoise(vC.xy*vec2(7.,5.)+3.)*.5+vnoise(vC.xy*19.)*.5;
    vec3 rv=mat3(viewMatrix)*r; float band=smoothstep(.93,.985,dot(rv,normalize(vec3(-.3,.35,1.))))*.5+smoothstep(.975,.995,dot(rv,normalize(vec3(-.12,.5,1.))))*.35;
    vec3 c=e*coat*f0(nv)*mix(.7,2.,smoothstep(.08,.2,distance(uEye,vW)))+(skyC()+sunC()*.2)*coat*band*.22+sunC()*s*sv+(skyC()+sunC()*.25*sv*max(-dot(v,uSunDir),0.))*.012*sm+e*.1*smoothstep(.93,1.,vC.z); gl_FragColor=vec4(max(tone(c),vec3(0.))*.45*uTA.r,0.); }`, [], { ...o, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor }, u);
  const frame = mat(vs, head + `void main(){ vec3 n=normalize(vN), v=normalize(uEye-vW), r=reflect(-v,n); float a=atan(r.z,r.x+1e-5), line=.1+.22*vnoise(vec2(a*5.1,3.));
    vec3 e=mix((uGndCol+sunC()*.05)*(.7+.6*vnoise(vec2(a*9.,r.y*14.))), mix(uFogCol,skyC()*1.8,smoothstep(.0,.6,r.y)), smoothstep(line-.12,line+.12,r.y)); float sv=sunVis(vW,n), s=pow(max(dot(r,uSunDir),0.),60.);
    vec3 c=vM<.5?vC*(e*1.1+sunC()*sv*(2.5*s+.08*max(dot(n,uSunDir),0.))):light(vC,n,vW,1.,.08,40.); gl_FragColor=vec4(tone(c)*uTA.r,uTA.r); }`, [], { ...o, depthWrite: true, side: THREE.FrontSide, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }, { uTA: { value: new THREE.Color(1, 0, 0) }, uTB: u.uTB });
  tint.see = 'tint'; sheen.see = 'sheen'; frame.see = 'frame'; return [tint, sheen, frame];
};
const CAMO_F = /* glsl */`vec3 camo(vec3 vP){ float pt=floor(uTA.x*.5+.01); vec3 cA=vec3(uTA.x-pt*2.,uTA.yz); vec2 q=vP.xy*vec2(17.,13.)+vP.z*vec2(12.,15.); q+=vnoise(q*.8+5.)*1.5; vec3 k; if(pt>2.5) return mix(cA,uTB,.4)*.84; float w=.05; if(pt>1.5){ q=(floor(q*4.5)+.5)/4.5; w=.012; } float a=pt>.5&&pt<1.5?vnoise(vec2(vP.x*5.+vP.z*6.+vnoise(vP.xy*11.)*1.6,vP.y*27.+vnoise(vP.xz*9.+3.)*3.)):vnoise(q);
    k=mix(cA*.8,mix(cA,uTB,.62)*.86,smoothstep(.49-w,.49+w,a)); return mix(k,cA*.4,smoothstep(.635-w*.7,.635+w*.7,vnoise(pt>.5&&pt<1.5?vec2(vP.x*7.-vP.z*5.,vP.y*33.+vnoise(vP.xy*8.)*4.):q.yx*1.7+9.))*.85); }`;
/** A real gun in hand: its two pictures, already laid out as colour + metal and slope + roughness + cavity. */
export const heldMat = (a, n) => mat(/* glsl */`
  attribute vec3 color; attribute float aMat; varying vec3 vW; varying vec3 vN; varying vec2 vU; varying float vA; varying vec3 vC; varying float vS; varying vec3 vP;
  void main(){ vC=color; vP=position; vS=step(10.98,aMat); vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vN=normalize(mat3(modelMatrix)*normal); vU=uv; vA=aMat-10.-vS; gl_Position=projectionMatrix*viewMatrix*w; }`, /* glsl */`
  uniform sampler2D uA,uN; uniform vec3 uTA,uTB; varying vec3 vW; varying vec3 vN; varying vec2 vU; varying float vA; varying vec3 vC; varying float vS; varying vec3 vP;
  ${CAMO_F}
  void main(){ vec3 g=normalize(vN); vec4 k=texture2D(uA,vU), b=texture2D(uN,vU); vec2 s=b.xy*2.-1., du=dFdx(vU), dv=dFdy(vU); vec3 wx=dFdx(vW), wy=dFdy(vW), c1=cross(wy,g), c2=cross(g,wx), T=c1*du.x+c2*dv.x, B=c1*du.y+c2*dv.y; float q=inversesqrt(max(max(dot(T,T),dot(B,B)),1e-24)); vec3 n=normalize(g+(T*s.x-B*s.y)*q), alb=k.rgb*k.rgb; if(vS>.5){ float f=clamp((k.g+.06)/(texture2D(uA,vU,3.5).g+.06),.6,1.3); alb=camo(vC)*f*mix(.4,.62,vnoise(vC.zy*8.+vC.x*11.)); alb=mix(vec3(dot(alb,vec3(.2126,.7152,.0722))),alb,.7); } else alb*=vC;
    float r=clamp(b.z,.2,1.), m=k.a;
    if(vS<.5){ float px=length(abs(dFdx(vP))+abs(dFdy(vP))), g1=vnoise(vP.zy*74.+vP.x*58.), g2=vnoise(vP.zy*21.+vP.x*25.), g3=vnoise(vP.zy*6.5+vP.x*9.+3.), gr=smoothstep(.38,.74,g3*.6+g2*.4), L=dot(alb,vec3(.2126,.7152,.0722)), st=smoothstep(.12,.45,m); alb=mix(vec3(L),alb,.86)*mix(1.06,.8,gr)+.018*(1.-smoothstep(0.,.07,L));
      float w=smoothstep(110.,420.,length(fwidth(n))/max(px,1e-5))*smoothstep(.0032,.0011,px)*smoothstep(.4,.68,g1*.4+g2*.35+g3*.25), sc=smoothstep(.82,.97,vnoise(vec2(vP.z*17.+vP.x*5.,(vP.y-vP.x)*260.)))*smoothstep(.45,.7,g2)*smoothstep(.0022,.0009,px), ba=clamp(w*.8+sc*.3,0.,1.)*st;
      alb=mix(alb,vec3(.4,.385,.365),ba*.7); m=mix(m,.95,ba); alb=mix(alb,alb*1.45+.022,clamp(w*.7+sc*.35,0.,1.)*(1.-st)*smoothstep(.2,.06,L));
      float du=clamp(smoothstep(.12,.6,1.-b.w)*.55+smoothstep(.62,.84,g3)*smoothstep(.35,.8,g1)*.22,0.,.6); alb=mix(alb,vec3(.105,.09,.068),du*.5); m*=1.-du*.7; r=clamp(r-.05+(g2-.5)*.26+(g3-.5)*.18+du*.25-ba*.14,.22,1.); } else r=max(r,.85);
    float sm=1.-r; vec3 c=light(alb*(1.-.55*m),n,vW,(1.-clamp(vA,0.,.9)*.85)*b.w,mix(.035,.3,m)*(.35+1.3*sm)*mix(1.,.5,vS),mix(10.,70.,sm*sm));
    // Outdoors the metal mirrors sky broken up by a ragged line of trees and roofs.
    if(vS<.5&&uLook.y>.5){ vec3 v=normalize(uEye-vW), rf=reflect(-v,n); float an=atan(rf.z,rf.x+1e-5), wd=.05+r*.35, ln=.1+.3*vnoise(vec2(an*5.,3.)); float op=smoothstep(ln-wd,ln+wd,rf.y); vec3 f0=mix(vec3(.04),alb,m); c+=mix(vec3(dot(uSkyCol,vec3(.3,.6,.1))),skyC(),.3)*f0*op*(.5+.8*smoothstep(.3,.9,rf.y))*(1.-r*.6)*b.w; }
    gl_FragColor=vec4(tone(fog(c,vW)),1.); }`, [], {}, { uTA: { value: new THREE.Color(0) }, uTB: { value: new THREE.Color(0) }, uA: { value: a }, uN: { value: n } });
/** Real people, two bones to a corner. */
export const crowdMat = (boneTex) => { return mat(/* glsl */`
  attribute vec4 n1; attribute vec3 p2; attribute vec3 n2; attribute float bn; attribute vec3 at; attribute float iRow; attribute vec3 iA; attribute vec3 iB; attribute vec4 iV; uniform highp sampler2D uBones;
  varying vec3 vW; varying vec3 vN; varying vec2 vU; varying vec3 vP; varying vec3 vC; varying vec3 vTA; varying vec3 vTB; varying float vK; varying float vD;
  const vec3 GL[4]=vec3[4](GLOVES);
  void main(){ int b=int(bn+.5), pv=(b>>8)&15, k=(b>>12)&7, bits=int(iV.w+.5), r=int(iRow+.5), i=(b&15)*3, j=((b>>4)&15)*3; if(pv>0&&((bits>>(pv-1))&1)==0){ vW=vN=vP=vC=vTA=vTB=vec3(0.); vU=vec2(0.); vK=vD=0.; gl_Position=vec4(2.,2.,2.,1.); return; }
    vec4 x=texelFetch(uBones,ivec2(i,r),0),y=texelFetch(uBones,ivec2(i+1,r),0),z=texelFetch(uBones,ivec2(i+2,r),0),u=texelFetch(uBones,ivec2(j,r),0),v=texelFetch(uBones,ivec2(j+1,r),0),w=texelFetch(uBones,ivec2(j+2,r),0),p=vec4(position,1.),q=vec4(p2,1.);
    vW=mix(vec3(dot(u,q),dot(v,q),dot(w,q)),vec3(dot(x,p),dot(y,p),dot(z,p)),n1.w); vN=mix(vec3(dot(u.xyz,n2),dot(v.xyz,n2),dot(w.xyz,n2)),vec3(dot(x.xyz,n1.xyz),dot(y.xyz,n1.xyz),dot(z.xyz,n1.xyz)),n1.w); vU=uv; vP=at*2.; vTA=iA; vTB=iB; vK=float(k+((bits>>18)&3)*8+((bits>>4)&1)*32+((bits>>20)&3)*64);
    vD=1.; { int e=b&15, f=(b>>4)&15; if(pv==0&&k==1&&((bits>>8)&1)==1){ int o=-1; if(e==3||e==6) o=i; else if(f==3||f==6) o=j; else if(e==4||e==7) vD=-1.; if(o>=0){ vec4 X=texelFetch(uBones,ivec2(o,r),0),Y=texelFetch(uBones,ivec2(o+1,r),0),Z=texelFetch(uBones,ivec2(o+2,r),0); vD=dot(vec3(X.y,Y.y,Z.y),vW-vec3(X.w,Y.w,Z.w)); } } }
    vC=vec3(1.); if(k==2) vC=iV.rgb*vec3(2.7,4.7,6.4); else if(k==3) vC=GL[(bits>>16)&3]*3.2; else if(k==4){ float pt=floor(iA.x*.5+.01); vC=mix(vec3(iA.x-pt*2.,iA.yz),iB,.45)*2.3; } gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`.replace('GLOVES', GLOVES.map((g) => `vec3(${g.c.map((v) => v.toFixed(3))})`)), /* glsl */`
  uniform sampler2D uA,uN; varying vec3 vW; varying vec3 vN; varying vec2 vU; varying vec3 vP; varying vec3 vC; varying vec3 vTA; varying vec3 vTB; varying float vK; varying float vD; const vec3 BD[3]=vec3[3](vec3(.05,.17,.36),vec3(.5,.13,.03),vec3(.3,.24,.05));
  float stubble(vec3 p){ float t=1.632+max(0.,p.z+.075)*.35, e=length((p.xy-vec2(0.,1.6165))/vec2(.023,.0075)); return .86*(1.-smoothstep(t-.012,t+.003,p.y))*smoothstep(1.555,1.578,p.y)*(1.-smoothstep(.004,.024,p.z))*smoothstep(.75,1.4,e); }
  ${CAMO_F.replaceAll('uTA', 'vTA').replaceAll('uTB', 'vTB')}
  ${KNIT_F}
  void main(){ vec3 g=normalize(vN); vec4 k=texture2D(uA,vU), b=texture2D(uN,vU); vec2 s=b.xy*2.-1., du=dFdx(vU), dv=dFdy(vU); vec3 wx=dFdx(vW), wy=dFdy(vW), c1=cross(wy,g), c2=cross(g,wx), T=c1*du.x+c2*dv.x, B=c1*du.y+c2*dv.y; float q=inversesqrt(max(max(dot(T,T),dot(B,B)),1e-24)); vec3 n=normalize(g+(T*s.x-B*s.y)*q), alb=k.rgb*k.rgb; int kd=int(vK+.5); if((kd&7)==1) alb=(vD<-.1&&vD>-.145?BD[(kd>>3)&3]:camo(vP))*alb.g*2.78; else { alb*=vC; if((kd&32)!=0&&(kd&7)==2) alb*=mix(vec3(1.),vec3(.2,.165,.15),stubble(vP)); }
    float r=clamp(b.z,.2,1.), m=k.a, occ=b.w, fw=length(abs(dFdx(vP))+abs(dFdy(vP))); vec3 hp=vP-vec3(0.,1.555,0.);
    if((kd&128)!=0&&(kd&7)==2&&!slit(hp)){ vec2 kn=knit(hp,fw); vec3 j=vec3(.07,.071,.034)*.8; if((kd&64)!=0){ float L=dot(j,vec3(.22,.58,.2)); j=vec3(L*2.15+.1,L*1.62+.06,L*.72+.02); } alb=j*kn.y*.95; r=.92; m=0.; occ=.85; n=bump(g,vW,kn.x,1.); }
    else if((kd&128)!=0&&(kd&7)!=3&&(kd&7)!=2&&vP.y>.13&&!((kd&7)==0&&vP.y>1.64)){ vec2 q=vec2(vP.x*60.+vP.z*45.,vP.y*16.); vec3 j=mix(vec3(.04,.052,.024),vec3(.085,.085,.036),vnoise(q))*(.7+.5*vnoise(q*2.7+3.)); if((kd&64)!=0){ float L=dot(j,vec3(.22,.58,.2)); j=vec3(L*2.15+.1,L*1.62+.06,L*.72+.02); } alb=j*.6; r=.85; m=0.; } float sm=1.-r; vec3 c=light(alb*(1.-.55*m),n,vW,occ,mix(.03,.3,m)*(.35+1.3*sm),mix(10.,70.,sm*sm)); c+=alb*skyC()*occ*((kd&128)!=0?.05:.1)*uLook.y; gl_FragColor=vec4(tone(fog(c,vW)),1.); }`, [], {}, { uBones: { value: boneTex }, uA: { value: null }, uN: { value: null } }); };
/** Puts tools/models.js's packed sheet into that layout, once a gun. */
export const layMat = () => new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: 'void main(){ gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: /* glsl */`
  precision highp float; uniform sampler2D c,d; uniform float N,R,which; float half1(vec2 o,vec2 p){ return texture2D(d,(clamp(p*.5,vec2(.5),vec2(N*.5-.5))+o)/vec2(2.*N,1.5*N)).r; }
  void main(){ vec2 p=gl_FragCoord.xy*R; if(which<.5) gl_FragColor=vec4(texture2D(c,p/N).rgb,half1(vec2(N*.5,N),p)); else gl_FragColor=vec4(texture2D(d,p/vec2(2.*N,1.5*N)).r,texture2D(d,(p+vec2(N,0.))/vec2(2.*N,1.5*N)).r,half1(vec2(0.,N),p),half1(vec2(N,N),p)); }`, uniforms: { c: { value: null }, d: { value: null }, N: { value: 1024 }, R: { value: 1 }, which: { value: 0 } } });
/** Skinned crowd: three texels per bone, one row per soldier. Whole roster is one draw. */
export const soldierMat = (boneTex) => mat(/* glsl */`
  attribute vec3 color; attribute float aMat; attribute float aBone; attribute float iRow; attribute vec3 iA; attribute vec3 iB; attribute vec4 iV; uniform highp sampler2D uBones;
  varying vec3 vW; varying vec3 vN; varying vec3 vC; centroid varying float vM; varying vec3 vP; varying vec3 vA; varying vec3 vB;
  const vec3 GL[4]=vec3[4](GLOVES); const vec3 BD[3]=vec3[3](vec3(.05,.17,.36),vec3(.5,.13,.03),vec3(.3,.24,.05));
  void main(){ int ab=int(aBone+.5), bn=ab&15, pv=ab>>4, bits=int(iV.w+.5), b=bn*3, r=int(iRow+.5);
    if(pv>0&&((bits>>(pv-1))&1)==0){ vW=vN=vC=vP=vA=vB=vec3(0.); vM=0.; gl_Position=vec4(2.,2.,2.,1.); return; } vec4 x=texelFetch(uBones,ivec2(b,r),0),y=texelFetch(uBones,ivec2(b+1,r),0),z=texelFetch(uBones,ivec2(b+2,r),0);
    vec4 p=vec4(position,1.); vW=vec3(dot(x,p),dot(y,p),dot(z,p)); vN=vec3(dot(x.xyz,normal),dot(y.xyz,normal),dot(z.xyz,normal)); vC=color; vM=aMat; vP=position; vA=iA; vB=iB;
    float mm=floor(aMat+.02); if(mm==3.) vC*=iV.rgb; else if(mm==4.&&color.r>.95){ if(pv==15) vC=BD[(bits>>18)&3]; else if(bn==5||bn==8) vC=GL[(bits>>16)&3]*1.15; } if(pv==16&&((bits>>20)&1)==1){ float L=dot(vC,vec3(.22,.58,.2)); vC=vec3(L*2.15+.1,L*1.62+.06,L*.72+.02); }
    gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`.replace('GLOVES', GLOVES.map((g) => `vec3(${g.c.map((v) => v.toFixed(3))})`)), GEAR_F, [], {}, { uBones: { value: boneTex } });

// ---------------------------------------------------------------- sky
export const skyMat = () => mat(/* glsl */`varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=p.xyww; }`, /* glsl */`
  varying vec3 vD; uniform vec4 uBolt; float fb(vec2 p){ return vnoise(p)*.5+vnoise(p*2.1+3.)*.27+vnoise(p*4.3+7.)*.15+vnoise(p*9.1)*.08; }
  void main(){ vec3 d=normalize(vD); float h=max(d.y,0.); vec3 hor=fogTint(normalize(vec3(d.x,max(d.y,0.),d.z)));
    float sl=dot(uSkyCol,vec3(.3,.6,.1)); vec3 zen=mix(uSkyCol*vec3(.42,.52,.68),sl*mix(vec3(.17,.37,.8),vec3(.6,.64,.7),uCloud),uLook.y), band=sl*mix(vec3(.66,.86,1.16),vec3(.95),uCloud);
    vec3 c=mix(mix(hor,zen,pow(h,.55)*.8),mix(mix(hor,band,smoothstep(0.,.14,h)*.8*(1.-uCloud*.6)),zen,(1.-exp(-h*3.6))*.9),uLook.y); float cover=0.;
    // The title keeps the softer clouds it was lit for.
    if(d.y>.01&&uLook.y<.5){ vec2 p=d.xz/(d.y+.16)*1.5+uTime*.006; float n=fb(p), m=fb(p*.4+11.); float k=smoothstep(.42-.5*uCloud,.72-.45*uCloud,n*.65+m*.45); float lit=fb(p+uSunDir.xz*.25); vec3 cl=mix(uFogCol*1.06+uSunCol*.05,mix(uSkyCol*.42,uFogCol*.6,uCloud),smoothstep(.35,.75,lit)); c=mix(c,cl*mix(1.,.72+.5*n,uCloud),k*smoothstep(mix(.01,.06,uCloud),mix(.2,.46,uCloud),d.y)*mix(.85,.97,uCloud)); }
    else if(d.y>.01){ vec2 p=d.xz/(d.y+.12)*1.3+uTime*.006; float m=fb(p*.35+11.), n=fb(p+(m-.5)*.6); if(uLook.x>.5) n+=(vnoise(p*19.)-.5)*.04; float f=n*.65+m*.45, th=.6-.62*uCloud+uAir.x*.04*(1.-uCloud); float k=smoothstep(th,th+mix(.09,.27,uCloud),f);
      // The side facing the sun is bright; thick middles and undersides are grey-blue.
      vec2 toS=uSunDir.xz*.12; float lit=fb(p+(m-.5)*.6+toS)-n, thick=smoothstep(th,th+.22,f); vec3 sc=sunC(); sc=mix(sc,vec3(dot(sc,vec3(.3,.6,.1))),.6);
      vec3 top=sc*.42+uSkyCol*.7, under=mix(uSkyCol,vec3(sl),.35)*.75+uGndCol*.5; vec3 cl=mix(top,under,clamp(thick*.75+lit*5.,0.,1.)); cl=mix(cl,mix(uFogCol*1.,uFogCol*.58,smoothstep(.35,.75,n+lit*2.)),uCloud);
      cover=k*smoothstep(mix(.01,.06,uCloud),mix(.14,.46,uCloud),d.y)*mix(.93,.97,uCloud); c=mix(c,mix(cl,hor,(1.-smoothstep(.02,.25,d.y))*.6),cover); }
    if(uBolt.w>.001){ float f=dot(d.xz,uBolt.xy); if(f>.05){ float X=dot(d.xz,vec2(-uBolt.y,uBolt.x))/f, Y=d.y/f; float e=(vnoise(vec2(Y*9.,uBolt.z))-.5)*.2+(vnoise(vec2(Y*43.,uBolt.z+3.))-.5)*.045, e2=e+(.42-Y)*.35*step(Y,.42)+(vnoise(vec2(Y*31.,uBolt.z+9.))-.5)*.05; float w=min(abs(X-e),abs(X-e2)+.0012); c+=vec3(.78,.87,1.)*uBolt.w*smoothstep(.62,.5,Y)*(smoothstep(.0042,.0008,w)*5.+.012/(w+.02)); } }
    float s=max(dot(d,uSunDir),0.); c+=uSunCol*(pow(s,320.)*1.6*(1.-cover)+pow(s,18.)*.12)*(1.-uCloud);
    gl_FragColor=vec4(tone(c),1.); }`, ['uCloud', 'uBolt'], { side: THREE.BackSide, depthWrite: false });

// ---------------------------------------------------------------- effects
export const particleMat = (atlas) => mat(/* glsl */`
  attribute vec4 iP; attribute vec4 iC; attribute vec4 iX; varying vec2 vUv; varying vec4 vC; varying vec3 vW; varying float vE; varying float vNear;
  void main(){ float c=cos(iX.x),s=sin(iX.x); vec2 q=mat2(c,s,-s,c)*position.xy*iP.w*vec2(iX.z<-.5?.45:1.,1.); vec4 v=viewMatrix*vec4(iP.xyz,1.); vNear=iX.z<-.5?smoothstep(.1,.2,-v.z):smoothstep(.35,1.8,-v.z); v.xy+=q; vUv=(uv+vec2(iX.y,0.))*vec2(.25,1.); vC=iC; vE=iX.z; vW=iP.xyz; gl_Position=projectionMatrix*v; }`, /* glsl */`
  uniform sampler2D uAtlas; varying vec2 vUv; varying vec4 vC; varying vec3 vW; varying float vE; varying float vNear;
  void main(){ float a=texture(uAtlas,vUv).a*vC.a*vNear; if(a<.004) discard; vec3 c=vE>.5?vC.rgb*2.5:vC.rgb*(mix(uGndCol,uSkyCol,.75)+uSunCol*.45); c=vE>.5?tone(c):tone(fog(c,vW)); gl_FragColor=vec4(c*a,vE>.5?a*.15:a); }`, [], { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }, { uAtlas: { value: atlas } });
export const tracerMat = () => mat(/* glsl */`
  attribute vec3 iA; attribute vec4 iB; varying float vK; varying float vS; varying float vC;
  void main(){ vC=floor(iB.w*.5); float lit=step(.5,vC); vec4 a=viewMatrix*vec4(iA,1.),b=viewMatrix*vec4(iB.xyz,1.); vec4 p=mix(a,b,position.y); vec2 d=normalize(b.xy/min(b.z,-.1)-a.xy/min(a.z,-.1)+1e-5); float wd=mix(max(.012,-p.z*.0011),max(.035,-p.z*.0034),lit); p.xy+=vec2(-d.y,d.x)*position.x*wd-d*(position.y*2.-1.)*wd*2.*lit; vK=(iB.w-vC*2.)*position.y; vS=position.x; gl_Position=projectionMatrix*p; }`, /* glsl */`
  varying float vK; varying float vS; varying float vC; void main(){ float c=1.-abs(vS), a=vK*c; vec3 q=vC<.5?vec3(1.,.72,.36)*a:(vC<1.5?vec3(1.,.2,.07):vC<2.5?vec3(.2,1.,.22):vec3(1.,.55,.1))*(vC<.5?0.:min(1.,a*1.5))+vec3(1.,.95,.85)*a*a*c*c*c*(vC<.5?0.:.75); gl_FragColor=vec4(q,vC<.5?0.:min(1.,a*1.5)); }`, [], { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, side: THREE.DoubleSide });
export const decalMat = () => mat(/* glsl */`
  attribute vec4 iInfo; varying vec2 vUv; varying vec4 vI; varying vec3 vW; varying vec3 vN; void main(){ vN=instanceMatrix[2].xyz; vec4 w=instanceMatrix*vec4(position,1.); vW=w.xyz; vUv=uv*2.-1.; vI=iInfo; gl_Position=projectionMatrix*viewMatrix*w; }`, /* glsl */`
  varying vec2 vUv; varying vec4 vI; varying vec3 vW; varying vec3 vN; void main(){ float r=length(vUv), n=vnoise(vUv*4.+vI.w*17.); float a=vI.x<.5?smoothstep(1.,.25,r+n*.35)*.8:(vI.x<1.5?smoothstep(1.,.1,r+n*.6)*.75:smoothstep(1.,0.,r)*.5); vec3 c=vec3(.012); if(vI.x<.5){ float m=vI.z, rim=smoothstep(.34,.46,r+n*.12); vec3 k=m<5.5?vec3(.07,.06,.045):m<8.5?vec3(.45,.42,.36):(abs(m-10.)<.4||abs(m-14.)<.4)?vec3(.4):m>14.5||m<9.5?vec3(.4,.28,.15):m<12.5?vec3(.4,.28,.18):vec3(.08,.07,.05); vec3 dn=normalize(vN); float sv=sunVis(vW,dn); c=mix(c,k*(mix(uGndCol,uSkyCol,dn.y*.5+.5)*mix(.62,1.,sv)+uSunCol*max(dot(dn,uSunDir),0.)*sv),rim); a=smoothstep(1.,.72,r+n*.34)*mix(1.,.8,rim); } a*=vI.y; if(a<.01) discard; gl_FragColor=vec4(tone(fog(c,vW)),a); }`, [], { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
/** Rain, its splashes, snow and blown dust in one draw. A box of drops wraps around the eye; each drop checks the roof map and the ground it is over. */
export const fallMat = () => mat(/* glsl */`
  attribute vec4 iP; uniform highp sampler2D uCover; uniform float uRain,uMix; uniform vec4 uFlk; uniform vec2 uSel; uniform vec3 uFallR,uFallS,uVelR; varying vec4 vF; varying vec3 vW;
  ${GROUND}
  float roof(vec2 p){ return texelFetch(uCover,ivec2(clamp(floor(p+512.),vec2(0.),vec2(1023.))),0).r; }
  void main(){
    bool fl=iP.w<uMix; float k=.82+.36*fract(iP.w*91.7), a; vec3 b=fl?vec3(9.,5.5,9.):vec3(11.,7.,11.), p; vec4 v; vec2 q=position.xy;
    if(!fl&&fract(iP.w*37.3)<.3){ float t=uTime*2.4+iP.y*9., n=floor(t); t-=n; vec2 g=(fract(iP.xz+vec2(n*.317,n*.571))-.5)*18.; p=vec3(uEye.x+g.x,0.,uEye.z+g.y); p.y=H(p.xz)+.02; vec4 c=texture(uCtrl,p.xz/1024.+.5);
      a=uRain*(1.-t)*.34*(1.-c.g)*(1.-c.r*.5)*smoothstep(9.,6.,length(g)); v=viewMatrix*vec4(p+vec3(q.x,0.,q.y)*(.014+.06*t),1.); vF=vec4(q,a,2.); }
    else { p=mod(iP.xyz*2.*b+(fl?uFallS:uFallR)*k-uEye+b,2.*b)-b+uEye; if(fl) p.xz+=sin(uTime*.8+iP.yx*40.)*.3; vec4 c=texture(uCtrl,p.xz/1024.+.5); v=viewMatrix*vec4(p,1.); float z=-v.z;
      if(fl){ a=uFlk.a*smoothstep(.25,.6,dot(c.rg,uSel))*smoothstep(9.,5.,z)*smoothstep(.5,1.6,z); v.xy+=q*max(.0125*k,z*.0017); vF=vec4(q,a*.95,0.); }
      else { a=uRain*(1.-smoothstep(.3,.6,c.g))*(1.-c.r*.55)*smoothstep(11.,5.5,z)*smoothstep(.5,1.7,z); vec4 e=viewMatrix*vec4(p-uVelR*.05*k,1.); vec2 d=normalize(e.xy/min(e.z,-.1)-v.xy/min(v.z,-.1)+1e-5); v=mix(v,e,q.y*.5+.5); v.xy+=vec2(-d.y,d.x)*q.x*max(.0026,z*.0009); vF=vec4(q,a*.62,1.); } }
    if(p.y<roof(p.xz)||a<.004){ gl_Position=vec4(2.,2.,2.,1.); return; } vW=p; gl_Position=projectionMatrix*v; }`, /* glsl */`
  uniform vec4 uFlk; varying vec4 vF; varying vec3 vW; void main(){ float a=vF.z*(vF.w<.5?smoothstep(1.,.2,length(vF.xy)):vF.w<1.5?(1.-abs(vF.x))*smoothstep(-1.,-.2,vF.y)*smoothstep(1.,.6,vF.y):smoothstep(.6,.82,length(vF.xy))*smoothstep(1.,.9,length(vF.xy))); if(a<.006) discard;
    vec3 c=vF.w<.5?uFlk.rgb*(uSkyCol*2.3+uSunCol*.35):uSkyCol*1.5+uSunCol*.12; gl_FragColor=vec4(tone(fog(c,vW)),a); }`, ['uMix', 'uFlk', 'uSel', 'uFallR', 'uFallS', 'uVelR', 'uHeight', 'uCtrl'], { transparent: true, depthWrite: false, side: THREE.DoubleSide });
// ---------------------------------------------------------------- one of each for every zone, so changing zone compiles nothing
const terrainMatC = {}; export const terrainMat = () => (terrainMatC[0] ||= terrainMat_());
const terrainDepthC = {}; export const terrainDepth = () => (terrainDepthC[0] ||= terrainDepth_());
const propMatC = {}; export const propMat = (holes) => (propMatC[!!holes] ||= propMat_(holes));
const propDepthC = {}; export const propDepth = () => (propDepthC[0] ||= propDepth_());
const foliageMatC = {}; export const foliageMat = () => (foliageMatC[0] ||= foliageMat_());
const foliageDepthC = {}; export const foliageDepth = () => (foliageDepthC[0] ||= foliageDepth_());
