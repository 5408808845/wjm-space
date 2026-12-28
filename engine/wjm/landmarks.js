// Body-fixed coordinates on Rhea. Time is measured in simulation hours from
// the same epoch as a normal flight. The landscape, water and weather stream
// through the usual game pipeline and use the player's active graphics tier.
export const landmarks={
  canopy:{title:'林海山谷',description:'低空飞行  /  450 m',up:[.7994851307,-.0279846154,.6000336549],heading:150,agl:450,pitch:-12,sun:18,hours:4.6638422985755215},
  ridge:{title:'冰雪山脊',description:'高空飞行  /  2.51 km',up:[.2097140248,.0799846154,-.9744857562],heading:277,agl:2510,pitch:-19,sun:28,hours:12.180858709220775},
  reed:{title:'浅水晨曦',description:'徒步  /  潟湖',up:[.5694755149,.28177128,-.772206309],heading:null,agl:0,pitch:-4.5,sun:3.2,hours:12.0162525104475},
  fen:{title:'水上森林',description:'徒步  /  沼泽',up:[.5694072408,.281530117,-.772344604],heading:null,agl:0,pitch:-6,sun:4,hours:12.0711212433719}
};

const angle=Math.PI/180;
export function landmarkPose(body,site){
  const up=body.sunDirLocal.clone().set(...site.up).normalize();
  const east=up.clone().set(up.z,0,-up.x).normalize();
  const north=up.clone().crossVectors(up,east);
  const heading=site.heading==null?
    Math.atan2(body.sunDirLocal.dot(north),body.sunDirLocal.dot(east)):site.heading*angle;
  const forward=east.multiplyScalar(Math.cos(heading)).addScaledVector(north,Math.sin(heading));
  return {dir:up.toArray(),forward:forward.toArray(),pitch:site.pitch*angle,
    horizon:true,altitude:(body.height(up)+site.agl)/body.R};
}
