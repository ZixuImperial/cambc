// A small WebGL renderer for the map. The scene is a list of textured, tinted quads kept on the graphics card;
// a frame is two draw calls (ground, then everything standing on it), whatever the zoom and however much grass.
(function () {
  var VS = [
    "attribute vec2 aPos; attribute vec2 aUV; attribute vec4 aCol; attribute vec4 aAnim;",   // aAnim: sway height, column, bob, kind
    "uniform vec3 uView; uniform vec2 uRes; uniform vec2 uScene; uniform float uTime; uniform float uBreeze; uniform float uFar; uniform float uTokMin;",
    "varying vec2 vUV; varying vec4 vCol; varying vec2 vScene; varying float vGrass;",
    "void main() {",
    "  vec2 p = aPos; float kind = aAnim.w;",
    "  if (kind > 2.5) { p += aAnim.xy * max(1.0, uTokMin / (aAnim.z * uView.x)); }",            // a token: drawn round its centre, never smaller than a set size on screen
    "  else {",
    "    p.x += (0.07 * sin(-aAnim.y * 0.55) + uBreeze * 0.07 * (sin(uTime * 6.98 - aAnim.y * 0.55) - sin(-aAnim.y * 0.55))) * aAnim.x;", // one lean per column: a wave crossing the map
    "    p.y -= uBreeze * aAnim.z * sin(uTime * 2.6);",                                       // the altar bobs
    "  }",
    "  vec2 s = p * uView.x + uView.yz;",
    "  vec2 ndc = vec2(s.x / uRes.x * 2.0 - 1.0, 1.0 - s.y / uRes.y * 2.0);",
    "  if ((kind > 0.5 && kind < 1.5 && uFar > 0.5) || (kind > 2.5 && uFar < 0.5)) ndc = vec2(3.0, 3.0);", // 1: close-up only, 3: far only
    "  gl_Position = vec4(ndc, 0.0, 1.0); vUV = aUV; vCol = aCol; vScene = p / uScene; vGrass = (kind > 1.5 && kind < 2.5) ? 1.0 : 0.0;",
    "}"].join("\n");
  var FS = [
    "precision mediump float;",
    "uniform sampler2D uTex; uniform sampler2D uMask; uniform float uWindow;",
    "varying vec2 vUV; varying vec4 vCol; varying vec2 vScene; varying float vGrass;",
    "void main() {",
    "  vec4 c = texture2D(uTex, vUV) * vCol;",
    "  if (vGrass > 0.5) c *= 1.0 - uWindow * texture2D(uMask, vScene).r;",                  // grass turns see-through around what stands in it
    "  gl_FragColor = c;",
    "}"].join("\n");

  function Batch() { this.v = []; this.i = []; this.n = 0; }
  // Four corners clockwise from top-left, a texture rectangle [u0, v0, u1, v1], a premultiplied colour, and optional
  // per-corner sway heights, the map column, a bob amount and a kind (0 always, 1 close-up only, 2 grass, 3 far only).
  Batch.prototype.quad = function (p0, p1, p2, p3, uv, col, sway, column, bob, kind) {
    var v = this.v, n = this.n, s = sway || [0, 0, 0, 0], c = column || 0, b = bob || 0, k = kind || 0;
    v.push(p0[0], p0[1], uv[0], uv[1], col[0], col[1], col[2], col[3], s[0], c, b, k,
           p1[0], p1[1], uv[2], uv[1], col[0], col[1], col[2], col[3], s[1], c, b, k,
           p2[0], p2[1], uv[2], uv[3], col[0], col[1], col[2], col[3], s[2], c, b, k,
           p3[0], p3[1], uv[0], uv[3], col[0], col[1], col[2], col[3], s[3], c, b, k);
    this.i.push(n, n + 1, n + 2, n, n + 2, n + 3); this.n = n + 4;
  };
  // A far-view token: its centre, its radius in scene pixels, and how far the picture reaches each way in radii [left, top, right, bottom].
  Batch.prototype.token = function (c, rad, uv, ext) {
    var v = this.v, n = this.n, xs = [-ext[0], ext[2], ext[2], -ext[0]], ys = [-ext[1], -ext[1], ext[3], ext[3]], us = [uv[0], uv[2], uv[2], uv[0]], vs = [uv[1], uv[1], uv[3], uv[3]];
    for (var k = 0; k < 4; k++) v.push(c[0], c[1], us[k], vs[k], 1, 1, 1, 1, xs[k] * rad, ys[k] * rad, rad, 3);
    this.i.push(n, n + 1, n + 2, n, n + 2, n + 3); this.n = n + 4;
  };
  Batch.prototype.rect = function (x0, y0, x1, y1, uv, col, kind) { this.quad([x0, y0], [x1, y0], [x1, y1], [x0, y1], uv, col, null, 0, 0, kind); };
  Batch.prototype.line = function (a, b, w, uv, col) { // a straight stroke of width w, as a thin quad
    var dx = b[0] - a[0], dy = b[1] - a[1], l = Math.sqrt(dx * dx + dy * dy) || 1, nx = -dy / l * w / 2, ny = dx / l * w / 2;
    this.quad([a[0] + nx, a[1] + ny], [b[0] + nx, b[1] + ny], [b[0] - nx, b[1] - ny], [a[0] - nx, a[1] - ny], uv, col);
  };

  function create(canvas) {
    var gl = null;
    try { gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: true, powerPreference: "high-performance" }); } catch (e) { gl = null; }
    if (!gl || !gl.getExtension("OES_element_index_uint")) return null;
    // Some browsers offer WebGL with no graphics card behind it (drawn on the processor). That is slower than plain
    // 2D drawing, so the caller is told and can decline.
    var info = gl.getExtension("WEBGL_debug_renderer_info"), name = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    var software = /swiftshader|llvmpipe|software|basic render|softpipe/i.test(name);
    var aniso = gl.getExtension("EXT_texture_filter_anisotropic") || gl.getExtension("WEBKIT_EXT_texture_filter_anisotropic");
    function sh(type, src) { var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null; }
    var vs = sh(gl.VERTEX_SHADER, VS), fs = sh(gl.FRAGMENT_SHADER, FS); if (!vs || !fs) return null;
    var pr = gl.createProgram(); gl.attachShader(pr, vs); gl.attachShader(pr, fs); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return null;
    gl.useProgram(pr);
    var loc = {}, A = ["aPos", "aUV", "aCol", "aAnim"], U = ["uView", "uRes", "uScene", "uTime", "uBreeze", "uFar", "uTex", "uMask", "uWindow", "uTokMin"];
    A.forEach(function (n) { loc[n] = gl.getAttribLocation(pr, n); }); U.forEach(function (n) { loc[n] = gl.getUniformLocation(pr, n); });
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.disable(gl.DEPTH_TEST);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    var lost = false, scene = null, owned = [];
    canvas.addEventListener("webglcontextlost", function (e) { e.preventDefault(); lost = true; });

    function texture(src, mip) {
      var t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); owned.push(function () { gl.deleteTexture(t); });
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      if (mip) { gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); }
      if (mip && aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT))); // keeps the tilted ground sharp towards the back, where the card supports it
      else gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      return t;
    }
    function mesh(batch) {
      var vb = gl.createBuffer(), ib = gl.createBuffer(); owned.push(function () { gl.deleteBuffer(vb); gl.deleteBuffer(ib); });
      gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(batch.v), gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(batch.i), gl.STATIC_DRAW);
      return { vb: vb, ib: ib, count: batch.i.length };
    }
    function draw(m, tex) {
      if (!m.count) return;
      gl.bindBuffer(gl.ARRAY_BUFFER, m.vb); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ib);
      var st = 48; // 12 floats a corner
      gl.enableVertexAttribArray(loc.aPos); gl.vertexAttribPointer(loc.aPos, 2, gl.FLOAT, false, st, 0);
      gl.enableVertexAttribArray(loc.aUV); gl.vertexAttribPointer(loc.aUV, 2, gl.FLOAT, false, st, 8);
      gl.enableVertexAttribArray(loc.aCol); gl.vertexAttribPointer(loc.aCol, 4, gl.FLOAT, false, st, 16);
      gl.enableVertexAttribArray(loc.aAnim); gl.vertexAttribPointer(loc.aAnim, 4, gl.FLOAT, false, st, 32);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_INT, 0);
    }
    return {
      Batch: Batch, renderer: name, software: software,
      get lost() { return lost; },
      // s: { ground: Batch, standing: Batch, groundTex, atlas, mask (canvases; ground and atlas are power-of-two), w, h (scene size) }
      setScene: function (s) {
        owned.forEach(function (f) { f(); }); owned = [];
        scene = { g: mesh(s.ground), st: mesh(s.standing), gt: texture(s.groundTex, true), at: texture(s.atlas, true), mk: texture(s.mask, false), w: s.w, h: s.h, quads: (s.ground.n + s.standing.n) / 4 };
        return scene.quads;
      },
      // view: { w, h (device pixels), scale, tx, ty }; time in seconds
      render: function (view, time, far, breeze) {
        if (lost || !scene) return false;
        if (canvas.width !== view.w || canvas.height !== view.h) { canvas.width = view.w; canvas.height = view.h; }
        gl.viewport(0, 0, view.w, view.h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
        gl.useProgram(pr);
        gl.uniform3f(loc.uView, view.scale, view.tx, view.ty); gl.uniform2f(loc.uRes, view.w, view.h); gl.uniform2f(loc.uScene, scene.w, scene.h);
        gl.uniform1f(loc.uTime, time); gl.uniform1f(loc.uBreeze, breeze ? 1 : 0); gl.uniform1f(loc.uFar, far ? 1 : 0); gl.uniform1f(loc.uWindow, far ? 0 : 0.5); gl.uniform1f(loc.uTokMin, 13 * view.w / (canvas.clientWidth || view.w));
        gl.uniform1i(loc.uTex, 0); gl.uniform1i(loc.uMask, 1);
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, scene.mk);
        draw(scene.g, scene.gt); draw(scene.st, scene.at);
        return true;
      }
    };
  }
  window.NovaGL = { create: create, Batch: Batch };
})();
