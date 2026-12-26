// Real shadows on your floor: everything that stands there is drawn once more from the lamp's side, and what the lamp sees is laid down, soft, on the ground.
export const SHADOWS = 3; // the layer of things that throw one
export function createShadows(THREE, { scene, renderer, lamp, floor, size = 512, reach = 5.4 }) {
  const V3 = THREE.Vector3, rt = new THREE.WebGLRenderTarget(size, size, { depthBuffer: true }), cam = new THREE.OrthographicCamera(-reach, reach, reach, -reach, 0.5, 34), col = new THREE.Color(), mid = new V3(); cam.layers.set(SHADOWS);
  const u = { map: { value: rt.texture }, m: { value: new THREE.Matrix4() }, k: { value: 0.62 }, px: { value: 1 / size } };
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(reach * 2.6, reach * 2.6).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, uniforms: u, vertexShader: 'uniform mat4 m;varying vec2 q;void main(){vec4 w=modelMatrix*vec4(position,1.);q=(m*w).xy*.5+.5;gl_Position=projectionMatrix*viewMatrix*w;}',
    fragmentShader: `uniform sampler2D map;uniform float k,px;varying vec2 q;void main(){float s=0.,a=fract(sin(dot(gl_FragCoord.xy,vec2(12.9,78.2)))*43758.5)*6.2832;for(int i=0;i<10;i++){float r=sqrt((float(i)+.5)/10.)*5.*px;s+=texture2D(map,q+r*vec2(cos(a),sin(a))).a;a+=2.4;}vec2 e=smoothstep(.0,.08,q)*smoothstep(1.,.92,q);gl_FragColor=vec4(.015,.01,.01,s/10.*k*e.x*e.y);}` }));
  mesh.renderOrder = -7; mesh.frustumCulled = false; mesh.visible = false; scene.add(mesh); let turn = 0, last = 0, pace = 16, slow = 0, weak = false; // pace: how long a frame takes on this phone, in ms
  return {
    u, get on() { return mesh.visible; }, set on(v) { mesh.visible = v && !weak; },
    /** Lets a thing throw a shadow. */
    cast(o) { o.traverse((x) => x.isMesh && !x.userData.noShadow && x.layers.enable(SHADOWS)); },
    draw(heading) {
      if (!mesh.visible) return; const now = performance.now(), gap = now - last; last = now; if (gap > 2 && gap < 250) { pace += (gap - pace) * 0.05; slow = pace > 36 ? slow + 1 : 0; }
      if (slow > 90) { weak = true; mesh.visible = false; return; } // a phone that struggles keeps the simple dark spots under the feet
      if ((turn = (turn + 1) % (pace > 24 ? 4 : 2))) return; mid.set(Math.sin(heading) * 3.4, floor, -Math.cos(heading) * 3.4); mesh.position.set(mid.x, floor + 0.013, mid.z); cam.position.copy(mid).addScaledVector(lamp.value, 15); cam.lookAt(mid); cam.updateMatrixWorld(); cam.updateProjectionMatrix(); u.m.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      const back = scene.background, was = renderer.getRenderTarget(), a = renderer.getClearAlpha(); renderer.getClearColor(col); scene.background = null; renderer.setRenderTarget(rt); renderer.setClearColor(0, 0); renderer.clear(); mesh.visible = false; renderer.render(scene, cam); mesh.visible = true; renderer.setRenderTarget(was); renderer.setClearColor(col, a); scene.background = back;
    },
    free() { mesh.removeFromParent(); mesh.geometry.dispose(); mesh.material.dispose(); rt.dispose(); },
  };
}
