/* Campus Wall: a school gable, a folded note and a moon behind clear glass. */
(function () {
  'use strict';

  const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
  const mix = (a, b, t) => a + (b - a) * t;
  function smooth(a, b, value) {
    const t = clamp((value - a) / (b - a));
    return t * t * (3 - 2 * t);
  }
  const WIDTH = 220, HEIGHT = 140, MARGIN = 14;
  // At rest only the paper plane drift and star twinkle animate, so 8 redraws a second look the same as 30.
  const IDLE_FRAME_MS = 1000 / 8 - .5;
  const LIGHT_WIDTH = 72, LIGHT_HEIGHT = 46;

  // Six ink families: paper, olive, midnight, blue-grey, campus pink and lamplight.
  // Each family keeps its chroma until the requested lightness leaves sRGB.
  function makePalette() {
    const bases = ['#f5ecd9', '#8c9a62', '#1b2146', '#7f97b3', '#ff69b4', '#efa02c'];
    const levels = [[.76, .85, .93, .985], [.40, .52, .64, .76], [.17, .25, .33, .44], [.50, .62, .74, .86], [.50, .66, .80, .92], [.50, .66, .80, .92]];
    const linear = value => value <= .04045 ? value / 12.92 : Math.pow((value + .055) / 1.055, 2.4);
    const gamma = value => value <= .0031308 ? value * 12.92 : 1.055 * Math.pow(value, 1 / 2.4) - .055;
    return bases.flatMap((hex, family) => {
      const [r, g, b] = [1, 3, 5].map(i => linear(parseInt(hex.slice(i, i + 2), 16) / 255));
      const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b);
      const m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b);
      const s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
      const a = 1.9779984951 * l - 2.428592205 * m + .4505937099 * s;
      const bb = .0259040371 * l + .7827717662 * m - .808675766 * s;
      return levels[family].map(lightness => {
        let rgb, chroma = 1;
        do {
          const ll = Math.pow(lightness + .3963377774 * a * chroma + .2158037573 * bb * chroma, 3);
          const mm = Math.pow(lightness - .1055613458 * a * chroma - .0638541728 * bb * chroma, 3);
          const ss = Math.pow(lightness - .0894841775 * a * chroma - 1.291485548 * bb * chroma, 3);
          rgb = [4.0767416621 * ll - 3.3077115913 * mm + .2309699292 * ss, -1.2684380046 * ll + 2.6097574011 * mm - .3413193965 * ss, -.0041960863 * ll - .7034186147 * mm + 1.707614701 * ss];
          chroma *= .92;
        } while (rgb.some(value => value < 0 || value > 1) && chroma > .001);
        return rgb.map(value => Math.round(clamp(gamma(Math.max(0, value))) * 255));
      });
    });
  }
  const PALETTE = makePalette();
  // At navbar size the school roof, a paper plane and the moon carry the scene.
  function createRoom() {
    const canvas = document.createElement('canvas');
    canvas.width = WIDTH; canvas.height = HEIGHT;
    const context = canvas.getContext('2d');
    const glowCanvas = document.createElement('canvas');
    glowCanvas.width = LIGHT_WIDTH; glowCanvas.height = LIGHT_HEIGHT;
    const glowContext = glowCanvas.getContext('2d');
    const glowPicture = glowContext.createImageData(LIGHT_WIDTH, LIGHT_HEIGHT);
    const light = new Float32Array(LIGHT_WIDTH * LIGHT_HEIGHT * 3);
    const work = new Float32Array(light.length), soft = new Float32Array(light.length), wide = new Float32Array(light.length);
    const horizontal = new Float32Array(light.length);
    let scale = 1, shiftX = 0, shiftY = 0;

    function rect(x, y, width, height, color) {
      context.fillStyle = color;
      context.fillRect(Math.round(x * scale + shiftX) + MARGIN, Math.round(y * scale + shiftY) + MARGIN, Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
    }
    function ellipse(x, y, rx, ry, color) {
      for (let row = -ry; row <= ry; row++) {
        const span = Math.floor(rx * Math.sqrt(Math.max(0, 1 - row * row / (ry * ry))));
        rect(x - span, y + row, span * 2 + 1, 1, color);
      }
    }
    function line(x1, y1, x2, y2, color) {
      const steps = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1), 1);
      for (let i = 0; i <= steps; i++) rect(mix(x1, x2, i / steps), mix(y1, y2, i / steps), 1, 1, color);
    }
    function triangle(a, b, c, color) {
      const edge = (p, q, x, y) => (x - q[0]) * (p[1] - q[1]) - (p[0] - q[0]) * (y - q[1]);
      for (let y = Math.min(a[1], b[1], c[1]); y <= Math.max(a[1], b[1], c[1]); y++) {
        for (let x = Math.min(a[0], b[0], c[0]); x <= Math.max(a[0], b[0], c[0]); x++) {
          const d1 = edge(a, b, x, y), d2 = edge(b, c, x, y), d3 = edge(c, a, x, y);
          if ((d1 >= 0 && d2 >= 0 && d3 >= 0) || (d1 <= 0 && d2 <= 0 && d3 <= 0)) rect(x, y, 1, 1, color);
        }
      }
    }
    function illuminate(x, y, width, height, strength, rgb) {
      for (let yy = y; yy < y + height; yy++) for (let xx = x; xx < x + width; xx++) {
        const column = Math.floor((xx * scale + shiftX + MARGIN) / WIDTH * LIGHT_WIDTH);
        const row = Math.floor((yy * scale + shiftY + MARGIN) / HEIGHT * LIGHT_HEIGHT);
        const index = (row * LIGHT_WIDTH + column) * 3;
        for (let channel = 0; channel < 3; channel++) light[index + channel] += rgb[channel] * strength;
      }
    }
    function blur(source, target, radius) {
      for (let y = 0; y < LIGHT_HEIGHT; y++) for (let x = 0; x < LIGHT_WIDTH; x++) {
        const dest = (y * LIGHT_WIDTH + x) * 3;
        let r = 0, g = 0, b = 0;
        const left = Math.max(0, x - radius), right = Math.min(LIGHT_WIDTH - 1, x + radius);
        for (let xx = left; xx <= right; xx++) {
          const index = (y * LIGHT_WIDTH + xx) * 3;
          r += source[index]; g += source[index + 1]; b += source[index + 2];
        }
        const count = right - left + 1;
        horizontal[dest] = r / count; horizontal[dest + 1] = g / count; horizontal[dest + 2] = b / count;
      }
      for (let y = 0; y < LIGHT_HEIGHT; y++) for (let x = 0; x < LIGHT_WIDTH; x++) {
        const dest = (y * LIGHT_WIDTH + x) * 3;
        let r = 0, g = 0, b = 0;
        const top = Math.max(0, y - radius), bottom = Math.min(LIGHT_HEIGHT - 1, y + radius);
        for (let yy = top; yy <= bottom; yy++) {
          const index = (yy * LIGHT_WIDTH + x) * 3;
          r += horizontal[index]; g += horizontal[index + 1]; b += horizontal[index + 2];
        }
        const count = bottom - top + 1;
        target[dest] = r / count; target[dest + 1] = g / count; target[dest + 2] = b / count;
      }
    }
    function draw(state, h, night, reduced, layout) {
      const ink = (day, dark, daylight = PALETTE[day]) => 'rgb(' + daylight.map((value, channel) => Math.round(mix(value, PALETTE[dark][channel], night))).join(',') + ')';
      const sky = ink(3, 9, [253, 238, 245]), paper = ink(3, 11, [255, 253, 254]);
      const roof = ink(18, 13, [238, 126, 170]), roofEdge = ink(17, 10, [196, 62, 115]);
      const blue = ink(14, 22, [150, 172, 200]), ground = ink(2, 8);
      const time = reduced ? 0 : state.time;
      context.globalAlpha = 1;
      context.fillStyle = sky; context.fillRect(0, 0, WIDTH, HEIGHT);
      light.fill(0);
      context.globalAlpha = night;
      rect(-14, 93, 220, 33, ground);
      rect(-14, 92, 220, 1, ink(1, 10));
      context.globalAlpha = 1;

      // The gable and three columns of windows echo the campus wall's navigation icon.
      const worldMidX = WIDTH / 2 - MARGIN;
      const daySchoolX = worldMidX + layout.lensTravel / layout.pixelScale;
      const compact = layout.width / layout.dpr <= 64;
      scale = compact ? .25 : mix(.56, .82, night);
      const nightSchoolX = compact ? 2 * worldMidX - daySchoolX : 61;
      shiftX = mix(daySchoolX, nightSchoolX, night) - 65 * scale;
      const centeredSchoolY = HEIGHT / 2 - MARGIN - 62 * scale;
      shiftY = compact ? centeredSchoolY : mix(centeredSchoolY, 86 - 93 * scale, night);
      ellipse(66, 93, 32, 2, ink(1, 8, [228, 200, 214]));
      rect(39, 54, 53, 37, paper);
      triangle([34, 54], [65, 31], [97, 54], roofEdge);
      triangle([39, 52], [65, 34], [91, 52], roof);
      rect(38, 53, 55, 3, roofEdge);
      ellipse(65, 45, 4, 4, paper);
      const clock = h / 12 * Math.PI * 2;
      line(65, 45, 65 + Math.sin(clock) * 2, 45 - Math.cos(clock) * 2, ink(11, 8));
      line(65, 45, 67, 45, ink(11, 8));
      for (let row = 0; row < 2; row++) for (let column = 0; column < 3; column++) {
        const x = 47 + column * 15, y = 63 + row * 15;
        rect(x - 1, y - 1, 9, 10, ink(2, 10, [248, 232, 239])); rect(x, y, 7, 8, blue);
        illuminate(x, y, 7, 8, night * .045, [1, .64, .33]);
      }
      // A student and an open book appear in one lit classroom window.
      rect(81, 82, 2, 3, ink(13, 9)); rect(80, 85, 5, 1, ink(3, 23));
      rect(38, 90, 56, 3, ink(1, 10, [227, 210, 221]));
      scale = 1; shiftX = shiftY = 0;
      // A folded note drifts above the wall, then gives the sky to the moon.
      const dayPlaneX = worldMidX - layout.lensTravel / layout.pixelScale;
      const planeX = Math.round(mix(dayPlaneX, 144, night)) + (reduced ? 0 : Math.round(Math.sin(time * .7) * 2));
      const planeY = HEIGHT / 2 - MARGIN + (reduced ? 0 : Math.round(Math.sin(time * .9) * 2));
      context.globalAlpha = 1 - smooth(.05, .48, night);
      scale = compact ? .76 : 1;
      shiftX = planeX * (1 - scale);
      shiftY = planeY * (1 - scale);
      triangle([planeX - 13, planeY - 1], [planeX + 13, planeY - 9], [planeX + 2, planeY + 9], '#b43c71');
      triangle([planeX - 13, planeY - 1], [planeX + 13, planeY - 9], [planeX - 2, planeY + 2], '#f4b4cf');
      line(planeX - 2, planeY + 2, planeX + 13, planeY - 9, '#8e2d59');
      scale = 1; shiftX = shiftY = 0;
      context.globalAlpha = smooth(.45, .95, night);
      const moonX = compact ? Math.round(daySchoolX) : 161;
      const moonY = compact ? HEIGHT / 2 - MARGIN : 46;
      ellipse(moonX, moonY, 11, 11, ink(3, 3)); ellipse(moonX + 5, moonY - 4, 10, 10, sky);
      illuminate(moonX - 5, moonY - 5, 9, 13, night * .06, [.52, .64, 1]);
      for (const [x, y] of [[102, 38], [140, 67]]) {
        context.globalAlpha = smooth(.4, 1, night) * (reduced ? .7 : .7 + Math.sin(time * .8 + x) * .12);
        rect(x, y, 1, 2, ink(3, 15)); rect(x - 1, y + 1, 3, 1, ink(3, 15));
      }
      context.globalAlpha = 1;
      blur(light, work, 1); blur(work, soft, 1); blur(soft, work, 3); blur(work, wide, 3);
      for (let i = 0; i < LIGHT_WIDTH * LIGHT_HEIGHT; i++) {
        for (let channel = 0; channel < 3; channel++) glowPicture.data[i * 4 + channel] = Math.min(255, (soft[i * 3 + channel] + wide[i * 3 + channel] * .55) * 255);
        glowPicture.data[i * 4 + 3] = 255;
      }
      glowContext.putImageData(glowPicture, 0, 0);
      return night * .4;
    }
    return { canvas, glowCanvas, draw };
  }

  const VERTEX = `#version 300 es
in vec2 a; void main() { gl_Position = vec4(a, 0., 1.); }`;
  const FRAGMENT = `#version 300 es
precision highp float;
out vec4 color;
uniform vec2 uResolution, uCenter, uTrack, uLens;
uniform float uShell, uRadius, uPixelScale, uNight, uPress, uStretch, uLamp, uTime;
uniform sampler2D uWorld, uLight;
float capsule(vec2 p, vec2 size) {
  vec2 q = abs(p) - vec2(size.x - size.y, 0.);
  return length(vec2(max(q.x, 0.), q.y)) - size.y;
}
vec2 lightUV(vec2 p) { return ((p - uCenter) / uPixelScale + vec2(110., 70.)) / vec2(220., 140.); }
vec3 pixels(vec2 p) {
  vec2 coordinate = floor((p - uCenter) / uPixelScale + vec2(110., 70.)) + .5;
  return texture(uWorld, clamp(coordinate / vec2(220., 140.), vec2(0.), vec2(1.))).rgb;
}
// Cubic B-spline reconstruction uses four bilinear fetches for the light field.
vec3 lightField(vec2 uv) {
  vec2 size = vec2(72., 46.), coordinate = uv * size - .5;
  vec2 cell = floor(coordinate), f = fract(coordinate);
  vec2 w0 = pow(1. - f, vec2(3.)) / 6.;
  vec2 w1 = (3. * f * f * f - 6. * f * f + 4.) / 6.;
  vec2 w2 = (-3. * f * f * f + 3. * f * f + 3. * f + 1.) / 6.;
  vec2 w3 = f * f * f / 6.;
  vec2 g0 = w0 + w1, g1 = w2 + w3;
  vec2 h0 = (cell - 1. + w1 / g0 + .5) / size;
  vec2 h1 = (cell + 1. + w3 / g1 + .5) / size;
  return texture(uLight, h0).rgb * g0.x * g0.y + texture(uLight, vec2(h1.x, h0.y)).rgb * g1.x * g0.y
    + texture(uLight, vec2(h0.x, h1.y)).rgb * g0.x * g1.y + texture(uLight, h1).rgb * g1.x * g1.y;
}
vec3 scene(vec2 p) {
  vec3 ink = pixels(p), light = lightField(lightUV(p)) * mix(.12, .32, uNight);
  return 1. - (1. - ink) * (1. - light);
}
float noise(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec2 p = vec2(gl_FragCoord.x, uResolution.y - gl_FragCoord.y), local = p - uCenter;
  vec2 halfTrack = uTrack * .5, halfWindow = halfTrack - uShell;
  float outer = capsule(local, halfTrack), windowEdge = capsule(local, halfWindow);
  float unit = uTrack.y / 112.;
  float broadShadow = exp(-max(capsule(local - vec2(0., 7. * unit), halfTrack), 0.) / (8. * unit));
  float nearShadow = exp(-max(capsule(local - vec2(0., 2. * unit), halfTrack), 0.) / (1.5 * unit));
  vec2 lampPosition = uCenter + vec2(-30., 18.) * uPixelScale;
  float warmSpill = exp(-length((p - lampPosition) / unit) / 31.) * uLamp;
  float alpha = clamp((broadShadow * .05 + nearShadow * .04) * mix(.55, 1., uNight) + warmSpill * .08, 0., .55);
  vec3 col = mix(vec3(.09, .10, .19), vec3(.96, .58, .28), clamp(warmSpill * 1.8, 0., 1.));
  if (outer <= 1.) {
    vec2 n = normalize(vec2(sign(local.x) * max(abs(local.x) - (halfTrack.x - halfTrack.y), 0.), local.y) + .0001);
    float thickness = clamp((outer + uShell) / uShell, 0., 1.);
    float curve = sin(thickness * 3.14159);
    vec3 normal = normalize(vec3(n * (thickness * 2. - 1.), curve * .8 + .15));
    vec3 base = mix(vec3(.975, .885, .925), vec3(.14, .17, .25), uNight);
    float softbox = exp(-pow((normal.x + .45) / .7, 2.) - pow((normal.y + .7) / .52, 2.));
    float fill = exp(-pow(normal.x / 1.1, 2.) - pow((normal.y - .75) / .7, 2.));
    float fresnel = pow(1. - max(normal.z, 0.), 3.);
    vec3 shell = base * (.96 + curve * .03) + softbox * (.05 + fresnel * .04) + fill * .015;
    shell *= 1. - (1. - smoothstep(0., uShell * .5, windowEdge)) * .10;
    shell += vec3(.88, .45, .18) * warmSpill * .10;
    col = shell; alpha = 1. - smoothstep(-.65, .65, outer);
    if (windowEdge < 0.) {
      col = scene(p);
      float upper = exp(-max(-windowEdge, 0.) / (2.5 * unit)) * (.07 + .08 * (1. - smoothstep(-halfWindow.y, 0., local.y)));
      col *= 1. - upper * mix(.4, 1., uNight);
      float diagonal = exp(-pow((local.x * .35 + local.y + uTrack.y * .12) / (uTrack.y * .3), 2.)) * .024;
      col += diagonal * mix(.35, 1., uNight);
      vec2 delta = p - uLens;
      vec2 stretch = vec2(1. + .20 * uStretch, 1. - .075 * uStretch);
      vec2 lensP = delta / stretch;
      float radius = uRadius * (1. + uPress * .012), radial = length(lensP) / radius;
      float shadowRadius = length((delta - vec2(0., (3. + uPress * 3.) * unit)) / stretch) - radius;
      col *= 1. - exp(-max(shadowRadius, 0.) / ((3. + uPress * 3.) * unit)) * mix(.029, .10, uNight);
      if (radial < 1.02) {
        vec2 normal = lensP / max(length(lensP), .001);
        float bend = pow(smoothstep(.70, 1., radial), 2.2);
        vec2 sampleP = uLens + delta / 1.14 + normal * radius * .07 * bend;
        vec2 dispersion = normal * radius * bend * .007;
        vec3 glass = vec3(pixels(sampleP + dispersion).r, pixels(sampleP).g, pixels(sampleP - dispersion).b);
        glass = 1. - (1. - glass) * (1. - lightField(lightUV(sampleP)) * mix(.12, .32, uNight));
        glass *= 1. - bend * mix(.035, .10, uNight);
        float upperReflection = exp(-pow((lensP.x / radius + .28) / .58, 2.) - pow((lensP.y / radius + .64) / .22, 2.));
        glass = mix(glass, vec3(.98, .98, 1.), upperReflection * mix(.09, .06, uNight));
        float caustic = exp(-pow((radial - .87) / .055, 2.)) * smoothstep(.15, .85, normal.y);
        glass += vec3(.045, .04, .035) * caustic * mix(.40, 1., uNight);
        float roseInk = smoothstep(.03, .16, glass.r - glass.g);
        vec3 dayThumb = mix(glass, vec3(1., .995, .982), .25 * (1. - roseInk));
        float rim = smoothstep(.89, .99, radial);
        dayThumb = mix(dayThumb, vec3(.84, .60, .71), rim * .16 * (1. - roseInk));
        col = mix(mix(dayThumb, glass, uNight), col, smoothstep(.985, 1.005, radial));
      }
    }
  }
  col += (noise(gl_FragCoord.xy + floor(uTime * 30.)) - .5) * (1.5 / 255.);
  color = vec4(clamp(col, 0., 1.), alpha);
}`;

  function createRenderer(canvas) {
    const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, premultipliedAlpha: false });
    if (!gl) return null;
    function shader(type, source) {
      const compiled = gl.createShader(type);
      gl.shaderSource(compiled, source); gl.compileShader(compiled);
      if (!gl.getShaderParameter(compiled, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(compiled));
      return compiled;
    }
    const program = gl.createProgram();
    gl.attachShader(program, shader(gl.VERTEX_SHADER, VERTEX)); gl.attachShader(program, shader(gl.FRAGMENT_SHADER, FRAGMENT)); gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    const buffer = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const attribute = gl.getAttribLocation(program, 'a'); gl.enableVertexAttribArray(attribute); gl.vertexAttribPointer(attribute, 2, gl.FLOAT, false, 0, 0);
    const uniforms = {};
    ['uResolution', 'uCenter', 'uTrack', 'uLens', 'uShell', 'uRadius', 'uPixelScale', 'uNight', 'uPress', 'uStretch', 'uLamp', 'uTime', 'uWorld', 'uLight'].forEach(name => { uniforms[name] = gl.getUniformLocation(program, name); });
    const sizes = [[0, 0], [0, 0]];
    const textures = [0, 1].map(unit => {
      const texture = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, unit ? gl.LINEAR : gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, unit ? gl.LINEAR : gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return texture;
    });
    gl.uniform1i(uniforms.uWorld, 0); gl.uniform1i(uniforms.uLight, 1);
    return function render(room, state, layout, night, lamp, updated) {
      if (updated) [room.canvas, room.glowCanvas].forEach((source, unit) => {
        gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, textures[unit]);
        if (sizes[unit][0] !== source.width || sizes[unit][1] !== source.height) {
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source); sizes[unit] = [source.width, source.height];
        } else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, source);
      });
      const centerX = canvas.width / 2, centerY = canvas.height / 2, radius = layout.radius;
      const lensX = centerX + (clamp(state.position) * 2 - 1) * layout.lensTravel;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(uniforms.uResolution, canvas.width, canvas.height); gl.uniform2f(uniforms.uCenter, centerX, centerY);
      gl.uniform2f(uniforms.uTrack, layout.width, layout.height); gl.uniform2f(uniforms.uLens, lensX, centerY - state.press * layout.height * .012);
      gl.uniform1f(uniforms.uShell, layout.shell); gl.uniform1f(uniforms.uRadius, radius); gl.uniform1f(uniforms.uPixelScale, layout.pixelScale);
      gl.uniform1f(uniforms.uNight, night); gl.uniform1f(uniforms.uPress, state.press); gl.uniform1f(uniforms.uStretch, state.stretch);
      gl.uniform1f(uniforms.uLamp, lamp); gl.uniform1f(uniforms.uTime, state.time); gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
  }

  function drawCanvasFallback(context, room, state, layout, night) {
    const canvas = context.canvas, x = (canvas.width - layout.width) / 2, y = (canvas.height - layout.height) / 2;
    context.clearRect(0, 0, canvas.width, canvas.height); context.imageSmoothingEnabled = false;
    context.fillStyle = 'rgb(' + [253, 238, 245].map((value, channel) => Math.round(mix(value, [32, 42, 80][channel], night))).join(',') + ')';
    context.shadowColor = 'rgba(27,33,70,' + mix(.09, .2, night) + ')'; context.shadowBlur = 12 * layout.dpr; context.shadowOffsetY = 3 * layout.dpr;
    context.beginPath(); context.roundRect(x, y, layout.width, layout.height, layout.height / 2); context.fill(); context.shadowBlur = 0; context.shadowOffsetY = 0;
    context.save();
    context.beginPath(); context.roundRect(x + layout.shell, y + layout.shell, layout.width - layout.shell * 2, layout.height - layout.shell * 2, layout.height / 2 - layout.shell); context.clip();
    context.drawImage(room.canvas, canvas.width / 2 - WIDTH * layout.pixelScale / 2, canvas.height / 2 - HEIGHT * layout.pixelScale / 2, WIDTH * layout.pixelScale, HEIGHT * layout.pixelScale);
    context.restore();
    const radius = layout.radius, lensX = canvas.width / 2 + (clamp(state.position) * 2 - 1) * layout.lensTravel;
    const gradient = context.createLinearGradient(lensX, y, lensX, y + layout.height);
    gradient.addColorStop(0, 'rgba(255,255,255,' + mix(.32, .44, night) + ')');
    gradient.addColorStop(.5, 'rgba(255,255,255,' + mix(.09, .075, night) + ')');
    gradient.addColorStop(1, 'rgba(' + [173, 151, 133].map((v, i) => Math.round(mix(v, [27, 33, 70][i], night))).join(',') + ',' + mix(.09, .22, night) + ')');
    context.fillStyle = gradient; context.shadowColor = 'rgba(27,33,70,' + mix(.035, .27, night) + ')'; context.shadowBlur = 5 * layout.dpr; context.shadowOffsetY = 2 * layout.dpr;
    context.beginPath(); context.arc(lensX, canvas.height / 2, radius, 0, Math.PI * 2); context.fill(); context.shadowBlur = 0; context.shadowOffsetY = 0;
    if (night < 1) {
      context.strokeStyle = 'rgba(152, 128, 112,' + .24 * (1 - night) + ')';
      context.lineWidth = layout.dpr * .7;
      context.stroke();
    }
  }

  window.CampusWallGlassTheme = function (button, changeTheme, previewTheme) {
    if (button.classList.contains('glass-theme-switch')) return;
    button.classList.add('glass-theme-switch'); button.setAttribute('role', 'switch');
    button.insertAdjacentHTML('beforeend', '<span class="glass-theme-fallback" aria-hidden="true"><span>☀</span><span>☾</span><i></i></span><span class="glass-theme-status" role="status" aria-live="polite"></span>');
    let canvas = document.createElement('canvas'); canvas.setAttribute('aria-hidden', 'true'); button.appendChild(canvas);
    const motion = matchMedia('(prefers-reduced-motion: reduce)'), forcedColors = matchMedia('(forced-colors: active)');
    const room = createRoom(), liveStatus = button.querySelector('.glass-theme-status');
    const current = () => document.documentElement.dataset.theme === 'dark' ? 1 : 0;
    const state = {
      position: current(), target: current(), input: current(), velocity: 0, inputVelocity: 0,
      press: 0, pressed: false, dragging: false, stretch: 0, stretchVelocity: 0, endpoint: current(),
      time: 0, route: 'focus', departureHour: 21.5, nightStart: 0
    };
    let renderer, context, layout, gesture = null, suppressClick = false, committed = current(), previewing = false;
    let frameId = 0, lastTime = 0, lastDraw = -1, lastWorldDraw = -1, lamp = 0, frames = 0, visible = true, phase = '';
    try { renderer = createRenderer(canvas); }
    catch (error) { console.error('[Campus room] WebGL initialization failed', error); }
    function useCanvas() {
      const replacement = document.createElement('canvas'); replacement.setAttribute('aria-hidden', 'true'); canvas.replaceWith(replacement); canvas = replacement;
      context = canvas.getContext('2d'); renderer = null; button.classList.remove('glass-theme-ready'); button.classList.add('glass-theme-canvas');
    }
    if (!renderer) useCanvas(); else button.classList.add('glass-theme-ready');
    function hour() {
      const p = clamp(state.position);
      if (p > .999 && state.target === 1) return 21.5 + clamp((state.time - state.nightStart) / 26) * 1.9;
      if (state.route === 'rest') return mix(36, state.departureHour, p) % 24;
      return 12 + 9.5 * p;
    }
    function beginJourney(target) {
      if (state.position > .995 && target < state.position) { state.departureHour = hour(); state.route = 'rest'; }
      else if (state.position < .005 && target > state.position) { state.route = 'focus'; }
      state.target = target;
    }
    function announce() {
      let next;
      if (state.route === 'rest' && state.position > .02 && state.position < .98) next = hour() < 7 || hour() > 20 ? '结束专注' : '休息';
      else next = state.position < .02 ? '可以打扰' : state.position > .98 ? '专注' : '进入专注';
      if (next !== phase) { phase = next; liveStatus.textContent = next; button.dataset.glassStage = next; }
      button.dataset.glassPosition = state.position.toFixed(3); button.dataset.glassHour = hour().toFixed(2);
    }
    function sync() {
      const value = current(); button.dataset.glassTheme = value ? 'dark' : 'light';
      button.setAttribute('aria-checked', String(Boolean(value))); button.setAttribute('aria-pressed', String(Boolean(value)));
      if (value !== committed) { committed = value; beginJourney(value); button.dispatchEvent(new Event('change', { bubbles: true })); }
      wake();
    }
    function commit(position) {
      const value = position >= .5 ? 1 : 0;
      const previous = current();
      committed = value;
      Promise.resolve(changeTheme(value ? 0 : 1)).then(function () {
        sync();
        if (value !== previous) button.dispatchEvent(new Event('change', { bubbles: true }));
      }, function (error) {
        console.error('[Campus room] Theme update failed', error);
        committed = current(); beginJourney(committed); sync();
      });
    }
    function wake() {
      if (!frameId && visible && !document.hidden && !forcedColors.matches) { lastTime = performance.now(); lastDraw = lastWorldDraw = -1; frameId = requestAnimationFrame(frame); }
    }
    function resize() {
      const bounds = button.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
      const density = dpr / Math.min(dpr, 2);
      canvas.width = Math.round((bounds.width + 32) * dpr); canvas.height = Math.round((bounds.height + 32) * dpr);
      const style = getComputedStyle(button);
      const trackRatio = parseFloat(style.getPropertyValue('--glass-track-ratio') || '2.45');
      const lensSize = parseFloat(style.getPropertyValue('--glass-lens-size') || '70%') / 100;
      const endInset = parseFloat(style.getPropertyValue('--glass-end-inset') || '0px') * dpr;
      const width = (bounds.width - 8) * dpr, height = width / trackRatio, shell = height * .025;
      const windowHeight = (height - shell * 2) / density;
      let pixelScale = Math.floor(windowHeight / 112);
      if ((112 * (pixelScale + 1) - windowHeight) / (112 * (pixelScale + 1)) <= .12) pixelScale++;
      // On a 1x compact navbar two source pixels share one physical pixel. Filtering stays nearest-neighbour.
      if (!pixelScale) pixelScale = windowHeight / 112 >= .75 ? 1 : .5;
      // A wide track also needs enough world pixels on either side for refraction.
      pixelScale = Math.max(pixelScale * density, width / (WIDTH - 2 * MARGIN));
      const radius = height * lensSize / 2;
      const lensTravel = (width - height) / 2 - endInset;
      layout = { width, height, shell, radius, lensTravel, pixelScale, dpr };
      button.dataset.glassRenderer = renderer ? 'webgl2' : 'canvas2d'; wake();
    }
    function frame(now) {
      frameId = 0;
      if (!visible || document.hidden || forcedColors.matches) return;
      const dt = Math.min(.04, Math.max(.001, (now - lastTime) / 1000)); lastTime = now;
      if (!motion.matches) state.time += dt;
      if (gesture && now - gesture.lastTime > 60) state.inputVelocity *= Math.exp(-dt * 20);
      if (state.dragging) {
        state.position = state.input;
        state.velocity = state.inputVelocity;
      } else if (motion.matches) { state.position = state.target; state.velocity = 0; }
      else {
        const omega = 13.5;
        const offset = state.position - state.target;
        const spring = state.velocity + omega * offset;
        const decay = Math.exp(-omega * dt);
        state.position = state.target + (offset + spring * dt) * decay;
        state.velocity = (state.velocity - omega * spring * dt) * decay;
      }
      state.press += ((state.pressed ? 1 : 0) - state.press) * (1 - Math.exp(-14 * dt));
      const stretchTarget = motion.matches ? 0 : Math.min(.7, Math.abs(state.velocity) * .24);
      for (let i = 0; i < 4; i++) { const step = dt / 4; state.stretchVelocity += (190 * (stretchTarget - state.stretch) - 16 * state.stretchVelocity) * step; state.stretch += state.stretchVelocity * step; }
      if (motion.matches) state.stretch = state.stretchVelocity = 0;
      if (Math.abs(state.position - state.target) < .0002 && Math.abs(state.velocity) < .002 && !state.dragging) { state.position = state.target; state.velocity = 0; }
      const endpoint = state.position < .002 ? 0 : state.position > .998 ? 1 : -1;
      if (endpoint !== state.endpoint) {
        state.endpoint = endpoint;
        if (endpoint !== -1 && !motion.matches) state.stretchVelocity += .3;
        if (endpoint === 1) { state.route = 'focus'; state.nightStart = state.time; }
      }
      const h = hour(), night = smooth(0, 1, state.position);
      if (previewing) {
        const settled = !state.dragging && state.position === current() && state.target === current();
        previewTheme(night, !settled);
        if (settled) previewing = false;
      }
      const moving = state.dragging || Math.abs(state.position - state.target) + Math.abs(state.velocity) + Math.abs(state.stretchVelocity) + Math.abs(state.press - (state.pressed ? 1 : 0)) > .003;
      if (moving || now - lastDraw >= IDLE_FRAME_MS || lastDraw < 0) {
        const updated = moving || now - lastWorldDraw >= IDLE_FRAME_MS || lastWorldDraw < 0 || motion.matches;
        if (updated) { lamp = room.draw(state, h, night, motion.matches, layout); lastWorldDraw = now; }
        if (renderer) renderer(room, state, layout, night, lamp, updated); else drawCanvasFallback(context, room, state, layout, night);
        button.dataset.glassFrames = String(++frames); announce(); lastDraw = now;
      }
      if (!motion.matches || moving) frameId = requestAnimationFrame(frame);
    }
    function release(event) {
      if (!gesture || event.pointerId !== gesture.id) return;
      const dragged = state.dragging;
      if (performance.now() - gesture.lastTime > 80) state.inputVelocity = 0;
      gesture = null; state.dragging = state.pressed = false;
      if (button.hasPointerCapture(event.pointerId)) button.releasePointerCapture(event.pointerId);
      if (dragged) {
        suppressClick = true;
        const target = event.type === 'pointerup' ? state.input + clamp(state.inputVelocity, -3, 3) * .09 >= .5 ? 1 : 0 : current();
        beginJourney(target); state.velocity = clamp(state.inputVelocity, -3, 3); commit(target);
      }
      wake();
    }
    function cancelPreview() {
      gesture = null;
      state.dragging = state.pressed = false;
      previewing = false;
      previewTheme(current(), false);
      beginJourney(current());
    }
    button.addEventListener('click', function (event) {
      if (suppressClick && event.detail !== 0) { event.stopImmediatePropagation(); suppressClick = false; return; }
      beginJourney(1 - current()); wake();
    }, true);
    button.addEventListener('keydown', function (event) {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const target = event.key === 'Home' ? 0 : event.key === 'End' ? 1 : clamp(state.target + (event.key === 'ArrowRight' ? .04 : -.04));
      previewing = true;
      beginJourney(target); commit(target); wake();
    });
    button.addEventListener('pointerdown', function (event) {
      if (!event.isPrimary || event.button !== 0) return;
      suppressClick = false; state.pressed = true; state.inputVelocity = 0;
      gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, position: state.position, lastPosition: state.position, lastTime: performance.now() }; wake();
    });
    button.addEventListener('pointermove', function (event) {
      if (!gesture || event.pointerId !== gesture.id) return;
      const dx = event.clientX - gesture.x, dy = event.clientY - gesture.y;
      if (!state.dragging) {
        if (Math.abs(dy) > 7 && Math.abs(dy) > Math.abs(dx)) { gesture = null; state.pressed = false; wake(); return; }
        if (Math.abs(dx) < 3 || Math.abs(dx) < Math.abs(dy)) return;
        state.dragging = true; previewing = true; button.setPointerCapture(event.pointerId);
      }
      const now = performance.now(), travel = 2 * layout.lensTravel / layout.dpr;
      const position = clamp(gesture.position + dx / travel);
      state.inputVelocity = mix(state.inputVelocity, (position - gesture.lastPosition) / Math.max(.008, (now - gesture.lastTime) / 1000), .45);
      beginJourney(position); state.input = position; gesture.lastPosition = position; gesture.lastTime = now; event.preventDefault(); wake();
    });
    button.addEventListener('pointerup', release); button.addEventListener('pointercancel', release);
    button.addEventListener('lostpointercapture', function () { if (gesture) { gesture = null; state.dragging = state.pressed = false; beginJourney(current()); wake(); } });
    button.addEventListener('pointerleave', function () { if (gesture && !state.dragging) { gesture = null; state.pressed = false; wake(); } });
    document.addEventListener('visibilitychange', function () {
      cancelAnimationFrame(frameId); frameId = 0;
      if (document.hidden) cancelPreview();
      else wake();
    });
    new IntersectionObserver(function (entries) {
      visible = entries[0].isIntersecting;
      if (visible) wake(); else { cancelAnimationFrame(frameId); frameId = 0; cancelPreview(); }
    }).observe(button);
    new MutationObserver(sync).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    new ResizeObserver(resize).observe(button);
    motion.addEventListener('change', function () { state.stretch = state.stretchVelocity = 0; wake(); });
    forcedColors.addEventListener('change', function () { if (forcedColors.matches) { cancelAnimationFrame(frameId); frameId = 0; cancelPreview(); } else wake(); });
    canvas.addEventListener('webglcontextlost', function (event) { event.preventDefault(); cancelAnimationFrame(frameId); frameId = 0; useCanvas(); resize(); });
    resize(); sync();
  };
})();
