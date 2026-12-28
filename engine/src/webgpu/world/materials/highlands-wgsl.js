// Sub-grid schist, talus and seasonal snow for steep slopes. Everything is
// sampled in body-local metres. The filters are a footprint in metres, never
// a tile ID, screen position or camera-relative phase. The derivatives below
// are analytical so specular and diffuse detail follow the same fractures.
export const HIGHLANDS_WGSL = /* wgsl */`
var<private> gHighlandTilt: vec3f = vec3f(0.0);
struct Outcrop { stain: vec3f, lost: f32, gradient: vec3f }
fn highlandBed(p:vec3f, up:vec3f, slopeN:vec3f, height:f32, climb:f32,
    fold:f32, rock:f32, snow:f32, pixel:f32, reach:f32) -> Outcrop {
  let belt = smoothstep(520.0, 2100.0, height);
  // Exposed rock on a headland shares the geology, but does not inherit
  // the frost-heave of high ridges. Let the close-up scans own the last 40m.
  let fade = smoothstep(35.0, 230.0, reach) * (1.0 - smoothstep(24.0, 92.0, pixel));
  let relief = fade * max(belt * smoothstep(0.18, 0.71, climb), 0.78 * rock);
  var out = Outcrop(vec3f(1.0), 0.0, vec3f(0.0));
  if (relief < 0.002) { return out; }
  let a = terrainFieldGradient(p * 0.0022);
  let plate = dot(p, vec3f(0.219,-0.136,0.117)) + (a.w - 0.5) * 97.0;
  let section = 0.78 * height + plate;
  let z = up * 0.78 + vec3f(0.219,-0.136,0.117) + 0.2134 * a.xyz;
  let b = terrainFieldGradient(vec3f(p.y * 0.0087, section * 0.025, p.x * 0.0093));
  let joint = p + vec3f(18.2, -27.4, 12.6) * (b.w - 0.5);
  let c = terrainFieldGradient(joint.zxy * 0.033 + (a.w - 0.5) * 3.2);
  // Bedding is oblique to gravity. Fine, cross-cutting joints break up
  // continuous bands while the long incisions follow the fall line.
  let grains = 1.0 - smoothstep(1.65, 8.2, pixel);
  let fine = 1.0 - smoothstep(0.6, 3.35, pixel);
  let rows = 1.0 - smoothstep(5.8, 23.0, pixel);
  let slabs = 1.0 - smoothstep(12.0, 55.0, pixel);
  let seam = section * 0.112 + b.w * 2.1 + c.w * 1.4;
  var d = vec4f(0.0,0.0,0.0,0.5);
  if (grains > 0.001) { d = terrainFieldGradient(vec3f(joint.x * 0.078, joint.z * 0.087, seam)); }
  var chips = vec4f(0.0,0.0,0.0,0.5);
  if (fine > 0.001) { chips = terrainFieldGradient(joint.yzx * 0.24 + 2.1 * d.w); }
  let cuts = vec4f(b.w-0.5,c.w-0.5,d.w-0.5,chips.w-0.5) * vec4f(slabs,rows,grains,fine);
  let stone = dot(cuts,vec4f(0.34,0.61,0.72,0.39));
  let fracture = (1.0 - smoothstep(0.01, 0.14, abs(cuts.y+0.35*cuts.z+0.19*cuts.x))) * rows;
  let stack = smoothstep(-0.23,0.2, cuts.x*0.45+cuts.z+0.44*cuts.w);
  let weather = saturate(0.58 + 0.75 * (a.w-0.5) + 0.22*cuts.y);
  let colour = mix(vec3f(0.77,0.87,1.0), vec3f(1.10,1.015,0.94), weather);
  let exposure = saturate(0.63*fold + 0.26*dot(slopeN-up, U.uCanopySun));
  let reveal = smoothstep(0.42,1.04,climb+0.32*exposure+0.22*clamp(fold,-0.65,0.75)+0.68*stone);
  out.lost = relief * reveal * clamp(0.49 + 0.62*stone + 0.30*fracture,0.03,1.0);
  let tone = clamp(0.91 + 0.84*stone + 0.21*(stack-0.5) - 0.28*fracture,0.32,1.46);
  out.stain = mix(vec3f(1.0), colour * tone, relief * (0.42 + 0.58 * rock));
  let ledge = vec3f(0.37*b.z,0.35*b.x,0.0) + z*b.y;
  let splinter = vec3f(0.7*d.x,0.0,0.78*d.y) + z*d.z;
  let steep = ledge*0.22*slabs + c.yzx*0.215*rows + splinter*0.30*grains + chips.zxy*0.19*fine;
  let hard = 1.0 - snow * (1.0 - out.lost);
  let response = relief * mix(0.18,1.0,hard) * (1.0 + 0.48*fracture);
  out.gradient = (steep - slopeN*dot(steep,slopeN))*response;
  return out;
}
`;
