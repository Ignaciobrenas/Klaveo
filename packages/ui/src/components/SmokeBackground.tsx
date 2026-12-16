// Fondo animado de humo WebGL2 verde bosque con velo adaptativo oscuro/claro para pantallas de acceso y desbloqueo
import React, { useEffect, useRef } from "react";

const fragmentShaderSource = `#version 300 es
precision highp float;
out vec4 O;
uniform float time;
uniform vec2 resolution;
uniform vec3 u_color;

#define FC gl_FragCoord.xy
#define R resolution
#define T (time+660.)

float rnd(vec2 p){p=fract(p*vec2(12.9898,78.233));p+=dot(p,p+34.56);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p),u=f*f*(3.-2.*f);return mix(mix(rnd(i),rnd(i+vec2(1,0)),u.x),mix(rnd(i+vec2(0,1)),rnd(i+1.),u.x),u.y);}
float fbm(vec2 p){float t=.0,a=1.;for(int i=0;i<5;i++){t+=a*noise(p);p*=mat2(1,-1.2,.2,1.2)*2.;a*=.5;}return t;}

void main(){
  vec2 uv=(FC-.5*R)/R.y;
  vec3 col=vec3(1);
  uv.x+=.25;
  uv*=vec2(2,1);

  float n=fbm(uv*.28-vec2(T*.01,0));
  n=noise(uv*3.+n*2.);

  col.r-=fbm(uv+vec2(0,T*.015)+n);
  col.g-=fbm(uv*1.003+vec2(0,T*.015)+n+.003);
  col.b-=fbm(uv*1.006+vec2(0,T*.015)+n+.006);

  col=mix(col, u_color, dot(col,vec3(.21,.71,.07)));
  col=mix(vec3(.04,.09,.07),col,min(time*.12+.35,1.));
  col=clamp(col,.04,1.);
  O=vec4(col,1);
}`;

const vertexShaderSource = `#version 300 es
precision highp float;
in vec4 position;
void main(){gl_Position=position;}`;

class SmokeRenderer {
  private readonly vertices = [-1, 1, -1, -1, 1, 1, 1, -1];
  private gl: WebGL2RenderingContext;
  private canvas: HTMLCanvasElement;
  private program: WebGLProgram | null = null;
  private vs: WebGLShader | null = null;
  private fs: WebGLShader | null = null;
  private buffer: WebGLBuffer | null = null;
  private resolutionLoc: WebGLUniformLocation | null = null;
  private timeLoc: WebGLUniformLocation | null = null;
  private colorLoc: WebGLUniformLocation | null = null;
  private color: [number, number, number] = [0.18, 0.55, 0.38];

  constructor(canvas: HTMLCanvasElement, gl: WebGL2RenderingContext, fragmentSource: string) {
    this.canvas = canvas;
    this.gl = gl;
    this.setup(fragmentSource);
    this.init();
  }

  public updateColor(newColor: [number, number, number]): void {
    this.color = newColor;
  }

  public updateScale(): void {
    const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    const width = this.canvas.clientWidth || window.innerWidth;
    const height = this.canvas.clientHeight || window.innerHeight;
    this.canvas.width = Math.max(1, Math.floor(width * dpr));
    this.canvas.height = Math.max(1, Math.floor(height * dpr));
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
  }

  private compile(shader: WebGLShader, source: string): void {
    const gl = this.gl;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      console.error(`Error compilando shader WebGL2: ${gl.getShaderInfoLog(shader) ?? ""}`);
    }
  }

  public reset(): void {
    const { gl, program, vs, fs, buffer } = this;
    if (buffer) {
      gl.deleteBuffer(buffer);
      this.buffer = null;
    }
    if (!program) return;
    if (vs) {
      gl.detachShader(program, vs);
      gl.deleteShader(vs);
      this.vs = null;
    }
    if (fs) {
      gl.detachShader(program, fs);
      gl.deleteShader(fs);
      this.fs = null;
    }
    gl.deleteProgram(program);
    this.program = null;
  }

  private setup(fragmentSource: string): void {
    const gl = this.gl;
    this.vs = gl.createShader(gl.VERTEX_SHADER);
    this.fs = gl.createShader(gl.FRAGMENT_SHADER);
    const program = gl.createProgram();
    if (!this.vs || !this.fs || !program) return;
    this.compile(this.vs, vertexShaderSource);
    this.compile(this.fs, fragmentSource);
    this.program = program;
    gl.attachShader(this.program, this.vs);
    gl.attachShader(this.program, this.fs);
    gl.linkProgram(this.program);
    if (!gl.getProgramParameter(this.program, gl.LINK_STATUS)) {
      console.error(`Error enlazando programa WebGL2: ${gl.getProgramInfoLog(this.program) ?? ""}`);
    }
  }

  private init(): void {
    const { gl, program } = this;
    if (!program) return;
    this.buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(this.vertices), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, "position");
    if (position >= 0) {
      gl.enableVertexAttribArray(position);
      gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    }
    this.resolutionLoc = gl.getUniformLocation(program, "resolution");
    this.timeLoc = gl.getUniformLocation(program, "time");
    this.colorLoc = gl.getUniformLocation(program, "u_color");
  }

  public render(now = 0): void {
    const { gl, program, buffer, canvas } = this;
    if (!program || !gl.isProgram(program)) return;
    gl.clearColor(0.04, 0.09, 0.07, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    if (this.resolutionLoc) gl.uniform2f(this.resolutionLoc, canvas.width, canvas.height);
    if (this.timeLoc) gl.uniform1f(this.timeLoc, now * 1e-3);
    if (this.colorLoc) gl.uniform3fv(this.colorLoc, this.color);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}

function hexToRgb(hex: string): [number, number, number] | null {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex.trim());
  if (!result) return null;
  return [
    Number.parseInt(result[1]!, 16) / 255,
    Number.parseInt(result[2]!, 16) / 255,
    Number.parseInt(result[3]!, 16) / 255,
  ];
}

export interface SmokeBackgroundProps {
  smokeColor?: string;
  className?: string;
}

export const SmokeBackground: React.FC<SmokeBackgroundProps> = ({
  smokeColor = "#2E8B62",
  className = "",
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<SmokeRenderer | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext("webgl2", { antialias: false, powerPreference: "low-power" });
    if (!gl) return;

    const renderer = new SmokeRenderer(canvas, gl, fragmentShaderSource);
    const initialRgb = hexToRgb(smokeColor);
    if (initialRgb) renderer.updateColor(initialRgb);
    rendererRef.current = renderer;

    const handleResize = () => renderer.updateScale();
    handleResize();
    window.addEventListener("resize", handleResize);

    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    let animationFrameId = 0;

    if (reducedMotion) {
      renderer.render(12000);
    } else {
      const loop = (now: number) => {
        renderer.render(now);
        animationFrameId = window.requestAnimationFrame(loop);
      };
      animationFrameId = window.requestAnimationFrame(loop);
    }

    return () => {
      window.removeEventListener("resize", handleResize);
      if (animationFrameId) window.cancelAnimationFrame(animationFrameId);
      renderer.reset();
      rendererRef.current = null;
    };
  }, []);

  useEffect(() => {
    const renderer = rendererRef.current;
    if (!renderer) return;
    const rgbColor = hexToRgb(smokeColor);
    if (rgbColor) {
      renderer.updateColor(rgbColor);
    }
  }, [smokeColor]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`block h-full w-full ${className}`.trim()}
    />
  );
};

/**
 * Capa completa de humo verde adaptada al tema oscuro o claro para pantallas de acceso, desbloqueo y envios.
 */
export const AuthSmokeBackdrop: React.FC<{
  theme?: "dark" | "light" | "system";
  fixed?: boolean;
}> = ({ theme = "dark", fixed = true }) => {
  const isLightTheme =
    theme === "light" ||
    (theme === "system" &&
      typeof window !== "undefined" &&
      !window.matchMedia?.("(prefers-color-scheme: dark)").matches);

  return (
    <div
      className={`pointer-events-none ${fixed ? "fixed" : "absolute"} inset-0 z-0 overflow-hidden`}
      aria-hidden="true"
    >
      <SmokeBackground
        smokeColor={isLightTheme ? "#35A473" : "#2E8B62"}
        className={isLightTheme ? "opacity-40" : "opacity-90"}
      />
      <div
        className={
          isLightTheme
            ? "absolute inset-0 bg-gradient-to-b from-bg/55 via-bg/40 to-bg/70"
            : "absolute inset-0 bg-gradient-to-b from-[#08120e]/35 via-transparent to-[#08120e]/65"
        }
      />
    </div>
  );
};
