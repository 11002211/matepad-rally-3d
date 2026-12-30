import {
  EquirectangularReflectionMapping, NoColorSpace, PMREMGenerator,
  SRGBColorSpace, TextureLoader, type WebGLRenderer,
} from 'three'
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js'
import type { TextureSet } from '../config/assets'

export class AssetLoader {
  private readonly textures = new TextureLoader()
  private readonly hdr = new RGBELoader()
  private readonly anisotropy: number

  constructor(private readonly renderer: WebGLRenderer) {
    this.anisotropy = Math.max(1, Math.min(8, renderer.capabilities.getMaxAnisotropy()))
  }

  async loadModel(url: string) {
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js')
    return new GLTFLoader().loadAsync(url)
  }

  async loadTexture(url: string, role: keyof TextureSet) {
    const texture = await this.textures.loadAsync(url)
    texture.colorSpace = role === 'color' ? SRGBColorSpace : NoColorSpace
    texture.anisotropy = this.anisotropy
    return texture
  }

  async loadSurface(set: TextureSet) {
    const [map, normalMap, roughnessMap] = await Promise.all([
      this.loadTexture(set.color, 'color'),
      this.loadTexture(set.normal, 'normal'),
      this.loadTexture(set.roughness, 'roughness'),
    ])
    return { map, normalMap, roughnessMap }
  }

  async loadEnvironment(url: string) {
    const sky = await this.hdr.loadAsync(url)
    sky.mapping = EquirectangularReflectionMapping
    const generator = new PMREMGenerator(this.renderer)
    try {
      // The caller owns both the background and the filtered render target.
      const ibl = generator.fromEquirectangular(sky)
      return { sky, ibl }
    } finally {
      generator.dispose()
    }
  }
}
