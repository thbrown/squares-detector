// Minimal, reusable WebGL2 image-processing context.
//
// Not app-specific: it manages a GL2 context, compiles/caches fragment-shader
// programs that all share one full-screen-triangle vertex shader, and runs a
// program into a render target. Image ops are built on top in ops.ts.

import type { RenderTarget, TexImage } from "./texture";

// Full-screen triangle generated from gl_VertexID — no vertex buffers needed.
const VERT_SRC = `#version 300 es
out vec2 v_uv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  v_uv = p;                       // 0..1 across the drawn triangle's quad area
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

export class GLContext {
  readonly gl: WebGL2RenderingContext;
  readonly canvas: HTMLCanvasElement;
  private programs = new Map<string, WebGLProgram>();
  private emptyVao: WebGLVertexArrayObject;

  constructor(canvas?: HTMLCanvasElement) {
    this.canvas = canvas ?? document.createElement("canvas");
    const gl = this.canvas.getContext("webgl2", {
      premultipliedAlpha: false,
      preserveDrawingBuffer: false,
      antialias: false,
    });
    if (!gl) {
      throw new Error("WebGL2 is not available in this browser.");
    }
    this.gl = gl;
    const vao = gl.createVertexArray();
    if (!vao) throw new Error("Failed to create WebGL VAO.");
    this.emptyVao = vao;
  }

  /** Compile (once) and return a program for the given fragment shader. */
  program(key: string, fragSrc: string): WebGLProgram {
    const existing = this.programs.get(key);
    if (existing) return existing;
    const gl = this.gl;
    const prog = gl.createProgram()!;
    gl.attachShader(prog, this.compile(gl.VERTEX_SHADER, VERT_SRC));
    gl.attachShader(prog, this.compile(gl.FRAGMENT_SHADER, fragSrc));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error(`Program link failed (${key}): ${gl.getProgramInfoLog(prog)}`);
    }
    this.programs.set(key, prog);
    return prog;
  }

  private compile(type: number, src: string): WebGLShader {
    const gl = this.gl;
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(`Shader compile failed: ${gl.getShaderInfoLog(shader)}`);
    }
    return shader;
  }

  /** Bind a texture to a unit and point a sampler uniform at it. */
  bindInput(prog: WebGLProgram, name: string, input: TexImage, unit: number): void {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, input.texture);
    gl.uniform1i(gl.getUniformLocation(prog, name), unit);
  }

  /**
   * Run a fragment-shader program into `target`. `bind` sets uniforms and input
   * textures (using bindInput). A `u_resolution` uniform, if present, is set to
   * the target size automatically.
   */
  run(
    key: string,
    fragSrc: string,
    target: RenderTarget,
    bind: (gl: WebGL2RenderingContext, prog: WebGLProgram) => void,
  ): RenderTarget {
    const gl = this.gl;
    const prog = this.program(key, fragSrc);
    gl.useProgram(prog);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
    gl.viewport(0, 0, target.width, target.height);
    const resLoc = gl.getUniformLocation(prog, "u_resolution");
    if (resLoc) gl.uniform2f(resLoc, target.width, target.height);
    bind(gl, prog);
    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return target;
  }

  dispose(): void {
    const gl = this.gl;
    this.programs.forEach((p) => gl.deleteProgram(p));
    this.programs.clear();
    gl.deleteVertexArray(this.emptyVao);
  }
}
