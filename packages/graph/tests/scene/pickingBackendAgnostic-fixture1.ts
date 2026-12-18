export function createFakeWebGl2Context() {
  let nextId = 1;
  const handle = () => ({ id: nextId++ });
  return {
    VERTEX_SHADER: 0x8b31,
    FRAGMENT_SHADER: 0x8b30,
    COMPILE_STATUS: 0x8b81,
    LINK_STATUS: 0x8b82,
    ARRAY_BUFFER: 0x8892,
    STATIC_DRAW: 0x88e4,
    FLOAT: 0x1406,
    UNSIGNED_BYTE: 0x1401,
    COLOR_BUFFER_BIT: 0x4000,
    LINES: 0x0001,
    POINTS: 0x0000,
    BLEND: 0x0be2,
    SRC_ALPHA: 0x0302,
    ONE_MINUS_SRC_ALPHA: 0x0303,
    createShader: handle,
    shaderSource: () => undefined,
    compileShader: () => undefined,
    getShaderParameter: () => true,
    getShaderInfoLog: () => "",
    createProgram: handle,
    attachShader: () => undefined,
    linkProgram: () => undefined,
    getProgramParameter: () => true,
    getProgramInfoLog: () => "",
    deleteShader: () => undefined,
    createBuffer: handle,
    bindBuffer: () => undefined,
    bufferData: () => undefined,
    useProgram: () => undefined,
    getAttribLocation: (_p, name) => (name === "a_position" ? 0 : name === "a_color" ? 1 : 2),
    getUniformLocation: (_p, name) => ({ name }),
    uniform1f: () => undefined,
    uniform2f: () => undefined,
    uniformMatrix4fv: () => undefined,
    enableVertexAttribArray: () => undefined,
    vertexAttribPointer: () => undefined,
    viewport: () => undefined,
    clearColor: () => undefined,
    clear: () => undefined,
    enable: () => undefined,
    blendFunc: () => undefined,
    drawArrays: () => undefined,
    drawArraysInstanced: () => undefined,
  };
}

export function createFakeCanvas2DContext() {
  return new Proxy(
    {
      font: "",
      fillStyle: "",
      strokeStyle: "",
      lineCap: "",
      lineJoin: "",
      lineWidth: 0,
      textAlign: "",
      textBaseline: "",
      globalAlpha: 1,
      measureText: (text) => ({ width: String(text).length * 7 }),
    },
    {
      get(target, prop) {
        if (prop in target) return target[prop];
        return () => undefined;
      },
      set(target, prop, value) {
        target[prop] = value;
        return true;
      },
    },
  );
}

export function makeCanvas(kind) {
  const gl = kind === "webgl" ? createFakeWebGl2Context() : null;
  const ctx2d = createFakeCanvas2DContext();
  return {
    width: 800,
    height: 600,
    getContext: (type) => {
      if (type === "2d") return ctx2d;
      if (type === "webgl2" || type === "webgl") return gl;
      return null;
    },
  };
}

export function makeScene() {
  return {
    nodes: [
      { id: "alpha", label: "Alpha", x: -200, y: -150, weight: 4, group: "Case", shape: "diamond" },
      { id: "beta", label: "Beta", x: 180, y: -120, weight: 1, group: "Evidence", shape: "triangle" },
      { id: "gamma", label: "Gamma", x: 60, y: 140, weight: 2, group: "Place", shape: "hexagon" },
      { id: "work", label: "Central Work", x: -40, y: 40, weight: 6, group: "Work", shape: "roundedbox" },
      { id: "twinA", label: "Twin A", x: 300, y: 200, weight: 1, group: "People", shape: "dot" },
      { id: "twinB", label: "Twin B", x: 312, y: 205, weight: 1, group: "People", shape: "dot" },
    ],
    edges: [
      { source: "alpha", target: "work", relation: "appears_in" },
      { source: "beta", target: "gamma", relation: "near" },
      { source: "twinA", target: "twinB", relation: "reconcile" },
    ],
    stats: { nodeCount: 6, edgeCount: 3, communityCount: 5 },
  };
}

export function cursorToWorld(canvas, camera, cssX, cssY) {
  const scaleX = 1;
  const scaleY = 1;
  const rectWidth = canvas.width;
  const rectHeight = canvas.height;
  const screenX = (cssX - rectWidth / 2) * scaleX;
  const screenY = (cssY - rectHeight / 2) * scaleY;
  return {
    x: camera.x + screenX / camera.zoom,
    y: camera.y + screenY / camera.zoom,
    scale: Math.max(scaleX, scaleY),
  };
}
