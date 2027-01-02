type Point = readonly [number, number, number];
type Face = { vertices: Point[]; light: number };

function ring(sides: number, y: number, radius: number, rotation = 0): Point[] {
  return Array.from({ length: sides }, (_, index) => {
    const angle = index * Math.PI * 2 / sides + rotation;
    return [radius * Math.cos(angle), y, radius * Math.sin(angle)];
  });
}

function mesh(bottom: Point[], top: Point[]): Face[] {
  return [
    { vertices: top, light: 78 },
    ...bottom.map((vertex, index) => {
      const next = (index + 1) % bottom.length;
      const azimuth = (index + 0.5) * Math.PI * 2 / bottom.length;
      return { vertices: [vertex, bottom[next], top[next], top[index]], light: 49 + 13 * Math.sin(azimuth) };
    }),
  ];
}

const models = {
  azure: { color: 209, faces: mesh(ring(4, -0.85, 1.17, Math.PI / 4), ring(4, 0.78, 1.17, Math.PI / 4)) },
  sage: { color: 151, faces: mesh(ring(24, -0.85, 0.79), ring(24, 0.91, 0.79)) },
  clay: { color: 17, faces: mesh(ring(4, -0.85, 1.26, Math.PI / 4), ring(4, 1.04, 0.02, Math.PI / 4)) },
};

export function drawModel(canvas: HTMLCanvasElement, id: string | null) {
  const context = canvas.getContext("2d");
  if (!context) return;
  const { width, height } = canvas;
  context.fillStyle = "#edf1f4";
  context.fillRect(0, 0, width, height);
  if (!id || !Object.hasOwn(models, id)) return;
  const { color, faces } = models[id as keyof typeof models];
  const unit = height * 0.24;
  const yaw = 0.38;
  const pitch = 0.41;
  const project = ([x, y, z]: Point) => {
    const depth = z * Math.cos(yaw) - x * Math.sin(yaw);
    return {
      x: width / 2 + (x * Math.cos(yaw) + z * Math.sin(yaw)) * unit,
      y: height * 0.46 - (y * Math.cos(pitch) - depth * Math.sin(pitch)) * unit,
      depth: depth * Math.cos(pitch) + y * Math.sin(pitch),
    };
  };
  const shadow = context.createRadialGradient(width / 2, height * 0.78, 0, width / 2, height * 0.78, unit * 1.25);
  shadow.addColorStop(0, "rgb(12 22 35 / 28%)");
  shadow.addColorStop(1, "rgb(12 22 35 / 0%)");
  context.save();
  context.translate(0, height * 0.78);
  context.scale(1, 0.25);
  context.translate(0, -height * 0.78);
  context.fillStyle = shadow;
  context.fillRect(0, 0, width, height);
  context.restore();

  const projected = faces.map(({ vertices, light }) => {
    const points = vertices.map(project);
    return { points, light, depth: points.reduce((sum, point) => sum + point.depth, 0) / points.length };
  });
  for (const { points, light } of projected.sort((a, b) => a.depth - b.depth)) {
    context.beginPath();
    points.forEach(({ x, y }, index) => index ? context.lineTo(x, y) : context.moveTo(x, y));
    context.closePath();
    context.fillStyle = `hsl(${color} 42% ${light}%)`;
    context.fill();
  }
}
