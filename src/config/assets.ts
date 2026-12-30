export const models = {
  pack: './models/car_pack.glb',
  asti: './models/asti_stradale_89.glb',
} as const

export const skies = {
  sunset: './hdri/belfast_sunset_1k.hdr',
  clear: './hdri/kloppenheim_01_puresky_1k.hdr',
  meadow: './hdri/kloppenheim_06_1k.hdr',
  overcast: './hdri/overcast_soil_puresky_1k.hdr',
} as const

export interface TextureSet {
  color: `./textures/${string}.jpg`
  normal: `./textures/${string}.jpg`
  roughness: `./textures/${string}.jpg`
}

function polyHaven(name: string): TextureSet {
  return {
    color: `./textures/${name}_diff_1k.jpg`,
    normal: `./textures/${name}_nor_gl_1k.jpg`,
    roughness: `./textures/${name}_rough_1k.jpg`,
  }
}

function ambientCG(name: string): TextureSet {
  return {
    color: `./textures/${name}_1K-JPG_Color.jpg`,
    normal: `./textures/${name}_1K-JPG_NormalGL.jpg`,
    roughness: `./textures/${name}_1K-JPG_Roughness.jpg`,
  }
}

export const surfaces = {
  asphalt: polyHaven('asphalt_02'),
  concrete: polyHaven('brushed_concrete_2'),
  sand: polyHaven('dense_sand'),
  rock: polyHaven('rocky_terrain'),
  snow: polyHaven('snow_02'),
  grass: ambientCG('Grass001'),
  gravel: ambientCG('Gravel024'),
  ground: ambientCG('Ground024'),
} as const
