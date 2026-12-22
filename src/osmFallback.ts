/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
/**
 * Shared Overpass query and OSM 0.6 fallback converter used by both the server proxy and the browser fallback.
 * Keeps the broad OSM/Overture feature set identical on both paths.
 */

export interface OsmGeomPt {
  lat: number;
  lon: number;
}

export interface OsmRawNode {
  type: 'node';
  id: number;
  lat?: number;
  lon?: number;
  tags?: Record<string, string>;
}

export interface OsmRawWay {
  type: 'way';
  id: number;
  nodes?: number[];
  tags?: Record<string, string>;
}

export interface OsmRawRelation {
  type: 'relation';
  id: number;
  tags?: Record<string, string>;
  members?: Array<{ type: string; ref: number; role: string }>;
}

export type OsmRawElement = OsmRawNode | OsmRawWay | OsmRawRelation;

export function isUndergroundOrIndoor(tags: Record<string, string> | undefined): boolean {
  if (!tags) return false;
  if (tags.tunnel === 'yes' || tags.tunnel === 'building_passage') return true;
  if (tags.location === 'underground' || tags.location === 'underwater') return true;
  if (tags.indoor === 'yes') return true;
  if (tags.covered === 'yes' && (tags.highway || tags.railway === 'subway')) {
    // Covered roads/rail remain visible from above; only true tunnels are excluded.
    if (tags.tunnel) return true;
  }
  const layer = parseFloat(tags.layer || '');
  if (Number.isFinite(layer) && layer < -0.5) return true;
  if (tags.subway === 'yes' || tags.railway === 'subway' || tags.railway === 'proposed' && tags.subway === 'yes') return true;
  return false;
}

const BROAD_KEYS = [
  'amenity', 'shop', 'tourism', 'historic', 'office', 'craft', 'healthcare', 'leisure',
  'landuse', 'natural', 'waterway', 'barrier', 'emergency', 'public_transport', 'railway',
  'place', 'place_of_worship', 'military', 'aeroway', 'golf', 'power', 'man_made', 'pipeline',
  'building', 'building:part', 'highway', 'boundary', 'denomination', 'religion', 'entrance',
];

function hasBroadTag(tags: Record<string, string>): boolean {
  for (const k of BROAD_KEYS) {
    if (tags[k]) {
      if (k === 'railway' && (tags[k] === 'subway' || tags[k] === 'proposed' && tags.subway === 'yes')) continue;
      return true;
    }
  }
  return false;
}

function isAreaRelation(tags: Record<string, string>): boolean {
  if (isUndergroundOrIndoor(tags)) return false;
  if (tags.type === 'multipolygon' || tags.type === 'boundary') return hasBroadTag(tags);
  if (tags.building || tags.area === 'yes' || tags.type === 'site') return hasBroadTag(tags);
  return false;
}

/** Broad Overpass QL query covering all 2D-visible OSM feature classes. */
export function buildBroadOverpassQuery(bbox: string): string {
  return `[out:json][timeout:30];
(
  way["highway"](${bbox});
  way["building"](${bbox});
  way["building:part"](${bbox});
  way["railway"](${bbox});
  way["amenity"](${bbox});
  way["shop"](${bbox});
  way["tourism"](${bbox});
  way["historic"](${bbox});
  way["office"](${bbox});
  way["craft"](${bbox});
  way["healthcare"](${bbox});
  way["leisure"](${bbox});
  way["landuse"](${bbox});
  way["natural"](${bbox});
  way["waterway"](${bbox});
  way["barrier"](${bbox});
  way["emergency"](${bbox});
  way["public_transport"](${bbox});
  way["place"](${bbox});
  way["place_of_worship"](${bbox});
  way["military"](${bbox});
  way["aeroway"](${bbox});
  way["golf"](${bbox});
  way["power"](${bbox});
  way["man_made"](${bbox});
  way["pipeline"](${bbox});
  way["boundary"~"^(protected_area|national_park)$"](${bbox});
  relation["type"~"^(multipolygon|boundary|site)$"](${bbox});
  node["amenity"](${bbox});
  node["shop"](${bbox});
  node["tourism"](${bbox});
  node["historic"](${bbox});
  node["office"](${bbox});
  node["craft"](${bbox});
  node["healthcare"](${bbox});
  node["leisure"](${bbox});
  node["natural"](${bbox});
  node["waterway"](${bbox});
  node["barrier"](${bbox});
  node["emergency"](${bbox});
  node["public_transport"](${bbox});
  node["railway"](${bbox});
  node["place"](${bbox});
  node["place_of_worship"](${bbox});
  node["military"](${bbox});
  node["aeroway"](${bbox});
  node["golf"](${bbox});
  node["highway"](${bbox});
  node["power"](${bbox});
  node["man_made"](${bbox});
  node["pipeline"](${bbox});
  node["addr:street"](${bbox});
  node["entrance"](${bbox});
);
out geom;`;
}

function stitchRings(wayRefs: number[], wayNodesMap: Map<number, number[]>): number[][] {
  const segs: number[][] = [];
  for (const wid of wayRefs) {
    const nodes = wayNodesMap.get(wid);
    if (nodes && nodes.length >= 2) segs.push([...nodes]);
  }
  const rings: number[][] = [];
  while (segs.length > 0) {
    const cur = segs.shift()!;
    let extended = true;
    while (extended && cur[0] !== cur[cur.length - 1]) {
      extended = false;
      const tail = cur[cur.length - 1];
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        if (s[0] === tail) {
          cur.push(...s.slice(1));
          segs.splice(i, 1);
          extended = true;
          break;
        }
        if (s[s.length - 1] === tail) {
          cur.push(...[...s].reverse().slice(1));
          segs.splice(i, 1);
          extended = true;
          break;
        }
      }
    }
    if (cur.length >= 4) rings.push(cur);
  }
  return rings;
}

function ringCentroid(ring: OsmGeomPt[]): OsmGeomPt {
  let lat = 0, lon = 0;
  for (const p of ring) { lat += p.lat; lon += p.lon; }
  return { lat: lat / ring.length, lon: lon / ring.length };
}

function pointInRing(pt: OsmGeomPt, ring: OsmGeomPt[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i].lon, yi = ring[i].lat;
    const xj = ring[j].lon, yj = ring[j].lat;
    const intersect = ((yi > pt.lat) !== (yj > pt.lat)) &&
      (pt.lon < ((xj - xi) * (pt.lat - yi)) / ((yj - yi) || 1e-12) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

export function attachInnerRingsToOuters(
  outers: OsmGeomPt[][],
  inners: OsmGeomPt[][]
): Array<{ outer: OsmGeomPt[]; holes: OsmGeomPt[][] }> {
  const result = outers.map((outer) => ({ outer, holes: [] as OsmGeomPt[][] }));
  if (result.length === 0) return result;
  const areas = result.map((r) => {
    let a = 0;
    for (let i = 0; i < r.outer.length; i++) {
      const p = r.outer[i], q = r.outer[(i + 1) % r.outer.length];
      a += p.lon * q.lat - q.lon * p.lat;
    }
    return Math.abs(a);
  });
  for (const inner of inners) {
    if (inner.length < 3) continue;
    const c = ringCentroid(inner);
    let best = -1;
    for (let i = 0; i < result.length; i++) {
      if (!pointInRing(c, result[i].outer)) continue;
      if (best < 0 || areas[i] < areas[best]) best = i;
    }
    if (best >= 0) result[best].holes.push(inner);
  }
  return result;
}

export function convertOsm06ToOverpass(rawElements: OsmRawElement[]): unknown[] {
  const nodeCoords = new Map<number, OsmGeomPt>();
  const wayNodesMap = new Map<number, number[]>();
  const wayTagsMap = new Map<number, Record<string, string>>();
  for (const el of rawElements) {
    if (el.type === 'node' && typeof el.lat === 'number' && typeof el.lon === 'number') {
      nodeCoords.set(el.id, { lat: el.lat, lon: el.lon });
    } else if (el.type === 'way' && Array.isArray(el.nodes) && el.nodes.length >= 2) {
      wayNodesMap.set(el.id, el.nodes);
      if (el.tags) wayTagsMap.set(el.id, el.tags);
    }
  }

  const ringToGeom = (ring: number[]): OsmGeomPt[] => {
    const geometry: OsmGeomPt[] = [];
    for (const nid of ring) {
      const pt = nodeCoords.get(nid);
      if (pt) geometry.push(pt);
    }
    return geometry;
  };

  const out: unknown[] = [];
  for (const el of rawElements) {
    const tags = el.tags;
    if (!tags || isUndergroundOrIndoor(tags)) continue;

    if (el.type === 'way') {
      if (!hasBroadTag(tags) || !Array.isArray(el.nodes) || el.nodes.length < 2) continue;
      const geometry = ringToGeom(el.nodes);
      if (geometry.length < 2) continue;
      out.push({ type: 'way', id: el.id, tags, nodes: el.nodes, geometry });
    } else if (el.type === 'relation' && isAreaRelation(tags) && Array.isArray(el.members)) {
      const outerWayIds = el.members
        .filter((m) => m.type === 'way' && (m.role === 'outer' || m.role === ''))
        .map((m) => m.ref);
      const innerWayIds = el.members
        .filter((m) => m.type === 'way' && m.role === 'inner')
        .map((m) => m.ref);
      const outerRings = stitchRings(outerWayIds, wayNodesMap);
      const innerRings = stitchRings(innerWayIds, wayNodesMap);
      const outers = outerRings.map(ringToGeom).filter((g) => g.length >= 3);
      const inners = innerRings.map(ringToGeom).filter((g) => g.length >= 3);
      const rings = attachInnerRingsToOuters(outers, inners);
      rings.forEach((r, ri) => {
        const nodes = outerRings[ri] || [];
        out.push({
          type: 'way',
          id: el.id * 100 + ri,
          tags,
          nodes,
          geometry: r.outer,
          holes: r.holes.length > 0 ? r.holes : undefined,
        });
      });
    } else if (el.type === 'node' && typeof el.lat === 'number' && typeof el.lon === 'number') {
      // Include every tagged node with a visible 2D feature key, including addresses and POIs.
      if (!hasBroadTag(tags) && !tags['addr:street']) continue;
      if (tags.railway === 'subway' || tags.station === 'subway') continue;
      out.push({ type: 'node', id: el.id, lat: el.lat, lon: el.lon, tags });
    }
  }

  return out;
}
