// THE LUNA: 3D magazine. Plain WebGL2, no libraries.
{
const PAGES = 30, SHEETS = PAGES / 2, HY = 297 / 210 / 2;   // page width = 1, half height
const $ = id => document.getElementById(id), cv = $('stage');
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, t) => a + (b - a) * t;
const smooth = t => t * t * (3 - 2 * t);
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const pad = n => String(n).padStart(2, '0');
const src = (n, kind) => window.MAG ? (kind === 'large' ? null : MAG[kind][n - 1]) : `${kind}/${pad(n)}.jpg`;
// background music: the note button turns it on and off with a short fade
{
  const a = $('bgm'), b = $('music'), LOUD = .55; let on = false, t = 0;
  const fade = (to, done) => { clearInterval(t); t = setInterval(() => { const v = a.volume + Math.sign(to - a.volume) * .03; if (Math.abs(to - v) < .04) { a.volume = to; clearInterval(t); done && done(); } else a.volume = clamp(v); }, 30); };
  const show = v => { on = v; b.setAttribute('aria-pressed', v); b.title = v ? '배경음악 끄기' : '배경음악 켜기'; };
  a.volume = 0;
  b.onclick = () => { if (on) { show(false); fade(0, () => a.pause()); } else { show(true); a.play().then(() => fade(LOUD)).catch(e => { if (e.name !== 'AbortError') show(false); }); } };
  document.addEventListener('visibilitychange', () => { if (!on) return; if (document.hidden) a.pause(); else a.play().catch(() => show(false)); });
}
const gl = cv.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });

if (!gl) {                                   // very old browser: plain page images
  $('plain').hidden = false; $('turn').hidden = cv.hidden = true;
  $('plain').innerHTML = Array.from({ length: PAGES }, (_, i) => `<img loading="lazy" src="${src(i + 1, 'pages')}" alt="${i + 1}쪽">`).join('');
} else start();

function start() {
const touch = matchMedia('(pointer:coarse)').matches;

/* ---------- shaders ---------- */
const VS = `#version 300 es
layout(location=0) in vec3 P; layout(location=1) in vec3 N; layout(location=2) in vec2 U;
uniform mat4 VP, LP; out vec3 p, n; out vec4 l; out vec2 u;
void main(){ p=P; n=N; u=U; l=LP*vec4(P+N*.0,1.); gl_Position=VP*vec4(P,1.); }`;
const FS = `#version 300 es
precision highp float; precision highp sampler2D;
in vec3 p, n; in vec4 l; in vec2 u; out vec4 o;
uniform sampler2D front, back, depthMap, hide; uniform int mode, taps; uniform vec3 eye, L, ground; uniform vec2 span; uniform float gutter;
float ign(vec2 c){ return fract(52.9829189*fract(dot(c,vec2(.06711056,.00583715)))); }
vec2 disk(int i,int c,float r){ float a=float(i)*2.39996+r*6.2832; return sqrt((float(i)+.5)/float(c))*vec2(cos(a),sin(a)); }
float shade(float bias){
  vec3 c=l.xyz*.5+.5; if(any(lessThan(c,vec3(0)))||any(greaterThan(c,vec3(1)))) return 1.;
  float r=ign(gl_FragCoord.xy), sum=0., cnt=0.; c.z-=bias;
  int m=taps>20?18:7; for(int i=0;i<m;i++){ float d=texture(depthMap,c.xy+disk(i,m,r)*.035).r; if(d<c.z){sum+=d;cnt++;} }
  if(cnt<.5) return 1.;
  float w=clamp((c.z-sum/cnt)*6.*.065,.0012,.04), s=0.;
  for(int i=0;i<taps;i++) s+=step(c.z,texture(depthMap,c.xy+disk(i,taps,r)*w).r);
  return s/float(taps);
}
void main(){
  vec3 V=normalize(eye-p), N=normalize(n), col; float amb=.6, gloss=0.;
  if(mode==2){
    float y=abs(p.y)-${HY.toFixed(4)}, dl=length(max(vec2(max(-1.-p.x,p.x),y),0.)), dr=length(max(vec2(max(-p.x,p.x-1.),y),0.));
    float s=shade(.0012);
    float pool=1.06-.17*smoothstep(.3,3.2,length(p.xy-vec2(-.7,.8)));
    vec4 g=texture(hide,p.xy*1.6), g2=texture(hide,mat2(.8,.6,-.6,.8)*p.xy*1.13+.31);   // flat, fine-grained leather like the bag on page 16
    vec3 T=normalize(vec3((g.xy-.5)*1.05+(g2.xy-.5)*.4,1.));
    float lamp=mix(1.,dot(T,L)/L.z,.85), tone=mix(.8,1.05,g.z)*mix(.93,1.02,g2.z);
    float nh=max(dot(T,normalize(V+L)),0.), sheen=(pow(nh,60.)*.2+pow(nh,14.)*.03)*s;
    col=(ground*pool*lamp*tone+vec3(1.,.6,.57)*sheen)*mix(.6,1.,s)*(1.-.22*max(span.x*exp(-dl*16.),span.y*exp(-dr*16.)));
    col+=(ign(gl_FragCoord.xy)-.5)/200.;
    o=vec4(col,1.); return;
  }
  if(mode==1){
    float w=fwidth(u.y), line=smoothstep(.25,.0,abs(fract(u.y)-.5));
    col=vec3(.955,.95,.945)*(1.-.26*mix(line,.35,clamp(w*1.6,0.,1.)));
    float k=max(dot(N,L),0.); o=vec4(col*(.66+.36*k/L.z*shade(.002)),1.); return;
  }
  if(gl_FrontFacing) col=texture(front,u).rgb; else { N=-N; col=texture(back,vec2(1.-u.x,u.y)).rgb; }
  float nl=dot(N,L), s=shade(.0016+.004*(1.-abs(nl)));
  float lit=nl>0.?min(nl/L.z,1.12)*s:0.;
  float thru=nl<0.?-nl*.16:0.;
  float k=amb+(1.-amb)*lit+thru;
  k*=mix(1.,mix(.66,1.,smoothstep(0.,.075,u.x)),gutter);
  vec3 H=normalize(V+L); gloss=pow(max(dot(N,H),0.),46.)*.1*s*step(0.,nl);
  o=vec4(col*k+gloss,1.);
}`;
const DS = `#version 300 es
precision mediump float; void main(){}`;
function program(v, f) {
  const p = gl.createProgram();
  for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) {
    const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h);
    if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(h));
    gl.attachShader(p, h);
  }
  gl.linkProgram(p);
  const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const a = gl.getActiveUniform(p, i).name; u[a] = gl.getUniformLocation(p, a); }
  return { p, u };
}
const main = program(VS, FS), deep = program(VS, DS);
// bag leather, drawn once into a repeating tile: xy = slope, z = height
const HIDE = `#version 300 es
precision highp float; uniform vec2 size; out vec4 o; const float C=90.;
vec2 h2(vec2 p){ p=mod(p,C); return fract(sin(vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3))))*43758.5453); }
float hash(vec2 p,vec2 m){ return fract(sin(dot(mod(p,m),vec2(41.3,289.1)))*45758.5); }
float n1(vec2 p,vec2 m){ vec2 i=floor(p),f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.); vec2 e=vec2(1,0);
  return mix(mix(hash(i,m),hash(i+e,m),f.x),mix(hash(i+e.yx,m),hash(i+1.,m),f.x),f.y); }
float grain(vec2 u){ vec2 p=u*C; p+=.9*(vec2(n1(u*30.,vec2(30)),n1(u*30.+7.,vec2(30)))-.5)+.35*(vec2(n1(p,vec2(C)),n1(p+9.,vec2(C)))-.5);
  vec2 i=floor(p),f=fract(p); float a=9.,b=9.;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y),r=g+h2(i+g)-f; float d=length(r); if(d<a){b=a;a=d;} else b=min(b,d); }
  float e=1.-pow(1.-clamp((b-a)/.5,0.,1.),2.), deep=.62+.38*n1(u*22.+3.,vec2(22));   // creases fade in and out
  return mix(1.,e,deep)-.12*n1(u*180.,vec2(180)); }
void main(){ vec2 u=gl_FragCoord.xy/size,e=vec2(1.2/size.x,0.); float h=grain(u);
  vec2 d=vec2(grain(u+e.xy)-grain(u-e.xy),grain(u+e.yx)-grain(u-e.yx));
  o=vec4(clamp(.5-d*.5,0.,1.),clamp(h,0.,1.),1.)+(hash(gl_FragCoord.xy,vec2(997))-.5)/255.; }`;

/* ---------- geometry ---------- */
const NX = 60, NY = 22, S = Array.from({ length: NX + 1 }, (_, i) => (i / NX) ** 1.45);
const grid = []; for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i, b = a + NX + 1; grid.push(a, b, a + 1, a + 1, b, b + 1); }
const wallIdx = []; for (const [o, c] of [[0, NY], [(NY + 1) * 2, NX], [(NY + 1 + NX + 1) * 2, NX]]) for (let i = 0; i < c; i++) { const a = o + i * 2; wallIdx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
function mesh(verts, idx) {
  const m = { vao: gl.createVertexArray(), buf: gl.createBuffer(), data: new Float32Array(verts * 8), n: idx.length };
  gl.bindVertexArray(m.vao); gl.bindBuffer(gl.ARRAY_BUFFER, m.buf); gl.bufferData(gl.ARRAY_BUFFER, m.data.byteLength, gl.DYNAMIC_DRAW);
  [[0, 3, 0], [1, 3, 12], [2, 2, 24]].forEach(([i, c, o]) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, c, gl.FLOAT, false, 32, o); });
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
  return m;
}
const upload = m => { gl.bindBuffer(gl.ARRAY_BUFFER, m.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, m.data); };
const pool = [], sheetMesh = i => pool[i] ||= mesh((NX + 1) * (NY + 1), grid);
const walls = [0, 1].map(() => mesh((NY + 1 + (NX + 1) * 2) * 2, wallIdx));
const table = mesh(4, [0, 1, 2, 2, 1, 3]);
[[-14, -14], [14, -14], [-14, 14], [14, 14]].forEach(([x, y], i) => table.data.set([x, y, -.0015, 0, 0, 1, 0, 0], i * 8)); upload(table);

const THICK = .0025;                       // paper thickness, a little heavier than real so the stack reads
const LEAD = .36, SKEW = .2;
// slope of a resting page: steep out of the fold, a soft belly, then flat
function restSlope(x, m, open) {
  const b = (.007 + .02 * m / SHEETS) * open, w = .17;
  return THICK * m / .035 * Math.exp(-x / .035) + b / w * (1 - x / w) * Math.exp(1 - x / w);
}
// one row of a sheet. k: sheet number, p: how far it has turned, v: row 0..1
function row(k, p, v, grip, open, out) {
  const d0 = SKEW * Math.abs(v - grip), q = p * (1 + LEAD + SKEW);
  let x = 0, z = .0004 + .00006 * mix(SHEETS - k, k + 1, p), px = 0;
  out[0] = 0; out[1] = z;
  for (let i = 1; i <= NX; i++) {
    const s = (S[i] + px) / 2, ds = S[i] - px; px = S[i];
    const t = smooth(clamp(q - LEAD * (1 - s) - d0));
    const a = mix(Math.atan(restSlope(s, SHEETS - k, open[1])), Math.PI - Math.atan(restSlope(s, k + 1, open[0])), t);
    x += Math.cos(a) * ds; z += Math.sin(a) * ds;
    out[i * 2] = x; out[i * 2 + 1] = z;
  }
}
const line = new Float32Array((NX + 1) * 2);
function shape(m, k, p, grip, open) {
  const D = m.data, W = NX + 1, flat = p === 0 || p === 1;
  for (let j = 0; j <= NY; j++) {
    const v = j / NY; if (!flat || !j) row(k, p, v, grip, open, line);
    for (let i = 0; i < W; i++) { const o = (j * W + i) * 8; D[o] = line[i * 2]; D[o + 1] = HY * (1 - 2 * v); D[o + 2] = line[i * 2 + 1]; D[o + 6] = S[i]; D[o + 7] = v; }
  }
  for (let j = 0; j <= NY; j++) for (let i = 0; i < W; i++) {
    const a = (j * W + Math.max(i - 1, 0)) * 8, b = (j * W + Math.min(i + 1, NX)) * 8, c = (Math.max(j - 1, 0) * W + i) * 8, d = (Math.min(j + 1, NY) * W + i) * 8;
    const ux = D[b] - D[a], uz = D[b + 2] - D[a + 2], wx = D[c] - D[d], wy = D[c + 1] - D[d + 1], wz = D[c + 2] - D[d + 2];
    let nx = -uz * wy, ny = uz * wx - ux * wz, nz = ux * wy; const h = Math.hypot(nx, ny, nz) || 1, o = (j * W + i) * 8;
    D[o + 3] = nx / h; D[o + 4] = ny / h; D[o + 5] = nz / h;
  }
  upload(m);
}
function wall(w, top, sheets) {
  const T = top.data, D = w.data, W = NX + 1; let o = 0;
  const put = (i, nx, ny) => { for (const e of [1, 0]) { D.set([T[i], T[i + 1], e ? T[i + 2] : 0, nx, ny, 0, 0, e * sheets], o); o += 8; } };
  for (let j = 0; j <= NY; j++) put((j * W + NX) * 8, Math.sign(T[NX * 8]), 0);
  for (let i = 0; i < W; i++) put(i * 8, 0, 1);
  for (let i = 0; i < W; i++) put((NY * W + i) * 8, 0, -1);
  upload(w);
}

/* ---------- page images ---------- */
const aniso = gl.getExtension('EXT_texture_filter_anisotropic'), tex = new Map(), busy = new Set();
const blank = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, blank); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([236, 233, 234, 255]));
async function load(n, kind, again = 2) {
  const key = kind + n; if (n < 1 || n > PAGES || tex.has(key) || busy.has(key)) return;
  const url = src(n, kind); if (!url) return; busy.add(key);
  try {
    const im = new Image(); im.src = url; await im.decode();
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(16, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    tex.set(key, t); wake();
  } catch (e) { if (again) setTimeout(() => load(n, kind, again - 1), 800); else console.warn('page image', n, kind, e); }
  busy.delete(key);
}
const hide = (() => {
  const q = 1024, t = gl.createTexture(), p = program(`#version 300 es
void main(){ gl_Position=vec4(vec2(gl_VertexID&1,gl_VertexID>>1)*4.-1.,0.,1.); }`, HIDE), f = gl.createFramebuffer(), v = gl.createVertexArray();
  gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 11, gl.RGBA8, q, q);
  gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
  gl.viewport(0, 0, q, q); gl.useProgram(p.p); gl.uniform2f(p.u.size, q, q); gl.bindVertexArray(v); gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(f); gl.bindTexture(gl.TEXTURE_2D, t); gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);   // wraps by default
  if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
  return t;
})();
const pageTex = n => tex.get('large' + n) || tex.get('pages' + n) || tex.get('thumbs' + n) || blank;
function stock() {                          // keep nearby pages on the GPU, drop the rest
  const l = cur * 2, r = l + 1, want = [r, l, r + 1, r + 2, l - 1, l - 2, r + 3, r + 4];
  for (const key of tex.keys()) { const n = +key.replace(/\D/g, ''), far = Math.abs(n - l - .5);
    if ((key.startsWith('pages') && far > 9) || (key.startsWith('large') && far > 1)) { gl.deleteTexture(tex.get(key)); tex.delete(key); } }
  (async () => { const c = cur; for (const n of want) { if (c !== cur) return; while (n !== l && n !== r && flights.some(f => !f.hover)) { await new Promise(q => setTimeout(q, 120)); if (c !== cur) return; } await load(n, 'pages'); } })();
}
let sharpT; const sharpen = () => { clearTimeout(sharpT); sharpT = setTimeout(() => {   // finest images once the page rests
  if (flights.some(f => !f.hover)) return; const px = 2 * HY * pxPerUnit() * dpr;
  if (px > 1750 && (!touch || zoomGoal > 1)) { load(cur * 2, 'large'); load(cur * 2 + 1, 'large'); } }, 350); };

/* ---------- state ---------- */
let cur = 0, flights = [], W = 1, H = 1, dpr = 1;
const yaw = 0, tilt = 0;                    // always seen straight from above
let zoom = 1, zoomGoal = 1, pan = [0, 0], panGoal = [0, 0];
let look = .5, reach = 2, drag = null, dirty = true;
const flightOf = k => flights.find(f => f.k === k);
function flight(k, p) { let f = flightOf(k); if (!f) { f = { k, p, v: 0, goal: p, grip: .85, wait: 0 }; flights.push(f); flights.sort((a, b) => a.k - b.k); } return f; }
const lo = () => flights.length ? flights[0].k : cur, hi = () => flights.length ? flights[flights.length - 1].k + 1 : cur;
const turned = () => lo() + flights.reduce((s, f) => s + f.p, 0);

function go(t, grip = .85) {
  magnify(0);
  t = clamp(t, 0, SHEETS); const d = Math.sign(t - cur); if (!d) return;
  const list = []; for (let k = cur; k !== t; k += d) list.push(d > 0 ? k : k - 1);
  const gap = Math.min(.11, .9 / list.length);
  list.forEach((k, i) => { const f = flight(k, d > 0 ? 0 : 1); f.goal = d > 0 ? 1 : 0; f.hover = f.held = false; f.wait = i * gap; f.grip = grip; });
  cur = t;
  settle();
}
function step(d, grip) {
  if (zoomGoal > 1) setZoom(1);
  go(cur + d, grip);
}
function settle() {
  const l = cur * 2, r = l + 1;
  $('prev').disabled = cur === 0; $('next').setAttribute('aria-label', cur === SHEETS ? '처음부터 다시 보기' : '다음 페이지'); $('next').classList.toggle('again', cur === SHEETS);
  const read = [l, r].filter(n => n > 0 && n <= PAGES);
  $('live').textContent = read.map(n => `${n}쪽. ${PAGE_TEXT[n - 1]}`).join(' ');
  try { history.replaceState(null, '', cur ? '#' + l : location.pathname + location.search); } catch {}
  stock(); sharpen(); wake();
}

/* ---------- camera ---------- */
const FOV = .5, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let i = 0; i < 4; i++) s += a[i * 4 + r] * b[c * 4 + i]; o[c * 4 + r] = s; } return o; };
const viewM = (x, y, z, e) => [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, e), -dot(y, e), -dot(z, e), 1];
let cam = null;
const bars = () => [W < 640 ? 64 : 46, 72];  // px kept clear above and below
function camera(dist, y = yaw, t = tilt, x = look + pan[0], py = pan[1]) {
  const dir = [Math.sin(y) * Math.sin(t), -Math.cos(y) * Math.sin(t), Math.cos(t)], right = [Math.cos(y), Math.sin(y), 0], up = cross(dir, right);
  const eye = [x + dir[0] * dist, py + dir[1] * dist, dir[2] * dist], f = 1 / Math.tan(FOV / 2), [a, b] = bars(), n = .05, far = 40;
  const P = [f * H / W, 0, 0, 0, 0, f, 0, 0, 0, -(b - a) / H, (far + n) / (n - far), -1, 0, 0, 2 * far * n / (n - far), 0];
  return { VP: mul(P, viewM(right, up, dir, eye)), eye, dir, right, up, dist };
}
const project = (c, x, y, z) => { const m = c.VP, w = m[3] * x + m[7] * y + m[11] * z + m[15]; return [(m[0] * x + m[4] * y + m[8] * z + m[12]) / w * .5 * W + W / 2, H / 2 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w * .5 * H]; };
function fit(T, x) {                         // distance at which the open part fills the free area
  const a = -Math.min(T, 1), b = 1 - Math.max(0, T - SHEETS + 1), [tb, bb] = bars(), m = W < 640 ? 14 : 34;
  let n = .8, f = 16;
  for (let i = 0; i < 18; i++) { const d = (n + f) / 2, c = camera(d, yaw, tilt, x, 0);
    const ok = [[a, -HY], [b, -HY], [a, HY], [b, HY]].every(([X, Y]) => { const q = project(c, X, Y, .03); return q[0] > m && q[0] < W - m && q[1] > tb && q[1] < H - bb; });
    ok ? f = d : n = d; }
  return f;
}
const pxPerUnit = () => cam ? H / 2 / Math.tan(FOV / 2) / cam.dist : 400;
function ground(x, y, c = cam, z = .02) {    // screen point to a point on the magazine
  const f = Math.tan(FOV / 2), [a, b] = bars(), nx = (x / W * 2 - 1) * f * W / H, ny = (1 - y / H * 2 - (b - a) / H) * f;
  const d = [0, 1, 2].map(i => c.right[i] * nx + c.up[i] * ny - c.dir[i]), t = (z - c.eye[2]) / d[2];
  return [c.eye[0] + d[0] * t, c.eye[1] + d[1] * t];
}

/* ---------- drawing ---------- */
const GROUND = [0x6a, 0x1f, 0x2b].map(v => v / 255);   // same as --ground in style.css
const SM = touch ? 1024 : 2048, shadowTex = gl.createTexture(), fbo = gl.createFramebuffer();
gl.bindTexture(gl.TEXTURE_2D, shadowTex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SM, SM);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadowTex, 0); gl.drawBuffers([gl.NONE]);
const norm = a => { const h = Math.hypot(...a); return a.map(v => v / h); }, SUN = norm([-.5, .56, 1.25]);
const sx = norm(cross([0, 1, 0], SUN)), sy = cross(SUN, sx), LP = mul([.5, 0, 0, 0, 0, .5, 0, 0, 0, 0, -1 / 3, 0, 0, 0, 0, 1], viewM(sx, sy, SUN, [0, 0, 0]));
const open = [0, 0];
let sharp = 1, pace = 1.5, slow = 0;       // pixels per point: full at rest, lighter in motion
function resolution(v) { v = Math.min(v, dpr); if (v === sharp) return; sharp = v; cv.width = Math.round(W * v); cv.height = Math.round(H * v); }
function draw(moving) {
  resolution(moving ? pace : dpr);
  const T = turned(), a = lo(), b = hi(); open[0] = smooth(clamp(SHEETS - T)); open[1] = smooth(clamp(T));
  const jobs = []; let i = 0;
  const add = (k, p, grip, stack) => { const m = sheetMesh(i++); shape(m, k, p, grip, open); jobs.push({ m, k }); if (stack) { wall(walls[stack - 1], m, p ? k + 1 : SHEETS - k); jobs.push({ m: walls[stack - 1], k: -1 }); } };
  if (a > 0) add(a - 1, 1, .5, 1);
  if (b < SHEETS) add(b, 0, .5, 2);
  for (const f of flights) add(f.k, f.p, f.grip, 0);

  gl.enable(gl.DEPTH_TEST);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, SM, SM); gl.clear(gl.DEPTH_BUFFER_BIT);
  gl.useProgram(deep.p); gl.uniformMatrix4fv(deep.u.VP, false, LP);
  for (const j of jobs) { gl.bindVertexArray(j.m.vao); gl.drawElements(gl.TRIANGLES, j.m.n, gl.UNSIGNED_SHORT, 0); }

  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, cv.width, cv.height); gl.clearColor(...GROUND, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  const u = main.u; gl.useProgram(main.p);
  gl.uniformMatrix4fv(u.VP, false, cam.VP); gl.uniformMatrix4fv(u.LP, false, LP); gl.uniform3fv(u.eye, cam.eye); gl.uniform3fv(u.L, SUN); gl.uniform3fv(u.ground, GROUND);
  gl.uniform2f(u.span, smooth(clamp((T - .8) * 5)), smooth(clamp((SHEETS - .8 - T) * 5))); gl.uniform1i(u.taps, moving ? 12 : touch ? 20 : 40); gl.uniform1f(u.gutter, Math.min(open[0], open[1]));
  gl.uniform1i(u.front, 0); gl.uniform1i(u.back, 1); gl.uniform1i(u.depthMap, 2); gl.uniform1i(u.hide, 3);
  gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, hide);
  gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, shadowTex);
  for (const j of jobs) {
    gl.uniform1i(u.mode, j.k < 0 ? 1 : 0);
    if (j.k >= 0) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, pageTex(j.k * 2 + 1)); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, pageTex(j.k * 2 + 2)); }
    gl.bindVertexArray(j.m.vao); gl.drawElements(gl.TRIANGLES, j.m.n, gl.UNSIGNED_SHORT, 0);
  }
  gl.uniform1i(u.mode, 2); gl.bindVertexArray(table.vao); gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
  gl.activeTexture(gl.TEXTURE0);
}

/* ---------- motion ---------- */
const probe = new Float32Array((NX + 1) * 2);
function heldX(f, p, g) { row(f.k, p, g.v, g.v, open, probe); const i = g.i * 2; return project(cam, probe[i], HY * (1 - 2 * g.v), probe[i + 1])[0]; }
function follow(f, g) {                      // find the turn that puts the held point under the hand
  let a = 0, b = 1; const x = g.x + g.off;
  for (let i = 0; i < 16; i++) { const m = (a + b) / 2; heldX(f, m, g) > x ? a = m : b = m; }
  return (a + b) / 2;
}
let last = 0, raf = 0;
const wake = () => { dirty = true; if (!raf) { last = 0; raf = requestAnimationFrame(tick); } };
function tick(now) {
  raf = 0; const dt = last ? Math.min((now - last) / 1000, .034) : .016; last = now; let moving = false;
  const ease = (a, b, r) => { const n = a + (b - a) * (1 - Math.exp(-r * dt)); if (Math.abs(b - n) < 1e-4) return b; moving = true; return n; };
  for (const f of flights) {
    if (f.wait > 0) { f.wait -= dt; moving = true; continue; }
    if (f.held && drag?.f !== f) { f.held = false; f.goal = f.k < cur ? 1 : 0; }   // the hand is gone: let the page fall back
    if (f.held) { const n = mix(f.p, follow(f, drag), 1 - Math.exp(-26 * dt)); f.v = mix(f.v, (n - f.p) / dt, .35); f.p = n; f.grip = ease(f.grip, drag.v, 8); moving = true; continue; }
    const w = calm ? 22 : f.hover ? 9 : 5.6; f.v += ((f.goal - f.p) * w * w - 2 * w * f.v) * dt; f.p = clamp(f.p + f.v * dt);
    if (Math.abs(f.goal - f.p) < .0012 && Math.abs(f.v) < .02) { f.p = f.goal; f.v = 0; } else moving = true;
  }
  while (flights.length && flights[0].p === 1 && flights[0].goal === 1 && !flights[0].held) flights.shift();
  while (flights.length && flights.at(-1).p === 0 && flights.at(-1).goal === 0 && !flights.at(-1).held) flights.pop();
  const T = turned(); const aim = .5 * (1 - Math.min(T, 1)) - .5 * Math.max(0, T - SHEETS + 1);
  look = ease(look, aim, 9); zoom = ease(zoom, zoomGoal, 9);
  pan[0] = ease(pan[0], panGoal[0], 14); pan[1] = ease(pan[1], panGoal[1], 14);
  reach = ease(reach, fit(T, look), 9);
  const air = flights.some(f => !f.hover);
  if (air && dt > .021) { if (++slow > 10 && pace > 1) { pace -= .25; slow = 0; } } else if (air) slow = Math.max(0, slow - .5);
  cam = camera(reach / zoom); draw(air && (moving || !!drag));
  if (moving || drag) raf = requestAnimationFrame(tick); else { last = 0; sharpen(); }
}

/* ---------- hands ---------- */
const points = new Map(); let pinch = 0, lift = null;
const hit = (x, y) => { const [gx, gy] = ground(x, y); if (Math.abs(gy) > HY + .02) return 0; return gx > 0 && gx < 1.02 && cur < SHEETS ? 1 : gx < 0 && gx > -1.02 && cur > 0 ? -1 : 0; };
function unlift() { if (lift && lift.hover) { lift.goal = lift.k < cur ? 1 : 0; wake(); } lift = null; }
function hover(x, y) {
  if (zoomGoal > 1) return unlift();
  const s = hit(x, y), [gx, gy] = ground(x, y), k = s > 0 ? cur : cur - 1; cv.classList.toggle('page', !!s); const t = pageAt(x, y); magnify(t, x, y); if (t) return unlift();
  if (!s || Math.abs(gx) < .72 || flights.some(f => !f.hover)) return unlift();
  if (lift && lift.k !== k) unlift();
  lift = flight(k, s > 0 ? 0 : 1); lift.hover = true; lift.goal = s > 0 ? .13 : .87; lift.grip = gy > 0 ? 0 : 1; wake();
}
function grab(e) {
  const d = drag, s = d.side, fwd = s > 0, air = flights.filter(f => !f.hover).at(-1), k = air ? air.k : fwd ? cur : cur - 1;
  const f = flight(k, fwd ? 0 : 1), [gx, gy] = ground(d.x0, d.y0);
  f.hover = false; f.held = true; f.wait = 0; lift = null; d.f = f; d.v = clamp((1 - gy / HY) / 2);
  d.i = air ? NX : S.findIndex(q => q >= clamp(Math.abs(gx), .5, 1)); d.off = 0; d.off = heldX(f, f.p, d) - d.x0;
}
function release(cancel) {
  const d = drag; drag = null; cv.classList.remove('hold'); if (!d || !d.f) return;
  const f = d.f, far = f.p + f.v * .22, on = cancel ? f.k < cur : f.k < cur ? far > .62 : far > .38;
  f.held = false; f.goal = on ? 1 : 0; f.v = clamp(f.v, -5, 5);
  const c = on ? f.k + 1 : f.k; if (c !== cur) { cur = c; settle(); } wake();
}
cv.addEventListener('pointerdown', e => {
  if (e.button || !cam) return; if (drag && !points.size) release(true); if (e.pointerType === 'mouse') { points.clear(); if (drag) release(true); } cv.setPointerCapture(e.pointerId); points.set(e.pointerId, e);
  if (points.size === 2) { release(true); const [a, b] = [...points.values()]; pinch = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) / zoomGoal; return; }
  const s = hit(e.clientX, e.clientY);
  drag = { x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, side: s, mode: zoomGoal > 1.02 ? 'pan' : s ? 'page' : 'table', pan: [...panGoal], cam, far: 0 };
  cv.classList.add('hold');
});
cv.addEventListener('pointermove', e => {
  if (!points.has(e.pointerId)) { if (e.pointerType === 'mouse' && cam) hover(e.clientX, e.clientY); return; }
  if (e.pointerType === 'mouse' && !e.buttons) return up(e);
  points.set(e.pointerId, e);
  if (points.size === 2) { const [a, b] = [...points.values()]; setZoom(Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) / pinch, (a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2); return; }
  const d = drag; if (!d) return; d.x = e.clientX; d.y = e.clientY; const dx = d.x - d.x0, dy = d.y - d.y0; d.far = Math.max(d.far, Math.hypot(dx, dy));
  if (d.far < 6) return; magnify(0);
  if (d.mode === 'table') { if (!d.done && Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) { d.done = true; step(dx < 0 ? 1 : -1); } }
  else if (d.mode === 'pan') { const a = ground(d.x0, d.y0, d.cam), b = ground(d.x, d.y, d.cam); panTo(d.pan[0] + a[0] - b[0], d.pan[1] + a[1] - b[1]); }
  else if (!d.f && !d.done && Math.abs(dx) >= 6) { if (dx * d.side < 0) grab(e); }
  if (d.f) wake();
});
/* ---------- reader: a click on a page dims the room and sets the page's photos on the left, its story on the right ---------- */
const reader = $('reader'); let opened = 0;
let reading = false;                         // the magnifier and the click-to-read only work in reading mode
const lensBtn = $('read');
function readMode(on) { reading = on; lensBtn.setAttribute('aria-pressed', on); document.body.classList.toggle('lensing', on); if (!on) magnify(0); }
lensBtn.onclick = () => readMode(!reading);
function pageAt(x, y) {                     // page under the pointer that has a story; the covers turn instead
  const s = !reading || flights.some(f => !f.hover) ? 0 : hit(x, y), n = s > 0 ? cur * 2 + 1 : cur * 2; return s && STORY[n] ? n : 0;
}
const lens = $('lens'), glass = [...lens.querySelectorAll('img')]; let spread = -1;
function magnify(n, x, y) {                 // a magnifying glass that follows the pointer over the pages
  cv.classList.toggle('text', !!n); lens.classList.toggle('on', !!n); if (!n) return;
  if (spread !== cur) { spread = cur; glass.forEach((g, i) => { const p = cur * 2 + i; g.hidden = p < 1 || p > PAGES; if (!g.hidden) g.src = window.MAG ? MAG.pages[p - 1] : src(p, 'large'); }); }
  const [gx, gy] = ground(x, y), w = pxPerUnit() * 2.1, R = lens.clientWidth / 2;
  lens.style.transform = `translate(${x - R}px,${y - R}px)`;
  glass.forEach((g, i) => { g.style.width = w + 'px'; g.style.transform = `translate(${R - (gx + 1 - i) * w}px,${R - (HY - gy) * w}px)`; });
}
function read(n) {
  magnify(0);
  const t = STORY[n], box = $('story'), add = (tag, text, to = box) => { const e = document.createElement(tag); if (text) e.textContent = text; to.append(e); return e; };
  unlift(); box.replaceChildren(); box.classList.toggle('brief', !t.lead);
  add('h2', t.title).id = 'story-title'; if (t.lead) add('p', t.lead).className = 'lead';
  t.body.forEach(p => add('p', p));
  if (t.notes.length) { const dl = add('dl'); t.notes.forEach(([head, ...rest]) => { const d = add('div', '', dl); add('dt', head, d); rest.forEach(x => add('dd', x, d)); }); }
  const shots = $('shots'); shots.style.setProperty('--r', t.ratio);
  shots.replaceChildren(...t.photos.map(([f, x, y, w, h]) => { const i = new Image(); i.alt = ''; i.src = !window.MAG ? f : f.startsWith('pages') ? MAG.pages[parseInt(f.slice(6)) - 1] : MAG.photos[f]; i.style.cssText = `left:${x}%;top:${y}%;width:${w}%;height:${h}%`; return i; }));
  reader.showModal(); reader.scrollTop = 0; opened = performance.now(); document.body.classList.add('reading'); reader.offsetWidth; reader.classList.add('on');
}
function shut() {
  if (!reader.classList.contains('on') || performance.now() - opened < 350) return;   // ignore the tap that opened it
  reader.classList.remove('on'); document.body.classList.remove('reading'); setTimeout(() => reader.close(), calm ? 0 : 450);
}
reader.addEventListener('cancel', e => { e.preventDefault(); opened = 0; shut(); });
reader.addEventListener('click', () => { if (!String(getSelection()).trim()) shut(); });

const up = e => {
  points.delete(e.pointerId); const d = drag; if (!d) return;
  const n = e.type === 'pointerup' && d.far < 6 && d.mode !== 'table' && pageAt(d.x0, d.y0);
  if (n) { drag = null; cv.classList.remove('hold'); read(n); }
  else if (e.type === 'pointerup' && d.far < 6 && d.mode === 'page') { drag = null; cv.classList.remove('hold'); const g = ground(d.x0, d.y0)[1] > 0 ? .15 : .85; step(d.side, g); }
  else release(e.type === 'pointercancel');
};
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up); cv.addEventListener('lostpointercapture', up);
cv.addEventListener('pointerleave', () => { cv.classList.remove('page'); magnify(0); unlift(); });

function panTo(x, y) { const k = 1 - 1 / zoomGoal, hx = 1; panGoal = [clamp(x, -hx * k - .05, hx * k + .05), clamp(y, -HY * k - .05, HY * k + .05)]; wake(); }
function setZoom(z, x, y) {
  z = clamp(z, 1, 4.5); if (z < 1.04) z = 1; const r = zoomGoal / z;
  let p = [...panGoal]; if (x != null) { const g = ground(x, y); p = [0, 1].map(i => { const c = i ? 0 : look; return g[i] - c - (g[i] - c - panGoal[i]) * r; }); }
  zoomGoal = z; panTo(...p); if (z === 1) panGoal = [0, 0];
  document.body.classList.toggle('zoomed', z > 1); unlift(); sharpen(); wake();
}
let swipe = 0, rest = 0;
cv.addEventListener('wheel', e => { e.preventDefault(); if (!cam) return;
  if (!e.ctrlKey && Math.abs(e.deltaX) > Math.abs(e.deltaY)) { const t = performance.now(); if (t < rest) { rest = Math.max(rest, t + 120); return; } swipe += e.deltaX; if (Math.abs(swipe) > 60) { step(Math.sign(swipe)); swipe = 0; rest = t + 500; } return; }
  setZoom(zoomGoal * Math.exp(-clamp(e.deltaY, -60, 60) * (e.ctrlKey ? .012 : .004)), e.clientX, e.clientY); }, { passive: false });

/* ---------- controls ---------- */
$('prev').onclick = () => step(-1); $('next').onclick = () => cur === SHEETS ? go(0, .5) : step(1);   // last page: read again
addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey || reader.open) return; const k = e.key;
  if (k === 'ArrowRight' || k === 'PageDown') step(1); else if (k === 'ArrowLeft' || k === 'PageUp') step(-1);
  else if (k === 'Home') go(0); else if (k === 'End') go(SHEETS); else if (k === 'Escape') { setZoom(1); readMode(false); } else return; e.preventDefault();
});
function size() {
  W = innerWidth; H = innerHeight; dpr = Math.min(devicePixelRatio || 1, 2); sharp = 0;
  settle();
}
new ResizeObserver(size).observe(document.documentElement);
cv.addEventListener('webglcontextlost', e => { e.preventDefault(); }); cv.addEventListener('webglcontextrestored', () => location.reload());

const at = parseInt(location.hash.slice(1)); if (at > 0 && at <= PAGES) { cur = Math.floor(at / 2); look = cur === 0 ? .5 : cur === SHEETS ? -.5 : 0; }
size();  reach = fit(turned(), look) * (calm ? 1 : 1.25);
(async () => { for (let i = 1; i <= PAGES; i++) load(i, 'thumbs'); })();
Object.assign(window, { magazine: { go, step, setZoom, read, pageAt, state: () => ({ cur, flights: flights.map(f => [f.k, +f.p.toFixed(3)]), textures: tex.size, zoom }) } });
}
}
