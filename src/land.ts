/** Open land in the ground shader: lawns, meadows, bare soil, forest floor. Adds to `col`, `nor`, `ro`; reads `land`, `green`, `photo`, `lum`, `P`, `far`. */
export const LAND = /* glsl */ `vec3 lc = vec3(0.); float lr = 0.;
put(land * green, 2., P, 2.2, photo * vec3(.66, .77, .47) / vec3(.15, .2, .06), lc, nor, lr);
float soil = smoothstep(.3, .5, (photo.r - photo.b) / (lum + .01)); vec3 bare = mix(photo, lum * vec3(1.04, 1., .93), .8); bare *= mix(min(1., .3 / (lum + .01)), 1., soil * .7); // paved ground the map does not know: no brighter than a footway
put(land * (1. - green) * soil, 3., P, 2.6, mix(photo, bare, .4) / vec3(.27, .235, .165), lc, nor, lr);
put(land * (1. - green) * (1. - soil), 6., P, 2.6, bare / vec3(.6, .59, .56), lc, nor, lr);
photo = mix(bare, photo * vec3(.66, .77, .47), max(green, soil * .6));
col += mix(lc, photo * land, smoothstep(60., 260., far)); ro += lr;
`;
