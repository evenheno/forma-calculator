/** Decorative LCD pass. The semantic display never depends on the GPU. */
export const vertex = `
attribute vec2 position;
void main() { gl_Position = vec4(position, 0., 1.); }
`;

export const fragment = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 resolution;
uniform float progress;
uniform float night;
uniform float style;

float hash(vec2 p) {
  vec3 q = fract(p.xyx * vec3(.1031, .1030, .0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

void main() {
  vec2 uv = gl_FragCoord.xy / resolution;
  float aspect = resolution.x / resolution.y;
  float t = progress;
  float wave = sin(3.14159265 * t);
  float activeWave = max(0., wave) * (1. - smoothstep(.60, 1., t));
  bool result = style == 2.;
  bool warning = style == 3.;
  float power = style == 0. ? .28 : (style == 1. ? .56 : 1.);
  float x = uv.x;
  float sweep = mix(-.24, 1.24, 1. - pow(1. - t, 1.65));
  float d = (style == 4. ? 1. - x : x) - sweep - (uv.y - .5) * .16;
  float halo = exp(-abs(d) * 10.);
  float beam = exp(-abs(d) * 86.);
  float stepY = max(1. / resolution.y, .004);

  // Interference lines run along the lower bezel, below the digits.
  float terrain = 0.;
  for (int i = 0; i < 5; i++) {
    float n = float(i);
    float a = x * 8. + n * .48 + activeWave * 1.4;
    float ridge = .018 + .019 * n + .021 * sin(a) + .014 * cos(x * 15. - n * .8);
    ridge += power * activeWave * halo * (.08 + .018 * n);
    float line = 1. - smoothstep(.001, stepY * 1.4, abs(uv.y - ridge));
    terrain += line * (.48 + n * .12);
  }

  // A pixelated crest follows the scan head; static hashing avoids flicker.
  vec2 grid = vec2(aspect, 1.) * 36.;
  vec2 cell = floor(uv * grid);
  vec2 coord = abs(fract(uv * grid) - .5);
  float sparkle = smoothstep(.77, .99, hash(cell)) * (1. - smoothstep(.19, .37, max(coord.x, coord.y)));
  float spark = sparkle * exp(-abs(d + .09) * 6.) * (1. - smoothstep(.3, .87, uv.y));
  float scan = .5 + .5 * cos(uv.y * 289.);
  vec2 radial = (uv - vec2(.86, .365)) * vec2(aspect, 1.);
  float ring = exp(-abs(length(radial) - t * 2.6) * 19.);
  float pulse = (halo * .38 + beam * .46 + spark * .88) * (.82 + .18 * scan);
  if (result) pulse += ring * .72;
  if (warning) pulse = .32 + .45 * exp(-min(uv.x, 1. - uv.x) * 16.);
  float edge = pow(1. - uv.y, 5.);
  float glow = activeWave * power * pulse;
  float alpha = (.20 + .19 * night) * min(terrain, 1.) + .11 * edge + glow * (.58 + .16 * night);
  vec3 base = mix(vec3(.105, .35, .27), vec3(.09, .85, .73), night);
  vec3 tint = mix(vec3(.99, .68, .19), vec3(.27, .86, 1.), night);
  if (result) tint = mix(vec3(1., .81, .28), vec3(.46, 1., .78), night);
  if (warning) tint = vec3(1., .27, .08);
  vec3 rgb = mix(base, tint, smoothstep(.0, .16, glow));
  // Keep contrast high behind the numerals when the dark LCD lights up.
  float limit = mix(.69, .28, night * smoothstep(.12, .31, uv.y));
  gl_FragColor = vec4(rgb, min(alpha, limit));
}
`;

const timings = { digit: 240, operator: 370, result: 830, error: 430, clear: 540 };
type Cue = keyof typeof timings;

export function cueFor(key: string, error: boolean): Cue {
  if (error) return 'error';
  if (key === '=') return 'result';
  if (key === 'Escape') return 'clear';
  return /^[0-9.]$/.test(key) ? 'digit' : 'operator';
}

/** Compile once per graphics context. A single oversized triangle covers the LCD. */
function createPass(gl: WebGLRenderingContext) {
  const program = gl.createProgram();
  if (!program) throw Error('Missing shader program');
  const buffer = gl.createBuffer();
  try {
    for (const [kind, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(kind);
      if (!shader) throw Error('Missing shader');
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.bindAttribLocation(program, 0, 'position');
    gl.linkProgram(program);
    if (!buffer || !gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error('LCD shader unavailable');
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  } catch (error) {
    gl.deleteProgram(program);
    gl.deleteBuffer(buffer);
    throw error;
  }
  const uniform = (name: string) => gl.getUniformLocation(program, name);
  const resolution = uniform('resolution');
  const progress = uniform('progress');
  const night = uniform('night');
  const style = uniform('style');
  return (t: number, cue: Cue, dark: boolean) => {
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.uniform2f(resolution, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.uniform1f(progress, t);
    gl.uniform1f(night, dark ? 1 : 0);
    gl.uniform1f(style, Object.keys(timings).indexOf(cue));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
}

export class LcdEffects {
  private canvas: HTMLCanvasElement;
  private pass?: ReturnType<typeof createPass>;
  private frame?: number;
  private unavailable = false;
  private active = false;
  private dark = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    canvas.addEventListener('webglcontextlost', event => {
      event.preventDefault();
      this.fallback();
    });
    canvas.addEventListener('webglcontextrestored', () => {
      this.unavailable = false;
      this.configure(this.active, this.dark);
    });
    new ResizeObserver(() => {
      if (this.active && this.frame === undefined && !this.unavailable) this.play('digit', true);
    }).observe(canvas);
  }

  private stop() {
    if (this.frame !== undefined) cancelAnimationFrame(this.frame);
    this.frame = undefined;
  }

  private fallback() {
    this.stop();
    this.pass = undefined;
    this.unavailable = true;
    this.canvas.style.visibility = 'hidden';
  }

  configure(active: boolean, dark: boolean) {
    this.stop();
    this.active = active;
    this.dark = dark;
    this.canvas.style.visibility = active && !this.unavailable ? 'visible' : 'hidden';
    if (active) this.play('clear');
  }

  play(cue: Cue, still = false) {
    if (!this.active || this.unavailable) return;
    if (typeof requestAnimationFrame !== 'function') return this.fallback();
    this.stop();
    let start: number | undefined;
    const render = (now: number) => {
      this.frame = undefined;
      try {
        if (start === undefined) {
          start = now;
          const scale = Math.min(2, window.devicePixelRatio || 1);
          const width = Math.round(this.canvas.clientWidth * scale);
          const height = Math.round(this.canvas.clientHeight * scale);
          if (!width || !height) return;
          if (this.canvas.width !== width) this.canvas.width = width;
          if (this.canvas.height !== height) this.canvas.height = height;
          if (!this.pass) {
            const gl = this.canvas.getContext('webgl', {
              antialias: false, depth: false, alpha: true, premultipliedAlpha: false,
              powerPreference: 'low-power', preserveDrawingBuffer: false
            });
            if (!gl) return this.fallback();
            this.pass = createPass(gl);
          }
        }
        const t = still ? 1 : Math.min(1, (now - start) / timings[cue]);
        this.pass?.(t, cue, this.dark);
        if (t < 1) this.frame = requestAnimationFrame(render);
      } catch { this.fallback(); }
    };
    this.frame = requestAnimationFrame(render);
  }
}
