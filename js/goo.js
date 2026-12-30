/* Goo: small WebGL layer that draws connected drops (smooth unions of circles).
   Every scene hands over circles in CSS pixels, the shader joins and shades them. */
(function () {
  'use strict';

  const VERT = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';

  const COMMON = `
precision highp float;
uniform vec2 uRes; uniform float uDpr;
/* circular smooth union: k is how deep, in px, the bridge fills at equal distance */
float csmin(float a,float b,float k){
  k=max(k,.001)*3.41421356;
  float h=max(k-abs(a-b),0.)/k;
  return min(a,b)-k*.5*(1.+h-sqrt(max(0.,1.-h*(h-2.))));
}
vec2 pos(){return vec2(gl_FragCoord.x,uRes.y*uDpr-gl_FragCoord.y)/uDpr;}
`;

  /* Hero: the brand mark as water on moss. The photograph is bent through the drops. */
  const HERO = COMMON + `
uniform sampler2D uTex; uniform vec2 uTexSize;
uniform vec3 uB[22];
uniform vec2 uC, uSq, uPar;
uniform float uR, uK, uG, uNarrow;

vec3 photo(vec2 p){
  float s=max(uRes.x/uTexSize.x,uRes.y/uTexSize.y)*1.1;
  vec2 q=(p-uRes*.5)/(s*uTexSize)+.5;
  float depth=smoothstep(.1,1.,p.y/uRes.y);
  q+=uPar*(.2+depth)/(s*uTexSize);
  return texture2D(uTex,clamp(q,.002,.998)).rgb;
}
float ball(vec2 p,vec3 b){return length(p-b.xy)-b.z;}
float field(vec2 p){
  p=uC+(p-uC)/uSq;
  float D=1e5, J=uK*.19;
  for(int g=0;g<4;g++){
    float c=ball(p,uB[g*4])+J, a=ball(p,uB[g*4+1]), b=ball(p,uB[g*4+2])+J, e=ball(p,uB[g*4+3]);
    float l1=csmin(a,c,uK+J*.4), l2=csmin(c,b,uK+J*.6), l3=csmin(b,e,uK+J*.6);
    D=csmin(D,csmin(csmin(l1,l2,J),l3,J),uG);
  }
  for(int i=16;i<21;i++) D=csmin(D,ball(p,uB[i]),uG);
  if(uB[21].z>.5) D=csmin(D,ball(p,uB[21]),uR*.05);
  return D;
}
void main(){
  vec2 p=pos();
  vec3 col=photo(p);
  float reach=length((p-uC)/uSq);
  if(reach<uR*1.6||uG>uR*.05){
    float D=field(p);
    if(D>-2.){
      float S=field(p-vec2(-.012,.045)*uR);
      col*=1.-.5*(1.-smoothstep(-.05*uR,.10*uR,S));
    }
    float A=1.-smoothstep(-.75,.75,D*uDpr);
    if(A>0.){
      vec2 g=vec2(field(p+vec2(1.,0.))-field(p-vec2(1.,0.)),field(p+vec2(0.,1.))-field(p-vec2(0.,1.)))*.5;
      float w=uR*.125, t=clamp(-D/w,0.,1.);
      float h=sqrt(max(0.,1.-(1.-t)*(1.-t)));
      vec2 n=g*(1.-t);
      vec3 N=normalize(vec3(n,.35+h));
      /* a drop is a lens: it gathers a wider, turned over piece of the ground */
      vec2 rp=p+vec2(0.,uR*.30)-g*(1.-h)*uR*.62;
      vec3 c=photo(rp);
      c=c*1.34+.03;
      c=mix(c,vec3(.90,.94,.90),.17+.07*h);
      vec2 L=normalize(vec2(.45,-.9));
      float up=dot(n,L), rim=1.-h;
      c+=vec3(1.,.98,.88)*max(-up,0.)*.34*rim;      /* light collected on the far side */
      c-=max(up,0.)*.20*rim;                         /* thin dark edge towards the light */
      vec3 H=normalize(vec3(L*.72,1.));
      float sp=pow(max(dot(N,H),0.),90.);
      c+=sp*.75;
      c+=pow(rim,5.)*.16;
      col=mix(col,c,A);
    }
  }
  float shade=mix(mix(.66,1.,smoothstep(0.,.6,p.x/uRes.x)),mix(.62,.9,smoothstep(.1,.6,p.y/uRes.y)),uNarrow);
  col*=mix(shade,1.,(1.-smoothstep(uR*.9,uR*1.25,reach))*.55);
  col*=mix(.74,1.,smoothstep(0.,130.,p.y));
  gl_FragColor=vec4(col,1.);
}`;

  /* Sectors: six drops, each with its own photograph inside */
  const DISCS = COMMON + `
uniform sampler2D uTex;
uniform vec3 uB[6];
uniform vec2 uW[6];   /* x: photo weight, y: zoom */
uniform float uK;
uniform vec4 uHot;   /* place, reach and extra bridge of the drop being touched */
uniform vec2 uSq,uC;
void main(){
  vec2 p=uC+(pos()-uC)/uSq;
  float D=1e5,m=1e5; float d[6];
  float k=uK+uHot.w*(1.-smoothstep(1.5,2.7,length(p-uHot.xy)/uHot.z));
  for(int i=0;i<6;i++){ d[i]=length(p-uB[i].xy)-uB[i].z; m=min(m,d[i]); D=csmin(D,d[i],k); }
  float A=1.-smoothstep(-.75,.75,D*uDpr);
  if(A<=0.){gl_FragColor=vec4(0.);return;}
  vec3 col=vec3(0.); float s=0.;
  for(int i=0;i<6;i++){
    float w=uW[i].x*exp(-(d[i]-m)*.16)+1e-6;
    vec2 u=(p-uB[i].xy)/max(uB[i].z,1.);
    float q=length(u);
    /* past the rim the picture is squeezed, not repeated, so bridges stay clean */
    float a=q*.75/uW[i].y*(1.+.05*smoothstep(.72,1.,q));
    if(a>.68) a=.68+.105*(1.-exp(-(a-.68)/.105));
    u=u/max(q,1e-4)*a*.5+.5;
    float f=float(i), r=floor(f/3.+.01);
    vec2 cell=vec2(f-3.*r,r);
    col+=w*texture2D(uTex,(cell+u)/vec2(3.,2.)).rgb; s+=w;
  }
  gl_FragColor=vec4(col/s,1.)*A;
}`;

  /* Flat drops: the opportunity diagram */
  const FLAT = COMMON + `
uniform vec3 uB[5]; uniform float uK; uniform vec3 uCol;
void main(){
  vec2 p=pos();
  float D=length(p-uB[0].xy)-uB[0].z;
  for(int i=1;i<5;i++) D=csmin(D,length(p-uB[i].xy)-uB[i].z,uK);
  gl_FragColor=vec4(uCol,1.)*(1.-smoothstep(-.75,.75,D*uDpr));
}`;

  /* Bridge: two end drops, two threads growing towards each other, one drop travelling across */
  const BRIDGE = COMMON + `
uniform vec4 uEnds;  /* start, end, end drop radius, cross axis position */
uniform vec4 uTips;  /* tip a, tip b, thread radius, tip radius */
uniform vec3 uRun;   /* position and radius of the travelling drop, softness of the joint */
uniform float uVert,uK; uniform vec3 uCol;
float cap(vec2 p,float a,float b,float r){return length(vec2(p.x-clamp(p.x,min(a,b),max(a,b)),p.y))-r;}
void main(){
  vec2 p=pos(); if(uVert>.5)p=p.yx;
  p.y-=uEnds.w;
  float a=csmin(length(p-vec2(uEnds.x,0.))-uEnds.z,cap(p,uEnds.x,uTips.x,uTips.z),uK);
  float b=csmin(length(p-vec2(uEnds.y,0.))-uEnds.z,cap(p,uEnds.y,uTips.y,uTips.z),uK);
  a=csmin(a,length(p-vec2(uTips.x,0.))-uTips.w,uRun.z*.6);
  b=csmin(b,length(p-vec2(uTips.y,0.))-uTips.w,uRun.z*.6);
  float D=csmin(a,b,uRun.z*.5);
  if(uRun.y>.4) D=csmin(D,length(p-vec2(uRun.x,0.))-uRun.y,uK*.8);
  gl_FragColor=vec4(uCol,1.)*(1.-smoothstep(-.75,.75,D*uDpr));
}`;

  function Layer(canvas, frag, maxDpr) {
    const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('no webgl');
    const sh = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader');
      return s;
    };
    const pr = gl.createProgram();
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, frag));
    gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr) || 'link');
    gl.useProgram(pr);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(pr, 'a');
    gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const u = {};
    const at = n => (n in u ? u[n] : (u[n] = gl.getUniformLocation(pr, n)));
    const me = {
      gl, canvas, w: 0, h: 0,
      resize() {
        const dpr = Math.min(window.devicePixelRatio || 1, maxDpr || 2);
        const w = canvas.clientWidth, h = canvas.clientHeight;
        const W = Math.max(1, Math.round(w * dpr)), H = Math.max(1, Math.round(h * dpr));
        if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
        me.w = w; me.h = h;
        gl.viewport(0, 0, W, H);
        me.f('uRes', w, h); me.f('uDpr', dpr);
      },
      f(n, ...v) { gl['uniform' + v.length + 'f'](at(n), ...v); },
      fv(n, size, arr) { gl['uniform' + size + 'fv'](at(n), arr); },
      texture(img) {
        gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
        gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
        for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      },
      draw() { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLES, 0, 3); }
    };
    return me;
  }

  /* Opened straight from disk, the browser refuses photographs as textures.
     js/textures.js carries the two of them inline and is only loaded in that case. */
  let inline;
  function load(src) {
    const get = s => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = s; });
    if (location.protocol !== 'file:') return get(src);
    inline = inline || new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'js/textures.js'; s.onload = ok; s.onerror = no; document.head.append(s); });
    return inline.then(() => get(window.TEXTURES[src]));
  }

  window.Goo = { Layer, load, HERO, DISCS, FLAT, BRIDGE };
})();
