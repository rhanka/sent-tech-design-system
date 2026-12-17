import { parseConnectorPath } from '@sentropic/diagram-canvas';

export function connectorPoints(edge: Element) {
  const path = edge.getAttribute('d');
  if (path) return parseConnectorPath(path);
  return (edge.getAttribute('points') ?? '').trim().split(/\s+/).filter(Boolean).map(point => {
    const [x, y] = point.split(',').map(Number) as [number, number];
    return { x, y };
  });
}
